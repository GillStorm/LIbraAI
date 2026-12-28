# LibraAI — Deployment Preparation Checklist (Milestone 10)

No production database migration or deployment has been executed automatically.

## Target Architecture
- **Frontend:** Vercel (`frontend/`, SPA rewrite configured in `frontend/vercel.json`)
- **Backend API:** Render (`render.yaml`)
- **Database:** Neon PostgreSQL + `pgvector` (384D HNSW cosine indexes on `research_papers.embedding` and `book_embeddings.embedding`)
- **PDF Storage:** Cloudflare R2 (`backend/storage.py`; install `boto3` when enabling `STORAGE_BACKEND=r2`)
- **Source Control:** GitHub

## Pre-Deployment Verification Steps
1. **Back up** `backend/libraai.db` and `backend/uploads/` before any cutover.
2. **Test PostgreSQL migration on a staging copy** first:
   ```bash
   pip install pgvector psycopg2-binary boto3
   python backend/migrate_to_postgres.py "postgresql://user:pass@staging-neon-host/libraaidb?sslmode=require"
   ```
3. **Verify 384D vector dimensions** on both `research_papers.embedding` and `book_embeddings.embedding`.
4. **Verify persistent PDF storage**: upload existing `backend/uploads/*.pdf` objects to R2 and update `document_url` / `documents.file_path` to `r2://...` keys (do **not** rely on ephemeral local disks in production). `backend/storage.py`, `download_paper`, `process_document_task`, and `POST /discovery/assistant` all support `r2://` objects (presigned downloads + in-memory PDF reading).
5. **Configure environment variables** using `backend/.env.example` and `frontend/.env.example` (optional: `GEMINI_API_KEY` or `OPENAI_API_KEY` enables grounded RAG synthesis in `POST /discovery/assistant`).
6. **Versioned migrations (Alembic)**: run `alembic upgrade head` on a fresh database, or `alembic stamp 0001_baseline_libraai` on an already-migrated database.
6. **Set exact `CORS_ORIGINS`** (your Vercel domain), strong random `SECRET_KEY`, `SQL_ECHO=false`, and `ALLOW_PRIVILEGED_REGISTRATION=false`.
7. **Verify data persistence after restart** and smoke-test all endpoints (`/`, `/auth/login`, `/books/`, `/papers/`, `/papers/search`, `/domains/`, `/discovery/search`, `/pathways/`, `/recommendations/unified`, `/analytics/summary`, `/analytics/domains`).
8. **Note on `.gitignore` & `backend/libraai.db`:** Run `git rm --cached backend/libraai.db` on your branch once ready so local SQLite test mutations stop showing up as tracked binary diffs (keeping the file intact on disk!).
