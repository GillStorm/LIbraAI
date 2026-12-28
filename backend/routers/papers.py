from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, UploadFile, File, Form, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, selectinload
from datetime import datetime
import os
import json
import re
import threading
from pathlib import Path
from typing import Optional, List
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.feature_extraction.text import TfidfVectorizer
from collections import Counter
import fitz # PyMuPDF

from database import get_db, SessionLocal, engine
from routers.auth import get_current_user, get_optional_current_user
import models
import schemas

router = APIRouter(prefix="/papers", tags=["papers"])

BACKEND_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BACKEND_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Thread-safe lazy/background model loader
embedder = None
_embedder_lock = threading.Lock()
_embedder_loading = False
_embedder_failed = False

def get_embedder():
    global embedder, _embedder_loading, _embedder_failed
    if embedder is not None:
        return embedder
    with _embedder_lock:
        if embedder is not None:
            return embedder
        _embedder_loading = True
        try:
            os.environ["HF_HUB_OFFLINE"] = "1"
            os.environ["TRANSFORMERS_OFFLINE"] = "1"
            from sentence_transformers import SentenceTransformer
            try:
                embedder = SentenceTransformer('all-MiniLM-L6-v2', local_files_only=True)
            except Exception:
                embedder = SentenceTransformer('all-MiniLM-L6-v2')
            _embedder_failed = False
        except Exception:
            _embedder_failed = True
            raise
        finally:
            _embedder_loading = False
    return embedder

def get_embedder_if_ready():
    """Returns the loaded SentenceTransformer immediately if ready, else None."""
    return embedder

def is_embedder_warming():
    return _embedder_loading

def ensure_embedder_warming():
    """Starts background model loading if not already loaded or loading."""
    if embedder is None and not _embedder_loading and not _embedder_failed:
        threading.Thread(target=lambda: _safe_warm(), daemon=True).start()

def _safe_warm():
    try:
        get_embedder()
    except Exception:
        pass

def tfidf_rank_papers(query_text: str, papers_list: list, limit: int = 8):
    """Fast (<30ms) TF-IDF cosine similarity fallback while 384D model warms up."""
    if not papers_list or not query_text.strip():
        return []
    docs = [f"{p.title or ''} {p.abstract or ''}" for p in papers_list]
    vectorizer = TfidfVectorizer(stop_words="english", max_features=5000)
    tfidf_matrix = vectorizer.fit_transform(docs + [query_text])
    sims = cosine_similarity(tfidf_matrix[-1], tfidf_matrix[:-1])[0]
    top_indices = np.argsort(sims)[::-1][:limit]
    return [(papers_list[idx], float(sims[idx])) for idx in top_indices if sims[idx] > 0.01]

