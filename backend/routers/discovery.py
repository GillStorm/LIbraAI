from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload
from pathlib import Path
from typing import List, Optional
import json
import os
import re
import urllib.request
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
import fitz  # PyMuPDF

from database import get_db, engine
from routers.auth import get_current_user, get_optional_current_user
from routers.papers import get_embedder, get_embedder_if_ready, is_embedder_warming
import models

router = APIRouter(prefix="/discovery", tags=["discovery"])

SCORE_LABEL = "Semantic similarity (not quality or scientific validity)"
BACKEND_DIR = Path(__file__).resolve().parent.parent


from storage import get_pdf_bytes, parse_r2_uri, resolve_local_pdf


def _resolve_local_pdf(document_url: Optional[str]) -> Optional[Path]:
    return resolve_local_pdf(document_url)


def _book_domains_map(db: Session, book_ids: List[int]) -> dict:
    out = {bid: [] for bid in book_ids}
    if not book_ids:
        return out
    rows = (
        db.query(
            models.BookDomain.book_id,
            models.KnowledgeDomain.domain_id,
            models.KnowledgeDomain.domain_name,
            models.BookDomain.relevance_score,
        )
        .join(models.KnowledgeDomain, models.KnowledgeDomain.domain_id == models.BookDomain.domain_id)
        .filter(
            models.BookDomain.book_id.in_(book_ids),
            models.BookDomain.review_status != "REJECTED",
            models.KnowledgeDomain.status == "ACTIVE",
        )
        .order_by(models.BookDomain.relevance_score.desc())
        .all()
    )
    for bid, did, dname, rscore in rows:
        out[bid].append({"domain_id": did, "domain_name": dname, "relevance_score": rscore})
    return out


def _paper_domains_map(db: Session, paper_ids: List[int]) -> dict:
    out = {pid: [] for pid in paper_ids}
    if not paper_ids:
        return out
    rows = (
        db.query(
            models.PaperDomain.paper_id,
            models.KnowledgeDomain.domain_id,
            models.KnowledgeDomain.domain_name,
            models.PaperDomain.relevance_score,
        )
        .join(models.KnowledgeDomain, models.KnowledgeDomain.domain_id == models.PaperDomain.domain_id)
        .filter(
            models.PaperDomain.paper_id.in_(paper_ids),
            models.PaperDomain.review_status != "REJECTED",
            models.KnowledgeDomain.status == "ACTIVE",
        )
        .order_by(models.PaperDomain.relevance_score.desc())
        .all()
    )
    for pid, did, dname, rscore in rows:
        out[pid].append({"domain_id": did, "domain_name": dname, "relevance_score": rscore})
    return out


def _paper_authors(paper: models.ResearchPaper) -> List[str]:
    if isinstance(paper.metadata_json, dict) and isinstance(paper.metadata_json.get("authors"), list):
        return [str(a).strip() for a in paper.metadata_json["authors"] if str(a).strip()]
    return []


# ================= MILESTONE 6: UNIFIED SEMANTIC SEARCH =================

