"""Imports are never activity (UEP-43b A1).

The person who runs an import is written into the records as the one who
"confirmed" or "approved" them, dated the import day. So imported rows are
excluded **by their markers**, here and nowhere else:

=====================  =====================================================
record                 imported when
=====================  =====================================================
``DriveTest``          ``source`` is the import value (``"import"``, UEP-29)
``Assignment``         ``source`` is the import value
``AcceptanceSubmission``  ``source`` is neither Contractor nor Coordinator
                       (the importer writes ``"Import"``, capital I)
``AcceptanceCaseEvent``   ``meta`` has ``import_batch`` (a bulk import) or
                       ``backfill`` (rows UEP made itself when cases were
                       introduced, with back-dated times)
=====================  =====================================================

Each function is a SQL clause for the rows that **count**. The ``meta`` test
uses the JSON ``->>``/``json_extract`` form SQLAlchemy renders for both
PostgreSQL (JSONB) and SQLite (the test database).
"""
from __future__ import annotations

from sqlalchemy import and_
from sqlalchemy.sql.elements import ColumnElement

from app.models.acceptance_case import AcceptanceCaseEvent
from app.models.acceptance_workflow import (
    SOURCE_CONTRACTOR,
    SOURCE_COORDINATOR,
    AcceptanceSubmission,
)
from app.models.data_import import SOURCE_IMPORT
from app.models.workitem import Assignment, DriveTest

#: Keys an import (or the case backfill) leaves in a case event's ``meta``.
EVENT_IMPORT_MARKERS = ("import_batch", "backfill")


def drive_test_counts() -> ColumnElement[bool]:
    return DriveTest.source != SOURCE_IMPORT


def assignment_counts() -> ColumnElement[bool]:
    return Assignment.source != SOURCE_IMPORT


def filing_counts() -> ColumnElement[bool]:
    return AcceptanceSubmission.source.in_((SOURCE_CONTRACTOR, SOURCE_COORDINATOR))


def event_counts() -> ColumnElement[bool]:
    return and_(*(
        AcceptanceCaseEvent.meta[key].as_string().is_(None) for key in EVENT_IMPORT_MARKERS
    ))
