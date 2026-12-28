"""Baseline LibraAI schema including domain discovery, pathways, and embeddings.

Revision ID: 0001_baseline_libraai
Revises:
Create Date: 2026-12-28

Additive baseline:
  - On an existing database created prior to Alembic, run:
      alembic stamp 0001_baseline_libraai
  - On a fresh database (e.g., staging Neon PostgreSQL), run:
      alembic upgrade head
"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy import text
import models

revision: str = "0001_baseline_libraai"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))
    models.Base.metadata.create_all(bind=bind, checkfirst=True)


def downgrade() -> None:
    # Intentionally non-destructive baseline: dropping existing tables requires explicit approval.
    raise RuntimeError(
        "Refusing destructive downgrade of baseline LibraAI schema. "
        "Restore from database backup instead."
    )
