"""What one CPM file changed against the CPM file before it (UEP-113).

    CpmComparison        one imported file, and the file it is compared with
    CpmComparisonTotal   its sites and villages per type and province
    CpmChange            one site or village that came, went or changed
    CpmComparisonSite    how far each changed site had come (UEP-117)

Everything is named by its CPM codes and copied words, never by the id of a
site, a village or a change request: the history outlives an erase of the CPM
data, and a village that a later file removes.
"""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

#: ``CpmChange.entity`` and ``CpmComparisonTotal.entity``.
SITE, VILLAGE = "site", "village"
#: ``CpmChange.kind``.
ADDED, REMOVED, TYPE, MOVED, VALUE = "added", "removed", "type", "moved", "value"


class CpmComparison(Base):
    __tablename__ = "cpm_comparisons"
    __table_args__ = (UniqueConstraint("import_batch_id", name="uq_cpm_comparison_batch"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    #: The import. No foreign key: null once the CPM data, and with it the
    #: import, was erased (``store.detach``).
    import_batch_id: Mapped[int | None] = mapped_column(Integer)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    #: The kept workbook (``stored_files``); the next file is compared with it.
    source_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    imported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    imported_by: Mapped[str | None] = mapped_column(String(255))
    #: Null for the first file: there was nothing to compare it with.
    previous_filename: Mapped[str | None] = mapped_column(String(255))


class CpmComparisonTotal(Base):
    """before + added - removed + moved_in - moved_out = now. ``moved`` counts
    what took another type, or stands in another province."""

    __tablename__ = "cpm_comparison_totals"
    __table_args__ = (Index("ix_cpm_comparison_totals_comparison", "comparison_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    comparison_id: Mapped[int] = mapped_column(ForeignKey("cpm_comparisons.id", ondelete="CASCADE"), nullable=False)
    entity: Mapped[str] = mapped_column(String(10), nullable=False)
    type: Mapped[str] = mapped_column(String(80), nullable=False)
    province: Mapped[str | None] = mapped_column(String(100))
    before: Mapped[int] = mapped_column(Integer, nullable=False)
    added: Mapped[int] = mapped_column(Integer, nullable=False)
    removed: Mapped[int] = mapped_column(Integer, nullable=False)
    moved_in: Mapped[int] = mapped_column(Integer, nullable=False)
    moved_out: Mapped[int] = mapped_column(Integer, nullable=False)
    now: Mapped[int] = mapped_column(Integer, nullable=False)


class CpmComparisonSite(Base):
    """One changed site of one file, as it stood when the file came in."""

    __tablename__ = "cpm_comparison_sites"
    __table_args__ = (UniqueConstraint("comparison_id", "site_code", "site_type", name="uq_cpm_comparison_site"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    comparison_id: Mapped[int] = mapped_column(ForeignKey("cpm_comparisons.id", ondelete="CASCADE"), nullable=False)
    site_code: Mapped[str] = mapped_column(String(80), nullable=False)
    site_type: Mapped[str] = mapped_column(String(80), nullable=False)
    #: ``cpm_stage``: the stage of a site before on air, or ``on_air``.
    stage: Mapped[str] = mapped_column(String(12), nullable=False)
    #: What the PM's answer meant, once it was given: ``sites.Meaning`` as JSON.
    #: Read later, the site has moved on and would tell something else.
    meaning: Mapped[str | None] = mapped_column(Text)


class CpmChange(Base):
    __tablename__ = "cpm_changes"
    __table_args__ = (
        Index("ix_cpm_changes_comparison", "comparison_id"),
        Index("ix_cpm_changes_site", "site_code"),
        Index("ix_cpm_changes_village", "village_code"),
        Index("ix_cpm_changes_request", "change_request_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    comparison_id: Mapped[int] = mapped_column(ForeignKey("cpm_comparisons.id", ondelete="CASCADE"), nullable=False)
    entity: Mapped[str] = mapped_column(String(10), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    site_code: Mapped[str] = mapped_column(String(80), nullable=False)
    site_type: Mapped[str] = mapped_column(String(80), nullable=False)
    #: What the totals count it under: a site's type, or a village's هدف/اقماری.
    type: Mapped[str] = mapped_column(String(80), nullable=False)
    province: Mapped[str | None] = mapped_column(String(100))
    village_code: Mapped[str | None] = mapped_column(String(50))
    village_name: Mapped[str | None] = mapped_column(String(255))
    #: Which value changed, for the kind ``value`` (``cpm_comparison.sheet``).
    field: Mapped[str | None] = mapped_column(String(30))
    old: Mapped[str | None] = mapped_column(Text)
    new: Mapped[str | None] = mapped_column(Text)
    note: Mapped[str | None] = mapped_column(String(255))
    #: What became of it in UEP (``cpm_comparison.states``).
    state: Mapped[str] = mapped_column(String(12), nullable=False)
    #: The change request that asks for it. No foreign key: an erase removes
    #: the request and the change stays.
    change_request_id: Mapped[int | None] = mapped_column(Integer)
