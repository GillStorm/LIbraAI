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


@router.get("/domains")
def get_domain_analytics(db: Session = Depends(get_db)):
    """Real database-backed domain analytics (zero synthetic metrics)."""
    domains = (
        db.query(models.KnowledgeDomain)
        .filter(models.KnowledgeDomain.status == "ACTIVE")
        .order_by(models.KnowledgeDomain.domain_name)
        .all()
    )
    dids = [d.domain_id for d in domains]
    if not dids:
        return {
            "source_note": "Computed strictly from live database records.",
            "domains": [],
            "most_popular_domains": [],
            "books_borrowed_by_domain": [],
            "most_accessed_papers": [],
            "trending_topics": [],
        }

    # Resource counts
    book_counts = dict(
        db.query(models.BookDomain.domain_id, func.count(models.BookDomain.book_id))
        .join(models.Book, models.Book.id == models.BookDomain.book_id)
        .filter(models.BookDomain.domain_id.in_(dids), models.Book.is_active == True, models.BookDomain.review_status != "REJECTED")
        .group_by(models.BookDomain.domain_id)
        .all()
    )
    paper_counts = dict(
        db.query(models.PaperDomain.domain_id, func.count(models.PaperDomain.paper_id))
        .filter(models.PaperDomain.domain_id.in_(dids), models.PaperDomain.review_status != "REJECTED")
        .group_by(models.PaperDomain.domain_id)
        .all()
    )

    # Books borrowed by domain
    borrow_rows = dict(
        db.query(models.BookDomain.domain_id, func.count(models.BorrowTransaction.id))
        .join(models.BookCopy, models.BookCopy.book_id == models.BookDomain.book_id)
        .join(models.BorrowTransaction, models.BorrowTransaction.copy_id == models.BookCopy.id)
        .filter(models.BookDomain.domain_id.in_(dids), models.BookDomain.review_status != "REJECTED")
        .group_by(models.BookDomain.domain_id)
        .all()
    )

    # Paper interactions by domain
    interaction_rows = dict(
        db.query(models.PaperDomain.domain_id, func.count(models.PaperInteraction.id))
        .join(models.PaperInteraction, models.PaperInteraction.paper_id == models.PaperDomain.paper_id)
        .filter(models.PaperDomain.domain_id.in_(dids), models.PaperDomain.review_status != "REJECTED")
        .group_by(models.PaperDomain.domain_id)
        .all()
    )

    # Distinct engaged users per domain (from actual borrows + paper interactions)
    engaged_users = {did: set() for did in dids}
    for did, uid in (
        db.query(models.BookDomain.domain_id, models.BorrowTransaction.student_id)
        .join(models.BookCopy, models.BookCopy.book_id == models.BookDomain.book_id)
        .join(models.BorrowTransaction, models.BorrowTransaction.copy_id == models.BookCopy.id)
        .filter(models.BookDomain.domain_id.in_(dids), models.BookDomain.review_status != "REJECTED")
        .distinct()
        .all()
    ):
        engaged_users[did].add(uid)
    for did, uid in (
        db.query(models.PaperDomain.domain_id, models.PaperInteraction.user_id)
        .join(models.PaperInteraction, models.PaperInteraction.paper_id == models.PaperDomain.paper_id)
        .filter(models.PaperDomain.domain_id.in_(dids), models.PaperDomain.review_status != "REJECTED")
        .distinct()
        .all()
    ):
        engaged_users[did].add(uid)

    domain_metrics = []
    for d in domains:
        did = d.domain_id
        borrows = int(borrow_rows.get(did, 0))
        interactions = int(interaction_rows.get(did, 0))
        domain_metrics.append({
            "domain_id": did,
            "domain_name": d.domain_name,
            "book_count": int(book_counts.get(did, 0)),
            "paper_count": int(paper_counts.get(did, 0)),
            "books_borrowed": borrows,
            "paper_interactions": interactions,
            "total_activity": borrows + interactions,
            "engaged_users": len(engaged_users[did]),
        })

    most_popular = sorted(
        [m for m in domain_metrics if m["total_activity"] > 0],
        key=lambda x: (-x["total_activity"], x["domain_name"]),
    )
    books_borrowed_by_domain = sorted(
        [m for m in domain_metrics if m["books_borrowed"] > 0],
        key=lambda x: (-x["books_borrowed"], x["domain_name"]),
    )

    most_accessed_raw = (
        db.query(
            models.ResearchPaper.id,
            models.ResearchPaper.title,
            models.ResearchPaper.year,
            func.count(models.PaperInteraction.id).label("access_count"),
        )
        .join(models.PaperInteraction, models.PaperInteraction.paper_id == models.ResearchPaper.id)
        .group_by(models.ResearchPaper.id, models.ResearchPaper.title, models.ResearchPaper.year)
        .order_by(text("access_count DESC"))
        .limit(8)
        .all()
    )
    most_accessed_papers = [
        {"paper_id": r[0], "title": r[1], "year": r[2], "access_count": int(r[3])}
        for r in most_accessed_raw
    ]

    # Recent domain publication counts (latest 3 years present in DB)
    recent_years = [
        r[0]
        for r in db.query(models.ResearchPaper.year)
        .distinct()
        .order_by(models.ResearchPaper.year.desc())
        .limit(3)
        .all()
        if r[0] is not None
    ]
    trending_topics = []
    if recent_years:
        tr_rows = (
            db.query(
                models.KnowledgeDomain.domain_name,
                func.count(models.PaperDomain.paper_id).label("recent_papers"),
            )
            .join(models.PaperDomain, models.PaperDomain.domain_id == models.KnowledgeDomain.domain_id)
            .join(models.ResearchPaper, models.ResearchPaper.id == models.PaperDomain.paper_id)
            .filter(
                models.ResearchPaper.year.in_(recent_years),
                models.PaperDomain.review_status != "REJECTED",
            )
            .group_by(models.KnowledgeDomain.domain_name)
            .order_by(text("recent_papers DESC"))
            .limit(8)
            .all()
        )
        trending_topics = [
            {"domain_name": r[0], "recent_papers": int(r[1]), "year_window": f"{min(recent_years)}-{max(recent_years)}"}
            for r in tr_rows
        ]

    return {
        "source_note": "Computed strictly from live database records and recorded user interactions.",
        "domains": domain_metrics,
        "most_popular_domains": most_popular,
        "books_borrowed_by_domain": books_borrowed_by_domain,
        "most_accessed_papers": most_accessed_papers,
        "trending_topics": trending_topics,
    }
