from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload
from datetime import datetime
from typing import List, Optional
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity

from database import get_db
from routers.auth import get_current_user, get_optional_current_user
import models

router = APIRouter(prefix="/pathways", tags=["pathways"])


def _generate_rule_based_pathway(db: Session, domain: models.KnowledgeDomain) -> Optional[models.LearningPathway]:
    """
    Transparent, deterministic rule-based learning pathway builder.
    Does NOT claim verified difficulty (difficulty_verified is always False).
    Returns None if the domain has zero mapped books and papers.
    """
    existing = (
        db.query(models.LearningPathway)
        .filter_by(domain_id=domain.domain_id, is_system=True, generation_mode="RULE_BASED")
        .first()
    )
    if existing:
        return existing

    book_links = (
        db.query(models.BookDomain)
        .options(selectinload(models.BookDomain.book))
        .join(models.Book, models.Book.id == models.BookDomain.book_id)
        .filter(
            models.BookDomain.domain_id == domain.domain_id,
            models.BookDomain.review_status != "REJECTED",
            models.Book.is_active == True,
        )
        .order_by(models.BookDomain.relevance_score.desc(), models.Book.year.asc())
        .all()
    )
    paper_links = (
        db.query(models.PaperDomain)
        .options(selectinload(models.PaperDomain.paper))
        .join(models.ResearchPaper, models.ResearchPaper.id == models.PaperDomain.paper_id)
        .filter(
            models.PaperDomain.domain_id == domain.domain_id,
            models.PaperDomain.review_status != "REJECTED",
        )
        .order_by(models.PaperDomain.relevance_score.desc(), models.ResearchPaper.year.asc())
        .all()
    )

    if not book_links and not paper_links:
        return None

    steps_spec = []

    # 1. Foundation: introductory/highest-relevance books (up to 2)
    for idx, bl in enumerate(book_links[:2]):
        label = "Foundation" if idx == 0 else "Core Concepts"
        steps_spec.append({
            "stage_label": label,
            "resource_type": "BOOK",
            "book_id": bl.book_id,
            "paper_id": None,
            "rationale": f"Reference book mapped to {domain.domain_name} (relevance {int(round(bl.relevance_score * 100))}%, {bl.assignment_source.lower()} signal). Difficulty not formally verified.",
        })

    # 2. Surveys / overviews / earlier foundational papers
    survey_candidates = []
    regular_papers = []
    for pl in paper_links:
        t_low = (pl.paper.title or "").lower()
        if any(k in t_low for k in ("survey", "overview", "lecture notes", "review", "guide", "introduction")):
            survey_candidates.append(pl)
        else:
            regular_papers.append(pl)

    used_paper_ids = set()

    if survey_candidates:
        sc = survey_candidates[0]
        used_paper_ids.add(sc.paper_id)
        steps_spec.append({
            "stage_label": "Core Concepts" if book_links else "Foundation",
            "resource_type": "PAPER",
            "book_id": None,
            "paper_id": sc.paper_id,
            "rationale": f"Survey/overview publication in {domain.domain_name} ({sc.paper.year}, relevance {int(round(sc.relevance_score * 100))}%). Difficulty not formally verified.",
        })

    # 3. Foundational / earliest high-relevance papers
    early_papers = sorted(
        [pl for pl in regular_papers if pl.paper_id not in used_paper_ids],
        key=lambda x: (x.paper.year, -x.relevance_score),
    )
    if early_papers:
        ep = early_papers[0]
        used_paper_ids.add(ep.paper_id)
        steps_spec.append({
            "stage_label": "Research Exploration",
            "resource_type": "PAPER",
            "book_id": None,
            "paper_id": ep.paper_id,
            "rationale": f"Earlier mapped research paper ({ep.paper.year}, relevance {int(round(ep.relevance_score * 100))}%) to trace foundational ideas.",
        })

    # 4. Recent high-relevance papers (ordered by semantic closeness if available, else recency)
    recent_pool = sorted(
        [pl for pl in regular_papers if pl.paper_id not in used_paper_ids],
        key=lambda x: (-x.paper.year, -x.relevance_score),
    )
    if recent_pool:
        adv = recent_pool[0]
        used_paper_ids.add(adv.paper_id)
        steps_spec.append({
            "stage_label": "Advanced Topics",
            "resource_type": "PAPER",
            "book_id": None,
            "paper_id": adv.paper_id,
            "rationale": f"Recent publication in {domain.domain_name} ({adv.paper.year}, relevance {int(round(adv.relevance_score * 100))}%). Difficulty not formally verified.",
        })

        # 5. Further exploration: semantically closest next paper
        anchor_emb = adv.paper.embedding
        further_candidates = [pl for pl in recent_pool[1:] if pl.paper_id not in used_paper_ids]
        chosen = None
        reason_extra = ""
        if anchor_emb and len(anchor_emb) == 384:
            with_emb = [pl for pl in further_candidates if pl.paper.embedding and len(pl.paper.embedding) == 384]
            if with_emb:
                sims = cosine_similarity(
                    np.array(anchor_emb).reshape(1, -1),
                    np.array([pl.paper.embedding for pl in with_emb]),
                )[0]
                best_i = int(np.argmax(sims))
                chosen = with_emb[best_i]
                reason_extra = f", {int(round(float(sims[best_i]) * 100))}% semantic overlap with prior step"
        if not chosen and further_candidates:
            chosen = further_candidates[0]
        if chosen:
            steps_spec.append({
                "stage_label": "Further Exploration",
                "resource_type": "PAPER",
                "book_id": None,
                "paper_id": chosen.paper_id,
                "rationale": f"Follow-up paper ({chosen.paper.year}, relevance {int(round(chosen.relevance_score * 100))}%{reason_extra}).",
            })

    pathway = models.LearningPathway(
        domain_id=domain.domain_id,
        title=f"{domain.domain_name} Learning Pathway",
        description=(
            f"Rule-based reading sequence combining catalog books and research papers mapped to {domain.domain_name}. "
            "Ordering uses resource type, overview cues, publication year, relevance score, and semantic similarity; "
            "formal difficulty levels are not claimed."
        ),
        generation_mode="RULE_BASED",
        is_system=True,
    )
    db.add(pathway)
    db.flush()

    for order_idx, spec in enumerate(steps_spec, start=1):
        db.add(
            models.PathwayStep(
                pathway_id=pathway.pathway_id,
                step_order=order_idx,
                stage_label=spec["stage_label"],
                resource_type=spec["resource_type"],
                book_id=spec["book_id"],
                paper_id=spec["paper_id"],
                rationale=spec["rationale"],
                difficulty_verified=False,
            )
        )
    db.commit()
    db.refresh(pathway)
    return pathway


