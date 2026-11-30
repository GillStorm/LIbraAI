from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func, text
from datetime import datetime
import time
from database import get_db, engine
from routers.auth import require_role
import models
import schemas

router = APIRouter(prefix="/analytics", tags=["analytics"])

# Simple in-memory cache: (timestamp, result)
_analytics_cache: dict = {"ts": 0, "data": None}
CACHE_TTL = 30  # seconds

@router.get("/summary")
def get_analytics_summary(db: Session = Depends(get_db)):
    global _analytics_cache
    now_ts = time.monotonic()

    # Return cached result if still fresh
    if _analytics_cache["data"] and (now_ts - _analytics_cache["ts"]) < CACHE_TTL:
        return _analytics_cache["data"]

    now = datetime.utcnow()

    total_books = db.query(models.Book).filter(models.Book.is_active == True).count()
    available_copies = db.query(models.BookCopy).filter(models.BookCopy.available == True).count()
    total_papers = db.query(models.ResearchPaper).count()
    active_loans = db.query(models.BorrowTransaction).filter(models.BorrowTransaction.return_date.is_(None)).count()
    overdue_loans = db.query(models.BorrowTransaction).filter(
        models.BorrowTransaction.return_date.is_(None),
        models.BorrowTransaction.due_date < now
    ).count()
    pending_reservations = db.query(models.Reservation).filter(models.Reservation.status == "PENDING").count()

    # Unpaid fines
    unpaid_fines_sum = db.query(func.sum(models.Fine.amount)).filter(models.Fine.status == "UNPAID").scalar() or 0.0
    total_users = db.query(models.User).count()

    # Popular categories
    cats = db.query(
        models.Category.name,
        func.count(models.Book.id).label("book_count")
    ).join(models.Book, models.Book.category_id == models.Category.id, isouter=True)\
     .group_by(models.Category.id, models.Category.name)\
     .order_by(text("book_count DESC")).limit(5).all()

    popular_categories = [{"category": c[0], "count": c[1]} for c in cats]

    # Research trends by year
    trends_raw = db.query(
        models.ResearchPaper.year,
        func.count(models.ResearchPaper.id).label("paper_count")
    ).group_by(models.ResearchPaper.year).order_by(models.ResearchPaper.year.desc()).limit(6).all()

    research_trends = [{"year": t[0], "count": t[1]} for t in trends_raw]

    # Most viewed research papers
    viewed_papers_raw = db.query(
        models.ResearchPaper.id,
        models.ResearchPaper.title,
        func.count(models.PaperInteraction.id).label("views")
    ).join(models.PaperInteraction, models.PaperInteraction.paper_id == models.ResearchPaper.id)\
     .group_by(models.ResearchPaper.id, models.ResearchPaper.title)\
     .order_by(text("views DESC")).limit(5).all()

    most_viewed_papers = [{"id": vp[0], "title": vp[1], "views": vp[2]} for vp in viewed_papers_raw]

    # Most borrowed books
    borrowed_books_raw = db.query(
        models.Book.id,
        models.Book.title,
        func.count(models.BorrowTransaction.id).label("borrow_count")
    ).join(models.BookCopy, models.BookCopy.book_id == models.Book.id)\
     .join(models.BorrowTransaction, models.BorrowTransaction.copy_id == models.BookCopy.id)\
     .group_by(models.Book.id, models.Book.title)\
     .order_by(text("borrow_count DESC")).limit(5).all()

    most_borrowed_books = [{"id": bb[0], "title": bb[1], "borrows": bb[2]} for bb in borrowed_books_raw]

    result = {
        "total_books": total_books,
        "available_copies": available_copies,
        "total_papers": total_papers,
        "active_loans": active_loans,
        "overdue_loans": overdue_loans,
        "pending_reservations": pending_reservations,
        "unpaid_fines_total": round(float(unpaid_fines_sum), 2),
        "total_users": total_users,
        "popular_categories": popular_categories,
        "research_trends": research_trends,
        "most_viewed_papers": most_viewed_papers,
        "most_borrowed_books": most_borrowed_books
    }

    # Store in cache
    _analytics_cache = {"ts": now_ts, "data": result}
    return result
