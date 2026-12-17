"""UEP-62: the package a batch goes to ICT with, built on the fly, never stored.

    MTN_Irancell_Drive_Test_{n}.xlsx      the 18-column list; Comment = folder
    README.txt
    <Province>/<Site ID>/ICT/<Village code>/<files>

The files are the ``ict`` folder of each village's SSV ZIP (the contractor's
report on the approved drive test); ``cra`` and the rest stay out. A village
whose report is missing, not a ZIP or has no ``ict`` folder cannot enter a
batch. Entries are stored (not recompressed) with UTF-8 names and ZIP64; above
about 2 GB the package is split into parts by province.
"""
from __future__ import annotations

import io
import zipfile
from collections import defaultdict
from collections.abc import Iterator
from dataclasses import dataclass

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.workitem import DriveTest, DriveTestEvidence, Village
from app.services import evidence_store
from app.services.submissions import excel, scope

#: Switched off only by tests that exercise something else; the product never does.
SSV_REQUIRED = True
PART_BYTES = 2 * 1024 ** 3
CHUNK = 1024 * 1024
ICT = "ict"
NO_SSV, NO_ICT = "no SSV report", "SSV has no ICT folder"
_CLEAN = str.maketrans({"ي": "ی", "ك": "ک", **{c: None for c in '\\/:*?"<>|'}})


def folder(text: str | None) -> str:
    """A safe folder name: Persian ی/ک, half-space kept, Windows-bad characters dropped."""
    return (text or "").translate(_CLEAN).strip() or "-"


def zip_name(number: int, part: int = 1, parts: int = 1) -> str:
    tail = f"_part{part}of{parts}" if parts > 1 else ""
    return f"MTN_Irancell_Drive_Test_{number}{tail}.zip"


def ssv_reports(db: Session, village_ids) -> dict[int, DriveTestEvidence]:
    """Each village's SSV report on its site's approved, active drive test."""
    if not village_ids:
        return {}
    rows = db.execute(
        select(DriveTestEvidence)
        .join(DriveTest, DriveTestEvidence.drive_test_id == DriveTest.id)
        .where(DriveTestEvidence.village_id.in_(list(village_ids)),
               DriveTest.is_active.is_(True), DriveTest.status == "Approved")
        .order_by(DriveTestEvidence.id)
    ).scalars()
    return {e.village_id: e for e in rows}


def ict_files(archive: zipfile.ZipFile) -> list[tuple[str, zipfile.ZipInfo]]:
    """(path under the ict folder, entry) for every file inside an ``ict`` folder."""
    found = []
    for info in archive.infolist():
        parts = [p for p in info.filename.replace("\\", "/").split("/") if p]
        low = [p.lower() for p in parts]
        if not info.is_dir() and ICT in low[:-1]:
            found.append(("/".join(parts[low.index(ICT) + 1:]), info))
    return found


def _problem(db: Session, report: DriveTestEvidence | None) -> str | None:
    if report is None:
        return NO_SSV
    try:
        with zipfile.ZipFile(io.BytesIO(evidence_store.read(db, report.stored_path))) as archive:
            return None if ict_files(archive) else NO_ICT
    except (zipfile.BadZipFile, evidence_store.FileMissing):
        return NO_ICT


def require_packable(db: Session, villages: list) -> None:
    """422 naming each village that cannot enter a batch, and why."""
    if not SSV_REQUIRED:
        return
    reports = ssv_reports(db, [v.village_id for v in villages])
    bad = [f"{v.site_code} / {v.village_code} ({why})" for v in villages
           if (why := _problem(db, reports.get(v.village_id)))]
    if bad:
        raise HTTPException(422, "These villages cannot enter a batch: " + ", ".join(bad))


@dataclass(frozen=True)
class Entry:
    village_id: int
    province: str
    site: str
    village: str
    report: DriveTestEvidence | None

    @property
    def path(self) -> str:
        return f"{self.province}/{self.site}/ICT/{self.village}/"


