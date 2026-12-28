"""
Idempotent 384-dimensional Book Embedding Generator (Milestone 6).

Uses the same sentence-transformers/all-MiniLM-L6-v2 model as research_papers
so books and papers share a compatible 384D cosine-similarity vector space.

Builds source_text strictly from existing verified book metadata (title, authors,
category, publisher, edition, description when present, and non-rejected
knowledge domains). Never fabricates book descriptions. Marks records without
descriptions as metadata_completeness='limited'.

Usage:
  python book_embeddings.py
  python book_embeddings.py --force
  python book_embeddings.py --db-url sqlite:///path/to/copy.db
"""

import argparse
import sys
from datetime import datetime
from pathlib import Path
from typing import Tuple

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, selectinload

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

import models
from database import engine as default_engine

MODEL_NAME = "all-MiniLM-L6-v2"


def build_book_source_text(book: models.Book) -> Tuple[str, str]:
    """Return (source_text, metadata_completeness) strictly from real DB fields."""
    parts = [f"Title: {book.title.strip()}"]
    if book.authors:
        author_names = ", ".join(a.name for a in book.authors if a and a.name)
        if author_names:
            parts.append(f"Authors: {author_names}")
    if book.category and book.category.name:
        parts.append(f"Category: {book.category.name}")
    domain_names = sorted({
        lnk.domain.domain_name
        for lnk in (book.domain_links or [])
        if lnk.domain and lnk.domain.status == "ACTIVE" and lnk.review_status != "REJECTED"
    })
    if domain_names:
        parts.append(f"Domains: {', '.join(domain_names)}")
    if book.publisher:
        parts.append(f"Publisher: {book.publisher}")
    if book.edition:
        parts.append(f"Edition: {book.edition}")
    has_desc = bool(book.description and book.description.strip())
    if has_desc:
        parts.append(f"Description: {book.description.strip()}")

    completeness = "full" if has_desc else "limited"
    return ". ".join(parts), completeness


def generate_book_embeddings(target_engine=None, force: bool = False) -> dict:
    eng = target_engine or default_engine
    SessionLocal = sessionmaker(bind=eng)
    db = SessionLocal()

    try:
        books = (
            db.query(models.Book)
            .options(
                selectinload(models.Book.authors),
                selectinload(models.Book.category),
                selectinload(models.Book.domain_links).selectinload(models.BookDomain.domain),
            )
            .filter(models.Book.is_active == True)
            .order_by(models.Book.id)
            .all()
        )
        existing = {row.book_id: row for row in db.query(models.BookEmbedding).all()}

        to_encode = []
        skipped = 0
        for book in books:
            src_text, completeness = build_book_source_text(book)
            prev = existing.get(book.id)
            if prev and not force and prev.source_text == src_text and prev.embedding and len(prev.embedding) == 384:
                skipped += 1
                continue
            to_encode.append((book, src_text, completeness, prev))

        created, updated = 0, 0
        if to_encode:
            from routers.papers import get_embedder
            model = get_embedder()
            vectors = model.encode([item[1] for item in to_encode])
            now = datetime.utcnow()
            for (book, src_text, completeness, prev), vec in zip(to_encode, vectors):
                emb_list = vec.tolist()
                if prev:
                    prev.embedding = emb_list
                    prev.source_text = src_text
                    prev.metadata_completeness = completeness
                    prev.model_name = MODEL_NAME
                    prev.updated_at = now
                    updated += 1
                else:
                    db.add(
                        models.BookEmbedding(
                            book_id=book.id,
                            embedding=emb_list,
                            source_text=src_text,
                            metadata_completeness=completeness,
                            model_name=MODEL_NAME,
                            updated_at=now,
                        )
                    )
                    created += 1
            db.commit()

        result = {"total_books": len(books), "created": created, "updated": updated, "skipped": skipped}
        print(f"Book embeddings complete: {result}")
        return result
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate 384D embeddings for catalog books.")
    parser.add_argument("--force", action="store_true", help="Re-encode even if source_text is unchanged.")
    parser.add_argument("--db-url", default=None, help="Optional database URL.")
    args = parser.parse_args()
    eng = None
    if args.db_url:
        cargs = {"check_same_thread": False} if args.db_url.startswith("sqlite") else {}
        eng = create_engine(args.db_url, connect_args=cargs)
    generate_book_embeddings(target_engine=eng, force=args.force)
