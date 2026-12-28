from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload
from collections import defaultdict
from typing import List, Optional

from database import get_db
from routers.auth import get_optional_current_user, require_role
import models
import schemas

router = APIRouter(prefix="/domains", tags=["domains"])


def _is_staff(user: Optional[models.User]) -> bool:
    return bool(user and (user.role or "").lower() in ("librarian", "admin"))


def _compute_domain_aggregates(db: Session, domain_ids: List[int]) -> dict:
    """Batch-compute real resource counts, review counts, and related topics with zero N+1 queries."""
    stats = {
        did: {
            "book_count": 0,
            "paper_count": 0,
            "approved_count": 0,
            "pending_review_count": 0,
            "topics": set(),
        }
        for did in domain_ids
    }
    if not domain_ids:
        return stats

    # Book counts & review breakdown (active books only, excluding REJECTED links)
    book_rows = (
        db.query(
            models.BookDomain.domain_id,
            models.BookDomain.review_status,
            func.count(models.BookDomain.book_id),
        )
        .join(models.Book, models.Book.id == models.BookDomain.book_id)
        .filter(
            models.BookDomain.domain_id.in_(domain_ids),
            models.Book.is_active == True,
            models.BookDomain.review_status != "REJECTED",
        )
        .group_by(models.BookDomain.domain_id, models.BookDomain.review_status)
        .all()
    )
    for did, rev_status, cnt in book_rows:
        stats[did]["book_count"] += cnt
        if rev_status == "APPROVED":
            stats[did]["approved_count"] += cnt
        elif rev_status == "PENDING_REVIEW":
            stats[did]["pending_review_count"] += cnt

    # Paper counts & review breakdown (excluding REJECTED links)
    paper_rows = (
        db.query(
            models.PaperDomain.domain_id,
            models.PaperDomain.review_status,
            func.count(models.PaperDomain.paper_id),
        )
        .join(models.ResearchPaper, models.ResearchPaper.id == models.PaperDomain.paper_id)
        .filter(
            models.PaperDomain.domain_id.in_(domain_ids),
            models.PaperDomain.review_status != "REJECTED",
        )
        .group_by(models.PaperDomain.domain_id, models.PaperDomain.review_status)
        .all()
    )
    for did, rev_status, cnt in paper_rows:
        stats[did]["paper_count"] += cnt
        if rev_status == "APPROVED":
            stats[did]["approved_count"] += cnt
        elif rev_status == "PENDING_REVIEW":
            stats[did]["pending_review_count"] += cnt

    # Honest related topics from real linked book categories & curated paper topics
    cat_rows = (
        db.query(models.BookDomain.domain_id, models.Category.name)
        .join(models.Book, models.Book.id == models.BookDomain.book_id)
        .join(models.Category, models.Category.id == models.Book.category_id)
        .filter(
            models.BookDomain.domain_id.in_(domain_ids),
            models.Book.is_active == True,
            models.BookDomain.review_status != "REJECTED",
        )
        .distinct()
        .all()
    )
    for did, cat_name in cat_rows:
        if cat_name:
            stats[did]["topics"].add(cat_name)

    topic_rows = (
        db.query(models.PaperDomain.domain_id, models.ResearchTopic.name)
        .join(
            models.paper_topics_association,
            models.paper_topics_association.c.paper_id == models.PaperDomain.paper_id,
        )
        .join(
            models.ResearchTopic,
            models.ResearchTopic.id == models.paper_topics_association.c.topic_id,
        )
        .filter(
            models.PaperDomain.domain_id.in_(domain_ids),
            models.PaperDomain.review_status != "REJECTED",
        )
        .distinct()
        .all()
    )
    for did, topic_name in topic_rows:
        if topic_name:
            stats[did]["topics"].add(topic_name)

    return stats


