"""add mfa fields to users

Revision ID: 7f3c9a2e1b44
Revises: 1a1aa7590881
Create Date: 2026-09-28 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '7f3c9a2e1b44'
down_revision: Union[str, None] = '1a1aa7590881'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('users', sa.Column('totp_secret', sa.String(length=64), nullable=True))
    op.add_column(
        'users',
        sa.Column('totp_enabled', sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column('users', sa.Column('mfa_recovery_codes', sa.String(length=2000), nullable=True))
    # server_default kept permanently (not dropped after backfill): unlike
    # is_active (which has no server_default and relies solely on the
    # ORM's Python-side default), this column needs to also be satisfiable
    # by a raw INSERT that doesn't mention it at all -- e.g.
    # tests/test_audit_log_immutability.py builds test rows with hand-written
    # SQL that lists only the columns it cares about. A caught-before-deploy
    # bug: an earlier version of this migration dropped the server_default
    # here, which broke exactly that test with a NOT NULL violation despite
    # every ORM-driven insert (the app itself) working fine.


def downgrade() -> None:
    op.drop_column('users', 'mfa_recovery_codes')
    op.drop_column('users', 'totp_enabled')
    op.drop_column('users', 'totp_secret')
