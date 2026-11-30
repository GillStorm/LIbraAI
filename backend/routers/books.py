from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload
from database import get_db
from routers.auth import get_current_user, require_role
import models
import schemas
from typing import Optional, List

router = APIRouter(prefix="/books", tags=["books"])

def enrich_book_counts(book: models.Book) -> dict:
    available_cnt = sum(1 for cp in book.copies if cp.available)
    total_cnt = len(book.copies)
    return {
        "id": book.id,
        "title": book.title,
        "year": book.year,
        "isbn": book.isbn,
        "publisher": book.publisher,
        "edition": book.edition,
        "description": book.description,
        "is_active": book.is_active,
        "category": book.category,
        "authors": book.authors,
        "available_copies_count": available_cnt,
        "total_copies_count": total_cnt
    }

@router.get("/", response_model=list[schemas.Book])
def get_books(
    search: Optional[str] = None,
    category_id: Optional[int] = None,
    author_id: Optional[int] = None,
    available_only: bool = False,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db)
):
    query = db.query(models.Book).filter(models.Book.is_active == True)\
        .options(selectinload(models.Book.copies), selectinload(models.Book.authors), selectinload(models.Book.category))

    if search:
        search_fmt = f"%{search.strip()}%"
        query = query.filter(
            (models.Book.title.ilike(search_fmt)) |
            (models.Book.isbn.ilike(search_fmt)) |
            (models.Book.authors.any(models.Author.name.ilike(search_fmt)))
        )

    if category_id:
        query = query.filter(models.Book.category_id == category_id)

    if author_id:
        query = query.filter(models.Book.authors.any(models.Author.id == author_id))

    books = query.offset(skip).limit(limit).all()

    enriched = []
    for b in books:
        data = enrich_book_counts(b)
        if available_only and data["available_copies_count"] == 0:
            continue
        enriched.append(data)

    return enriched

@router.get("/categories", response_model=list[schemas.Category])
def get_categories(db: Session = Depends(get_db)):
    return db.query(models.Category).order_by(models.Category.name).all()

@router.get("/authors", response_model=list[schemas.Author])
def get_authors(db: Session = Depends(get_db)):
    return db.query(models.Author).order_by(models.Author.name).all()

@router.get("/{book_id}", response_model=schemas.BookDetail)
def get_book(book_id: int, db: Session = Depends(get_db)):
    book = db.query(models.Book).filter(models.Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")
    
    data = enrich_book_counts(book)
    data["copies"] = book.copies
    return data

@router.post("/", response_model=schemas.BookDetail, status_code=status.HTTP_201_CREATED)
def create_book(
    book_in: schemas.BookCreate,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    # Verify category
    cat = db.query(models.Category).filter(models.Category.id == book_in.category_id).first()
    if not cat:
        raise HTTPException(status_code=400, detail="Invalid category_id")

    # Verify or fetch authors
    authors = []
    if book_in.author_ids:
        authors = db.query(models.Author).filter(models.Author.id.in_(book_in.author_ids)).all()

    book = models.Book(
        title=book_in.title,
        year=book_in.year,
        isbn=book_in.isbn,
        publisher=book_in.publisher,
        edition=book_in.edition,
        description=book_in.description,
        category_id=book_in.category_id,
        authors=authors,
        is_active=True
    )
    db.add(book)
    db.flush()

    # Create initial physical copies
    copies_to_create = max(1, book_in.initial_copies or 1)
    for i in range(1, copies_to_create + 1):
        copy = models.BookCopy(
            book_id=book.id,
            barcode=f"BC-{book.id:04d}-{i:03d}",
            available=True,
            status="AVAILABLE",
            location="Main Library Stack A"
        )
        db.add(copy)

    db.commit()
    db.refresh(book)

    data = enrich_book_counts(book)
    data["copies"] = book.copies
    return data

@router.put("/{book_id}", response_model=schemas.BookDetail)
def update_book(
    book_id: int,
    book_in: schemas.BookUpdate,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    book = db.query(models.Book).filter(models.Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    if book_in.title is not None:
        book.title = book_in.title
    if book_in.year is not None:
        book.year = book_in.year
    if book_in.isbn is not None:
        book.isbn = book_in.isbn
    if book_in.publisher is not None:
        book.publisher = book_in.publisher
    if book_in.edition is not None:
        book.edition = book_in.edition
    if book_in.description is not None:
        book.description = book_in.description
    if book_in.is_active is not None:
        book.is_active = book_in.is_active
    if book_in.category_id is not None:
        book.category_id = book_in.category_id

    if book_in.author_ids is not None:
        authors = db.query(models.Author).filter(models.Author.id.in_(book_in.author_ids)).all()
        book.authors = authors

    db.commit()
    db.refresh(book)

    data = enrich_book_counts(book)
    data["copies"] = book.copies
    return data

@router.delete("/{book_id}")
def delete_book(
    book_id: int,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    book = db.query(models.Book).filter(models.Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    # Check if any copy is currently borrowed
    has_active_loan = db.query(models.BorrowTransaction).join(models.BookCopy).filter(
        models.BookCopy.book_id == book_id,
        models.BorrowTransaction.return_date.is_(None)
    ).first()

    if has_active_loan:
        raise HTTPException(status_code=400, detail="Cannot deactivate/delete book while copies are actively borrowed.")

    book.is_active = False
    db.commit()
    return {"message": f"Book '{book.title}' has been successfully deactivated."}

@router.post("/{book_id}/copies", response_model=schemas.BookCopy)
def add_book_copy(
    book_id: int,
    copy_in: schemas.BookCopyBase,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    book = db.query(models.Book).filter(models.Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    existing_count = db.query(models.BookCopy).filter(models.BookCopy.book_id == book_id).count()
    barcode = copy_in.barcode or f"BC-{book_id:04d}-{existing_count + 1:03d}"

    copy = models.BookCopy(
        book_id=book_id,
        barcode=barcode,
        available=copy_in.available,
        status=copy_in.status or "AVAILABLE",
        location=copy_in.location or "Main Stack"
    )
    db.add(copy)
    db.commit()
    db.refresh(copy)
    return copy

@router.put("/copies/{copy_id}", response_model=schemas.BookCopy)
def update_book_copy(
    copy_id: int,
    copy_in: schemas.BookCopyBase,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db)
):
    copy = db.query(models.BookCopy).filter(models.BookCopy.id == copy_id).first()
    if not copy:
        raise HTTPException(status_code=404, detail="Book copy not found")

    copy.available = copy_in.available
    if copy_in.status:
        copy.status = copy_in.status
    if copy_in.location:
        copy.location = copy_in.location
    if copy_in.barcode:
        copy.barcode = copy_in.barcode

    db.commit()
    db.refresh(copy)
    return copy

# Backward-compatibility endpoint for legacy borrow
@router.post("/{book_id}/borrow")
def borrow_book(book_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    from datetime import datetime, timedelta
    copy = db.query(models.BookCopy).filter(
        models.BookCopy.book_id == book_id, 
        models.BookCopy.available == True
    ).first()
    
    if not copy:
        raise HTTPException(status_code=400, detail="No available copies for this book")
        
    copy.available = False
    copy.status = "BORROWED"
    
    due = datetime.utcnow() + timedelta(days=14)
    tx = models.BorrowTransaction(
        student_id=current_user.id,
        copy_id=copy.id,
        borrow_date=datetime.utcnow(),
        due_date=due,
        status="BORROWED",
        fine=0.0
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return {
        "message": "Book borrowed successfully",
        "transaction_id": tx.id,
        "due_date": due.isoformat(),
        "copy_id": copy.id
    }
