from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
import os
from database import get_db
from routers.auth import get_current_user, require_role
import models
import schemas
from typing import Optional, List

router = APIRouter(prefix="/circulation", tags=["circulation"])

# Configurable Fine & Circulation Policies
FINE_RATE_PER_DAY = float(os.getenv("FINE_RATE_PER_DAY", "1.00")) # currency units per day
GRACE_PERIOD_DAYS = int(os.getenv("GRACE_PERIOD_DAYS", "0"))
DEFAULT_BORROW_DAYS = int(os.getenv("DEFAULT_BORROW_DAYS", "14"))
MAX_UNPAID_FINE_LIMIT = float(os.getenv("MAX_UNPAID_FINE_LIMIT", "20.00"))

def enrich_loan(tx: models.BorrowTransaction) -> dict:
    now = datetime.utcnow()
    is_overdue = tx.return_date is None and now > tx.due_date
    current_status = "OVERDUE" if is_overdue else (tx.status or "BORROWED")
    
    # Calculate projected fine if overdue and not yet returned
    projected_fine = tx.fine
    if is_overdue and tx.return_date is None:
        overdue_days = max(0, (now - tx.due_date).days - GRACE_PERIOD_DAYS)
        projected_fine = round(overdue_days * FINE_RATE_PER_DAY, 2)

    return {
        "id": tx.id,
        "student_id": tx.student_id,
        "copy_id": tx.copy_id,
        "borrow_date": tx.borrow_date,
        "due_date": tx.due_date,
        "return_date": tx.return_date,
        "status": current_status,
        "fine": projected_fine,
        "book_title": tx.copy.book.title if tx.copy and tx.copy.book else "Unknown Book",
        "user_name": tx.student.name if tx.student else "Unknown User",
        "barcode": tx.copy.barcode if tx.copy else None,
        "location": tx.copy.location if tx.copy else None,
        "book_id": tx.copy.book_id if tx.copy else None
    }


