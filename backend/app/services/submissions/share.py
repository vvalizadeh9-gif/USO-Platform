"""UEP-83: share chosen villages of Submissions: a link, their data, their files.

A selection is a list of village ids. When it is exactly the villages of one
batch, and the page says which, it is shared as that batch: the batch's file
name and the batch's link. Every village must be one the user can see in
Submissions; one that is not refuses the whole request.
"""
from __future__ import annotations

from dataclasses import dataclass

from fastapi import HTTPException
from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from app.core import jalali
from app.models.reference import User
from app.models.submission import SubmissionBatch, SubmissionItem, SubmissionPackageLink
from app.models.workitem import Village
from app.services.submissions import batches, excel, links, package, scope

NOT_YOURS = "Some of these villages are not in your Submissions. Refresh and try again."


@dataclass(frozen=True)
class Selection:
    village_ids: list[int]
    label: package.Label
    batch: SubmissionBatch | None = None


def _visible(db: Session, user: User, village_ids: list[int]) -> set[int]:
    """Drive-tested villages, and any that ever went into a batch, in scope."""
    in_batch = exists().where(SubmissionItem.village_id == Village.id)
    stmt = scope.located(select(Village.id)).where(
        Village.id.in_(village_ids), or_(scope.universe(db), in_batch)
    )
    return set(db.execute(scope.in_scope(stmt, db, user)).scalars())


def select_villages(db: Session, user: User, village_ids: list[int], number: int | None = None) -> Selection:
    ids = list(dict.fromkeys(village_ids))
    if set(ids) != _visible(db, user, ids):
        raise HTTPException(404, NOT_YOURS)
    if number is not None:
        batch = batches.get_batch(db, number)
        if set(batches.batch_village_ids(db, batch)) != set(ids):
            raise HTTPException(409, "This batch has changed. Refresh and try again.")
        return Selection(ids, package.batch_label(batch.number), batch)
    return Selection(ids, package.villages_label(len(ids), jalali.tehran_today()))


def of_link(db: Session, link: SubmissionPackageLink) -> Selection:
    """What a link opens. A village link is named after the day it was made."""
    if link.batch_id is not None:
        batch = db.get(SubmissionBatch, link.batch_id)
        return Selection(batches.batch_village_ids(db, batch), package.batch_label(batch.number), batch)
    ids = [v.village_id for v in link.villages]
    return Selection(ids, package.villages_label(len(ids), links.made_on(link)))


def live_link(db: Session, chosen: Selection) -> SubmissionPackageLink | None:
    return links.live(db, chosen.batch) if chosen.batch else links.live_for_villages(db, chosen.village_ids)


def make_link(db: Session, user: User, chosen: Selection) -> SubmissionPackageLink:
    if chosen.batch:
        return links.create(db, user, chosen.batch)
    return links.create_for_villages(db, user, chosen.village_ids)


def _has_zip(entry: package.Entry) -> bool:
    return entry.report is not None and entry.report.original_filename.lower().endswith(".zip")


def summary(db: Session, chosen: Selection, *, acts: bool) -> dict:
    """What the Share panel says before anything is downloaded: how many
    villages have a report, how large, the files, and the rows to paste."""
    items = package.entries(db, chosen.village_ids)
    with_report = [e for e in items if _has_zip(e)]
    return {
        "villages": len(items),
        "sites": len({(e.province, e.site) for e in items}),
        "reports": len(with_report),
        "size_bytes": sum(e.report.size_bytes for e in with_report),
        "excel_name": chosen.label.excel,
        "parts": package.part_list(chosen.label, package.parts(items)),
        "table": excel.lines(db, chosen.village_ids, package.folders(items)),
        "link": links.out(live_link(db, chosen)) if acts else None,
    }


def workbook(db: Session, chosen: Selection) -> bytes:
    return package.workbook(db, chosen.label, package.entries(db, chosen.village_ids))


@dataclass(frozen=True)
class Part:
    """One file of a package, ready to stream."""

    label: package.Label
    number: int
    total: int
    sheet: bytes
    items: list[package.Entry]

    @property
    def name(self) -> str:
        return self.label.zip(self.number, self.total)

    def stream(self):
        return package.stream(self.label, self.number, self.total, self.sheet, self.items)


def part(db: Session, chosen: Selection, number: int) -> Part:
    items = package.entries(db, chosen.village_ids)
    groups = package.parts(items)
    if not 1 <= number <= len(groups):
        raise HTTPException(404, "No such part")
    return Part(chosen.label, number, len(groups), package.workbook(db, chosen.label, items), groups[number - 1])
