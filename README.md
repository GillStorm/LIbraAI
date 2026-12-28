# LibraAI — AI-Powered Intelligent Library & Research Knowledge Management System

LibraAI is a full-stack, enterprise-grade academic library circulation and AI research knowledge management platform. It combines normalized relational database management (books, physical copies, loans, reservations, fines, role-based access control) with 384-dimensional dense vector semantic search, document ingestion, and transparent content-based recommendations.

---

## 🌟 Key Features

### 1. Library Circulation & Inventory
- **Full Catalog Management**: Books, authors (many-to-many), categories, ISBNs, publishers, and editions.
- **Physical Copy Inventory**: Individual barcode tracking, status (`AVAILABLE`, `BORROWED`, `MAINTENANCE`, `LOST`), and shelf location indexing.
- **Atomic Loan & Return Processing**: Transactional checkout, automatic copy availability toggling, duplicate active loan prevention, and automatic SQL triggers.
- **Configurable Fine Policy**: Automated overdue calculation with configurable daily rates, grace periods, and payment recording.
- **Reservation & Hold System**: Place holds on books, queue tracking, and duplicate prevention.

### 2. AI Research Repository & Semantic Discovery
- **100+ Indexed Research Papers**: Pre-seeded deep learning publications from arXiv with precomputed dense vector embeddings.
- **384-Dimensional Semantic Search**: Natural language inquiry matching conceptual scientific intent using cosine similarity (`sentence-transformers/all-MiniLM-L6-v2`).
- **Automated Document Ingestion**: Upload research PDFs (up to 25MB), automated text extraction via PyMuPDF (`fitz`), keyword extraction, and background embedding generation.
- **Vector-Based Related Papers**: When viewing any paper, discover top semantically related research via vector cosine proximity.
- **Access Control Levels**: `PUBLIC`, `CAMPUS_ONLY`, `RESTRICTED` (faculty/admin clearance), and `METADATA_ONLY`.

### 3. Transparent Recommendation Engine
- Content-based suggestions for books and research papers derived from:
  - User borrowing history & categories.
  - Declared user research interests & topics.
  - Bookmarked and viewed publications.
  - Every recommendation includes an explainable reason (e.g. *"Recommended because you borrowed books in Database Systems"*).

