from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload
from datetime import datetime
from database import get_db
from routers.auth import get_current_user
from routers.papers import get_embedder, get_embedder_if_ready, is_embedder_warming, tfidf_rank_papers
import models
import schemas
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity
from typing import List, Optional

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


def _get_book_primary_domains(db: Session, book_ids: List[int]) -> dict:
    out = {}
    if not book_ids:
        return out
    rows = (
        db.query(models.BookDomain.book_id, models.KnowledgeDomain.domain_id, models.KnowledgeDomain.domain_name)
        .join(models.KnowledgeDomain, models.KnowledgeDomain.domain_id == models.BookDomain.domain_id)
        .filter(
            models.BookDomain.book_id.in_(book_ids),
            models.BookDomain.review_status != "REJECTED",
            models.KnowledgeDomain.status == "ACTIVE",
        )
        .order_by(models.BookDomain.relevance_score.desc())
        .all()
    )
    for bid, did, dname in rows:
        if bid not in out:
            out[bid] = (did, dname)
    return out


def _get_paper_primary_domains(db: Session, paper_ids: List[int]) -> dict:
    out = {}
    if not paper_ids:
        return out
    rows = (
        db.query(models.PaperDomain.paper_id, models.KnowledgeDomain.domain_id, models.KnowledgeDomain.domain_name)
        .join(models.KnowledgeDomain, models.KnowledgeDomain.domain_id == models.PaperDomain.domain_id)
        .filter(
            models.PaperDomain.paper_id.in_(paper_ids),
            models.PaperDomain.review_status != "REJECTED",
            models.KnowledgeDomain.status == "ACTIVE",
        )
        .order_by(models.PaperDomain.relevance_score.desc())
        .all()
    )
    for pid, did, dname in rows:
        if pid not in out:
            out[pid] = (did, dname)
    return out


