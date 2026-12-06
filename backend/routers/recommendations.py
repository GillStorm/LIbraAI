from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime
from database import get_db
from routers.auth import get_current_user
from routers.papers import get_embedder, get_embedder_if_ready, is_embedder_warming, tfidf_rank_papers
import models
import schemas
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity
from typing import List

router = APIRouter(prefix="/recommendations", tags=["recommendations"])

# ================= USER INTERESTS =================
@router.get("/interests", response_model=list[schemas.UserInterest])
def get_user_interests(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    return db.query(models.UserInterest).filter(models.UserInterest.user_id == current_user.id).all()

@router.post("/interests", response_model=schemas.UserInterest)
def add_user_interest(
    interest_in: schemas.UserInterestCreate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    interest = models.UserInterest(
        user_id=current_user.id,
        topic=interest_in.topic.strip(),
        keywords=interest_in.keywords.strip() if interest_in.keywords else None
    )
    db.add(interest)
    db.commit()
    db.refresh(interest)
    return interest

@router.delete("/interests/{interest_id}")
def delete_user_interest(
    interest_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    interest = db.query(models.UserInterest).filter(
        models.UserInterest.id == interest_id,
        models.UserInterest.user_id == current_user.id
    ).first()
    if not interest:
        raise HTTPException(status_code=404, detail="Interest not found")

    db.delete(interest)
    db.commit()
    return {"message": "Interest removed"}


# ================= RECOMMENDATIONS GENERATION =================
@router.get("/", response_model=list[schemas.RecommendationItem])
def get_recommendations(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    recommendations = []

    # 1. Fetch user's interests, borrow transactions, and interactions
    interests = db.query(models.UserInterest).filter(models.UserInterest.user_id == current_user.id).all()
    user_loans = db.query(models.BorrowTransaction).filter(models.BorrowTransaction.student_id == current_user.id).all()
    saved_interactions = db.query(models.PaperInteraction).filter(
        models.PaperInteraction.user_id == current_user.id,
        models.PaperInteraction.interaction_type.in_(["SAVE", "VIEW"])
    ).all()

    # --- A. BOOK RECOMMENDATIONS ---
    borrowed_book_ids = {tx.copy.book_id for tx in user_loans if tx.copy and tx.copy.book_id}
    borrowed_categories = {tx.copy.book.category_id for tx in user_loans if tx.copy and tx.copy.book and tx.copy.book.category_id}

    if borrowed_categories:
        # Suggest books from the same categories that haven't been borrowed yet
        candidate_books = db.query(models.Book).filter(
            models.Book.category_id.in_(borrowed_categories),
            ~models.Book.id.in_(borrowed_book_ids)
        ).limit(3).all()

        for b in candidate_books:
            cat_name = b.category.name if b.category else "related subjects"
            recommendations.append({
                "target_type": "BOOK",
                "item_id": b.id,
                "title": b.title,
                "description": f"Published {b.year} · Category: {cat_name}",
                "score": 0.88,
                "reason": f"Recommended because you borrowed books in '{cat_name}'.",
                "extra": {"isbn": b.isbn, "year": b.year}
            })
    elif interests:
        # Match user interests with books
        first_topic = interests[0].topic.lower()
        matched_books = db.query(models.Book).filter(
            models.Book.title.ilike(f"%{first_topic}%")
        ).limit(3).all()
        for b in matched_books:
            recommendations.append({
                "target_type": "BOOK",
                "item_id": b.id,
                "title": b.title,
                "description": f"Published {b.year}",
                "score": 0.85,
                "reason": f"Matches your declared interest in '{interests[0].topic}'.",
                "extra": {"isbn": b.isbn, "year": b.year}
            })

    # Fallback popular books if still empty
    if not any(r["target_type"] == "BOOK" for r in recommendations):
        popular_books = db.query(models.Book).filter(~models.Book.id.in_(borrowed_book_ids)).limit(2).all()
        for b in popular_books:
            recommendations.append({
                "target_type": "BOOK",
                "item_id": b.id,
                "title": b.title,
                "description": f"Published {b.year} · Recommended standard academic text",
                "score": 0.75,
                "reason": "Popular foundational reference in the academic catalog.",
                "extra": {"isbn": b.isbn, "year": b.year}
            })

    # --- B. RESEARCH PAPER RECOMMENDATIONS ---
    # Construct target query vector from either user interests or recently saved papers
    target_vec = None
    query_text_for_fallback = "Deep Learning, Neural Networks and Artificial Intelligence"
    reason_text = "Based on trending deep learning and AI publications."

    if interests:
        interest_text = " ".join([f"{i.topic} {i.keywords or ''}" for i in interests])
        query_text_for_fallback = interest_text
        reason_text = f"Recommended based on your interest in '{interests[0].topic}'."
        model = get_embedder_if_ready()
        if model is None and not is_embedder_warming():
            model = get_embedder()
        if model is not None:
            target_vec = model.encode(interest_text).reshape(1, -1)
    elif saved_interactions:
        saved_paper = saved_interactions[0].paper
        if saved_paper and saved_paper.embedding and len(saved_paper.embedding) == 384:
            target_vec = np.array(saved_paper.embedding).reshape(1, -1)
            reason_text = f"Related to your saved paper '{saved_paper.title[:35]}...'."

    if target_vec is None and not interests:
        model = get_embedder_if_ready()
        if model is None and not is_embedder_warming():
            model = get_embedder()
        if model is not None:
            target_vec = model.encode(query_text_for_fallback).reshape(1, -1)

    all_papers = db.query(models.ResearchPaper).all()

    if target_vec is not None:
        valid_papers = [p for p in all_papers if p.embedding and len(p.embedding) == 384]
        if valid_papers:
            matrix = np.array([p.embedding for p in valid_papers])
            sims = cosine_similarity(target_vec, matrix)[0]
            top_indices = np.argsort(sims)[::-1][:4]

            for idx in top_indices:
                p = valid_papers[idx]
                recommendations.append({
                    "target_type": "PAPER",
                    "item_id": p.id,
                    "title": p.title,
                    "description": p.abstract[:180] + "...",
                    "score": round(float(sims[idx]), 3),
                    "reason": reason_text,
                    "extra": {"year": p.year, "doi": p.doi, "access_level": p.access_level}
                })
    else:
        # Fast TF-IDF fallback while 384D embedder warms up in background
        ranked = tfidf_rank_papers(query_text_for_fallback, all_papers, limit=4)
        for p, sim_score in ranked:
            recommendations.append({
                "target_type": "PAPER",
                "item_id": p.id,
                "title": p.title,
                "description": p.abstract[:180] + "...",
                "score": round(sim_score, 3),
                "reason": reason_text,
                "extra": {"year": p.year, "doi": p.doi, "access_level": p.access_level}
            })

    return recommendations