def _serialize_pathway(db: Session, pathway: models.LearningPathway, user: Optional[models.User]) -> dict:
    steps = (
        db.query(models.PathwayStep)
        .options(
            selectinload(models.PathwayStep.book).selectinload(models.Book.authors),
            selectinload(models.PathwayStep.paper),
        )
        .filter(models.PathwayStep.pathway_id == pathway.pathway_id)
        .order_by(models.PathwayStep.step_order.asc())
        .all()
    )

    is_saved = False
    completed_ids = set()
    if user:
        is_saved = bool(
            db.query(models.UserPathway)
            .filter_by(user_id=user.id, pathway_id=pathway.pathway_id)
            .first()
        )
        completed_ids = {
            r[0]
            for r in db.query(models.UserPathwayProgress.step_id)
            .filter_by(user_id=user.id, pathway_id=pathway.pathway_id, completed=True)
            .all()
        }

    step_items = []
    resume_step_order = None
    for st in steps:
        done = st.step_id in completed_ids
        if resume_step_order is None and not done:
            resume_step_order = st.step_order
        if st.resource_type == "BOOK" and st.book:
            title = st.book.title
            year = st.book.year
            resource_id = st.book_id
            authors = [a.name for a in st.book.authors if a and a.name]
        elif st.resource_type == "PAPER" and st.paper:
            title = st.paper.title
            year = st.paper.year
            resource_id = st.paper_id
            meta = st.paper.metadata_json if isinstance(st.paper.metadata_json, dict) else {}
            authors = meta.get("authors", []) if isinstance(meta.get("authors"), list) else []
        else:
            continue
        step_items.append({
            "step_id": st.step_id,
            "step_order": st.step_order,
            "stage_label": st.stage_label,
            "resource_type": st.resource_type,
            "resource_id": resource_id,
            "title": title,
            "year": year,
            "authors": authors,
            "rationale": st.rationale,
            "difficulty_verified": st.difficulty_verified,
            "completed": done,
        })

    total = len(step_items)
    done_cnt = sum(1 for x in step_items if x["completed"])
    return {
        "pathway_id": pathway.pathway_id,
        "domain_id": pathway.domain_id,
        "domain_name": pathway.domain.domain_name if pathway.domain else None,
        "title": pathway.title,
        "description": pathway.description,
        "generation_mode": pathway.generation_mode,
        "difficulty_note": "Ordering is rule-based; formal resource difficulty has not been verified.",
        "total_steps": total,
        "completed_steps": done_cnt,
        "completion_pct": round((done_cnt / total) * 100, 1) if total else 0.0,
        "resume_step_order": resume_step_order,
        "is_saved": is_saved,
        "steps": step_items,
    }