# ================= USER INTERESTS =================
@router.get("/interests", response_model=list[schemas.UserInterest])
def get_user_interests(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(models.UserInterest).filter(models.UserInterest.user_id == current_user.id).all()


@router.post("/interests", response_model=schemas.UserInterest)
def add_user_interest(
    interest_in: schemas.UserInterestCreate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interest = models.UserInterest(
        user_id=current_user.id,
        topic=interest_in.topic.strip(),
        keywords=interest_in.keywords.strip() if interest_in.keywords else None,
    )
    db.add(interest)
    db.commit()
    db.refresh(interest)
    return interest


@router.delete("/interests/{interest_id}")
def delete_user_interest(
    interest_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interest = db.query(models.UserInterest).filter(
        models.UserInterest.id == interest_id,
        models.UserInterest.user_id == current_user.id,
    ).first()
    if not interest:
        raise HTTPException(status_code=404, detail="Interest not found")

    db.delete(interest)
    db.commit()
    return {"message": "Interest removed"}


# ================= USER DOMAIN PREFERENCES (MILESTONE 8) =================
class DomainPreferenceRequest(BaseModel):
    domain_id: int


@router.get("/domain-preferences")
def get_domain_preferences(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prefs = (
        db.query(models.UserDomainPreference)
        .options(selectinload(models.UserDomainPreference.domain))
        .filter(models.UserDomainPreference.user_id == current_user.id)
        .order_by(models.UserDomainPreference.created_at.desc())
        .all()
    )
    return [
        {
            "domain_id": p.domain_id,
            "domain_name": p.domain.domain_name,
            "description": p.domain.description,
            "created_at": p.created_at,
        }
        for p in prefs
        if p.domain and p.domain.status == "ACTIVE"
    ]


@router.post("/domain-preferences", status_code=status.HTTP_201_CREATED)
def add_domain_preference(
    payload: DomainPreferenceRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    dom = db.query(models.KnowledgeDomain).filter_by(domain_id=payload.domain_id, status="ACTIVE").first()
    if not dom:
        raise HTTPException(status_code=404, detail="Knowledge domain not found")

    existing = db.query(models.UserDomainPreference).filter_by(
        user_id=current_user.id, domain_id=payload.domain_id
    ).first()
    if existing:
        return {"message": "Domain preference already saved.", "domain_id": dom.domain_id, "domain_name": dom.domain_name}

    db.add(models.UserDomainPreference(user_id=current_user.id, domain_id=payload.domain_id))
    db.commit()
    return {"message": f"Added '{dom.domain_name}' to your preferred domains.", "domain_id": dom.domain_id, "domain_name": dom.domain_name}


@router.delete("/domain-preferences/{domain_id}")
def delete_domain_preference(
    domain_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing = db.query(models.UserDomainPreference).filter_by(
        user_id=current_user.id, domain_id=domain_id
    ).first()
    if not existing:
        raise HTTPException(status_code=404, detail="Domain preference not found")
    db.delete(existing)
    db.commit()
    return {"message": "Domain preference removed.", "domain_id": domain_id}


# ================= RECOMMENDATIONS GENERATION (BACKWARD-COMPATIBLE + ENRICHED) =================
def _build_recommendations(
    current_user: models.User,
    db: Session,
    domain_filter_id: Optional[int] = None,
    max_books: int = 3,
    max_papers: int = 4,
) -> list:
    recommendations = []

    # 1. Gather strictly real user signals (ordered by recency)
    interests = (
        db.query(models.UserInterest)
        .filter(models.UserInterest.user_id == current_user.id)
        .order_by(models.UserInterest.created_at.desc())
        .all()
    )
    user_loans = (
        db.query(models.BorrowTransaction)
        .options(selectinload(models.BorrowTransaction.copy).selectinload(models.BookCopy.book).selectinload(models.Book.category))
        .filter(models.BorrowTransaction.student_id == current_user.id)
        .order_by(models.BorrowTransaction.borrow_date.desc())
        .all()
    )
    paper_interactions = (
        db.query(models.PaperInteraction)
        .options(selectinload(models.PaperInteraction.paper))
        .filter(
            models.PaperInteraction.user_id == current_user.id,
            models.PaperInteraction.interaction_type.in_(["SAVE", "VIEW", "DOWNLOAD"]),
        )
        .order_by(models.PaperInteraction.timestamp.desc())
        .all()
    )
    search_logs = (
        db.query(models.SearchHistory)
        .filter(models.SearchHistory.user_id == current_user.id)
        .order_by(models.SearchHistory.created_at.desc())
        .limit(5)
        .all()
    )
    explicit_dom_prefs = (
        db.query(models.UserDomainPreference)
        .options(selectinload(models.UserDomainPreference.domain))
        .filter(models.UserDomainPreference.user_id == current_user.id)
        .all()
    )
    preferred_domain_ids = {p.domain_id for p in explicit_dom_prefs if p.domain and p.domain.status == "ACTIVE"}
    preferred_domain_names = {p.domain_id: p.domain.domain_name for p in explicit_dom_prefs if p.domain and p.domain.status == "ACTIVE"}
    if domain_filter_id is not None:
        target_dom_ids = {domain_filter_id}
    else:
        target_dom_ids = set(preferred_domain_ids)

    borrowed_book_ids = {tx.copy.book_id for tx in user_loans if tx.copy and tx.copy.book_id}
    borrowed_categories = {tx.copy.book.category_id for tx in user_loans if tx.copy and tx.copy.book and tx.copy.book.category_id}
    saved_paper_ids = {pi.paper_id for pi in paper_interactions if pi.interaction_type == "SAVE"}

    # --- A. BOOK RECOMMENDATIONS ---
    book_candidates_query = db.query(models.Book).options(selectinload(models.Book.category)).filter(models.Book.is_active == True)
    if domain_filter_id is not None:
        book_candidates_query = book_candidates_query.join(
            models.BookDomain, models.BookDomain.book_id == models.Book.id
        ).filter(
            models.BookDomain.domain_id == domain_filter_id,
            models.BookDomain.review_status != "REJECTED",
        )
    candidate_books = book_candidates_query.all()
    book_dom_map = _get_book_primary_domains(db, [b.id for b in candidate_books])

    chosen_book_ids = set()
    book_recs = []

    # Signal 1: Preferred domain match
    if target_dom_ids:
        for b in candidate_books:
            if b.id in borrowed_book_ids or b.id in chosen_book_ids:
                continue
            dom_info = book_dom_map.get(b.id)
            if dom_info and dom_info[0] in target_dom_ids:
                dname = dom_info[1]
                book_recs.append((b, 0.90, f"Matches your preferred domain '{dname}'."))
                chosen_book_ids.add(b.id)
                if len(book_recs) >= max_books:
                    break

    # Signal 2: Borrowed categories
    if len(book_recs) < max_books and borrowed_categories:
        for b in candidate_books:
            if b.id in borrowed_book_ids or b.id in chosen_book_ids:
                continue
            if b.category_id in borrowed_categories:
                cat_name = b.category.name if b.category else "related subjects"
                book_recs.append((b, 0.88, f"Recommended because you borrowed books in '{cat_name}'."))
                chosen_book_ids.add(b.id)
                if len(book_recs) >= max_books:
                    break

    # Signal 3: Declared interests & recent search history keyword match
    if len(book_recs) < max_books and (interests or search_logs):
        terms = [i.topic for i in interests if i.topic] + [s.query for s in search_logs if s.query]
        for b in candidate_books:
            if b.id in borrowed_book_ids or b.id in chosen_book_ids:
                continue
            title_low = (b.title or "").lower()
            matched = next((t for t in terms if t.lower() in title_low), None)
            if matched:
                src = "search history" if matched in [s.query for s in search_logs] else "declared interest"
                book_recs.append((b, 0.85, f"Matches your {src} '{matched}'."))
                chosen_book_ids.add(b.id)
                if len(book_recs) >= max_books:
                    break

    # Fallback: unborrowed catalog titles (honest label)
    if not book_recs:
        for b in candidate_books:
            if b.id in borrowed_book_ids:
                continue
            book_recs.append((b, 0.75, "Standard academic reference in the library catalog."))
            if len(book_recs) >= min(2, max_books):
                break

    for b, score, reason in book_recs:
        dom_info = book_dom_map.get(b.id)
        cat_name = b.category.name if b.category else "General"
        recommendations.append({
            "target_type": "BOOK",
            "item_id": b.id,
            "title": b.title,
            "description": f"Published {b.year} · Category: {cat_name}",
            "score": score,
            "reason": reason,
            "domain_id": dom_info[0] if dom_info else None,
            "domain": dom_info[1] if dom_info else None,
            "extra": {"isbn": b.isbn, "year": b.year, "category": cat_name},
        })

    # --- B. RESEARCH PAPER RECOMMENDATIONS ---
    paper_query = db.query(models.ResearchPaper)
    if domain_filter_id is not None:
        paper_query = paper_query.join(
            models.PaperDomain, models.PaperDomain.paper_id == models.ResearchPaper.id
        ).filter(
            models.PaperDomain.domain_id == domain_filter_id,
            models.PaperDomain.review_status != "REJECTED",
        )
    all_papers = paper_query.all()
    paper_dom_map = _get_paper_primary_domains(db, [p.id for p in all_papers])

    # Build query vector from real signals (priority: interests > recent search > preferred domain > recent saved/viewed paper > default)
    target_vec = None
    query_text_for_fallback = "Deep Learning, Neural Networks and Artificial Intelligence"
    reason_text = "Based on core deep learning and AI publications in the repository."

    signal_parts = []
    if interests:
        signal_parts.extend(f"{i.topic} {i.keywords or ''}" for i in interests[:3])
        reason_text = f"Recommended based on your declared interest in '{interests[0].topic}'."
    elif search_logs:
        signal_parts.append(search_logs[0].query)
        reason_text = f"Related to your recent search '{search_logs[0].query[:45]}'."
    elif explicit_dom_prefs:
        pref_names = [p.domain.domain_name for p in explicit_dom_prefs if p.domain]
        if pref_names:
            signal_parts.extend(pref_names)
            reason_text = f"Matches your preferred domain '{pref_names[0]}'."

    if signal_parts:
        query_text_for_fallback = " ".join(signal_parts)
        model = get_embedder_if_ready()
        if model is None and not is_embedder_warming():
            try:
                model = get_embedder()
            except Exception:
                model = None
        if model is not None:
            target_vec = model.encode(query_text_for_fallback).reshape(1, -1)
    elif paper_interactions:
        latest = next((pi.paper for pi in paper_interactions if pi.paper and pi.paper.embedding and len(pi.paper.embedding) == 384), None)
        if latest:
            target_vec = np.array(latest.embedding).reshape(1, -1)
            action = "saved" if latest.id in saved_paper_ids else "recently viewed"
            reason_text = f"Related to your {action} paper '{latest.title[:40]}'."

    if target_vec is None and not signal_parts:
        model = get_embedder_if_ready()
        if model is None and not is_embedder_warming():
            try:
                model = get_embedder()
            except Exception:
                model = None
        if model is not None:
            target_vec = model.encode(query_text_for_fallback).reshape(1, -1)

    if target_vec is not None:
        valid_papers = [
            p for p in all_papers
            if p.embedding and len(p.embedding) == 384 and p.id not in saved_paper_ids
        ]
        if not valid_papers:
            valid_papers = [p for p in all_papers if p.embedding and len(p.embedding) == 384]
        if valid_papers:
            matrix = np.array([p.embedding for p in valid_papers])
            sims = cosine_similarity(target_vec, matrix)[0]
            # Small transparent domain-preference boost when user explicitly follows domains
            ranked_pairs = []
            for idx, p in enumerate(valid_papers):
                base_sim = float(sims[idx])
                dom_info = paper_dom_map.get(p.id)
                boost = 0.08 if (dom_info and dom_info[0] in preferred_domain_ids and domain_filter_id is None) else 0.0
                item_reason = (
                    f"In your preferred domain '{dom_info[1]}' · {reason_text}"
                    if boost > 0
                    else reason_text
                )
                ranked_pairs.append((base_sim + boost, base_sim, p, item_reason, dom_info))
            ranked_pairs.sort(key=lambda x: -x[0])
            for _, raw_sim, p, item_reason, dom_info in ranked_pairs[:max_papers]:
                recommendations.append({
                    "target_type": "PAPER",
                    "item_id": p.id,
                    "title": p.title,
                    "description": (p.abstract or "")[:180] + ("..." if len(p.abstract or "") > 180 else ""),
                    "score": round(raw_sim, 3),
                    "reason": item_reason,
                    "domain_id": dom_info[0] if dom_info else None,
                    "domain": dom_info[1] if dom_info else None,
                    "extra": {"year": p.year, "doi": p.doi, "access_level": p.access_level},
                })
    else:
        candidates = [p for p in all_papers if p.id not in saved_paper_ids] or all_papers
        ranked = tfidf_rank_papers(query_text_for_fallback, candidates, limit=max_papers)
        for p, sim_score in ranked:
            dom_info = paper_dom_map.get(p.id)
            recommendations.append({
                "target_type": "PAPER",
                "item_id": p.id,
                "title": p.title,
                "description": (p.abstract or "")[:180] + ("..." if len(p.abstract or "") > 180 else ""),
                "score": round(sim_score, 3),
                "reason": reason_text,
                "domain_id": dom_info[0] if dom_info else None,
                "domain": dom_info[1] if dom_info else None,
                "extra": {"year": p.year, "doi": p.doi, "access_level": p.access_level},
            })

    return recommendations


@router.get("/", response_model=list[schemas.RecommendationItem])
def get_recommendations(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _build_recommendations(current_user=current_user, db=db)


@router.get("/unified")
def get_unified_recommendations(
    domain_id: Optional[int] = None,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Domain-aware recommendations with transparent signal summary."""
    items = _build_recommendations(current_user=current_user, db=db, domain_filter_id=domain_id, max_books=4, max_papers=6)
    return {
        "domain_filter_id": domain_id,
        "methodology": "Content-based & rule-based signals only (no collaborative filtering or synthetic activity).",
        "signals_used": {
            "declared_interests": db.query(models.UserInterest).filter_by(user_id=current_user.id).count(),
            "borrow_history_count": db.query(models.BorrowTransaction).filter_by(student_id=current_user.id).count(),
            "saved_or_viewed_papers": db.query(models.PaperInteraction).filter_by(user_id=current_user.id).count(),
            "search_history_count": db.query(models.SearchHistory).filter_by(user_id=current_user.id).count(),
            "preferred_domains": db.query(models.UserDomainPreference).filter_by(user_id=current_user.id).count(),
        },
        "recommendations": items,
    }
