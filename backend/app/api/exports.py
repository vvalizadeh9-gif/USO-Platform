"""One line in the audit trail for every report that leaves UEP as a file (UEP-93).

A route that answers with a file names its report::

    @router.get("/export.xlsx", dependencies=[EXPORTER, recorded("Budget")])

A route whose entry says more (Home's lists, one site) calls ``record_export``.
The entry is written once the file is built and before it is sent, so a refused
or failed export leaves none, and no file goes out without one.
"""
from __future__ import annotations

from collections.abc import Iterator

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core import audit_actions
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.reference import User
from app.services.audit import record_audit


def record_export(
    db: Session, user: User, *, module: str, entity_type: str, new_value: dict,
    entity_id: int | None = None, action: str = audit_actions.EXPORTED,
) -> None:
    """The one place an export is written to the audit trail."""
    record_audit(
        db, user_id=user.id, action=action, module=module,
        entity_type=entity_type, entity_id=entity_id, new_value=new_value,
    )
    db.commit()


def _filters(request: Request) -> dict[str, str | list[str]]:
    """What the file was asked for: the query, one value or a list of them."""
    asked: dict[str, str | list[str]] = {}
    for key in request.query_params:
        values = request.query_params.getlist(key)
        asked[key] = values[0] if len(values) == 1 else values
    return asked


def recorded(report: str, module: str = "Insights"):
    """The dependency that records the export of ``report``: who asked, for
    which report and with which filters, never what is in the file."""

    def record(
        request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user),
    ) -> Iterator[None]:
        # A refusal is raised through here, and nothing below runs.
        yield
        record_export(
            db, user, module=module, entity_type="report",
            new_value={"report": report, "filters": _filters(request)},
        )

    return Depends(record, scope="function")