def process_document_task(paper_id: int, file_path: str):
    """Background worker to extract text, deterministic keywords, embeddings, and reviewable domain mappings."""
    db = SessionLocal()
    try:
        from storage import get_pdf_bytes, parse_r2_uri
        if parse_r2_uri(file_path):
            raw_bytes = get_pdf_bytes(file_path)
            if not raw_bytes:
                raise FileNotFoundError(f"PDF object not found in storage: {file_path}")
            doc = fitz.open(stream=raw_bytes, filetype="pdf")
        else:
            raw_bytes = get_pdf_bytes(file_path)
            if raw_bytes is not None:
                doc = fitz.open(stream=raw_bytes, filetype="pdf")
            else:
                doc = fitz.open(file_path)

        full_text = ""
        for page_idx, page in enumerate(doc):
            full_text += page.get_text()
            if len(full_text) > 8000 or page_idx >= 5:
                break
        doc.close()

        abstract_chunk = full_text[:2500].strip()

        # Deterministic frequency-ranked keyword extraction
        words = re.findall(r'[a-zA-Z]{4,}', abstract_chunk.lower())
        stopwords = {
            "this", "that", "with", "from", "have", "were", "using", "their",
            "which", "paper", "presents", "proposed", "model", "results",
            "also", "been", "into", "more", "such", "than", "then", "these",
            "they", "used", "when", "where", "while", "will", "about", "between",
            "based", "method", "methods", "approach", "data", "study", "show",
            "shows", "table", "figure", "section", "however", "therefore",
        }
        filtered_words = [w for w in words if w not in stopwords]
        keywords = [w for w, _ in Counter(filtered_words).most_common(10)]

        # Generate embedding
        model = get_embedder()
        embedding = model.encode(abstract_chunk[:2000]).tolist() if abstract_chunk else None

        paper = db.query(models.ResearchPaper).filter(models.ResearchPaper.id == paper_id).first()
        matched_topics = []
        if paper:
            if embedding is not None:
                paper.embedding = embedding
            if not paper.abstract or len(paper.abstract) < 20:
                paper.abstract = abstract_chunk[:500] + "..." if abstract_chunk else paper.abstract

            # Run deterministic rule-based domain classification (never blindly hardcode AI/DL!)
            try:
                from domain_seed import classify_paper, seed_knowledge_domains
                accepted_domains, _ = classify_paper(paper)
                if accepted_domains:
                    matched_topics = [m["domain_name"] for m in accepted_domains]
                    domain_map, _ = seed_knowledge_domains(db, dry_run=False)
                    for m in accepted_domains:
                        dom = domain_map.get(m["domain_name"])
                        if not dom or dom.domain_id is None:
                            continue
                        exists = db.query(models.PaperDomain).filter_by(
                            paper_id=paper.id, domain_id=dom.domain_id
                        ).first()
                        if not exists:
                            db.add(
                                models.PaperDomain(
                                    paper_id=paper.id,
                                    domain_id=dom.domain_id,
                                    relevance_score=m["score"],
                                    assignment_source=m["source"],
                                    review_status="PENDING_REVIEW",
                                )
                            )
            except Exception:
                # Non-fatal: admin can review/map manually if taxonomy tables are absent
                pass

            # Create or update DocumentMetadata honestly
            meta = db.query(models.DocumentMetadata).filter(models.DocumentMetadata.paper_id == paper_id).first()
            if not meta:
                meta = models.DocumentMetadata(
                    paper_id=paper_id,
                    keywords=keywords,
                    topics=matched_topics,
                    nlp_summary=abstract_chunk[:600] if abstract_chunk else None
                )
                db.add(meta)
            else:
                meta.keywords = keywords
                meta.topics = matched_topics
                meta.nlp_summary = abstract_chunk[:600] if abstract_chunk else None

        processing = db.query(models.DocumentProcessing).filter(models.DocumentProcessing.paper_id == paper_id).first()
        if processing:
            processing.status = "COMPLETED"

        db.commit()
    except Exception as e:
        db.rollback()
        processing = db.query(models.DocumentProcessing).filter(models.DocumentProcessing.paper_id == paper_id).first()
        if processing:
            processing.status = "FAILED"
            processing.error_message = str(e)
            db.commit()
    finally:
        db.close()


# ================= DOMAINS & TOPICS =================
@router.get("/domains", response_model=list[schemas.ResearchDomain])
def get_domains(db: Session = Depends(get_db)):
    return db.query(models.ResearchDomain).order_by(models.ResearchDomain.name).all()

@router.get("/topics", response_model=list[schemas.ResearchTopic])
def get_topics(domain_id: Optional[int] = None, db: Session = Depends(get_db)):
    query = db.query(models.ResearchTopic)
    if domain_id:
        query = query.filter(models.ResearchTopic.domain_id == domain_id)
    return query.order_by(models.ResearchTopic.name).all()


# ================= PAPERS LISTING =================
@router.get("/", response_model=list[schemas.ResearchPaper])
def get_papers(
    search: Optional[str] = None,
    domain_id: Optional[int] = None,
    year: Optional[int] = None,
    paper_type: Optional[str] = None,
    access_level: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db)
):
    query = db.query(models.ResearchPaper).options(
        selectinload(models.ResearchPaper.document_metadata),
        selectinload(models.ResearchPaper.processing),
        selectinload(models.ResearchPaper.topics)
    )
    if search:
        search_fmt = f"%{search.strip()}%"
        query = query.filter(
            (models.ResearchPaper.title.ilike(search_fmt)) |
            (models.ResearchPaper.abstract.ilike(search_fmt))
        )
    if domain_id:
        query = query.filter(models.ResearchPaper.domain_id == domain_id)
    if year:
        query = query.filter(models.ResearchPaper.year == year)
    if paper_type:
        query = query.filter(models.ResearchPaper.type == paper_type)
    if access_level:
        query = query.filter(models.ResearchPaper.access_level == access_level)

    return query.order_by(models.ResearchPaper.year.desc(), models.ResearchPaper.id.desc()).offset(skip).limit(limit).all()


