"""Add TOTP 2FA columns on users and hashed single-use recovery codes table."""

import sqlalchemy as sa
from alembic import op

revision = "0010_totp_2fa"
down_revision = "0009_paper_forward"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch:
        batch.add_column(sa.Column("totp_secret", sa.String(256), nullable=True))
        batch.add_column(sa.Column("totp_pending_secret", sa.String(256), nullable=True))
        batch.add_column(
            sa.Column("totp_enabled", sa.Boolean(), nullable=False, server_default=sa.false())
        )
        batch.add_column(sa.Column("totp_enrolled_at", sa.DateTime(timezone=True), nullable=True))
        batch.add_column(sa.Column("totp_last_step", sa.Integer(), nullable=True))
    op.create_table(
        "access_recovery_codes",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("user_id", sa.String(64), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_access_recovery_codes_user_id", "access_recovery_codes", ["user_id"])


def downgrade():
    op.drop_index("ix_access_recovery_codes_user_id", table_name="access_recovery_codes")
    op.drop_table("access_recovery_codes")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("totp_last_step")
        batch.drop_column("totp_enrolled_at")
        batch.drop_column("totp_enabled")
        batch.drop_column("totp_pending_secret")
        batch.drop_column("totp_secret")