@router.get("/search")
def unified_semantic_search(
    query: str = Query(..., min_length=1),
    domain_id: Optional[int] = None,
    resource_type: str = Query("ALL", pattern="^(ALL|BOOK|PAPER)$"),
    year: Optional[int] = None,
    year_min: Optional[int] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=50),
    current_user: Optional[models.User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    q_text = query.strip()
    if not q_text:
        return {
            "query": "",
            "search_mode": "empty",
            "score_label": SCORE_LABEL,
            "total": 0,
            "page": page,
            "page_size": page_size,
            "results": [],
        }

    # Resolve model: reuse 384D embedder if ready; TF-IDF fallback while warming up
    model = get_embedder_if_ready()
    search_mode = "vector_384d"
    if model is None:
        if is_embedder_warming():
            search_mode = "tfidf_warmup_fallback"
        else:
            try:
                model = get_embedder()
            except Exception:
                search_mode = "tfidf_fallback"

    query_vec = model.encode(q_text).reshape(1, -1) if model is not None else None

    # Fetch filtered candidate books
    books_candidates = []
    if resource_type in ("ALL", "BOOK"):
        bq = (
            db.query(models.Book)
            .options(selectinload(models.Book.authors), selectinload(models.Book.category))
            .filter(models.Book.is_active == True)
        )
        if domain_id is not None:
            bq = bq.join(models.BookDomain, models.BookDomain.book_id == models.Book.id).filter(
                models.BookDomain.domain_id == domain_id,
                models.BookDomain.review_status != "REJECTED",
            )
        if year is not None:
            bq = bq.filter(models.Book.year == year)
        if year_min is not None:
            bq = bq.filter(models.Book.year >= year_min)
        books_candidates = bq.all()

    # Fetch filtered candidate papers
    papers_candidates = []
    if resource_type in ("ALL", "PAPER"):
        pq = db.query(models.ResearchPaper).options(
            selectinload(models.ResearchPaper.document_metadata),
            selectinload(models.ResearchPaper.topics),
        )
        if domain_id is not None:
            pq = pq.join(models.PaperDomain, models.PaperDomain.paper_id == models.ResearchPaper.id).filter(
                models.PaperDomain.domain_id == domain_id,
                models.PaperDomain.review_status != "REJECTED",
            )
        if year is not None:
            pq = pq.filter(models.ResearchPaper.year == year)
        if year_min is not None:
            pq = pq.filter(models.ResearchPaper.year >= year_min)
        papers_candidates = pq.all()

    book_ids = [b.id for b in books_candidates]
    paper_ids = [p.id for p in papers_candidates]
    book_dom_map = _book_domains_map(db, book_ids)
    paper_dom_map = _paper_domains_map(db, paper_ids)

    book_emb_map = {}
    if book_ids:
        for be in db.query(models.BookEmbedding).filter(models.BookEmbedding.book_id.in_(book_ids)).all():
            book_emb_map[be.book_id] = be

    scored_results = []

    if query_vec is not None:
        # Native pgvector path when running on PostgreSQL with pgvector installed
        use_pgvector = (
            engine.dialect.name == "postgresql"
            and getattr(models, "PGVECTOR_AVAILABLE", False)
        )

        # Score Books
        if books_candidates:
            pg_scored = False
            if use_pgvector:
                try:
                    qb = (
                        db.query(
                            models.BookEmbedding.book_id,
                            models.BookEmbedding.embedding.cosine_distance(query_vec[0]).label("distance"),
                        )
                        .filter(models.BookEmbedding.book_id.in_(book_ids))
                        .order_by("distance")
                    )
                    by_id = {b.id: b for b in books_candidates}
                    for bid, dist in qb.all():
                        sim = max(0.0, 1.0 - float(dist))
                        if sim > 0.05:
                            b = by_id[bid]
                            be = book_emb_map.get(bid)
                            doms = book_dom_map.get(bid, [])
                            scored_results.append({
                                "resource_id": b.id,
                                "resource_type": "BOOK",
                                "title": b.title,
                                "description": b.description or "",
                                "domain": doms[0]["domain_name"] if doms else None,
                                "domains": doms,
                                "authors": [a.name for a in b.authors if a and a.name],
                                "year": b.year,
                                "similarity_score": round(sim, 4),
                                "score_label": SCORE_LABEL,
                                "detail_route": f"/books/{b.id}",
                                "metadata_note": (
                                    "Indexed using bibliographic metadata only (no synopsis stored)"
                                    if not (b.description and b.description.strip())
                                    else None
                                ),
                                "metadata_completeness": be.metadata_completeness if be else "limited",
                            })
                    pg_scored = True
                except Exception:
                    pg_scored = False

            if not pg_scored:
                emb_books = [
                    b for b in books_candidates
                    if b.id in book_emb_map and book_emb_map[b.id].embedding and len(book_emb_map[b.id].embedding) == 384
                ]
                if emb_books:
                    mat = np.array([book_emb_map[b.id].embedding for b in emb_books])
                    sims = cosine_similarity(query_vec, mat)[0]
                    for b, s_val in zip(emb_books, sims):
                        sim = float(s_val)
                        if sim > 0.05:
                            be = book_emb_map[b.id]
                            doms = book_dom_map.get(b.id, [])
                            scored_results.append({
                                "resource_id": b.id,
                                "resource_type": "BOOK",
                                "title": b.title,
                                "description": b.description or "",
                                "domain": doms[0]["domain_name"] if doms else None,
                                "domains": doms,
                                "authors": [a.name for a in b.authors if a and a.name],
                                "year": b.year,
                                "similarity_score": round(sim, 4),
                                "score_label": SCORE_LABEL,
                                "detail_route": f"/books/{b.id}",
                                "metadata_note": (
                                    "Indexed using bibliographic metadata only (no synopsis stored)"
                                    if not (b.description and b.description.strip())
                                    else None
                                ),
                                "metadata_completeness": be.metadata_completeness,
                            })

        # Score Papers (reusing existing 384D paper embeddings)
        if papers_candidates:
            pg_scored = False
            if use_pgvector:
                try:
                    qp = (
                        db.query(
                            models.ResearchPaper,
                            models.ResearchPaper.embedding.cosine_distance(query_vec[0]).label("distance"),
                        )
                        .filter(
                            models.ResearchPaper.id.in_(paper_ids),
                            models.ResearchPaper.embedding.isnot(None),
                        )
                        .order_by("distance")
                    )
                    for p, dist in qp.all():
                        sim = max(0.0, 1.0 - float(dist))
                        if sim > 0.05:
                            doms = paper_dom_map.get(p.id, [])
                            scored_results.append({
                                "resource_id": p.id,
                                "resource_type": "PAPER",
                                "title": p.title,
                                "description": (p.abstract or "")[:320],
                                "domain": doms[0]["domain_name"] if doms else None,
                                "domains": doms,
                                "authors": _paper_authors(p),
                                "year": p.year,
                                "similarity_score": round(sim, 4),
                                "score_label": SCORE_LABEL,
                                "detail_route": f"/papers/{p.id}",
                                "metadata_note": (
                                    "No manual abstract stored"
                                    if (p.abstract or "").startswith("Uploaded research paper:")
                                    else None
                                ),
                                "access_level": p.access_level,
                            })
                    pg_scored = True
                except Exception:
                    pg_scored = False

            if not pg_scored:
                valid_papers = [p for p in papers_candidates if p.embedding and len(p.embedding) == 384]
                if valid_papers:
                    mat = np.array([p.embedding for p in valid_papers])
                    sims = cosine_similarity(query_vec, mat)[0]
                    for p, s_val in zip(valid_papers, sims):
                        sim = float(s_val)
                        if sim > 0.05:
                            doms = paper_dom_map.get(p.id, [])
                            scored_results.append({
                                "resource_id": p.id,
                                "resource_type": "PAPER",
                                "title": p.title,
                                "description": (p.abstract or "")[:320],
                                "domain": doms[0]["domain_name"] if doms else None,
                                "domains": doms,
                                "authors": _paper_authors(p),
                                "year": p.year,
                                "similarity_score": round(sim, 4),
                                "score_label": SCORE_LABEL,
                                "detail_route": f"/papers/{p.id}",
                                "metadata_note": (
                                    "No manual abstract stored"
                                    if (p.abstract or "").startswith("Uploaded research paper:")
                                    else None
                                ),
                                "access_level": p.access_level,
                            })
    else:
        # TF-IDF unified fallback while model warms up
        docs = []
        refs = []
        for b in books_candidates:
            dom_names = " ".join(d["domain_name"] for d in book_dom_map.get(b.id, []))
            docs.append(f"{b.title} {b.category.name if b.category else ''} {dom_names} {b.description or ''}")
            refs.append(("BOOK", b))
        for p in papers_candidates:
            docs.append(f"{p.title} {p.abstract or ''}")
            refs.append(("PAPER", p))
        if docs:
            vec = TfidfVectorizer(stop_words="english", max_features=5000)
            mat = vec.fit_transform(docs + [q_text])
            sims = cosine_similarity(mat[-1], mat[:-1])[0]
            for (rtype, obj), s_val in zip(refs, sims):
                sim = float(s_val)
                if sim > 0.01:
                    if rtype == "BOOK":
                        doms = book_dom_map.get(obj.id, [])
                        scored_results.append({
                            "resource_id": obj.id,
                            "resource_type": "BOOK",
                            "title": obj.title,
                            "description": obj.description or "",
                            "domain": doms[0]["domain_name"] if doms else None,
                            "domains": doms,
                            "authors": [a.name for a in obj.authors if a and a.name],
                            "year": obj.year,
                            "similarity_score": round(sim, 4),
                            "score_label": SCORE_LABEL,
                            "detail_route": f"/books/{obj.id}",
                            "metadata_note": (
                                "Indexed using bibliographic metadata only (no synopsis stored)"
                                if not (obj.description and obj.description.strip())
                                else None
                            ),
                        })
                    else:
                        doms = paper_dom_map.get(obj.id, [])
                        scored_results.append({
                            "resource_id": obj.id,
                            "resource_type": "PAPER",
                            "title": obj.title,
                            "description": (obj.abstract or "")[:320],
                            "domain": doms[0]["domain_name"] if doms else None,
                            "domains": doms,
                            "authors": _paper_authors(obj),
                            "year": obj.year,
                            "similarity_score": round(sim, 4),
                            "score_label": SCORE_LABEL,
                            "detail_route": f"/papers/{obj.id}",
                            "access_level": obj.access_level,
                        })

    scored_results.sort(key=lambda x: (-x["similarity_score"], x["resource_type"], x["title"].lower()))
    total = len(scored_results)
    start = (page - 1) * page_size
    page_items = scored_results[start : start + page_size]

    # Log search history strictly for authenticated users (no synthetic logs)
    if current_user:
        try:
            db.add(
                models.SearchHistory(
                    user_id=current_user.id,
                    query=q_text[:500],
                    domain_id=domain_id,
                    resource_type=resource_type,
                    result_count=total,
                )
            )
            db.commit()
        except Exception:
            db.rollback()

    return {
        "query": q_text,
        "search_mode": search_mode,
        "score_label": SCORE_LABEL,
        "total": total,
        "page": page,
        "page_size": page_size,
        "results": page_items,
    }


@router.get("/search-history")
def get_my_search_history(
    limit: int = Query(15, ge=1, le=50),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(models.SearchHistory)
        .filter(models.SearchHistory.user_id == current_user.id)
        .order_by(models.SearchHistory.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "query": r.query,
            "domain_id": r.domain_id,
            "resource_type": r.resource_type,
            "result_count": r.result_count,
            "created_at": r.created_at,
        }
        for r in rows
    ]


# ================= MILESTONE 9A: RESEARCH PAPER COMPARISON =================

_COMPARE_CUES = {
    "objective": re.compile(r"\b(we propose|we introduce|we present|this paper|our goal|objective|we investigate|we study|we address|aims? to)\b", re.I),
    "methodology": re.compile(r"\b(method|approach|architecture|framework|algorithm|network|model|trained|training|optimization|transformer|cnn|loss|bayesian|reinforcement)\b", re.I),
    "dataset": re.compile(r"\b(dataset|benchmark|corpus|data|imagenet|coco|cifar|mnist|ct scans?|mri|records|evaluated on|experiments on)\b", re.I),
    "findings": re.compile(r"\b(results?|outperform|achieves?|show(?:s|ed)?|demonstrat|accuracy|improv|state-of-the-art|f1|auc|score|error|effective|significant)\b", re.I),
    "limitations": re.compile(r"\b(limitation|challenge|future work|drawback|however|despite|restrict|constrained|fails? to|difficult|trade-off|scarcity|costly)\b", re.I),
}


def _extract_paper_sections(paper: models.ResearchPaper) -> dict:
    raw = (paper.abstract or "").strip()
    is_placeholder = raw.startswith("Uploaded research paper:") or len(raw) < 20
    source_text = "" if is_placeholder else raw
    if not source_text and paper.document_metadata and paper.document_metadata.nlp_summary:
        source_text = paper.document_metadata.nlp_summary.strip()

    if not source_text:
        return {k: None for k in _COMPARE_CUES}

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", source_text.replace("\n", " ")) if len(s.strip()) > 15]
    extracted = {}
    for key, regex in _COMPARE_CUES.items():
        hits = [s for s in sentences if regex.search(s)]
        extracted[key] = " ".join(hits[:2]) if hits else None
    return extracted


@router.get("/compare")
def compare_papers(
    paper_a: int = Query(..., description="First paper ID"),
    paper_b: int = Query(..., description="Second paper ID"),
    db: Session = Depends(get_db),
):
    if paper_a == paper_b:
        raise HTTPException(status_code=400, detail="Select two distinct research papers to compare.")

    pa = db.query(models.ResearchPaper).options(selectinload(models.ResearchPaper.document_metadata)).filter_by(id=paper_a).first()
    pb = db.query(models.ResearchPaper).options(selectinload(models.ResearchPaper.document_metadata)).filter_by(id=paper_b).first()
    if not pa or not pb:
        raise HTTPException(status_code=404, detail="One or both research papers were not found.")

    doms = _paper_domains_map(db, [pa.id, pb.id])
    sec_a = _extract_paper_sections(pa)
    sec_b = _extract_paper_sections(pb)

    sim_score = None
    if pa.embedding and pb.embedding and len(pa.embedding) == 384 and len(pb.embedding) == 384:
        sim_score = round(float(cosine_similarity(np.array(pa.embedding).reshape(1, -1), np.array(pb.embedding).reshape(1, -1))[0][0]), 4)

    shared_domains = sorted(
        {d["domain_name"] for d in doms.get(pa.id, [])} & {d["domain_name"] for d in doms.get(pb.id, [])}
    )

    return {
        "mode": "EXTRACTIVE_METADATA_COMPARISON",
        "disclaimer": (
            "Extracted facts are sentence cues pulled directly from stored abstracts or PDF excerpts. "
            "No external LLM synthesis is fabricated; missing fields indicate the information is not explicitly stated in the stored text."
        ),
        "paper_a": {
            "id": pa.id,
            "title": pa.title,
            "year": pa.year,
            "authors": _paper_authors(pa),
            "domains": [d["domain_name"] for d in doms.get(pa.id, [])],
            "extracted_facts": sec_a,
        },
        "paper_b": {
            "id": pb.id,
            "title": pb.title,
            "year": pb.year,
            "authors": _paper_authors(pb),
            "domains": [d["domain_name"] for d in doms.get(pb.id, [])],
            "extracted_facts": sec_b,
        },
        "analytical_summary": {
            "semantic_similarity": sim_score,
            "shared_domains": shared_domains,
            "year_gap": abs((pa.year or 0) - (pb.year or 0)),
            "note": (
                f"Both papers share domain(s): {', '.join(shared_domains)}."
                if shared_domains
                else "No shared mapped knowledge domains between these two papers."
            ),
        },
    }


# ================= MILESTONE 9B: RESEARCH KNOWLEDGE GRAPH =================

@router.get("/graph")
def get_knowledge_graph(
    domain_id: Optional[int] = None,
    max_papers: int = Query(18, ge=4, le=40),
    db: Session = Depends(get_db),
):
    nodes = {}
    edges = []

    def add_node(nid, label, ntype, extra=None):
        if nid not in nodes:
            nodes[nid] = {"id": nid, "label": label, "type": ntype, **(extra or {})}

    dq = db.query(models.KnowledgeDomain).filter(models.KnowledgeDomain.status == "ACTIVE")
    if domain_id is not None:
        dq = dq.filter(models.KnowledgeDomain.domain_id == domain_id)
    active_domains = dq.order_by(models.KnowledgeDomain.domain_name).all()
    if domain_id is not None and not active_domains:
        raise HTTPException(status_code=404, detail="Knowledge domain not found")

    active_dids = [d.domain_id for d in active_domains]
    for d in active_domains:
        add_node(f"domain:{d.domain_id}", d.domain_name, "DOMAIN", {"entity_id": d.domain_id})

    # Books linked to active domains
    b_links = (
        db.query(models.BookDomain)
        .options(selectinload(models.BookDomain.book).selectinload(models.Book.authors))
        .filter(models.BookDomain.domain_id.in_(active_dids), models.BookDomain.review_status != "REJECTED")
        .all()
        if active_dids
        else []
    )
    for lnk in b_links:
        if not lnk.book or not lnk.book.is_active:
            continue
        bnid = f"book:{lnk.book.id}"
        add_node(bnid, lnk.book.title, "BOOK", {"entity_id": lnk.book.id, "year": lnk.book.year})
        edges.append({"source": bnid, "target": f"domain:{lnk.domain_id}", "relation": "IN_DOMAIN", "weight": lnk.relevance_score})
        for a in lnk.book.authors[:3]:
            anid = f"author:{a.name.lower()}"
            add_node(anid, a.name, "AUTHOR")
            edges.append({"source": anid, "target": bnid, "relation": "AUTHORED"})

    # Top papers by domain relevance
    p_links = (
        db.query(models.PaperDomain)
        .options(selectinload(models.PaperDomain.paper).selectinload(models.ResearchPaper.topics))
        .filter(models.PaperDomain.domain_id.in_(active_dids), models.PaperDomain.review_status != "REJECTED")
        .order_by(models.PaperDomain.relevance_score.desc())
        .limit(max_papers * 2)
        .all()
        if active_dids
        else []
    )
    included_papers = set()
    for lnk in p_links:
        if not lnk.paper:
            continue
        if len(included_papers) >= max_papers and lnk.paper_id not in included_papers:
            continue
        included_papers.add(lnk.paper_id)
        pnid = f"paper:{lnk.paper.id}"
        add_node(pnid, lnk.paper.title, "PAPER", {"entity_id": lnk.paper.id, "year": lnk.paper.year})
        edges.append({"source": pnid, "target": f"domain:{lnk.domain_id}", "relation": "IN_DOMAIN", "weight": lnk.relevance_score})
        for a_name in _paper_authors(lnk.paper)[:2]:
            anid = f"author:{a_name.lower()}"
            add_node(anid, a_name, "AUTHOR")
            edges.append({"source": anid, "target": pnid, "relation": "AUTHORED"})
        for tp in (lnk.paper.topics or []):
            tnid = f"topic:{tp.id}"
            add_node(tnid, tp.name, "TOPIC", {"entity_id": tp.id})
            edges.append({"source": pnid, "target": tnid, "relation": "HAS_TOPIC"})

    return {
        "domain_id": domain_id,
        "node_count": len(nodes),
        "edge_count": len(edges),
        "nodes": list(nodes.values()),
        "edges": edges,
        "source_note": "Generated strictly from existing database relationships (no synthetic edges).",
    }


# ================= MILESTONE 9C: GROUNDED RESEARCH ASSISTANT =================

class AssistantRequest(BaseModel):
    question: str = Field(..., min_length=3, max_length=1000)
    domain_id: Optional[int] = None
    top_k: int = Field(4, ge=1, le=8)


def _best_passage_from_storage(document_url: Optional[str], query_terms: set) -> Optional[dict]:
    """Extract highest-overlap verbatim passage + page number from local disk or R2."""
    if not document_url or document_url.startswith("http"):
        return None
    doc = None
    try:
        if parse_r2_uri(document_url):
            raw_bytes = get_pdf_bytes(document_url)
            if not raw_bytes:
                return None
            doc = fitz.open(stream=raw_bytes, filetype="pdf")
        else:
            local_path = resolve_local_pdf(document_url)
            if not local_path:
                return None
            doc = fitz.open(str(local_path))

        best = None
        for idx, page in enumerate(doc):
            if idx >= 12:
                break
            txt = page.get_text("text") or ""
            paras = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", txt) if len(p.strip()) > 60]
            for para in paras:
                tokens = set(re.findall(r"[a-z]{4,}", para.lower()))
                overlap = len(tokens & query_terms)
                if overlap > 0 and (best is None or overlap > best["overlap"]):
                    best = {"page": idx + 1, "passage": para[:450], "overlap": overlap}
        return best
    except Exception:
        return None
    finally:
        if doc is not None:
            doc.close()


def _synthesize_grounded_answer(question: str, citations: List[dict]) -> tuple:
    """Optional strictly grounded LLM synthesis when an API key is configured.

    Returns (answer_text_or_None, mode, provider_or_None).
    Never invents citations; instructs the model to cite ONLY [Source N].
    """
    if not citations:
        return None, "extractive_retrieval", None

    context_blocks = []
    for idx, c in enumerate(citations, start=1):
        loc = f"PDF page {c['page']}" if c.get("page") else "stored abstract"
        context_blocks.append(f"[Source {idx}] Title: {c['title']} ({c['year']}, {loc})\nPassage: {c['passage']}")
    context_text = "\n\n".join(context_blocks)
    system_prompt = (
        "You are an academic library assistant. Answer ONLY using the provided sources. "
        "Cite statements inline as [Source 1], [Source 2], etc. Do NOT invent papers, authors, "
        "or facts not present in the sources. If the sources do not answer the question, say so."
    )
    user_prompt = f"Question: {question}\n\nSources:\n{context_text}"

    # 1. Gemini API (if GEMINI_API_KEY is configured)
    gemini_key = os.getenv("GEMINI_API_KEY")
    if gemini_key:
        try:
            model_name = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={gemini_key}"
            body = json.dumps({
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"parts": [{"text": user_prompt}]}],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": 450},
            }).encode("utf-8")
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text_out = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            if text_out:
                return text_out, "grounded_rag", "gemini"
        except Exception:
            pass

    # 2. OpenAI API (if OPENAI_API_KEY is configured)
    openai_key = os.getenv("OPENAI_API_KEY")
    if openai_key:
        try:
            model_name = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
            url = "https://api.openai.com/v1/chat/completions"
            body = json.dumps({
                "model": model_name,
                "temperature": 0.1,
                "max_tokens": 450,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            }).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=body,
                headers={"Content-Type": "application/json", "Authorization": f"Bearer {openai_key}"},
            )
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            text_out = data["choices"][0]["message"]["content"].strip()
            if text_out:
                return text_out, "grounded_rag", "openai"
        except Exception:
            pass

    return None, "extractive_retrieval", None