def _serialize_domain_summary(domain: models.KnowledgeDomain, agg: dict) -> dict:
    book_count = agg["book_count"]
    paper_count = agg["paper_count"]
    return {
        "domain_id": domain.domain_id,
        "domain_name": domain.domain_name,
        "description": domain.description,
        "created_at": domain.created_at,
        "status": domain.status,
        "book_count": book_count,
        "paper_count": paper_count,
        "total_resource_count": book_count + paper_count,
        "approved_count": agg["approved_count"],
        "pending_review_count": agg["pending_review_count"],
        "related_topics": sorted(agg["topics"]),
    }


def _find_duplicate_domain(db: Session, name: str, exclude_id: Optional[int] = None):
    q = db.query(models.KnowledgeDomain).filter(
        func.lower(models.KnowledgeDomain.domain_name) == name.strip().lower()
    )
    if exclude_id is not None:
        q = q.filter(models.KnowledgeDomain.domain_id != exclude_id)
    return q.first()


# ================= STATIC SUB-ROUTES (MUST PRECEDE /{domain_id}) =================

@router.get("/", response_model=List[schemas.KnowledgeDomainSummary])
def list_domains(
    search: Optional[str] = None,
    include_inactive: bool = False,
    sort: str = Query("name", pattern="^(name|resources)$"),
    current_user: Optional[models.User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    if include_inactive and not _is_staff(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff privileges required to view inactive or archived domains.",
        )

    query = db.query(models.KnowledgeDomain)
    if not include_inactive:
        query = query.filter(models.KnowledgeDomain.status == "ACTIVE")

    if search and search.strip():
        pat = f"%{search.strip()}%"
        query = query.filter(
            (models.KnowledgeDomain.domain_name.ilike(pat))
            | (models.KnowledgeDomain.description.ilike(pat))
        )

    domains = query.order_by(models.KnowledgeDomain.domain_name.asc()).all()
    agg_map = _compute_domain_aggregates(db, [d.domain_id for d in domains])
    summaries = [_serialize_domain_summary(d, agg_map[d.domain_id]) for d in domains]

    if sort == "resources":
        summaries.sort(key=lambda x: (-x["total_resource_count"], x["domain_name"].lower()))

    return summaries


@router.get("/admin/review-queue")
def get_review_queue(
    review_status: Optional[str] = Query("PENDING_REVIEW", pattern="^(PENDING_REVIEW|APPROVED|REJECTED|ALL)$"),
    domain_id: Optional[int] = None,
    resource_type: Optional[str] = Query(None, pattern="^(BOOK|PAPER)$"),
    limit: int = Query(100, ge=1, le=500),
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    mappings = []

    if resource_type in (None, "BOOK"):
        bq = db.query(models.BookDomain).options(
            selectinload(models.BookDomain.book),
            selectinload(models.BookDomain.domain),
        )
        if review_status and review_status != "ALL":
            bq = bq.filter(models.BookDomain.review_status == review_status)
        if domain_id is not None:
            bq = bq.filter(models.BookDomain.domain_id == domain_id)
        for lnk in bq.order_by(models.BookDomain.relevance_score.desc()).limit(limit).all():
            if not lnk.book or not lnk.domain:
                continue
            mappings.append({
                "resource_type": "BOOK",
                "resource_id": lnk.book_id,
                "title": lnk.book.title,
                "domain_id": lnk.domain_id,
                "domain_name": lnk.domain.domain_name,
                "relevance_score": lnk.relevance_score,
                "assignment_source": lnk.assignment_source,
                "review_status": lnk.review_status,
                "created_at": lnk.created_at,
            })

    if resource_type in (None, "PAPER"):
        pq = db.query(models.PaperDomain).options(
            selectinload(models.PaperDomain.paper),
            selectinload(models.PaperDomain.domain),
        )
        if review_status and review_status != "ALL":
            pq = pq.filter(models.PaperDomain.review_status == review_status)
        if domain_id is not None:
            pq = pq.filter(models.PaperDomain.domain_id == domain_id)
        remaining = max(0, limit - len(mappings)) if resource_type is None else limit
        for lnk in pq.order_by(models.PaperDomain.relevance_score.desc()).limit(remaining).all():
            if not lnk.paper or not lnk.domain:
                continue
            mappings.append({
                "resource_type": "PAPER",
                "resource_id": lnk.paper_id,
                "title": lnk.paper.title,
                "domain_id": lnk.domain_id,
                "domain_name": lnk.domain.domain_name,
                "relevance_score": lnk.relevance_score,
                "assignment_source": lnk.assignment_source,
                "review_status": lnk.review_status,
                "created_at": lnk.created_at,
            })

    # Also report genuinely unmapped resources (no non-rejected domain link)
    mapped_book_ids = {
        r[0]
        for r in db.query(models.BookDomain.book_id)
        .filter(models.BookDomain.review_status != "REJECTED")
        .distinct()
        .all()
    }
    unmapped_books = [
        {"id": b.id, "title": b.title, "year": b.year, "category": b.category.name if b.category else None}
        for b in db.query(models.Book)
        .options(selectinload(models.Book.category))
        .filter(models.Book.is_active == True)
        .order_by(models.Book.id)
        .all()
        if b.id not in mapped_book_ids
    ]

    mapped_paper_ids = {
        r[0]
        for r in db.query(models.PaperDomain.paper_id)
        .filter(models.PaperDomain.review_status != "REJECTED")
        .distinct()
        .all()
    }
    unmapped_papers = [
        {"id": p.id, "title": p.title, "year": p.year}
        for p in db.query(models.ResearchPaper).order_by(models.ResearchPaper.id).all()
        if p.id not in mapped_paper_ids
    ]

    return {
        "filter_review_status": review_status,
        "mappings": mappings,
        "unmapped_books": unmapped_books,
        "unmapped_papers": unmapped_papers,
    }


@router.get("/by-book/{book_id}")
def get_domains_for_book(book_id: int, db: Session = Depends(get_db)):
    book = db.query(models.Book).filter(models.Book.id == book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")
    links = (
        db.query(models.BookDomain)
        .options(selectinload(models.BookDomain.domain))
        .filter(
            models.BookDomain.book_id == book_id,
            models.BookDomain.review_status != "REJECTED",
        )
        .order_by(models.BookDomain.relevance_score.desc())
        .all()
    )
    return [
        {
            "domain_id": lnk.domain_id,
            "domain_name": lnk.domain.domain_name,
            "status": lnk.domain.status,
            "relevance_score": lnk.relevance_score,
            "assignment_source": lnk.assignment_source,
            "review_status": lnk.review_status,
        }
        for lnk in links
        if lnk.domain and lnk.domain.status == "ACTIVE"
    ]


@router.get("/by-paper/{paper_id}")
def get_domains_for_paper(paper_id: int, db: Session = Depends(get_db)):
    paper = db.query(models.ResearchPaper).filter(models.ResearchPaper.id == paper_id).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Research paper not found")
    links = (
        db.query(models.PaperDomain)
        .options(selectinload(models.PaperDomain.domain))
        .filter(
            models.PaperDomain.paper_id == paper_id,
            models.PaperDomain.review_status != "REJECTED",
        )
        .order_by(models.PaperDomain.relevance_score.desc())
        .all()
    )
    return [
        {
            "domain_id": lnk.domain_id,
            "domain_name": lnk.domain.domain_name,
            "status": lnk.domain.status,
            "relevance_score": lnk.relevance_score,
            "assignment_source": lnk.assignment_source,
            "review_status": lnk.review_status,
        }
        for lnk in links
        if lnk.domain and lnk.domain.status == "ACTIVE"
    ]


# ================= DOMAIN CRUD =================

@router.post("/", response_model=schemas.KnowledgeDomainSummary, status_code=status.HTTP_201_CREATED)
def create_domain(
    payload: schemas.KnowledgeDomainCreate,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    if _find_duplicate_domain(db, payload.domain_name):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A knowledge domain named '{payload.domain_name}' already exists.",
        )

    domain = models.KnowledgeDomain(
        domain_name=payload.domain_name,
        description=payload.description.strip() if payload.description else None,
        status=payload.status,
    )
    db.add(domain)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A knowledge domain named '{payload.domain_name}' already exists.",
        )
    db.refresh(domain)

    agg = {"book_count": 0, "paper_count": 0, "approved_count": 0, "pending_review_count": 0, "topics": set()}
    return _serialize_domain_summary(domain, agg)


@router.get("/{domain_id}", response_model=schemas.KnowledgeDomainDetail)
def get_domain_detail(
    domain_id: int,
    approved_only: bool = False,
    include_rejected: bool = False,
    current_user: Optional[models.User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    domain = db.query(models.KnowledgeDomain).filter(models.KnowledgeDomain.domain_id == domain_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Knowledge domain not found")

    if domain.status != "ACTIVE" and not _is_staff(current_user):
        raise HTTPException(status_code=404, detail="Knowledge domain not found")

    if include_rejected and not _is_staff(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff privileges required to inspect rejected domain mappings.",
        )

    # Fetch linked books
    bq = (
        db.query(models.BookDomain)
        .options(
            selectinload(models.BookDomain.book).selectinload(models.Book.copies),
            selectinload(models.BookDomain.book).selectinload(models.Book.authors),
            selectinload(models.BookDomain.book).selectinload(models.Book.category),
        )
        .join(models.Book, models.Book.id == models.BookDomain.book_id)
        .filter(models.BookDomain.domain_id == domain_id, models.Book.is_active == True)
    )
    if approved_only:
        bq = bq.filter(models.BookDomain.review_status == "APPROVED")
    elif not include_rejected:
        bq = bq.filter(models.BookDomain.review_status != "REJECTED")
    book_links = bq.order_by(models.BookDomain.relevance_score.desc()).all()

    # Batch borrow counts for books in this domain
    book_ids = [lnk.book_id for lnk in book_links]
    borrow_counts = {}
    if book_ids:
        for bid, cnt in (
            db.query(models.BookCopy.book_id, func.count(models.BorrowTransaction.id))
            .join(models.BorrowTransaction, models.BorrowTransaction.copy_id == models.BookCopy.id)
            .filter(models.BookCopy.book_id.in_(book_ids))
            .group_by(models.BookCopy.book_id)
            .all()
        ):
            borrow_counts[bid] = cnt

    # Fetch linked papers
    pq = (
        db.query(models.PaperDomain)
        .options(
            selectinload(models.PaperDomain.paper).selectinload(models.ResearchPaper.document_metadata),
            selectinload(models.PaperDomain.paper).selectinload(models.ResearchPaper.processing),
            selectinload(models.PaperDomain.paper).selectinload(models.ResearchPaper.topics),
        )
        .join(models.ResearchPaper, models.ResearchPaper.id == models.PaperDomain.paper_id)
        .filter(models.PaperDomain.domain_id == domain_id)
    )
    if approved_only:
        pq = pq.filter(models.PaperDomain.review_status == "APPROVED")
    elif not include_rejected:
        pq = pq.filter(models.PaperDomain.review_status != "REJECTED")
    paper_links = pq.order_by(models.PaperDomain.relevance_score.desc()).all()

    paper_ids = [lnk.paper_id for lnk in paper_links]
    interaction_counts = {}
    if paper_ids:
        for pid, cnt in (
            db.query(models.PaperInteraction.paper_id, func.count(models.PaperInteraction.id))
            .filter(models.PaperInteraction.paper_id.in_(paper_ids))
            .group_by(models.PaperInteraction.paper_id)
            .all()
        ):
            interaction_counts[pid] = cnt

    # Serialize books & papers
    book_items = []
    for lnk in book_links:
        b = lnk.book
        avail = sum(1 for cp in b.copies if cp.available)
        book_items.append({
            "id": b.id,
            "title": b.title,
            "year": b.year,
            "isbn": b.isbn,
            "publisher": b.publisher,
            "edition": b.edition,
            "description": b.description,
            "category": b.category,
            "authors": b.authors,
            "available_copies_count": avail,
            "total_copies_count": len(b.copies),
            "relevance_score": lnk.relevance_score,
            "assignment_source": lnk.assignment_source,
            "review_status": lnk.review_status,
            "borrow_count": borrow_counts.get(b.id, 0),
        })
    book_items.sort(key=lambda x: (-x["relevance_score"], x["title"].lower()))

    paper_items = []
    for lnk in paper_links:
        p = lnk.paper
        paper_items.append({
            "id": p.id,
            "title": p.title,
            "abstract": p.abstract,
            "year": p.year,
            "doi": p.doi,
            "type": p.type,
            "access_level": p.access_level,
            "document_url": p.document_url,
            "metadata_json": p.metadata_json,
            "keywords": p.keywords,
            "extracted_topics": p.extracted_topics,
            "topics": p.topics,
            "nlp_summary": p.nlp_summary,
            "processing_status": p.processing_status,
            "relevance_score": lnk.relevance_score,
            "assignment_source": lnk.assignment_source,
            "review_status": lnk.review_status,
            "interaction_count": interaction_counts.get(p.id, 0),
        })
    paper_items.sort(key=lambda x: (-x["relevance_score"], -x["year"], x["title"].lower()))

    # Real popularity rankings: include ONLY resources with genuine recorded activity (> 0)
    popular_resources = []
    for b in book_items:
        if b["borrow_count"] > 0:
            popular_resources.append({
                "resource_type": "BOOK",
                "resource_id": b["id"],
                "title": b["title"],
                "year": b["year"],
                "relevance_score": b["relevance_score"],
                "review_status": b["review_status"],
                "activity_count": b["borrow_count"],
                "activity_metric": "borrows",
                "reason": f"{b['borrow_count']} recorded borrow transaction(s)",
                "is_personalized": False,
            })
    for p in paper_items:
        if p["interaction_count"] > 0:
            popular_resources.append({
                "resource_type": "PAPER",
                "resource_id": p["id"],
                "title": p["title"],
                "year": p["year"],
                "relevance_score": p["relevance_score"],
                "review_status": p["review_status"],
                "activity_count": p["interaction_count"],
                "activity_metric": "interactions",
                "reason": f"{p['interaction_count']} recorded repository interaction(s)",
                "is_personalized": False,
            })
    popular_resources.sort(key=lambda x: (-x["activity_count"], -x["relevance_score"]))
    popular_resources = popular_resources[:6]

    # Transparent domain-scoped recommendations (personalized when user signals exist)
    interest_terms = []
    borrowed_cat_ids = set()
    borrowed_book_ids = set()
    saved_paper_ids = set()
    if current_user:
        for ui in db.query(models.UserInterest).filter(models.UserInterest.user_id == current_user.id).all():
            if ui.topic:
                interest_terms.append(ui.topic.lower().strip())
            if ui.keywords:
                interest_terms.extend(k.strip().lower() for k in ui.keywords.split(",") if k.strip())
        for tx in (
            db.query(models.BorrowTransaction)
            .options(selectinload(models.BorrowTransaction.copy).selectinload(models.BookCopy.book))
            .filter(models.BorrowTransaction.student_id == current_user.id)
            .all()
        ):
            if tx.copy and tx.copy.book:
                borrowed_book_ids.add(tx.copy.book_id)
                if tx.copy.book.category_id:
                    borrowed_cat_ids.add(tx.copy.book.category_id)
        saved_paper_ids = {
            r[0]
            for r in db.query(models.PaperInteraction.paper_id)
            .filter(
                models.PaperInteraction.user_id == current_user.id,
                models.PaperInteraction.interaction_type == "SAVE",
            )
            .all()
        }

    recommended_candidates = []
    for b in book_items:
        if b["id"] in borrowed_book_ids:
            continue
        score = b["relevance_score"]
        reasons = []
        personalized = False
        hay = f"{b['title']} {b['description'] or ''} {b['category'].name if b['category'] else ''}".lower()
        if b["category"] and b["category"].id in borrowed_cat_ids:
            score += 0.25
            reasons.append(f"Matches your borrowing history in {b['category'].name}")
            personalized = True
        matched_term = next((t for t in interest_terms if t and t in hay), None)
        if matched_term:
            score += 0.20
            reasons.append(f"Matches your interest in '{matched_term}'")
            personalized = True
        if not reasons:
            reasons.append(f"Domain relevance score {int(round(b['relevance_score'] * 100))}% ({b['assignment_source'].lower()} mapping)")
        recommended_candidates.append({
            "rank": score,
            "item": {
                "resource_type": "BOOK",
                "resource_id": b["id"],
                "title": b["title"],
                "year": b["year"],
                "relevance_score": b["relevance_score"],
                "review_status": b["review_status"],
                "reason": reasons[0],
                "is_personalized": personalized,
            },
        })

    for p in paper_items:
        if p["id"] in saved_paper_ids:
            continue
        score = p["relevance_score"]
        reasons = []
        personalized = False
        hay = f"{p['title']} {p['abstract'] or ''}".lower()
        matched_term = next((t for t in interest_terms if t and t in hay), None)
        if matched_term:
            score += 0.25
            reasons.append(f"Matches your interest in '{matched_term}'")
            personalized = True
        if not reasons:
            reasons.append(f"Domain relevance score {int(round(p['relevance_score'] * 100))}% ({p['assignment_source'].lower()} mapping)")
        recommended_candidates.append({
            "rank": score,
            "item": {
                "resource_type": "PAPER",
                "resource_id": p["id"],
                "title": p["title"],
                "year": p["year"],
                "relevance_score": p["relevance_score"],
                "review_status": p["review_status"],
                "reason": reasons[0],
                "is_personalized": personalized,
            },
        })

    recommended_candidates.sort(key=lambda x: (-int(x["item"]["is_personalized"]), -x["rank"], x["item"]["title"].lower()))
    recommended_resources = [x["item"] for x in recommended_candidates[:6]]

    # Related domains via genuinely shared books or papers
    shared_counts = defaultdict(int)
    if book_ids:
        for other_did, cnt in (
            db.query(models.BookDomain.domain_id, func.count(models.BookDomain.book_id))
            .join(models.KnowledgeDomain, models.KnowledgeDomain.domain_id == models.BookDomain.domain_id)
            .filter(
                models.BookDomain.book_id.in_(book_ids),
                models.BookDomain.domain_id != domain_id,
                models.BookDomain.review_status != "REJECTED",
                models.KnowledgeDomain.status == "ACTIVE",
            )
            .group_by(models.BookDomain.domain_id)
            .all()
        ):
            shared_counts[other_did] += cnt
    if paper_ids:
        for other_did, cnt in (
            db.query(models.PaperDomain.domain_id, func.count(models.PaperDomain.paper_id))
            .join(models.KnowledgeDomain, models.KnowledgeDomain.domain_id == models.PaperDomain.domain_id)
            .filter(
                models.PaperDomain.paper_id.in_(paper_ids),
                models.PaperDomain.domain_id != domain_id,
                models.PaperDomain.review_status != "REJECTED",
                models.KnowledgeDomain.status == "ACTIVE",
            )
            .group_by(models.PaperDomain.domain_id)
            .all()
        ):
            shared_counts[other_did] += cnt

    related_domains = []
    if shared_counts:
        other_doms = (
            db.query(models.KnowledgeDomain)
            .filter(models.KnowledgeDomain.domain_id.in_(list(shared_counts.keys())))
            .all()
        )
        related_domains = sorted(
            [
                {
                    "domain_id": od.domain_id,
                    "domain_name": od.domain_name,
                    "shared_resource_count": shared_counts[od.domain_id],
                }
                for od in other_doms
            ],
            key=lambda x: (-x["shared_resource_count"], x["domain_name"].lower()),
        )[:6]

    agg = _compute_domain_aggregates(db, [domain_id])[domain_id]
    summary = _serialize_domain_summary(domain, agg)
    summary.update({
        "books": book_items,
        "papers": paper_items,
        "popular_resources": popular_resources,
        "recommended_resources": recommended_resources,
        "related_domains": related_domains,
    })
    return summary


@router.put("/{domain_id}", response_model=schemas.KnowledgeDomainSummary)
def update_domain(
    domain_id: int,
    payload: schemas.KnowledgeDomainUpdate,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    domain = db.query(models.KnowledgeDomain).filter(models.KnowledgeDomain.domain_id == domain_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Knowledge domain not found")

    if payload.domain_name is not None:
        if _find_duplicate_domain(db, payload.domain_name, exclude_id=domain_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A knowledge domain named '{payload.domain_name}' already exists.",
            )
        domain.domain_name = payload.domain_name
    if payload.description is not None:
        domain.description = payload.description.strip() or None
    if payload.status is not None:
        domain.status = payload.status

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Domain update violates unique name constraint.",
        )
    db.refresh(domain)
    agg = _compute_domain_aggregates(db, [domain_id])[domain_id]
    return _serialize_domain_summary(domain, agg)


@router.delete("/{domain_id}")
def archive_domain(
    domain_id: int,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    """Soft-archive a domain so existing resource associations remain auditable."""
    domain = db.query(models.KnowledgeDomain).filter(models.KnowledgeDomain.domain_id == domain_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Knowledge domain not found")

    domain.status = "ARCHIVED"
    db.commit()
    return {
        "message": f"Knowledge domain '{domain.domain_name}' has been archived.",
        "domain_id": domain.domain_id,
        "status": domain.status,
    }


# ================= ADMIN MAPPING & REVIEW ENDPOINTS =================

@router.post("/{domain_id}/books", status_code=status.HTTP_201_CREATED)
def assign_book_to_domain(
    domain_id: int,
    payload: schemas.BookDomainAssign,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    domain = db.query(models.KnowledgeDomain).filter(models.KnowledgeDomain.domain_id == domain_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Knowledge domain not found")
    book = db.query(models.Book).filter(models.Book.id == payload.book_id).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book not found")

    existing = (
        db.query(models.BookDomain)
        .filter_by(book_id=payload.book_id, domain_id=domain_id)
        .first()
    )
    if existing:
        existing.relevance_score = payload.relevance_score
        existing.review_status = payload.review_status
        existing.assignment_source = "ADMIN"
        lnk = existing
    else:
        lnk = models.BookDomain(
            book_id=payload.book_id,
            domain_id=domain_id,
            relevance_score=payload.relevance_score,
            assignment_source="ADMIN",
            review_status=payload.review_status,
        )
        db.add(lnk)
    db.commit()
    db.refresh(lnk)

    return {
        "message": "Book-domain mapping saved.",
        "book_id": lnk.book_id,
        "domain_id": lnk.domain_id,
        "relevance_score": lnk.relevance_score,
        "assignment_source": lnk.assignment_source,
        "review_status": lnk.review_status,
    }


@router.put("/{domain_id}/books/{book_id}")
def update_book_domain_mapping(
    domain_id: int,
    book_id: int,
    payload: schemas.DomainMappingReviewUpdate,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    lnk = db.query(models.BookDomain).filter_by(book_id=book_id, domain_id=domain_id).first()
    if not lnk:
        raise HTTPException(status_code=404, detail="Book-domain mapping not found")

    if payload.relevance_score is not None:
        lnk.relevance_score = payload.relevance_score
    if payload.review_status is not None:
        lnk.review_status = payload.review_status
    lnk.assignment_source = "ADMIN"
    db.commit()
    db.refresh(lnk)
    return {
        "message": "Book-domain mapping updated.",
        "book_id": lnk.book_id,
        "domain_id": lnk.domain_id,
        "relevance_score": lnk.relevance_score,
        "assignment_source": lnk.assignment_source,
        "review_status": lnk.review_status,
    }


@router.delete("/{domain_id}/books/{book_id}")
def remove_book_from_domain(
    domain_id: int,
    book_id: int,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    lnk = db.query(models.BookDomain).filter_by(book_id=book_id, domain_id=domain_id).first()
    if not lnk:
        raise HTTPException(status_code=404, detail="Book-domain mapping not found")
    db.delete(lnk)
    db.commit()
    return {"message": "Book-domain mapping removed.", "book_id": book_id, "domain_id": domain_id}


@router.post("/{domain_id}/papers", status_code=status.HTTP_201_CREATED)
def assign_paper_to_domain(
    domain_id: int,
    payload: schemas.PaperDomainAssign,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    domain = db.query(models.KnowledgeDomain).filter(models.KnowledgeDomain.domain_id == domain_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Knowledge domain not found")
    paper = db.query(models.ResearchPaper).filter(models.ResearchPaper.id == payload.paper_id).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Research paper not found")

    existing = (
        db.query(models.PaperDomain)
        .filter_by(paper_id=payload.paper_id, domain_id=domain_id)
        .first()
    )
    if existing:
        existing.relevance_score = payload.relevance_score
        existing.review_status = payload.review_status
        existing.assignment_source = "ADMIN"
        lnk = existing
    else:
        lnk = models.PaperDomain(
            paper_id=payload.paper_id,
            domain_id=domain_id,
            relevance_score=payload.relevance_score,
            assignment_source="ADMIN",
            review_status=payload.review_status,
        )
        db.add(lnk)
    db.commit()
    db.refresh(lnk)

    return {
        "message": "Paper-domain mapping saved.",
        "paper_id": lnk.paper_id,
        "domain_id": lnk.domain_id,
        "relevance_score": lnk.relevance_score,
        "assignment_source": lnk.assignment_source,
        "review_status": lnk.review_status,
    }


@router.put("/{domain_id}/papers/{paper_id}")
def update_paper_domain_mapping(
    domain_id: int,
    paper_id: int,
    payload: schemas.DomainMappingReviewUpdate,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    lnk = db.query(models.PaperDomain).filter_by(paper_id=paper_id, domain_id=domain_id).first()
    if not lnk:
        raise HTTPException(status_code=404, detail="Paper-domain mapping not found")

    if payload.relevance_score is not None:
        lnk.relevance_score = payload.relevance_score
    if payload.review_status is not None:
        lnk.review_status = payload.review_status
    lnk.assignment_source = "ADMIN"
    db.commit()
    db.refresh(lnk)
    return {
        "message": "Paper-domain mapping updated.",
        "paper_id": lnk.paper_id,
        "domain_id": lnk.domain_id,
        "relevance_score": lnk.relevance_score,
        "assignment_source": lnk.assignment_source,
        "review_status": lnk.review_status,
    }


@router.delete("/{domain_id}/papers/{paper_id}")
def remove_paper_from_domain(
    domain_id: int,
    paper_id: int,
    current_user: models.User = Depends(require_role(["librarian", "admin"])),
    db: Session = Depends(get_db),
):
    lnk = db.query(models.PaperDomain).filter_by(paper_id=paper_id, domain_id=domain_id).first()
    if not lnk:
        raise HTTPException(status_code=404, detail="Paper-domain mapping not found")
    db.delete(lnk)
    db.commit()
    return {"message": "Paper-domain mapping removed.", "paper_id": paper_id, "domain_id": domain_id}
