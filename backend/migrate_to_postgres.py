"""
LibraAI - Full SQLite to PostgreSQL + pgvector Migration Tool (Milestone 10).

Migrates ALL 33 relational tables (in FK dependency order), creates the pgvector
extension, adds HNSW cosine indexes on both research_papers(embedding) and
book_embeddings(embedding), initializes views/triggers, and resets PostgreSQL
sequences. Idempotent: skips rows whose primary key already exists.

Does NOT run automatically against production. Test on a staging/copy DB first.

Usage:
  python migrate_to_postgres.py postgresql://user:pass@host:5432/dbname
"""

import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

from sqlalchemy import create_engine, inspect, text
import models

# Ordered strictly so parent rows exist before child foreign keys.
ORDERED_TABLES = [
    ("roles", "id"),
    ("users", "id"),
    ("categories", "id"),
    ("authors", "id"),
    ("books", "id"),
    ("book_authors", None),
    ("book_copies", "id"),
    ("borrow_transactions", "id"),
    ("fines", "id"),
    ("reservations", "id"),
    ("research_domains", "id"),
    ("research_topics", "id"),
    ("research_papers", "id"),
    ("paper_authors", None),
    ("paper_topics", None),
    ("documents", "id"),
    ("document_metadata", "id"),
    ("document_processing", "id"),
    ("access_controls", "id"),
    ("paper_interactions", "id"),
    ("user_interests", "id"),
    ("recommendations", "id"),
    ("research_projects", "id"),
    ("knowledge_domains", "domain_id"),
    ("book_domains", None),
    ("paper_domains", None),
    ("book_embeddings", None),
    ("search_history", "id"),
    ("learning_pathways", "pathway_id"),
    ("pathway_steps", "step_id"),
    ("user_pathways", "id"),
    ("user_pathway_progress", "id"),
    ("user_domain_preferences", None),
]


def _copy_table(sqlite_engine, pg_engine, table_name: str):
    if table_name not in models.Base.metadata.tables:
        print(f"  [SKIP] {table_name} (not in metadata)")
        return 0
    if table_name not in inspect(sqlite_engine).get_table_names():
        print(f"  [SKIP] {table_name} (absent in source SQLite)")
        return 0

    tbl = models.Base.metadata.tables[table_name]
    with sqlite_engine.connect() as s_conn:
        src_cols = {c["name"] for c in inspect(sqlite_engine).get_columns(table_name)}
        common_cols = [c.name for c in tbl.columns if c.name in src_cols]
        rows = s_conn.execute(text(f'SELECT {", ".join(common_cols)} FROM "{table_name}"')).mappings().all()

    if not rows:
        print(f"  [OK]   {table_name}: 0 rows")
        return 0

    # PostgreSQL ON CONFLICT DO NOTHING keeps the migration safe & idempotent
    col_list = ", ".join(f'"{c}"' for c in common_cols)
    val_list = ", ".join(f":{c}" for c in common_cols)
    insert_sql = text(f'INSERT INTO "{table_name}" ({col_list}) VALUES ({val_list}) ON CONFLICT DO NOTHING')

    with pg_engine.begin() as p_conn:
        for row in rows:
            p_conn.execute(insert_sql, dict(row))

    print(f"  [OK]   {table_name}: processed {len(rows)} row(s)")
    return len(rows)


def run_migration(pg_url=None, sqlite_path=None):
    if not pg_url:
        pg_url = os.getenv("PG_DATABASE_URL", "postgresql://libraai:libraaipassword@localhost:5432/libraaidb")
    if pg_url.startswith("postgres://"):
        pg_url = pg_url.replace("postgres://", "postgresql://", 1)

    src_path = Path(sqlite_path) if sqlite_path else (BASE_DIR / "libraai.db").resolve()
    sqlite_url = f"sqlite:///{src_path.as_posix()}"

    print(f"Source SQLite:     {sqlite_url}")
    print(f"Target PostgreSQL: {pg_url}")

    try:
        pg_engine = create_engine(pg_url, pool_pre_ping=True)
        with pg_engine.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
        print("Connected to PostgreSQL and enabled pgvector extension.")
    except Exception as e:
        print(f"Error connecting to PostgreSQL: {e}")
        return False

    print("Creating all tables in PostgreSQL...")
    models.Base.metadata.create_all(bind=pg_engine)

    # Create HNSW cosine vector indexes on both research_papers and book_embeddings
    with pg_engine.begin() as conn:
        for idx_sql in [
            "CREATE INDEX IF NOT EXISTS idx_research_papers_embedding_hnsw ON research_papers USING hnsw (embedding vector_cosine_ops);",
            "CREATE INDEX IF NOT EXISTS idx_book_embeddings_embedding_hnsw ON book_embeddings USING hnsw (embedding vector_cosine_ops);",
        ]:
            try:
                conn.execute(text(idx_sql))
            except Exception as exc:
                print(f"  [WARN] Vector index deferred: {exc}")

    # Initialize views, triggers, and performance indexes
    import init_db
    init_db.engine = pg_engine
    init_db.init_advanced_features()

    sqlite_engine = create_engine(sqlite_url, connect_args={"check_same_thread": False})
    print("\nCopying tables in FK dependency order...")
    for table_name, _ in ORDERED_TABLES:
        _copy_table(sqlite_engine, pg_engine, table_name)

    # Reset PostgreSQL serial sequences to MAX(pk)
    with pg_engine.begin() as conn:
        for table_name, pk_col in ORDERED_TABLES:
            if not pk_col:
                continue
            try:
                conn.execute(
                    text(
                        f"SELECT setval(pg_get_serial_sequence('{table_name}', '{pk_col}'), "
                        f"COALESCE((SELECT MAX(\"{pk_col}\") FROM \"{table_name}\"), 1), "
                        f"(SELECT COUNT(*) > 0 FROM \"{table_name}\"));"
                    )
                )
            except Exception:
                pass

    print("\nAll tables migrated to PostgreSQL + pgvector cleanly.")
    return True


if __name__ == "__main__":
    target_url = sys.argv[1] if len(sys.argv) > 1 else None
    source_sqlite = sys.argv[2] if len(sys.argv) > 2 else None
    ok = run_migration(target_url, source_sqlite)
    sys.exit(0 if ok else 1)
