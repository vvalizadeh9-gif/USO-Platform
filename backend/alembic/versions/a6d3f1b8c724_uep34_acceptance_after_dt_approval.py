"""UEP-34: give approved in-app drive tests to the contractor who did them.

Data only, no schema change. For sites DT Done on an approved in-app drive
test: fix the drive-test contractor and create any missing ICT / CRA cases
(``app.services.drive_test_repair``). Old values are kept in the audit log, and
the downgrade restores them from there. Prints its counts.

The repair runs the application's own case code, so a database with no
approved in-app drive test (a new install, the test database) returns before
any of it is imported or queried.

Revision ID: a6d3f1b8c724
Revises: d2b8f4a6c1e3
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.orm import Session

revision = "a6d3f1b8c724"
down_revision = "d2b8f4a6c1e3"
branch_labels = None
depends_on = None


def _has_approved_in_app_drive_test() -> bool:
    return op.get_bind().execute(sa.text(
        "SELECT 1 FROM drive_tests WHERE status = 'Approved' AND source = 'app' LIMIT 1"
    )).first() is not None


def _run(step: str) -> None:
    if not _has_approved_in_app_drive_test():
        print(f"UEP-34 {step}: no approved in-app drive test, nothing to do")
        return
    from app.services import drive_test_repair

    with Session(bind=op.get_bind()) as db:
        counts = getattr(drive_test_repair, step)(db)
        db.flush()
    print(f"UEP-34 {step}: " + ", ".join(f"{k}={v}" for k, v in counts.items()))


def upgrade() -> None:
    _run("repair")


def downgrade() -> None:
    _run("undo")
