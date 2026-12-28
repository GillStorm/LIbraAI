"""
Additive schema migration for Milestone 1: Knowledge Domain Management.

Creates ONLY the three new tables (if they do not already exist):
  - knowledge_domains
  - book_domains
  - paper_domains

Does NOT drop, rename, alter, or rewrite any existing tables or rows.
Compatible with both SQLite and PostgreSQL.

Usage:
  python migrate_domain_schema.py
  python migrate_domain_schema.py sqlite:///path/to/copy.db
"""

import sys
from pathlib import Path
from sqlalchemy import create_engine, inspect, text

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

import models
from database import engine as default_engine

NEW_TABLES = [
    models.KnowledgeDomain.__table__,
    models.BookDomain.__table__,
    models.PaperDomain.__table__,
]


def _table_row_counts(target_engine, table_names):
    counts = {}
    with target_engine.connect() as conn:
        for name in table_names:
            counts[name] = conn.execute(text(f'SELECT COUNT(*) FROM "{name}"')).scalar()
    return counts


def migrate_domain_tables(target_engine=None):
    eng = target_engine or default_engine
    dialect_name = eng.dialect.name

    before_inspector = inspect(eng)
    before_tables = sorted(before_inspector.get_table_names())
    before_counts = _table_row_counts(eng, before_tables)

    created = []
    skipped = []
    for table in NEW_TABLES:
        if table.name in before_tables:
            skipped.append(table.name)
        else:
            table.create(bind=eng, checkfirst=True)
            created.append(table.name)

    after_inspector = inspect(eng)
    after_tables = sorted(after_inspector.get_table_names())
    after_counts = _table_row_counts(eng, after_tables)

    # Verify no pre-existing table lost or changed rows
    for name, prev_count in before_counts.items():
        new_count = after_counts.get(name)
        if new_count != prev_count:
            raise RuntimeError(
                f"Unexpected row count change in existing table '{name}': {prev_count} -> {new_count}"
            )

    print(f"Dialect: {dialect_name}")
    print(f"Tables created: {created or 'none (already present)'}")
    print(f"Tables skipped: {skipped or 'none'}")
    print(f"Total tables: {len(before_tables)} -> {len(after_tables)}")
    return {"dialect": dialect_name, "created": created, "skipped": skipped, "before_counts": before_counts, "after_counts": after_counts}


if __name__ == "__main__":
    if len(sys.argv) > 1:
        url = sys.argv[1]
        connect_args = {"check_same_thread": False} if url.startswith("sqlite") else {}
        custom_engine = create_engine(url, connect_args=connect_args)
        migrate_domain_tables(custom_engine)
    else:
        migrate_domain_tables()