# ================= SEMANTIC SEARCH =================
@router.get("/search", response_model=list[schemas.PaperSimilarityResult])
def semantic_search(
    query: str,
    limit: int = 6,
    year_min: Optional[int] = None,
    domain_id: Optional[int] = None,
    db: Session = Depends(get_db)
):
    if not query.strip():
        return []

    model = get_embedder_if_ready()
    if model is None:
        if is_embedder_warming():
            # Fast TF-IDF fallback while SentenceTransformer warms up in background
            paper_query = db.query(models.ResearchPaper).options(
                selectinload(models.ResearchPaper.document_metadata),
                selectinload(models.ResearchPaper.processing),
                selectinload(models.ResearchPaper.topics)
            )
            if year_min:
                paper_query = paper_query.filter(models.ResearchPaper.year >= year_min)
            if domain_id:
                paper_query = paper_query.filter(models.ResearchPaper.domain_id == domain_id)
            ranked = tfidf_rank_papers(query, paper_query.all(), limit=limit)
            return [
                {"paper": p, "similarity_score": round(score, 4)}
                for p, score in ranked
            ]
        model = get_embedder()

    query_vector = model.encode(query).reshape(1, -1)

    # Check dialect for PostgreSQL pgvector native query
    if engine.dialect.name == "postgresql" and hasattr(models, "PGVECTOR_AVAILABLE") and models.PGVECTOR_AVAILABLE:
        try:
            # Native cosine distance using <=> operator
            from sqlalchemy import select
            vector_str = "[" + ",".join(map(str, query_vector[0])) + "]"
            q = db.query(
                models.ResearchPaper,
                models.ResearchPaper.embedding.cosine_distance(query_vector[0]).label("distance")
            ).filter(models.ResearchPaper.embedding.isnot(None))
            if year_min:
                q = q.filter(models.ResearchPaper.year >= year_min)
            if domain_id:
                q = q.filter(models.ResearchPaper.domain_id == domain_id)
            results = q.order_by("distance").limit(limit).all()

            output = []
            for paper, distance in results:
                similarity = max(0.0, 1.0 - float(distance))
                output.append({
                    "paper": paper,
                    "similarity_score": round(similarity, 4)
                })
            return output
        except Exception as e:
            # Fall back to in-memory cosine similarity
            pass

    # SQLite fallback: in-memory cosine similarity on stored JSON embeddings
    paper_query = db.query(models.ResearchPaper).options(
        selectinload(models.ResearchPaper.document_metadata),
        selectinload(models.ResearchPaper.processing),
        selectinload(models.ResearchPaper.topics)
    ).filter(models.ResearchPaper.embedding.isnot(None))
    if year_min:
        paper_query = paper_query.filter(models.ResearchPaper.year >= year_min)
    if domain_id:
        paper_query = paper_query.filter(models.ResearchPaper.domain_id == domain_id)

    papers = paper_query.all()
    if not papers:
        return []

    embeddings = [p.embedding for p in papers if p.embedding and len(p.embedding) == 384]
    valid_papers = [p for p in papers if p.embedding and len(p.embedding) == 384]

    if not embeddings:
        return []

    embeddings_matrix = np.array(embeddings)
    similarities = cosine_similarity(query_vector, embeddings_matrix)[0]

    top_indices = np.argsort(similarities)[::-1][:limit]

    results = []
    for idx in top_indices:
        sim = float(similarities[idx])
        if sim > 0.05:
            results.append({
                "paper": valid_papers[idx],
                "similarity_score": round(sim, 4)
            })

    return results


