"""add contact_requests table (public Request-a-demo form)

Revision ID: e5a7b3c9d210
Revises: c4d8f1a6e295
Create Date: 2026-12-07 21:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'e5a7b3c9d210'
down_revision: Union[str, None] = 'c4d8f1a6e295'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'contact_requests',
        sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('email', sa.String(length=254), nullable=False),
        sa.Column('organisation', sa.String(length=160), nullable=False),
        sa.Column('role', sa.String(length=60), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('handled', sa.Boolean(), server_default=sa.text('false'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_contact_requests_email', 'contact_requests', ['email'])
    op.create_index('ix_contact_requests_created_at', 'contact_requests', ['created_at'])


def downgrade() -> None:
    op.drop_index('ix_contact_requests_created_at', table_name='contact_requests')
    op.drop_index('ix_contact_requests_email', table_name='contact_requests')
    op.drop_table('contact_requests')
