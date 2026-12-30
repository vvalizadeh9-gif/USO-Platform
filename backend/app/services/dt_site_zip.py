"""One ZIP or RAR for a whole site, as the contractor makes it:

    <Site ID>/ICT/<village ID_village name>/{Log file, KML, Report}/...
    <Site ID>/MTN/...                                   (left out)

It is sent in small parts, so a lost connection costs one part and no request
is near the server's body limit. A RAR is first rewritten
as a ZIP (``dt_rar``). UEP then cuts it into one ZIP per village,
checks each village's Excel report against Resolution 283, and keeps the
reports exactly as ``dt_ssv`` keeps a single village's. They are kept only when
every village passes: the contractor uploads one ZIP again, never a village.
"""
from __future__ import annotations

import hashlib
import itertools
import re
import tempfile
import zipfile
from collections.abc import Iterator
from datetime import datetime, timezone
from typing import IO

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.reference import User
from app.models.workitem import DriveTestReport, Village, WorkItem
from app.services import dt_rar, dt_report_check, dt_ssv, evidence_store
from app.services.submissions import package
from app.services.tech_parser import parse_technologies

#: The largest piece of a ZIP one request may carry.
PART_MB = 16
#: The type a held piece is stored as. "zip": the same bytes were once a village's report.
PART_TYPES = ("part", "zip")
#: What a village folder must hold: folder name without spaces -> as shown.
REQUIRED_FOLDERS = {"logfile": "Log file", "kml": "KML", "report": "Report"}
#: A ZIP may unpack to this many times the upload limit, and no more.
MAX_UNPACKED_TIMES = 4
#: The ZIP made from a RAR may be this much of the upload limit: it is on /tmp,
#: which one upload per worker has to share.
MAX_REZIPPED = 1.2
CHUNK = 1024 * 1024
NOT_A_ZIP = "ZIP cannot be opened"
EXPIRED = "Upload the ZIP again"


class SiteZipProblem(ValueError):
    """What is wrong with the ZIP or with one village in it, in a few words."""


def receive_part(db: Session, file: UploadFile) -> str:
    try:
        content = evidence_store.read_capped(file.file, PART_MB)
    except evidence_store.EvidenceError as exc:
        raise HTTPException(413, str(exc)) from None
    digest = evidence_store.keep_upload(db, PART_TYPES[0], content)
    db.commit()
    return digest


def _pieces(db: Session, parts: list[str], digest_of_file) -> Iterator[bytes]:
    """The upload's parts in order, adding each to its fingerprint."""
    limit_mb = get_settings().max_site_zip_mb
    size = 0
    for digest in parts:
        try:
            content = evidence_store.read_upload(db, digest, PART_TYPES)
        except evidence_store.FileMissing:
            raise HTTPException(409, EXPIRED) from None
        size += len(content)
        if size > limit_mb * 1024 * 1024:
            raise HTTPException(422, f"ZIP larger than {limit_mb} MB")
        digest_of_file.update(content)
        yield content


def _under_ict(name: str) -> bool:
    return "ict" in (p.strip().lower() for p in name.replace("\\", "/").split("/"))


def _assemble(db: Session, parts: list[str], target: IO[bytes]) -> str:
    """The upload, as a ZIP, into ``target``; answers with its fingerprint."""
    digest_of_file = hashlib.sha256()
    pieces = _pieces(db, parts, digest_of_file)
    first = next(pieces, b"")
    whole = itertools.chain([first], pieces)
    if first.startswith(dt_rar.MAGIC):
        limit = get_settings().max_site_zip_mb * 1024 * 1024
        dt_rar.to_zip(whole, target, wanted=_under_ict,
                      unpacked_limit=MAX_UNPACKED_TIMES * limit, zip_limit=int(MAX_REZIPPED * limit))
    else:
        for piece in whole:
            target.write(piece)
    target.seek(0)
    return digest_of_file.hexdigest()


def _path(info: zipfile.ZipInfo) -> list[str]:
    """The entry's folders and name. Names without the UTF-8 flag are read back
    as UTF-8 where they are (Persian village names)."""
    name = info.filename
    if not info.flag_bits & 0x800:
        try:
            name = name.encode("cp437").decode("utf-8")
        except (UnicodeDecodeError, UnicodeEncodeError):
            pass
    return [p.strip() for p in name.replace("\\", "/").split("/") if p.strip() not in ("", ".", "..")]


def _junk(path: list[str]) -> bool:
    return not path or "__MACOSX" in path or path[-1].startswith("~$") or path[-1] in ("Thumbs.db", ".DS_Store", "desktop.ini")


Files = list[tuple[list[str], zipfile.ZipInfo]]


def _village_folders(archive: zipfile.ZipFile) -> dict[str, Files]:
    """folder under ICT -> (path below it, entry) of each of its files."""
    found: dict[str, Files] = {}
    has_ict = False
    for info in archive.infolist():
        path = _path(info)
        low = [p.lower() for p in path]
        if _junk(path) or "ict" not in low:
            continue
        has_ict = True
        below = path[low.index("ict") + 1:]
        if not info.is_dir() and len(below) > 1:
            found.setdefault(below[0], []).append((below[1:], info))
    if not has_ict:
        raise SiteZipProblem("ICT folder missing")
    return found


def _folder_of(folders: dict[str, Files], village: Village) -> str:
    code = village.village_code or ""
    named = [f for f in folders if code and (f == code or re.match(rf"{re.escape(code)}[_\- ]", f))]
    if not named:
        raise SiteZipProblem("Wrong folder name")
    return sorted(named)[0]