# ================= SAVED PAPERS =================
@router.get("/saved")
def get_saved_papers(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    saved_interactions = db.query(models.PaperInteraction).filter(
        models.PaperInteraction.user_id == current_user.id,
        models.PaperInteraction.interaction_type == "SAVE"
    ).order_by(models.PaperInteraction.timestamp.desc()).all()

    papers = [si.paper for si in saved_interactions if si.paper]
    return [
        {
            "id": p.id,
            "title": p.title,
            "abstract": p.abstract,
            "year": p.year,
            "doi": p.doi,
            "type": p.type,
            "metadata_json": p.metadata_json,
            "keywords": p.keywords,
            "document_url": p.document_url,
            "access_level": p.access_level,
            "saved_at": si.timestamp.isoformat()
        }
        for si, p in zip(saved_interactions, papers)
    ]


# ================= PAPER DETAILS & SIMILAR PAPERS =================
@router.get("/{paper_id}")
def get_paper_detail(
    paper_id: int,
    db: Session = Depends(get_db)
):
    paper = db.query(models.ResearchPaper).filter(models.ResearchPaper.id == paper_id).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Research paper not found")

    # Compute top 3 similar papers using embeddings
    similar = []
    if paper.embedding and len(paper.embedding) == 384:
        all_other = db.query(models.ResearchPaper).filter(
            models.ResearchPaper.id != paper.id,
            models.ResearchPaper.embedding.isnot(None)
        ).all()

        if all_other:
            target_vec = np.array(paper.embedding).reshape(1, -1)
            other_matrix = np.array([p.embedding for p in all_other])
            sims = cosine_similarity(target_vec, other_matrix)[0]
            top_idxs = np.argsort(sims)[::-1][:3]
            for idx in top_idxs:
                other_paper = all_other[idx]
                other_meta = other_paper.metadata_json if isinstance(other_paper.metadata_json, dict) else {}
                similar.append({
                    "id": other_paper.id,
                    "title": other_paper.title,
                    "year": other_paper.year,
                    "type": other_paper.type,
                    "access_level": other_paper.access_level,
                    "authors": other_meta.get("authors", []),
                    "abstract": other_paper.abstract[:200] + "...",
                    "similarity_score": round(float(sims[idx]), 3)
                })

    meta = paper.document_metadata
    keywords = meta.keywords if meta and meta.keywords else []

    return {
        "id": paper.id,
        "title": paper.title,
        "abstract": paper.abstract,
        "year": paper.year,
        "doi": paper.doi,
        "type": paper.type,
        "access_level": paper.access_level,
        "document_url": paper.document_url,
        "metadata_json": paper.metadata_json,
        "keywords": keywords,
        "extracted_topics": meta.topics if meta and meta.topics else [],
        "nlp_summary": meta.nlp_summary if meta else None,
        "processing_status": paper.processing.status if paper.processing else "COMPLETED",
        "error_message": paper.processing.error_message if paper.processing else None,
        "similar_papers": similar
    }


# ================= INTERACTION =================
@router.post("/{paper_id}/interact")
def record_interaction(
    paper_id: int,
    req: schemas.PaperInteractionCreate,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    paper = db.query(models.ResearchPaper).filter(models.ResearchPaper.id == paper_id).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Paper not found")

    interaction_type = req.interaction_type.upper()
    if interaction_type not in ["VIEW", "SAVE", "DOWNLOAD", "CITE"]:
        interaction_type = "VIEW"

    # Avoid duplicate saves
    if interaction_type == "SAVE":
        existing_save = db.query(models.PaperInteraction).filter(
            models.PaperInteraction.user_id == current_user.id,
            models.PaperInteraction.paper_id == paper_id,
            models.PaperInteraction.interaction_type == "SAVE"
        ).first()
        if existing_save:
            return {"message": "Paper already in saved list", "interaction_id": existing_save.id}

    interaction = models.PaperInteraction(
        user_id=current_user.id,
        paper_id=paper_id,
        interaction_type=interaction_type,
        timestamp=datetime.utcnow()
    )
    db.add(interaction)
    db.commit()
    return {"message": f"Recorded '{interaction_type}' interaction", "interaction_id": interaction.id}


@router.delete("/{paper_id}/save")
def remove_saved_paper(
    paper_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    saved = db.query(models.PaperInteraction).filter(
        models.PaperInteraction.user_id == current_user.id,
        models.PaperInteraction.paper_id == paper_id,
        models.PaperInteraction.interaction_type == "SAVE"
    ).all()
    if not saved:
        return {"message": "Paper was not in saved bookmarks."}
    for item in saved:
        db.delete(item)
    db.commit()
    return {"message": "Removed paper from saved bookmarks."}


# ================= DOCUMENT DOWNLOAD & ACCESS =================
@router.get("/{paper_id}/download")
def download_paper(
    paper_id: int,
    current_user: Optional[models.User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db)
):
    paper = db.query(models.ResearchPaper).filter(models.ResearchPaper.id == paper_id).first()
    if not paper:
        raise HTTPException(status_code=404, detail="Paper not found")

    # Enforce access permissions
    level = (paper.access_level or "PUBLIC").upper()
    user_role = (current_user.role or "student").lower() if current_user else "guest"

    if level == "CAMPUS_ONLY" and not current_user:
        raise HTTPException(status_code=401, detail="Sign in required: Campus-only documents require an authenticated account.")
    if level == "RESTRICTED" and user_role not in ["faculty", "librarian", "admin"]:
        raise HTTPException(status_code=403, detail="Access Restricted: This document requires faculty or librarian clearance.")
    if level == "METADATA_ONLY":
        raise HTTPException(status_code=403, detail="Document Access: Full text file is restricted to metadata-only viewing.")

    from storage import parse_r2_uri, generate_presigned_url, resolve_local_pdf

    # Handle Cloudflare R2 presigned download
    if parse_r2_uri(paper.document_url):
        try:
            presigned = generate_presigned_url(paper.document_url, expires_in=300)
        except Exception as exc:
            raise HTTPException(status_code=503, detail=f"Unable to generate object storage download URL: {exc}")
        if current_user:
            db.add(models.PaperInteraction(
                user_id=current_user.id,
                paper_id=paper.id,
                interaction_type="DOWNLOAD",
                timestamp=datetime.utcnow()
            ))
            db.commit()
        return {"document_url": presigned}

    resolved_path = resolve_local_pdf(paper.document_url)

    if not resolved_path:
        # If it's a web/arXiv URL, return URL
        if paper.document_url and paper.document_url.startswith("http"):
            return {"document_url": paper.document_url}
        raise HTTPException(status_code=404, detail="Physical document file not found on server storage.")

    # Record download interaction
    if current_user:
        db.add(models.PaperInteraction(
            user_id=current_user.id,
            paper_id=paper.id,
            interaction_type="DOWNLOAD",
            timestamp=datetime.utcnow()
        ))
        db.commit()

    return FileResponse(
        path=str(resolved_path),
        filename=resolved_path.name,
        media_type="application/pdf"
    )


# ================= UPLOAD =================
@router.post("/upload")
async def upload_paper(
    background_tasks: BackgroundTasks,
    title: str = Form(...),
    abstract: Optional[str] = Form(None),
    year: Optional[int] = Form(None),
    doi: Optional[str] = Form(None),
    access_level: Optional[str] = Form("PUBLIC"),
    file: UploadFile = File(...),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Validate file type
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")

    content = await file.read()
    if len(content) > 25 * 1024 * 1024: # 25 MB limit
        raise HTTPException(status_code=400, detail="File size exceeds maximum allowed limit of 25MB.")

    # Save via pluggable storage adapter (local default; Cloudflare R2 when configured)
    clean_filename = f"{int(datetime.utcnow().timestamp())}_{re.sub(r'[^a-zA-Z0-9_.-]', '_', file.filename)}"
    from storage import save_pdf
    stored_url = save_pdf(clean_filename, content)

    paper_year = year or datetime.utcnow().year
    paper = models.ResearchPaper(
        title=title,
        abstract=abstract or f"Uploaded research paper: {title}",
        year=paper_year,
        doi=doi,
        access_level=access_level or "PUBLIC",
        uploaded_by=current_user.id,
        document_url=stored_url
    )
    db.add(paper)
    db.commit()
    db.refresh(paper)

    # Add Document record
    doc_record = models.Document(
        paper_id=paper.id,
        title=title,
        file_path=stored_url,
        file_type="pdf",
        file_size=len(content),
        access_level=access_level or "PUBLIC"
    )
    db.add(doc_record)

    # Add DocumentProcessing record
    proc_record = models.DocumentProcessing(
        paper_id=paper.id,
        status="PROCESSING"
    )
    db.add(proc_record)
    db.commit()

    # Launch background extraction & vector embedding
    background_tasks.add_task(process_document_task, paper.id, stored_url)

    return {
        "message": "Paper uploaded successfully. Background text extraction and vector embedding initiated.",
        "paper_id": paper.id,
        "status": "PROCESSING"
    }
