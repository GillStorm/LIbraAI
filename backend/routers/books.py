from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from routers.auth import get_current_user
import models
import schemas

router = APIRouter(prefix="/books", tags=["books"])

@router.get("/", response_model=list[schemas.Book])
def get_books(skip: int = 0, limit: int = 100, db: Session = Depends(get_db)):
    return db.query(models.Book).offset(skip).limit(limit).all()

@router.get("/{book_id}", response_model=schemas.Book)
def get_book(book_id: int, db: Session = Depends(get_db)):
    book = db.query(models.Book).filter(models.Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")
    return book

@router.post("/{book_id}/borrow")
def borrow_book(book_id: int, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    # Simple transaction to find available copy
    copy = db.query(models.BookCopy).filter(
        models.BookCopy.book_id == book_id, 
        models.BookCopy.available == True
    ).first()
    
    if not copy:
        raise HTTPException(status_code=400, detail="No available copies")
        
    # Mark as unavailable
    copy.available = False
    
    # Create transaction
    tx = models.BorrowTransaction(
        student_id=current_user.id,
        copy_id=copy.id
    )
    db.add(tx)
    db.commit()
    return {"message": "Book borrowed successfully", "transaction_id": tx.id}