def _reports_in(files: Files) -> list[zipfile.ZipInfo]:
    """The Excel files of the Report folder, once all three folders are there."""
    held: dict[str, list[zipfile.ZipInfo]] = {}
    for path, info in files:
        if len(path) > 1:
            held.setdefault(path[0].lower().replace(" ", "").replace("_", ""), []).append(info)
    for key, shown in REQUIRED_FOLDERS.items():
        if key not in held:
            raise SiteZipProblem(f"{shown} folder missing")
    workbooks = [i for i in held["report"] if i.filename.lower().endswith(".xlsx")]
    if not workbooks:
        raise SiteZipProblem("Excel report missing")
    return workbooks[:dt_report_check.MAX_WORKBOOKS]


def _check(archive: zipfile.ZipFile, workbooks: list[zipfile.ZipInfo], wi: WorkItem, village: Village) -> dict:
    """The Resolution 283 result of one village; of several forms the worst."""
    limit = get_settings().max_report_mb * 1024 * 1024
    results, problem = [], None
    for info in workbooks:
        if info.file_size > limit:
            raise SiteZipProblem("Excel report too large")
        try:
            results.append(dt_report_check.check(
                archive.read(info), "xlsx", village_code=village.village_code,
                technologies=parse_technologies(wi.requested_technology), limit=limit))
        except dt_report_check.ReportProblem as exc:
            problem = str(exc)
    if not results:
        raise SiteZipProblem(problem or "Excel report missing")
    return next((r for r in results if r["status"] == dt_report_check.RED), results[0])


def _village_zip(archive: zipfile.ZipFile, folder: str, files: Files) -> Iterator[bytes]:
    """The village's own ZIP, under ``ict`` so the ICT package finds its files,
    in pieces: it can be as large as the upload."""
    sink = package.Sink()
    with zipfile.ZipFile(sink, "w", zipfile.ZIP_DEFLATED, compresslevel=1) as village_zip:
        for path, info in files:
            with archive.open(info) as source, village_zip.open("/".join(["ict", folder, *path]), "w", force_zip64=True) as target:
                while chunk := source.read(CHUNK):
                    target.write(chunk)
                    if len(sink.buf) >= evidence_store.PIECE_BYTES:
                        yield sink.drain()
    yield sink.drain()


def _inspect(archive: zipfile.ZipFile, wi: WorkItem, villages: dict[int, Village]) -> list[dict]:
    """Each village's folder and result, or what is wrong with it."""
    folders = _village_folders(archive)
    limit = MAX_UNPACKED_TIMES * get_settings().max_site_zip_mb * 1024 * 1024
    if sum(info.file_size for files in folders.values() for _, info in files) > limit:
        raise SiteZipProblem("ZIP is too large when opened")
    out = []
    for village in villages.values():
        try:
            folder = _folder_of(folders, village)
            result = _check(archive, _reports_in(folders[folder]), wi, village)
            out.append({"village_id": village.id, "folder": folder, "files": folders[folder], "check": result})
        except SiteZipProblem as exc:
            out.append({"village_id": village.id, "error": str(exc)})
    return out


def _keep(db: Session, wi: WorkItem, user: User, village_id: int, folder: str, content: Iterator[bytes], result: dict,
          now: datetime) -> None:
    result["folder"] = folder
    stored = evidence_store.store_pieces(db, "zip", content, get_settings().max_site_zip_mb)
    db.add(DriveTestReport(
        work_item_id=wi.id, village_id=village_id, sha256=stored["sha256"], stored_path=stored["stored_path"],
        original_filename=f"{folder}.zip"[-255:], content_type="application/zip",
        size_bytes=stored["size_bytes"], uploaded_by=user.id, uploaded_at=now, report_check=result,
    ))


def _passed(found: dict) -> bool:
    return found.get("check", {}).get("status") == dt_report_check.GREEN


def finish(db: Session, wi: WorkItem, villages: dict[int, Village], parts: list[str], user: User) -> dict:
    """Put the parts together, check every village and, when all pass, keep them."""
    # One ZIP at a time in each worker: it is on the memory-backed /tmp.
    with dt_ssv.upload_slot, tempfile.TemporaryFile() as held:
        try:
            fingerprint = _assemble(db, parts, held)
        except dt_rar.RarProblem as exc:
            raise HTTPException(422, str(exc)) from None
        now = datetime.now(timezone.utc)
        audit = {"sent_by": user.full_name, "checked_at": now.isoformat(), "rules": dt_report_check.RULES,
                 "sha256": fingerprint}
        try:
            with zipfile.ZipFile(held) as archive:
                found = _inspect(archive, wi, villages)
                for f in found:
                    if "check" in f:
                        f["check"]["audit"] = audit
                for village_id in villages:
                    dt_ssv.drop(db, village_id)
                if all(_passed(f) for f in found):
                    for f in found:
                        content = _village_zip(archive, f["folder"], f["files"])
                        _keep(db, wi, user, f["village_id"], f["folder"], content, f["check"], now)
        except SiteZipProblem as exc:
            raise HTTPException(422, str(exc)) from None
        except (zipfile.BadZipFile, RuntimeError, NotImplementedError, evidence_store.EvidenceError):
            raise HTTPException(422, NOT_A_ZIP) from None
        evidence_store.discard(db, parts)
        db.commit()
    return {"villages": [{"village_id": f["village_id"], "check": f.get("check"), "error": f.get("error")} for f in found]}