def entries(db: Session, village_ids: list[int]) -> list[Entry]:
    rows = db.execute(scope.village_select().where(Village.id.in_(village_ids or [-1]))).all()
    reports = ssv_reports(db, village_ids)
    out = [Entry(r.village_id, folder(r.province), folder(r.site_code), folder(r.village_code),
                 reports.get(r.village_id)) for r in rows]
    return sorted(out, key=lambda e: e.path)


def parts(items: list[Entry]) -> list[list[Entry]]:
    """Whole provinces per part, each part under about 2 GB."""
    by_province: dict[str, list[Entry]] = defaultdict(list)
    for e in items:
        by_province[e.province].append(e)
    out: list[list[Entry]] = [[]]
    size = 0
    for group in by_province.values():
        n = sum(e.report.size_bytes for e in group if e.report)
        if out[-1] and size + n > PART_BYTES:
            out.append([])
            size = 0
        out[-1] += group
        size += n
    return out


def workbook(db: Session, number: int, items: list[Entry]) -> bytes:
    return excel.build(db, [e.village_id for e in items], number, {e.village_id: e.path for e in items})


def readme(number: int, part: int, total: int) -> str:
    return (
        f"MTN Irancell drive test, batch #{number}" + (f", part {part} of {total}" if total > 1 else "")
        + "\nFolders: Province / Site ID / ICT / Village code / files (the ICT folder of each"
        " village's SSV report).\nThe Comment column of " + excel.filename(number)
        + " names each village's folder.\n"
    )


def letter_text(number: int, items: list[Entry]) -> str:
    """The Persian letter the coordinator pastes into the MTN automation system."""
    sites: dict[str, set[str]] = defaultdict(set)
    villages: dict[str, int] = defaultdict(int)
    for e in items:
        sites[e.province].add(e.site)
        villages[e.province] += 1
    total_sites = sum(len(s) for s in sites.values())
    lines = [
        f"موضوع: ارسال نتایج درایو تست روستاهای USO، بسته شماره {number}", "", "با سلام و احترام،",
        f"به پیوست فهرست {len(items)} روستا در {total_sites} سایت به همراه گزارش‌های SSV (پوشه ICT)"
        " جهت بررسی و تأیید ارسال می‌گردد:",
        *(f"- استان {p}: {len(sites[p])} سایت، {villages[p]} روستا" for p in sites),
        "", f"پیوست: {zip_name(number)} (شامل {excel.filename(number)})", "", "با تشکر",
    ]
    return "\n".join(lines)


class _Sink:
    """A write-only target: zipfile then writes a streamable (data descriptor) ZIP."""

    def __init__(self) -> None:
        self.buf = bytearray()

    def write(self, data) -> int:
        self.buf += data
        return len(data)

    def flush(self) -> None:
        pass

    def drain(self) -> bytes:
        data, self.buf = bytes(self.buf), bytearray()
        return data


def stream(number: int, part: int, total: int, sheet: bytes, items: list[Entry]) -> Iterator[bytes]:
    """The part's ZIP, chunk by chunk. Reads files with its own session, since
    it runs after the request's session is closed."""
    sink = _Sink()
    with SessionLocal() as db, zipfile.ZipFile(sink, "w", zipfile.ZIP_STORED, allowZip64=True) as out:
        out.writestr(excel.filename(number), sheet)
        out.writestr("README.txt", readme(number, part, total))
        yield sink.drain()
        for e in items:
            if e.report is None:
                continue
            content = evidence_store.read(db, e.report.stored_path)
            with zipfile.ZipFile(io.BytesIO(content)) as src:
                for rel, info in ict_files(src):
                    with src.open(info) as fh, out.open(e.path + rel, "w", force_zip64=True) as dst:
                        while chunk := fh.read(CHUNK):
                            dst.write(chunk)
                            yield sink.drain()
    yield sink.drain()