# ================= BORROW / ISSUE =================
@router.post("/borrow")
def issue_book(
    req: schemas.BorrowRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Check user account status
    if current_user.status == "suspended":
        raise HTTPException(status_code=403, detail="Your account is suspended. Please contact the library desk.")

    # Check outstanding unpaid fines
    unpaid_fines = db.query(models.Fine).filter(
        models.Fine.user_id == current_user.id,
        models.Fine.status == "UNPAID"
    ).all()
    total_unpaid = sum(f.amount for f in unpaid_fines)
    if total_unpaid >= MAX_UNPAID_FINE_LIMIT:
        raise HTTPException(
            status_code=400,
            detail=f"You have outstanding unpaid fines of ${total_unpaid:.2f} exceeding the ${MAX_UNPAID_FINE_LIMIT:.2f} limit. Please clear your fines before borrowing."
        )

    # Find available copy
    copy = db.query(models.BookCopy).filter(
        models.BookCopy.book_id == req.book_id,
        models.BookCopy.available == True
    ).first()

    if not copy:
        raise HTTPException(
            status_code=400,
            detail="No copies are currently available for this book. You may place a reservation instead."
        )

    # Check if student already has an active loan for this book
    active_loan_for_same_book = db.query(models.BorrowTransaction).join(models.BookCopy).filter(
        models.BorrowTransaction.student_id == current_user.id,
        models.BorrowTransaction.return_date.is_(None),
        models.BookCopy.book_id == req.book_id
    ).first()

    if active_loan_for_same_book:
        raise HTTPException(status_code=400, detail="You already have an active loan for a copy of this book.")

    days = req.due_days if req.due_days and req.due_days > 0 else DEFAULT_BORROW_DAYS
    borrow_dt = datetime.utcnow()
    due_dt = borrow_dt + timedelta(days=days)

    # Perform atomic update
    copy.available = False
    copy.status = "BORROWED"

    tx = models.BorrowTransaction(
        student_id=current_user.id,
        copy_id=copy.id,
        borrow_date=borrow_dt,
        due_date=due_dt,
        status="BORROWED",
        fine=0.0
    )
    db.add(tx)

    # If user had a pending reservation for this book, fulfill it
    reservation = db.query(models.Reservation).filter(
        models.Reservation.user_id == current_user.id,
        models.Reservation.book_id == req.book_id,
        models.Reservation.status == "PENDING"
    ).first()
    if reservation:
        reservation.status = "FULFILLED"

    db.commit()
    db.refresh(tx)

    return {
        "message": f"Successfully issued '{copy.book.title}'.",
        "transaction_id": tx.id,
        "due_date": due_dt.isoformat(),
        "copy_barcode": copy.barcode
    }


# ================= RETURN =================
@router.post("/return/{transaction_id}")
def return_book(
    transaction_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tx = db.query(models.BorrowTransaction).filter(models.BorrowTransaction.id == transaction_id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Borrow transaction not found")

    # Authorize: either the borrower themselves or librarian/admin
    user_role = (current_user.role or "").lower()
    if tx.student_id != current_user.id and user_role not in ["librarian", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized to return this transaction.")

    if tx.return_date is not None:
        raise HTTPException(status_code=400, detail="This book has already been returned.")

    now = datetime.utcnow()
    tx.return_date = now
    tx.status = "RETURNED"

    # Make copy available
    copy = tx.copy
    if copy:
        copy.available = True
        copy.status = "AVAILABLE"

    # Check for overdue fine
    fine_assessed = 0.0
    if now > tx.due_date:
        overdue_days = max(0, (now - tx.due_date).days - GRACE_PERIOD_DAYS)
        fine_assessed = round(overdue_days * FINE_RATE_PER_DAY, 2)
        if fine_assessed > 0:
            tx.fine = fine_assessed
            fine_record = models.Fine(
                user_id=tx.student_id,
                transaction_id=tx.id,
                amount=fine_assessed,
                reason=f"Overdue return by {overdue_days} day(s) (due {tx.due_date.strftime('%Y-%m-%d')})",
                issue_date=now,
                status="UNPAID"
            )
            db.add(fine_record)

    db.commit()

    return {
        "message": f"Book '{copy.book.title if copy and copy.book else ''}' returned successfully.",
        "return_date": now.isoformat(),
        "fine_assessed": fine_assessed
    }


# ================= LOANS LISTING =================
@router.get("/my-loans")
def get_my_loans(
    active_only: bool = False,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(models.BorrowTransaction).filter(models.BorrowTransaction.student_id == current_user.id)
    if active_only:
        query = query.filter(models.BorrowTransaction.return_date.is_(None))
    loans = query.order_by(models.BorrowTransaction.borrow_date.desc()).all()
    return [enrich_loan(l) for l in loans]

@router.get("/all-loans")
def get_all_loans(
    active_only: bool = False,
    student_id: Optional[int] = None,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    query = db.query(models.BorrowTransaction)
    if active_only:
        query = query.filter(models.BorrowTransaction.return_date.is_(None))
    if student_id:
        query = query.filter(models.BorrowTransaction.student_id == student_id)

    loans = query.order_by(models.BorrowTransaction.borrow_date.desc()).all()
    return [enrich_loan(l) for l in loans]

@router.get("/overdue")
def get_overdue_loans(
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    now = datetime.utcnow()
    loans = db.query(models.BorrowTransaction).filter(
        models.BorrowTransaction.return_date.is_(None),
        models.BorrowTransaction.due_date < now
    ).order_by(models.BorrowTransaction.due_date.asc()).all()
    return [enrich_loan(l) for l in loans]


# ================= RESERVATIONS =================
@router.post("/reserve", response_model=schemas.Reservation)
def reserve_book(
    req: schemas.ReservationCreate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    book = db.query(models.Book).filter(models.Book.id == req.book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    # Check for active existing reservation by the same user
    existing_res = db.query(models.Reservation).filter(
        models.Reservation.user_id == current_user.id,
        models.Reservation.book_id == req.book_id,
        models.Reservation.status == "PENDING"
    ).first()
    if existing_res:
        raise HTTPException(status_code=400, detail="You already have an active pending reservation for this book.")

    res = models.Reservation(
        user_id=current_user.id,
        book_id=req.book_id,
        reservation_date=datetime.utcnow(),
        expiry_date=datetime.utcnow() + timedelta(days=7),
        status="PENDING"
    )
    db.add(res)
    db.commit()
    db.refresh(res)

    return {
        "id": res.id,
        "user_id": res.user_id,
        "book_id": res.book_id,
        "reservation_date": res.reservation_date,
        "expiry_date": res.expiry_date,
        "status": res.status,
        "book_title": book.title,
        "user_name": current_user.name
    }

@router.get("/my-reservations")
def get_my_reservations(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    res_list = db.query(models.Reservation).filter(
        models.Reservation.user_id == current_user.id
    ).order_by(models.Reservation.reservation_date.desc()).all()

    return [
        {
            "id": r.id,
            "user_id": r.user_id,
            "book_id": r.book_id,
            "reservation_date": r.reservation_date,
            "expiry_date": r.expiry_date,
            "status": r.status,
            "book_title": r.book.title if r.book else "Unknown",
            "user_name": current_user.name
        }
        for r in res_list
    ]

@router.get("/reservations")
def get_all_reservations(
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    res_list = db.query(models.Reservation).order_by(models.Reservation.reservation_date.desc()).all()
    return [
        {
            "id": r.id,
            "user_id": r.user_id,
            "book_id": r.book_id,
            "reservation_date": r.reservation_date,
            "expiry_date": r.expiry_date,
            "status": r.status,
            "book_title": r.book.title if r.book else "Unknown",
            "user_name": r.user.name if r.user else "Unknown"
        }
        for r in res_list
    ]

@router.post("/reservations/{reservation_id}/cancel")
def cancel_reservation(
    reservation_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    res = db.query(models.Reservation).filter(models.Reservation.id == reservation_id).first()
    if not res:
        raise HTTPException(status_code=404, detail="Reservation not found")

    user_role = (current_user.role or "").lower()
    if res.user_id != current_user.id and user_role not in ["librarian", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized to cancel this reservation.")

    if res.status != "PENDING":
        raise HTTPException(status_code=400, detail=f"Cannot cancel reservation with status '{res.status}'.")

    res.status = "CANCELLED"
    db.commit()
    return {"message": "Reservation cancelled successfully."}


# ================= FINES =================
@router.get("/my-fines")
def get_my_fines(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    fines = db.query(models.Fine).filter(
        models.Fine.user_id == current_user.id
    ).order_by(models.Fine.issue_date.desc()).all()

    total_unpaid = sum(f.amount for f in fines if f.status == "UNPAID")
    return {
        "total_unpaid": round(total_unpaid, 2),
        "fines": [
            {
                "id": f.id,
                "amount": f.amount,
                "reason": f.reason,
                "issue_date": f.issue_date,
                "paid_date": f.paid_date,
                "status": f.status,
                "transaction_id": f.transaction_id
            }
            for f in fines
        ]
    }

@router.get("/fines")
def get_all_fines(
    unpaid_only: bool = False,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    query = db.query(models.Fine)
    if unpaid_only:
        query = query.filter(models.Fine.status == "UNPAID")
    fines = query.order_by(models.Fine.issue_date.desc()).all()

    return [
        {
            "id": f.id,
            "user_id": f.user_id,
            "user_name": f.user.name if f.user else "Unknown",
            "user_email": f.user.email if f.user else "",
            "amount": f.amount,
            "reason": f.reason,
            "issue_date": f.issue_date,
            "paid_date": f.paid_date,
            "status": f.status,
            "transaction_id": f.transaction_id
        }
        for f in fines
    ]

@router.post("/fines/{fine_id}/pay")
def pay_fine(
    fine_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    fine = db.query(models.Fine).filter(models.Fine.id == fine_id).first()
    if not fine:
        raise HTTPException(status_code=404, detail="Fine record not found")

    user_role = (current_user.role or "").lower()
    if fine.user_id != current_user.id and user_role not in ["librarian", "admin"]:
        raise HTTPException(status_code=403, detail="Not authorized to process this fine payment.")

    if fine.status == "PAID":
        raise HTTPException(status_code=400, detail="Fine has already been paid.")

    fine.status = "PAID"
    fine.paid_date = datetime.utcnow()
    db.commit()

    return {
        "message": f"Fine of ${fine.amount:.2f} marked as PAID.",
        "fine_id": fine.id,
        "paid_date": fine.paid_date.isoformat()
    }
