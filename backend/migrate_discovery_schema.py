"""
Additive schema migration for Milestones 6-8:
  - book_embeddings
  - search_history
  - learning_pathways
  - pathway_steps
  - user_pathways
  - user_pathway_progress
  - user_domain_preferences

Never drops, renames, alters, or rewrites existing tables or rows.
Compatible with both SQLite and PostgreSQL.
"""

import sys
from pathlib import Path
from sqlalchemy import create_engine, inspect, text

BASE_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE_DIR))

import models
from database import engine as default_engine

NEW_TABLES = [
    models.BookEmbedding.__table__,
    models.SearchHistory.__table__,
    models.LearningPathway.__table__,
    models.PathwayStep.__table__,
    models.UserPathway.__table__,
    models.UserPathwayProgress.__table__,
    models.UserDomainPreference.__table__,
]


def _counts(eng, names):
    with eng.connect() as conn:
        return {n: conn.execute(text(f'SELECT COUNT(*) FROM "{n}"')).scalar() for n in names}


def migrate_discovery_tables(target_engine=None):
    eng = target_engine or default_engine
    before = sorted(inspect(eng).get_table_names())
    before_counts = _counts(eng, before)

    created, skipped = [], []
    for tbl in NEW_TABLES:
        if tbl.name in before:
            skipped.append(tbl.name)
        else:
            tbl.create(bind=eng, checkfirst=True)
            created.append(tbl.name)

    after = sorted(inspect(eng).get_table_names())
    after_counts = _counts(eng, after)
    for n, prev in before_counts.items():
        if after_counts.get(n) != prev:
            raise RuntimeError(f"Row count changed in existing table '{n}': {prev} -> {after_counts.get(n)}")

    print(f"Dialect: {eng.dialect.name}")
    print(f"Created: {created or 'none'}")
    print(f"Skipped: {skipped or 'none'}")
    print(f"Tables: {len(before)} -> {len(after)}")
    return {"created": created, "skipped": skipped, "before_tables": len(before), "after_tables": len(after)}


if __name__ == "__main__":
    if len(sys.argv) > 1:
        url = sys.argv[1]
        cargs = {"check_same_thread": False} if url.startswith("sqlite") else {}
        migrate_discovery_tables(create_engine(url, connect_args=cargs))
    else:
        migrate_discovery_tables()
