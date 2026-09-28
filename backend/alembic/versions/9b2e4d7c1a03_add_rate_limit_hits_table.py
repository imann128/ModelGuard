"""add rate_limit_hits table

Revision ID: 9b2e4d7c1a03
Revises: 7f3c9a2e1b44
Create Date: 2026-09-28 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = '9b2e4d7c1a03'
down_revision: Union[str, None] = '7f3c9a2e1b44'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'rate_limit_hits',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('key', sa.String(length=255), nullable=False),
        sa.Column('hit_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_rate_limit_hits_key_hit_at', 'rate_limit_hits', ['key', 'hit_at'])


def downgrade() -> None:
    op.drop_index('ix_rate_limit_hits_key_hit_at', table_name='rate_limit_hits')
    op.drop_table('rate_limit_hits')
