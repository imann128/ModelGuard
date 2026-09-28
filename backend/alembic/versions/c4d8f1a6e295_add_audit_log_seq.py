"""add audit_log seq column for hash-chaining

Revision ID: c4d8f1a6e295
Revises: 9b2e4d7c1a03
Create Date: 2026-09-28 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c4d8f1a6e295'
down_revision: Union[str, None] = '9b2e4d7c1a03'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Punch-list item: FR9 hash-chaining. `seq` gives the chain a strict,
    # gap-tolerant total order that doesn't depend on timestamp precision
    # (two entries could otherwise share a `created_at` under concurrent
    # load). It is assigned by the application (app/services/audit.py),
    # not a DB identity/serial column: audit_log is append-only (see
    # app/db/append_only.sql) with no UPDATE permitted, so entry_hash must
    # be computed and included in the same INSERT that creates the row --
    # there is no follow-up UPDATE step to backfill a hash once a
    # DB-assigned id becomes known.
    #
    # Nullable, like prev_hash/entry_hash already were: a handful of tests
    # (test_audit_log_immutability.py) insert audit_log rows via raw SQL
    # that predates hash-chaining and doesn't set these columns. Requiring
    # NOT NULL here would break those inserts for no real gain -- the
    # actual guarantee (every row written through write_audit_log() is
    # correctly chained) doesn't need every row in the table to have one.
    # unique=True still holds: Postgres allows any number of NULLs in a
    # unique column, so it only constrains the rows that do have a seq.
    op.add_column('audit_log', sa.Column('seq', sa.BigInteger(), nullable=True))
    op.create_index('ix_audit_log_seq', 'audit_log', ['seq'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_audit_log_seq', table_name='audit_log')
    op.drop_column('audit_log', 'seq')
