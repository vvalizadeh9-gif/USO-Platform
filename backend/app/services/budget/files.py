"""Budget files: which one is in use, preview, bring in, take out."""
from __future__ import annotations

import hashlib
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, undefer

from app.core import audit_actions, jalali
from app.models.budget import BudgetFile
from app.models.reference import User
from app.models.workitem import Site, WorkItem
from app.services import evidence_store
from app.services.audit import record_audit
from app.services.mojri_tracker import normalize_key_part

from . import sources as S

SHOWN = 50
#: This many times more or less than before is toman in place of rial.
_JUMP = 8


class BudgetFileError(ValueError):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message, self.status = message, status


def trillions(rial: int) -> str:
    return f"{rial / 1e12:,.1f} T"


def _count(n: int, one: str, many: str | None = None) -> str:
    return f"{n:,} {one if n == 1 else many or one + 's'}"


def in_use(db: Session) -> dict[str, BudgetFile]:
    """The newest file of each source that was not taken out, with its rows."""
    newest = select(func.max(BudgetFile.id)).where(BudgetFile.taken_out_at.is_(None)).group_by(BudgetFile.source)
    files = db.scalars(select(BudgetFile).where(BudgetFile.id.in_(newest)).options(undefer(BudgetFile.rows)))
    return {f.source: f for f in files}


def rows_in_use(db: Session, source: S.Source) -> list[dict]:
    file = in_use(db).get(source.key)
    return file.rows if file else []


def _total(source: S.Source, rows: list[dict]) -> int:
    return sum(r[k] or 0 for r in rows for k in source.amounts) if source.key != S.PRICES else 0


def summary_of(source: S.Source, rows: list[dict]) -> str:
    total = trillions(_total(source, rows))
    if source.key == S.ALLOCATED:
        return f"{_count(len(rows), 'year')}, {total}"
    if source.key == S.PRICES:
        return f"{_count(len({r['resolution'] for r in rows}), 'resolution')}, {_count(len(rows), 'price row')}"
    sites = _count(len({normalize_key_part(r["site_code"]) for r in rows}), "site")
    if source.key == S.EXTRA:
        return f"{sites}, {total}"
    without = sum(1 for r in rows if r["amount"] is None)
    if without == len(rows):
        return f"{sites}, amounts by UEP"
    return f"{sites}, {total}" if not without else f"{sites}, {total}, {without:,} without an amount"


# --------------------------------------------------------------------------
# Preview
# --------------------------------------------------------------------------
def _grouped(source: S.Source, rows: list[dict]) -> dict[tuple, tuple]:
    out: dict[tuple, list[int | None]] = {}
    for row in rows:
        key = tuple(normalize_key_part(row[k]) for k in source.identity)
        kept = out.setdefault(key, [None] * len(source.amounts))
        for i, k in enumerate(source.amounts):
            if row[k] is not None:
                kept[i] = (kept[i] or 0) + row[k]
    return {k: tuple(v) for k, v in out.items()}


def _unknown_sites(db: Session, source: S.Source, rows: list[dict]) -> list[str]:
    known = {(normalize_key_part(code), S.fold(kind)) for code, kind in db.execute(
        select(Site.site_code, WorkItem.site_type).join(WorkItem, WorkItem.site_id == Site.id)
        .where(WorkItem.deleted_at.is_(None)))}
    codes = {code for code, _ in known}
    missing = []
    for row in rows:
        code, kind = normalize_key_part(row["site_code"]), row.get("site_type")
        if code not in codes or (kind and (code, S.fold(kind)) not in known):
            missing.append(f"{row['site_code']} {kind}" if code in codes else str(row["site_code"]))
    return list(dict.fromkeys(missing))


def _some(names: list[str]) -> str:
    more = len(names) - 8
    return ", ".join(names[:8]) + (f" and {more:,} more" if more > 0 else "")


def _jumps(old: dict[tuple, tuple], new: dict[tuple, tuple]) -> list[str]:
    out = []
    for key, amounts in new.items():
        for a, b in zip(old.get(key, ()), amounts, strict=False):
            if a and b and not 1 / _JUMP < b / a < _JUMP:
                out.append(" ".join(str(k) for k in key))
                break
    return out


def _warnings(db: Session, source: S.Source, rows: list[dict], old: dict, new: dict) -> list[str]:
    out = []
    jumps = _jumps(old, new) if source.key in (S.ALLOCATED, S.PRICES) else []
    if jumps:
        out.append(f"About 10 times more or less than before: {_some(jumps)}. Check that every amount is in rial.")
    if source.key == S.PRICES:
        falling = [f"{r['resolution']} {r['site_type']} {r['technology']}" for r in rows
                   if not r["price_1"] <= r["price_2"] <= r["price_3"]]
        if falling:
            out.append(f"More villages cost less than fewer: {_some(falling)}.")
        out += _uneven(rows)
    if source.key in (S.EXTRA, S.DEPRECIATED):
        missing = _unknown_sites(db, source, rows)
        if missing:
            out.append(f"{_count(len(missing), 'site')} not in UEP: {_some(missing)}. They stay in the file and do not count.")
    if source.key == S.DEPRECIATED:
        from .figures import accepted_keys
        accepted = accepted_keys(db)
        unknown = set(missing)
        early = [f"{r['site_code']} {r['site_type']}" for r in rows
                 if (normalize_key_part(r["site_code"]), S.fold(r["site_type"])) not in accepted
                 and f"{r['site_code']} {r['site_type']}" not in unknown and str(r["site_code"]) not in unknown]
        if early:
            out.append(f"{_count(len(early), 'site')} on the list, but not accepted in UEP: {_some(early)}. They do not count as depreciated yet.")
    return out