@router.post("/assistant")
def research_assistant(
    payload: AssistantRequest,
    current_user: Optional[models.User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    q_text = payload.question.strip()
    user_role = (current_user.role or "student").lower() if current_user else "guest"

    pq = db.query(models.ResearchPaper).options(selectinload(models.ResearchPaper.document_metadata))
    if payload.domain_id is not None:
        pq = pq.join(models.PaperDomain, models.PaperDomain.paper_id == models.ResearchPaper.id).filter(
            models.PaperDomain.domain_id == payload.domain_id,
            models.PaperDomain.review_status != "REJECTED",
        )
    all_papers = pq.all()

    # Enforce access control strictly before retrieval
    accessible = []
    for p in all_papers:
        lvl = (p.access_level or "PUBLIC").upper()
        if lvl == "PUBLIC":
            accessible.append(p)
        elif lvl == "CAMPUS_ONLY" and current_user:
            accessible.append(p)
        elif lvl == "RESTRICTED" and user_role in ("faculty", "librarian", "admin"):
            accessible.append(p)
        # METADATA_ONLY excluded from full-text passage extraction (only title/abstract metadata if needed)

    if not accessible:
        return {
            "question": q_text,
            "mode": "extractive_retrieval",
            "llm_configured": False,
            "answer": "No accessible research papers matched the selected domain and permission level.",
            "citations": [],
        }

    model = get_embedder_if_ready()
    if model is None and not is_embedder_warming():
        try:
            model = get_embedder()
        except Exception:
            model = None

    ranked = []
    if model is not None:
        valid = [p for p in accessible if p.embedding and len(p.embedding) == 384]
        if valid:
            qv = model.encode(q_text).reshape(1, -1)
            mat = np.array([p.embedding for p in valid])
            sims = cosine_similarity(qv, mat)[0]
            idxs = np.argsort(sims)[::-1][: payload.top_k]
            ranked = [(valid[i], float(sims[i])) for i in idxs if sims[i] > 0.08]
    else:
        docs = [f"{p.title} {p.abstract or ''}" for p in accessible]
        vec = TfidfVectorizer(stop_words="english", max_features=4000)
        mat = vec.fit_transform(docs + [q_text])
        sims = cosine_similarity(mat[-1], mat[:-1])[0]
        idxs = np.argsort(sims)[::-1][: payload.top_k]
        ranked = [(accessible[i], float(sims[i])) for i in idxs if sims[i] > 0.02]

    q_terms = {w for w in re.findall(r"[a-z]{4,}", q_text.lower()) if w not in {"what", "which", "about", "does", "with", "from", "that", "this", "have", "papers"}}
    citations = []
    for p, score in ranked:
        page_num = None
        excerpt = ""
        hit = _best_passage_from_storage(p.document_url, q_terms)
        if hit:
            page_num = hit["page"]
            excerpt = hit["passage"]

        if not excerpt:
            raw_abs = (p.abstract or "").strip()
            if raw_abs and not raw_abs.startswith("Uploaded research paper:"):
                sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", raw_abs.replace("\n", " ")) if s.strip()]
                best_sents = sorted(
                    sents,
                    key=lambda s: len(set(re.findall(r"[a-z]{4,}", s.lower())) & q_terms),
                    reverse=True,
                )
                excerpt = " ".join(best_sents[:2])[:450]
            elif p.document_metadata and p.document_metadata.nlp_summary:
                excerpt = p.document_metadata.nlp_summary[:450]
            else:
                excerpt = "No abstract or full-text passage stored for this record."

        citations.append({
            "paper_id": p.id,
            "title": p.title,
            "year": p.year,
            "authors": _paper_authors(p),
            "similarity_score": round(score, 4),
            "page": page_num,
            "source_type": "r2_pdf" if (page_num and parse_r2_uri(p.document_url)) else ("local_pdf" if page_num else "stored_abstract"),
            "passage": excerpt,
            "document_url": p.document_url,
        })

    llm_configured = bool(os.getenv("OPENAI_API_KEY") or os.getenv("GEMINI_API_KEY"))
    synthesized, mode, provider = _synthesize_grounded_answer(q_text, citations)
    if synthesized:
        answer_text = synthesized
    elif citations:
        fallback_note = " (configured LLM provider call failed; fell back to verbatim passages)" if llm_configured else ""
        answer_text = (
            f"Found {len(citations)} relevant accessible paper(s) grounded directly in repository records.{fallback_note} "
            "Verbatim retrieved passages and sources are shown below without fabrication."
        )
    else:
        answer_text = "No accessible papers met the minimum relevance threshold for this question. Try rephrasing with broader academic terms."

    return {
        "question": q_text,
        "mode": mode,
        "llm_configured": llm_configured,
        "llm_provider": provider,
        "answer": answer_text,
        "citations": citations,
    }
