"""
LibraAI - SQLite to PostgreSQL + pgvector Migration Tool
Migrates all relational schema, pgvector extension, cosine index,
and existing dataset (users, books, copies, research papers, embeddings)
from SQLite to PostgreSQL.
"""

import os
import sys
from pathlib import Path

# Add backend directory to path
BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from sqlalchemy import create_engine, text, inspect
from sqlalchemy.orm import sessionmaker
import models

def run_migration(pg_url=None):
    if not pg_url:
        pg_url = os.getenv("PG_DATABASE_URL", "postgresql://libraai:libraaipassword@localhost:5432/libraaidb")

    sqlite_path = (BASE_DIR / "libraai.db").resolve()
    sqlite_url = f"sqlite:///{sqlite_path.as_posix()}"

    print(f"Source SQLite: {sqlite_url}")
    print(f"Target PostgreSQL: {pg_url}")

    # 1. Connect to PostgreSQL
    try:
        pg_engine = create_engine(pg_url, pool_pre_ping=True)
        with pg_engine.connect() as conn:
            print("Connected to PostgreSQL successfully.")
            # Enable pgvector extension
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
            conn.commit()
            print("Enabled PostgreSQL extension: vector")
    except Exception as e:
        print(f"Error connecting to PostgreSQL: {e}")
        print("Please ensure Docker container 'libraai_db' is running (docker-compose up -d db).")
        return False

    # 2. Create tables in PostgreSQL
    print("Creating all tables in PostgreSQL...")
    models.Base.metadata.create_all(bind=pg_engine)
    print("PostgreSQL tables created successfully.")

    # 3. Create HNSW Vector Index on research_papers.embedding
    with pg_engine.connect() as conn:
        try:
            conn.execute(text("""
                CREATE INDEX IF NOT EXISTS idx_research_papers_embedding_hnsw 
                ON research_papers 
                USING hnsw (embedding vector_cosine_ops);
            """))
            conn.commit()
            print("Created HNSW vector index on research_papers(embedding).")
        except Exception as e:
            print(f"Note: Vector index creation skipped or deferred: {e}")

    # 4. Initialize views and triggers in PostgreSQL
    import init_db
    # Temporarily bind engine to pg_engine
    init_db.engine = pg_engine
    init_db.init_advanced_features()

    # 5. Copy Data from SQLite
    sqlite_engine = create_engine(sqlite_url, connect_args={"check_same_thread": False})
    SqliteSession = sessionmaker(bind=sqlite_engine)
    PgSession = sessionmaker(bind=pg_engine)

    sqlite_db = SqliteSession()
    pg_db = PgSession()

    try:
        # Migrate Users
        users = sqlite_db.query(models.User).all()
        for u in users:
            existing = pg_db.query(models.User).filter(models.User.email == u.email).first()
            if not existing:
                new_u = models.User(
                    id=u.id,
                    name=u.name,
                    email=u.email,
                    hashed_password=u.hashed_password,
                    role=u.role,
                    department=getattr(u, "department", None),
                    phone=getattr(u, "phone", None),
                    status=getattr(u, "status", "active")
                )
                pg_db.add(new_u)
        pg_db.commit()
        print(f"Migrated {len(users)} users.")

        # Migrate Categories
        cats = sqlite_db.query(models.Category).all()
        for c in cats:
            existing = pg_db.query(models.Category).filter(models.Category.id == c.id).first()
            if not existing:
                pg_db.add(models.Category(id=c.id, name=c.name, description=getattr(c, "description", None)))
        pg_db.commit()
        print(f"Migrated {len(cats)} categories.")

        # Migrate Authors
        authors = sqlite_db.query(models.Author).all()
        for a in authors:
            existing = pg_db.query(models.Author).filter(models.Author.id == a.id).first()
            if not existing:
                pg_db.add(models.Author(id=a.id, name=a.name, email=getattr(a, "email", None), bio=getattr(a, "bio", None)))
        pg_db.commit()
        print(f"Migrated {len(authors)} authors.")

        # Migrate Books
        books = sqlite_db.query(models.Book).all()
        for b in books:
            existing = pg_db.query(models.Book).filter(models.Book.id == b.id).first()
            if not existing:
                pg_db.add(models.Book(
                    id=b.id,
                    title=b.title,
                    year=b.year,
                    isbn=b.isbn,
                    category_id=b.category_id,
                    publisher=getattr(b, "publisher", None),
                    edition=getattr(b, "edition", None),
                    description=getattr(b, "description", None),
                    is_active=getattr(b, "is_active", True)
                ))
        pg_db.commit()
        print(f"Migrated {len(books)} books.")

        # Migrate Book Authors
        with sqlite_engine.connect() as s_conn:
            ba_rows = s_conn.execute(models.book_authors_association.select()).fetchall()
            with pg_engine.connect() as p_conn:
                for row in ba_rows:
                    p_conn.execute(
                        models.book_authors_association.insert().prefix_with("OR IGNORE" if "sqlite" in str(p_conn.engine.url) else "").values(
                            book_id=row.book_id, author_id=row.author_id
                        )
                    )
                p_conn.commit()

        # Migrate Book Copies
        copies = sqlite_db.query(models.BookCopy).all()
        for cp in copies:
            existing = pg_db.query(models.BookCopy).filter(models.BookCopy.id == cp.id).first()
            if not existing:
                pg_db.add(models.BookCopy(
                    id=cp.id,
                    book_id=cp.book_id,
                    available=cp.available,
                    status=getattr(cp, "status", "AVAILABLE" if cp.available else "BORROWED"),
                    barcode=getattr(cp, "barcode", f"LIB-{cp.book_id:04d}-{cp.id:04d}"),
                    location=getattr(cp, "location", "Main Stack")
                ))
        pg_db.commit()
        print(f"Migrated {len(copies)} book copies.")

        # Migrate Research Papers
        papers = sqlite_db.query(models.ResearchPaper).all()
        for p in papers:
            existing = pg_db.query(models.ResearchPaper).filter(models.ResearchPaper.id == p.id).first()
            if not existing:
                pg_db.add(models.ResearchPaper(
                    id=p.id,
                    title=p.title,
                    abstract=p.abstract,
                    year=p.year,
                    doi=p.doi,
                    metadata_json=p.metadata_json,
                    document_url=p.document_url,
                    uploaded_by=p.uploaded_by,
                    embedding=p.embedding
                ))
        pg_db.commit()
        print(f"Migrated {len(papers)} research papers with vector embeddings.")

        # Update PostgreSQL Primary Key Sequences
        with pg_engine.connect() as conn:
            for table in ["users", "categories", "authors", "books", "book_copies", "research_papers"]:
                try:
                    conn.execute(text(f"SELECT setval('{table}_id_seq', (SELECT MAX(id) FROM {table}));"))
                except Exception:
                    pass
            conn.commit()

        print("\nAll database records successfully migrated to PostgreSQL + pgvector!")
        return True

    except Exception as e:
        pg_db.rollback()
        print(f"Migration error: {e}")
        return False
    finally:
        sqlite_db.close()
        pg_db.close()

if __name__ == "__main__":
    url = sys.argv[1] if len(sys.argv) > 1 else None
    run_migration(url)