### 4. Domain-Based Academic Knowledge Discovery (v2.0)
- **Explore Domains & `/domains/:domainId`**: Connects physical library books and research papers across 13 active academic domains (12 initial taxonomy domains + extensible custom domains such as *Algorithms & Complexity*), with real database counts, review states, related topics, and cross-domain links.
- **Unified 384D Semantic Search (`GET /discovery/search`)**: Searches both books (shared `book_embeddings`) and research papers together in one cosine-similarity vector space (`all-MiniLM-L6-v2`), with domain/type/year filters, pagination, search history logging, and an explicit similarity-vs-quality disclaimer. Legacy `GET /papers/search` remains fully supported.
- **AI Knowledge Pathways (`/pathways`)**: Rule-based domain learning sequences (books → overview/survey papers → earlier papers → recent/semantically close research) with save, step completion, and resume tracking.
- **Domain-Aware Recommendations**: Combines declared interests, borrowing history, saved/viewed papers, search history, and preferred domains with transparent explanations (no collaborative filtering or synthetic activity).
- **Advanced Discovery Tools**: Extractive paper comparison (`GET /discovery/compare`), database-backed knowledge graph (`GET /discovery/graph`), RBAC-aware research assistant (`POST /discovery/assistant` — extractive retrieval by default, grounded RAG when `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured), and live domain analytics (`GET /analytics/domains`).
- **Librarian Domains & Review Console**: Create/archive domains, review/approve/reject automated classifications, and manually assign unmapped resources.

### 5. Role-Aware Academic UI
- **Light-First Academic Design System**: Deep navy, warm ivory, white surfaces, restrained teal accents, plus an optional dark-mode toggle.
- **Student Portal**: Active loans countdown, return action, active reservations, outstanding fines payment, bookmarks, saved learning pathways, and personalized recommendations.
- **Faculty Portal**: Research repository exploration, document downloads, saved papers, and research topic monitoring.
- **Librarian / Admin Desk**: Book CRUD, physical copies, circulation ledger, overdue tracking, reservations queue, member directory, domain classification review, and live analytics.

---

## 🏗️ Architecture & Database Design

### Relational Schema (33 Tables, 3 Views, 1 Trigger)
- **Core Entities**: `users`, `roles`, `categories`, `authors`, `books`, `book_copies`, `borrow_transactions`, `fines`, `reservations`.
- **Research Entities**: `research_papers`, `research_domains`, `research_topics`, `paper_authors`, `paper_topics`, `documents`, `document_metadata`, `access_controls`, `document_processing`, `paper_interactions`.
- **Domain Discovery, AI & Pathways**: `knowledge_domains`, `book_domains`, `paper_domains`, `book_embeddings`, `search_history`, `learning_pathways`, `pathway_steps`, `user_pathways`, `user_pathway_progress`, `user_domain_preferences`, `user_interests`, `recommendations`, `research_projects`.
- **SQL Views**: `vw_available_books`, `vw_student_activity`, `vw_research_trends`.
- **SQL Trigger**: `trg_update_availability_on_return` (marks copy `available = 1, status = 'AVAILABLE'` on return).
- **Migrations**: Versioned Alembic baseline (`backend/alembic/`, `0001_baseline_libraai`) plus idempotent additive scripts (`migrate_domain_schema.py`, `migrate_discovery_schema.py`, `domain_seed.py`, `book_embeddings.py`).

### Dual-Database Compatibility & Deployment Prep
- **SQLite Development**: Runs via `backend/libraai.db` with in-memory cosine similarity and JSON array embeddings.
- **PostgreSQL + pgvector (Neon)**: Native `VECTOR(384)`, cosine distance `<=>`, and HNSW indexes on both `research_papers.embedding` and `book_embeddings.embedding`.
- **Cloud Storage Ready**: Pluggable `backend/storage.py` (local disk in dev, Cloudflare R2 upload + presigned downloads + in-memory PDF extraction in production). See `DEPLOYMENT.md`.

---

## 🚀 Quick Start Guide

### Prerequisites
- Python 3.9+
- Node.js 18+ and npm
- (Optional) Docker Desktop for PostgreSQL + pgvector

---

### Step 1: Backend Setup

```bash
cd backend

# Activate your virtual environment
# Windows:
.\venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Run SQLite schema update / view initialization (if needed)
python init_db.py

# Start the FastAPI server
uvicorn main:app --reload --port 8000
```

The API will be available at `http://localhost:8000` with interactive Swagger docs at `http://localhost:8000/docs`.

---

### Step 2: Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Start Vite development server
npm run dev
```

Open `http://localhost:5173` in your browser.

---

### Step 3: Running with Docker (PostgreSQL + pgvector)

To use PostgreSQL with pgvector:

1. Start the pgvector container:
```bash
docker-compose up -d db
```

2. Run the automated database migration tool:
```bash
python backend/migrate_to_postgres.py postgresql://libraai:libraaipassword@localhost:5432/libraaidb
```

3. Update your `backend/.env`:
```env
DATABASE_URL=postgresql://libraai:libraaipassword@localhost:5432/libraaidb
SECRET_KEY=supersecretkey
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=60
```

---

## 🔑 Demo User Accounts

The database comes pre-seeded with 3 demo accounts for instant evaluation:

| Role | Email | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Student** | `student@libra.ai` | `student123` | Borrow copies, view loans, place reservations, pay fines, AI semantic search, bookmarks |
| **Faculty** | `faculty@libra.ai` | `faculty123` | Research repository, restricted paper access, AI recommendations, document upload |
| **Librarian / Admin** | `admin@libra.ai` | `admin123` | Full administrative console, book CRUD, copy registration, circulation ledger, fines desk |

*(You can also use the one-click demo login buttons directly in the UI sign-in modal).*

---

## 🧪 Running the Backend Test Suite

A comprehensive 17-point automated integration test suite verifies all workflows:

```bash
# From workspace root:
backend\venv\Scripts\python.exe -u backend/test_suite.py
```

The suite validates:
1. Authentication & bcrypt password hashing
2. Book catalog retrieval & filtering
3. Book copy inventory
4. Issue / borrow workflow & duplicate prevention
5. Student loan history
6. Book return workflow & copy restoration
7. Reservations & cancellation
8. Fines tracking & balance calculation
9. Research repository papers listing
10. Paper details & 384D vector similar papers
11. Paper interactions & saved bookmarks
12. Content-based recommendations with transparent explanations
13. Comprehensive library & research analytics summary

---

## 👥 Credits

**LibraAI Design & Development Team** (RVCE):
- Aarush Garg (1RV24CI003)
- Arnav (1RV24CI022)
- Adarsh K Rao (1RV24CI009)