def _uneven(rows: list[dict]) -> list[str]:
    """Orders of magnitude inside one file: one resolution in toman."""
    by: dict[tuple, list[tuple[int, int]]] = {}
    for r in rows:
        by.setdefault((r["site_type"], r["technology"]), []).append((r["resolution"], r["price_1"]))
    odd = set()
    for prices in by.values():
        middle = sorted(p for _, p in prices)[len(prices) // 2]
        odd |= {res for res, p in prices if p and middle and not 1 / _JUMP < p / middle < _JUMP}
    return [f"The prices of resolution {_some([str(r) for r in sorted(odd)])} are about 10 times off the others. Check that they are in rial."] if odd else []


@dataclass
class Checked:
    read: S.Read
    digest: str
    preview: dict


def check(db: Session, content: bytes, filename: str) -> Checked:
    """What bringing this file in would do. Writes nothing."""
    try:
        read = S.read(content, jalali.tehran_today())
    except S.FileRefused as exc:
        raise BudgetFileError(str(exc)) from None
    source, digest = read.source, hashlib.sha256(content).hexdigest()
    current = in_use(db).get(source.key)
    before = current.rows if current else []
    old, new = _grouped(source, before), _grouped(source, read.rows)
    return Checked(read, digest, {
        "source": source.key, "name": source.name, "filename": filename, "digest": digest,
        "rows": len(read.rows),
        "new": sum(1 for k in new if k not in old),
        "changed": sum(1 for k, v in new.items() if k in old and old[k] != v),
        "removed": sum(1 for k in old if k not in new),
        "before": current.summary if current else None,
        "after": summary_of(source, read.rows) if read.rows else None,
        "same_file": bool(current and current.file_sha256 == digest),
        "error_count": len(read.problems),
        "errors": [{"row": p.row, "column": p.column, "message": p.message} for p in read.problems[:SHOWN]],
        "warnings": _warnings(db, source, read.rows, old, new),
    })


# --------------------------------------------------------------------------
# Bring in, take out
# --------------------------------------------------------------------------
def _audit(db: Session, user: User, action: str, file: BudgetFile) -> None:
    record_audit(db, user_id=user.id, action=action, module="budget", entity_type="BudgetFile", entity_id=file.id,
                 new_value={"source": S.SOURCES[file.source].name, "filename": file.filename, "content": file.summary})


def bring_in(db: Session, user: User, content: bytes, filename: str, digest: str) -> BudgetFile:
    """Save a previewed file. Caller commits."""
    checked = check(db, content, filename)
    if checked.digest != digest:
        raise BudgetFileError("This is not the file you looked at. Upload it again.", 409)
    if checked.read.problems:
        raise BudgetFileError("The file has rows that are not right. Correct them first.")
    file = BudgetFile(
        source=checked.read.source.key, filename=evidence_store.safe_filename(filename)[:255],
        file_sha256=evidence_store.store_retained(db, "xlsx", content), row_count=len(checked.read.rows),
        summary=checked.preview["after"], rows=checked.read.rows, uploaded_by=user.id, uploaded_at=datetime.now(timezone.utc),
    )
    db.add(file)
    db.flush()
    _audit(db, user, audit_actions.BUDGET_FILE_ADDED, file)
    return file


def get(db: Session, file_id: int) -> BudgetFile:
    file = db.get(BudgetFile, file_id)
    if file is None:
        raise BudgetFileError("This file is not there any more", 404)
    return file


def take_out(db: Session, user: User, file: BudgetFile) -> None:
    """Out of use; the one before it, if any, is in use again. Caller commits."""
    if file.taken_out_at is not None:
        raise BudgetFileError("This file is already taken out", 409)
    file.taken_out_by, file.taken_out_at = user.id, datetime.now(timezone.utc)
    _audit(db, user, audit_actions.BUDGET_FILE_TAKEN_OUT, file)


def _name(user: User | None) -> str | None:
    return f"{user.first_name} {user.family_name}".strip() if user else None


def listing(db: Session) -> list[dict]:
    """Every source, with its files from the newest down; the first is in use."""
    files = db.execute(select(BudgetFile, User).outerjoin(User, User.id == BudgetFile.uploaded_by)
                       .order_by(BudgetFile.id.desc())).all()
    sizes = evidence_store.sizes(db, [f.file_sha256 for f, _user in files])
    out = []
    for source in S.SOURCES.values():
        own = [{"id": f.id, "filename": f.filename, "summary": f.summary, "rows": f.row_count, "by": _name(u),
                "at": f.uploaded_at, "taken_out": f.taken_out_at is not None,
                "size_bytes": sizes.get(f.file_sha256)} for f, u in files if f.source == source.key]
        out.append({"source": source.key, "name": source.name, "template": source.template,
                    "current": next((f for f in own if not f["taken_out"]), None), "files": own})
    return out