@router.get("/")
def list_pathways(
    domain_id: Optional[int] = None,
    current_user: Optional[models.User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    dq = db.query(models.KnowledgeDomain).filter(models.KnowledgeDomain.status == "ACTIVE")
    if domain_id is not None:
        dq = dq.filter(models.KnowledgeDomain.domain_id == domain_id)
    domains = dq.order_by(models.KnowledgeDomain.domain_name).all()

    results = []
    for dom in domains:
        pw = _generate_rule_based_pathway(db, dom)
        if pw:
            results.append(_serialize_pathway(db, pw, current_user))
    return results


@router.get("/my")
def get_my_saved_pathways(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    saved = (
        db.query(models.UserPathway)
        .options(selectinload(models.UserPathway.pathway).selectinload(models.LearningPathway.domain))
        .filter(models.UserPathway.user_id == current_user.id)
        .order_by(models.UserPathway.last_accessed_at.desc())
        .all()
    )
    return [_serialize_pathway(db, sp.pathway, current_user) for sp in saved if sp.pathway]


@router.get("/domain/{domain_id}")
def get_pathway_for_domain(
    domain_id: int,
    current_user: Optional[models.User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    domain = db.query(models.KnowledgeDomain).filter_by(domain_id=domain_id).first()
    if not domain or domain.status != "ACTIVE":
        raise HTTPException(status_code=404, detail="Knowledge domain not found")

    pw = _generate_rule_based_pathway(db, domain)
    if not pw:
        return {
            "pathway": None,
            "message": f"No books or research papers are currently mapped to '{domain.domain_name}', so a pathway cannot be generated yet.",
        }

    if current_user:
        up = db.query(models.UserPathway).filter_by(user_id=current_user.id, pathway_id=pw.pathway_id).first()
        if up:
            up.last_accessed_at = datetime.utcnow()
            db.commit()

    return {"pathway": _serialize_pathway(db, pw, current_user)}


@router.get("/{pathway_id}")
def get_pathway_detail(
    pathway_id: int,
    current_user: Optional[models.User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    pw = (
        db.query(models.LearningPathway)
        .options(selectinload(models.LearningPathway.domain))
        .filter_by(pathway_id=pathway_id)
        .first()
    )
    if not pw:
        raise HTTPException(status_code=404, detail="Learning pathway not found")
    if current_user:
        up = db.query(models.UserPathway).filter_by(user_id=current_user.id, pathway_id=pw.pathway_id).first()
        if up:
            up.last_accessed_at = datetime.utcnow()
            db.commit()
    return _serialize_pathway(db, pw, current_user)


@router.post("/{pathway_id}/save")
def save_pathway(
    pathway_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pw = db.query(models.LearningPathway).filter_by(pathway_id=pathway_id).first()
    if not pw:
        raise HTTPException(status_code=404, detail="Learning pathway not found")
    existing = db.query(models.UserPathway).filter_by(user_id=current_user.id, pathway_id=pathway_id).first()
    if existing:
        existing.last_accessed_at = datetime.utcnow()
        db.commit()
        return {"message": "Pathway already saved.", "pathway_id": pathway_id, "is_saved": True}
    db.add(models.UserPathway(user_id=current_user.id, pathway_id=pathway_id))
    db.commit()
    return {"message": "Pathway saved to your learning library.", "pathway_id": pathway_id, "is_saved": True}


@router.delete("/{pathway_id}/save")
def unsave_pathway(
    pathway_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing = db.query(models.UserPathway).filter_by(user_id=current_user.id, pathway_id=pathway_id).first()
    if existing:
        db.delete(existing)
        db.commit()
    return {"message": "Pathway removed from saved list.", "pathway_id": pathway_id, "is_saved": False}


class StepCompleteRequest(BaseModel):
    completed: bool = True


@router.post("/{pathway_id}/steps/{step_id}/complete")
def set_step_completion(
    pathway_id: int,
    step_id: int,
    payload: StepCompleteRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    step = db.query(models.PathwayStep).filter_by(step_id=step_id, pathway_id=pathway_id).first()
    if not step:
        raise HTTPException(status_code=404, detail="Pathway step not found")

    prog = (
        db.query(models.UserPathwayProgress)
        .filter_by(user_id=current_user.id, step_id=step_id)
        .first()
    )
    now = datetime.utcnow()
    if prog:
        prog.completed = payload.completed
        prog.completed_at = now if payload.completed else None
    else:
        prog = models.UserPathwayProgress(
            user_id=current_user.id,
            pathway_id=pathway_id,
            step_id=step_id,
            completed=payload.completed,
            completed_at=now if payload.completed else None,
        )
        db.add(prog)

    up = db.query(models.UserPathway).filter_by(user_id=current_user.id, pathway_id=pathway_id).first()
    if up:
        up.last_accessed_at = now

    db.commit()
    pw = db.query(models.LearningPathway).options(selectinload(models.LearningPathway.domain)).filter_by(pathway_id=pathway_id).first()
    return _serialize_pathway(db, pw, current_user)
