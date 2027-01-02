"""Content-addressed storage for every uploaded file, kept in PostgreSQL.

One ICT letter routinely covers a hundred villages, and each of those is a
separate submission. Storing the upload under a per-submission name would put a
hundred identical copies of the same scan in the database and in every backup.
Keying the file by the SHA-256 of its contents instead means the second and
subsequent uploads of the same document cost one metadata row and no bytes.

Since UEP-20 the bytes live in the ``stored_files`` table, not on a disk
volume: the application keeps no state of its own, and the one database backup
covers filings and their letters together. Writes happen inside the caller's
transaction, so a filing that rolls back leaves no orphan file behind.

The corollary matters: **deleting an evidence row must not delete the file**,
because other submissions may still reference the same hash.

Types are checked by reading the file's leading bytes, not by trusting its
extension. An extension is a claim by whoever uploaded the file; the magic
number is a property of the bytes.
"""
from __future__ import annotations

import hashlib
import io
import os
import re
from collections.abc import Iterator
from email.parser import BytesHeaderParser
from pathlib import Path, PurePosixPath

from sqlalchemy import LargeBinary, delete, exists, func, or_, select, text, update
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.models.acceptance import CpmImportBatch
from app.models.acceptance_workflow import AcceptanceEvidence
from app.models.budget import BudgetFile
from app.models.cpm_comparison import CpmComparison
from app.models.data_import import ImportBatch
from app.models.health_check import HcTask
from app.models.stored_file import StoredFile
from app.models.submission import SubmissionLetterFile
from app.models.workitem import DriveTestEvidence, DriveTestReport

# DOCX and XLSX are ZIP containers, so they share the ZIP signature. That means
# a ZIP renamed to .docx passes this check; the point of the check is to stop a
# script or an HTML page being served back to a browser as a document, which it
# does. Deeper validation would mean opening the container, which is not worth
# it for a scan attached to a letter.
_ZIP_MAGIC = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")

# An Outlook .msg is an OLE compound file.
_OLE_MAGIC = (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1",)

# extension -> (human label, accepted magic-byte prefixes)
ALLOWED_TYPES: dict[str, tuple[str, tuple[bytes, ...]]] = {
    "pdf": ("PDF document", (b"%PDF",)),
    "jpg": ("JPEG image", (b"\xff\xd8\xff",)),
    "jpeg": ("JPEG image", (b"\xff\xd8\xff",)),
    "png": ("PNG image", (b"\x89PNG\r\n\x1a\n",)),
    "webp": ("WebP image", (b"RIFF",)),
    "docx": ("Word document", _ZIP_MAGIC),
    "xlsx": ("Excel workbook", _ZIP_MAGIC),
    # An authority's answer often arrives by email (UEP-16). An .eml has no
    # magic number; its headers are parsed instead (see :func:`_check_eml`).
    "eml": ("Email message", ()),
    "msg": ("Outlook message", _OLE_MAGIC),
    # UEP-35: a letter scan may be a phone photo or a scanner's TIFF, and an
    # attachment may be an old Excel, a CSV or a ZIP of several files.
    "heic": ("HEIC image", ()),
    "heif": ("HEIF image", ()),
    "tif": ("TIFF image", (b"II*\x00", b"MM\x00*")),
    "tiff": ("TIFF image", (b"II*\x00", b"MM\x00*")),
    "xls": ("Excel 97-2003 workbook", _OLE_MAGIC),
    "csv": ("CSV file", ()),
    "zip": ("ZIP archive", _ZIP_MAGIC),
}

#: HEIC/HEIF carry ``ftyp`` + a brand at byte 4, not a prefix.
_HEIF_BRANDS = (b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"mif1", b"msf1")

# What the upload box tells the user it accepts.
ACCEPTED_EXTENSIONS = sorted(ALLOWED_TYPES)

# Beyond this, a submission is being used as a filing cabinet.
MAX_FILES_PER_SUBMISSION = 10

# Every stored path starts with this. It named a folder on the old uploads
# volume; it is kept so rows written before and after UEP-20 look the same.
_SUBDIR = "acceptance"

#: Every model column that points at a stored file by its SHA-256. The cleanup
#: job, the one-time migration and the reference checks all read this list --
#: nobody repeats it -- and tests/test_file_references_complete.py fails if a
#: model gains a ``stored_path`` or ``*sha256`` column that is not in it.
FILE_REFERENCES = (
    AcceptanceEvidence.sha256,
    DriveTestEvidence.sha256,
    # UEP-85: checked, and waiting for its drive test to be sent.
    DriveTestReport.sha256,
    SubmissionLetterFile.sha256,
    # UEP-130: the file of a whole site in the health check.
    HcTask.file_sha256,
    CpmImportBatch.source_sha256,
    # UEP-29: the uploaded Data import file, kept (retained) for History.
    ImportBatch.file_sha256,
    # UEP-92: the Excel files behind the Budget page.
    BudgetFile.file_sha256,
    # UEP-113: the CPM file the next one is compared with, also after an erase.
    CpmComparison.source_sha256,
)


class EvidenceError(ValueError):
    """An upload that must be refused, with a message safe to show the user."""


class FileMissing(LookupError):
    """A row points at a file that is not in ``stored_files``."""


# How much is read at a time when streaming an upload off the wire.
_CHUNK = 64 * 1024


def read_capped(source, limit_mb: int | None = None) -> bytes:
    """Read an upload, refusing it the moment it passes the size limit.

    Every upload endpoint used to call ``file.file.read()`` and *then* check the
    length, so a body far larger than the limit was fully in memory before
    anything rejected it. nginx allowed 75 MB while the application accepted 20,
    which meant the rejected bytes were paid for in RAM first, and a handful of
    concurrent uploads could exhaust a single backend container.

    Reading in chunks and stopping at the ceiling costs the same for a
    legitimate file and bounds the illegitimate one. The limit is enforced
    here rather than trusted from nginx, because the backend must be safe on
    its own terms -- nginx is a separate component with a separate config.
    """
    limit = (limit_mb or get_settings().max_upload_mb) * 1024 * 1024
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = source.read(_CHUNK)
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            raise EvidenceError(
                f"File is larger than the {limit // (1024 * 1024)} MB limit"
            )
        chunks.append(chunk)
    return b"".join(chunks)


def safe_filename(filename: str) -> str:
    """Reduce an uploaded filename to something safe to put in a path.

    An uploaded name is a claim by whoever uploaded it, and it reaches
    ``os.path.join``. A name of ``../../app/x.xlsx`` escaped the uploads
    directory entirely -- and /app is owned by the same user the container runs
    as, so an admin account could overwrite application code with it.

    Keeps only the base name, and only characters that cannot mean anything to
    a path.
    """
    # Backslashes first: a browser on Windows can send "C:\\Users\\me\\cpm.xlsx",
    # and os.path.basename on POSIX does not treat those as separators, so the
    # whole string would survive as one "name".
    base = os.path.basename((filename or "").replace("\\", "/")).strip()
    cleaned = "".join(c if (c.isalnum() or c in "._- ") else "_" for c in base)
    # Collapse runs of dots. A ".." left anywhere in the name cannot traverse
    # once the separators are gone, but leaving it there means the next reader
    # has to work that out; removing it means they do not.
    cleaned = re.sub(r"\.{2,}", "_", cleaned).strip(". ")
    return cleaned[:120] or "upload"


def _extension(filename: str) -> str:
    return Path(filename or "").suffix.lower().lstrip(".")


def validate(filename: str, content: bytes, limit_mb: int | None = None) -> str:
    """Check one upload and return its normalised extension.

    Raises :class:`EvidenceError` with a message meant for the person who
    uploaded the file.
    """
    if not content:
        raise EvidenceError("The file is empty")

    limit_mb = limit_mb or get_settings().max_upload_mb
    if len(content) > limit_mb * 1024 * 1024:
        raise EvidenceError(f"File is larger than the {limit_mb} MB limit")

    ext = _extension(filename)
    if ext not in ALLOWED_TYPES:
        raise EvidenceError(
            "Accepted formats: " + ", ".join(ACCEPTED_EXTENSIONS).upper()
        )

    _label, magics = ALLOWED_TYPES[ext]
    if ext == "eml":
        _check_eml(content)
    elif ext in ("heic", "heif"):
        if content[4:8] != b"ftyp" or content[8:12] not in _HEIF_BRANDS:
            raise EvidenceError(f"The file does not look like a real {ext.upper()} file")
    elif ext == "csv":
        _check_csv(content)
    elif not any(content.startswith(m) for m in magics):
        raise EvidenceError(f"The file does not look like a real {ext.upper()} file")
    # WebP is RIFF....WEBP; RIFF alone is also a WAV or an AVI.
    if ext == "webp" and content[8:12] != b"WEBP":
        raise EvidenceError("The file does not look like a real WEBP file")

    return ext


def _check_csv(content: bytes) -> None:
    """A CSV is text: no NUL bytes, readable as UTF-8 (with or without BOM) or
    Windows-1256, and not markup renamed .csv."""
    head = content[:64 * 1024]
    if b"\x00" in head or head.lstrip()[:1] == b"<":
        raise EvidenceError("The file does not look like a real CSV file")
    for encoding in ("utf-8-sig", "cp1256"):
        try:
            head.decode(encoding)
            return
        except UnicodeDecodeError:
            continue
    raise EvidenceError("The file does not look like a real CSV file")


#: Headers at least one of which every real message carries.
_EML_HEADERS = ("from", "date", "subject", "message-id")


def _check_eml(content: bytes) -> None:
    """An .eml is text, so the check is that its header block parses as one.

    Refused: anything that starts with markup (an HTML page renamed .eml), and
    anything whose head holds none of the headers every message carries.
    """
    head = content[:64 * 1024].lstrip()
    if head[:1] == b"<":
        raise EvidenceError("The file does not look like a real EML file")
    try:
        headers = BytesHeaderParser().parsebytes(head)
    except Exception:  # noqa: BLE001 -- any parser failure is "not an email"
        raise EvidenceError("The file does not look like a real EML file") from None
    if not any(headers.get(h) for h in _EML_HEADERS):
        raise EvidenceError("The file does not look like a real EML file")


def put(db: Session, digest: str, ext: str, content: bytes, *, retain: bool) -> None:
    """Insert the bytes once. A file already present costs no bytes.

    One ``INSERT ... ON CONFLICT`` rather than check-then-insert, so two
    requests uploading the same letter at the same moment cannot both insert
    it. On a conflict only ``updated_at`` (and ``retain``, which only ever
    turns on) is touched, never ``content``. That touch matters: it locks the
    row until the caller's transaction ends and restarts the cleanup job's
    grace period, so ``reclaim_uploads`` can never delete an old unreferenced
    file in the instant a new filing starts pointing at it.
    """
    dialect = db.get_bind().dialect.name
    insert = postgresql.insert if dialect == "postgresql" else sqlite.insert
    statement = insert(StoredFile).values(
        sha256=digest, extension=ext, size_bytes=len(content),
        content=content, retain=retain,
    )
    db.execute(
        statement.on_conflict_do_update(
            index_elements=["sha256"],
            set_={
                "updated_at": func.now(),
                "retain": or_(StoredFile.retain, statement.excluded.retain),
            },
        )
    )


def keep_upload(db: Session, ext: str, content: bytes) -> str:
    """Hold an upload for the next step of the same job, so it is sent once.
    Returns its digest. Nothing refers to it yet, so the cleanup job removes it
    unless an import keeps it. Caller commits."""
    digest = hashlib.sha256(content).hexdigest()
    put(db, digest, ext, content, retain=False)
    return digest


def discard(db: Session, digests: list[str]) -> None:
    """Delete held uploads that are done with, unless a row refers to them.
    Caller commits."""
    db.execute(
        delete(StoredFile)
        .where(StoredFile.sha256.in_(digests), StoredFile.retain.is_(False),
               *(~exists().where(column == StoredFile.sha256) for column in FILE_REFERENCES))
        .execution_options(synchronize_session=False)
    )


def read_upload(db: Session, digest: str, extensions: tuple[str, ...]) -> bytes:
    """A held upload of one of these types; ``FileMissing`` if it is gone."""
    content = db.execute(
        select(StoredFile.content).where(StoredFile.sha256 == digest, StoredFile.extension.in_(extensions))
    ).scalar_one_or_none()
    if content is None:
        raise FileMissing(digest)
    return bytes(content)


#: A site's ZIP is up to 250 MB. Read and written this much at a time, it never
#: stands in a worker's memory as a whole.
PIECE_BYTES = 8 * 1024 * 1024
PIECE_TYPE = "part"

_JOIN = text("""
    INSERT INTO stored_files (sha256, extension, size_bytes, content, retain)
    SELECT :digest, :ext, :size, string_agg(f.content, ''::bytea ORDER BY o.n), false
    FROM unnest(CAST(:pieces AS text[])) WITH ORDINALITY AS o(sha, n)
    JOIN stored_files f ON f.sha256 = o.sha
    ON CONFLICT (sha256) DO UPDATE SET updated_at = now()
""")


def _join(db: Session, digest: str, ext: str, size: int, pieces: list[str]) -> None:
    """One stored file made of others, put together by the database."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(_JOIN, {"digest": digest, "ext": ext, "size": size, "pieces": pieces})
    else:
        put(db, digest, ext, b"".join(read_digest(db, piece) for piece in pieces), retain=False)


def store_pieces(db: Session, ext: str, pieces: Iterator[bytes], limit_mb: int) -> dict:
    """Save a file UEP made itself, given in pieces. As :func:`store`: the row
    data for the database, in the caller's transaction."""
    whole, size, held = hashlib.sha256(), 0, []
    for piece in filter(None, pieces):
        size += len(piece)
        if size > limit_mb * 1024 * 1024:
            raise EvidenceError(f"File is larger than the {limit_mb} MB limit")
        whole.update(piece)
        held.append(keep_upload(db, PIECE_TYPE, piece))
    digest = whole.hexdigest()
    if held == [digest]:  # one piece: it is the file
        db.execute(update(StoredFile).where(StoredFile.sha256 == digest).values(extension=ext))
    else:
        _join(db, digest, ext, size, held)
        discard(db, held)
    return {"sha256": digest, "stored_path": stored_path_for(digest, ext), "size_bytes": size, "extension": ext}


class _StoredReader(io.RawIOBase):
    """A stored file that is fetched where it is read. With ``release`` the
    session gives its connection back after each piece: for a download, which
    lasts as long as the other side's connection needs."""

    def __init__(self, db: Session, digest: str, release: bool) -> None:
        self._db, self._digest, self._release, self._at = db, digest, release, 0
        size = db.execute(select(StoredFile.size_bytes).where(StoredFile.sha256 == digest)).scalar_one_or_none()
        if size is None:
            raise FileMissing(digest)
        self.size = size

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        start = {io.SEEK_SET: 0, io.SEEK_CUR: self._at, io.SEEK_END: self.size}[whence]
        self._at = max(0, start + offset)
        return self._at

    def readinto(self, buffer) -> int:
        piece = self._db.execute(
            select(func.substr(StoredFile.content, self._at + 1, len(buffer), type_=LargeBinary))
            .where(StoredFile.sha256 == self._digest)
        ).scalar_one_or_none()
        if self._release:
            self._db.rollback()
        if piece is None:
            raise FileMissing(self._digest)
        buffer[:len(piece)] = piece
        self._at += len(piece)
        return len(piece)


def open_file(db: Session, stored_path: str, *, release: bool = False) -> io.BufferedReader:
    """A stored file to read from, without loading it. Raises :class:`FileMissing`."""
    return io.BufferedReader(_StoredReader(db, digest_of(stored_path), release), PIECE_BYTES)


def chunks(stored_path: str) -> Iterator[bytes]:
    """A stored file for a download. Has its own session, since it runs after
    the request's session is closed."""
    with SessionLocal() as db, open_file(db, stored_path, release=True) as source:
        while piece := source.read(1024 * 1024):
            yield piece


def sizes(db: Session, digests) -> dict[str, int]:
    """Size in bytes of each of these files, without loading any of them."""
    wanted = [digest for digest in set(digests) if digest]
    if not wanted:
        return {}
    return dict(db.execute(
        select(StoredFile.sha256, StoredFile.size_bytes).where(StoredFile.sha256.in_(wanted))
    ).all())


def stored_path_for(digest: str, ext: str) -> str:
    """The path written to referencing rows: ``acceptance/aa/bb/<digest>.<ext>``.

    Nothing on disk any more; the format is kept so old and new rows are
    identical and a rollback stays possible.
    """
    return "/".join((_SUBDIR, digest[:2], digest[2:4], f"{digest}.{ext}"))


def store(db: Session, filename: str, content: bytes, limit_mb: int | None = None) -> dict:
    """Validate and save one upload. Returns the row data for the database.

    Writes in the caller's transaction (``db``) and does not commit: the file
    is kept only if the filing that references it is.
    """
    ext = validate(filename, content, limit_mb)
    digest = hashlib.sha256(content).hexdigest()
    put(db, digest, ext, content, retain=False)
    return {
        "sha256": digest,
        "stored_path": stored_path_for(digest, ext),
        "size_bytes": len(content),
        "extension": ext,
    }


def store_retained(db: Session, ext: str, content: bytes) -> str:
    """Keep a file forever (CPM workbooks). Returns its digest.

    The workbook is validated by the importer, not here: it is an .xlsx or an
    .xls, and it has just been parsed successfully.
    """
    digest = hashlib.sha256(content).hexdigest()
    put(db, digest, ext[:8], content, retain=True)
    return digest


_DIGEST = re.compile(r"^[0-9a-f]{64}$")


def retain(db: Session, digests: list[str]) -> None:
    """Keep these stored files for good, for a record no column in
    ``FILE_REFERENCES`` names (a recovery's files live in its event)."""
    if digests:
        db.execute(update(StoredFile).where(StoredFile.sha256.in_(digests)).values(retain=True))


def digest_of(stored_path: str) -> str:
    """The SHA-256 a stored path names (its file-name stem)."""
    digest = PurePosixPath((stored_path or "").replace("\\", "/")).stem.lower()
    if not _DIGEST.match(digest):
        raise FileMissing(stored_path)
    return digest


def read_digest(db: Session, digest: str) -> bytes:
    content = db.execute(
        select(StoredFile.content).where(StoredFile.sha256 == digest)
    ).scalar_one_or_none()
    if content is None:
        raise FileMissing(digest)
    return bytes(content)


def read(db: Session, stored_path: str) -> bytes:
    """The bytes of a stored file. Raises :class:`FileMissing` if absent."""
    return read_digest(db, digest_of(stored_path))


# The type each validated extension is served back as. Keyed by what the magic
# bytes proved, so the value never came from the uploader.
_MEDIA_TYPES = {
    "pdf": "application/pdf",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
    "docx": (
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ),
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "eml": "message/rfc822",
    "msg": "application/vnd.ms-outlook",
    "heic": "image/heic",
    "heif": "image/heif",
    "tif": "image/tiff",
    "tiff": "image/tiff",
    "xls": "application/vnd.ms-excel",
    "csv": "text/csv",
    "zip": "application/zip",
}

#: UEP-35: what a letter's files may be. Scan = the letter itself (a PDF or a
#: picture); attachment = data sent with it. Both optional; at most
#: MAX_FILES_PER_SUBMISSION files on one letter.
SCAN_EXTENSIONS = frozenset({"pdf", "jpg", "jpeg", "png", "webp", "heic", "heif", "tif", "tiff"})
ATTACHMENT_EXTENSIONS = frozenset({"xls", "xlsx", "csv", "zip"})


def letter_file_kind(stored_path: str) -> str | None:
    """``scan``, ``attachment`` or None for a type a letter does not take."""
    ext = _extension(stored_path)
    if ext in SCAN_EXTENSIONS:
        return "scan"
    if ext in ATTACHMENT_EXTENSIONS:
        return "attachment"
    return None

#: How the evidence viewer shows each type (UEP-16): its tag and its renderer.
KIND_PDF = "pdf"
KIND_IMAGE = "image"
KIND_EMAIL = "email"
KIND_FILE = "file"
_KINDS = {
    "pdf": KIND_PDF,
    "jpg": KIND_IMAGE, "jpeg": KIND_IMAGE, "png": KIND_IMAGE, "webp": KIND_IMAGE,
    "eml": KIND_EMAIL, "msg": KIND_EMAIL,
}

#: Served inline (the viewer draws them); everything else downloads.
INLINE_KINDS = frozenset({KIND_PDF, KIND_IMAGE})


def kind_for(stored_path: str) -> str:
    return _KINDS.get(_extension(stored_path), KIND_FILE)


def extension_of(stored_path: str) -> str:
    return _extension(stored_path)


def media_type_for(stored_path: str) -> str:
    """The Content-Type to serve a stored blob as.

    Read from the stored path, whose extension was set by :func:`validate` from
    the file's magic bytes -- never from the Content-Type header the uploader
    supplied.
    """
    return _MEDIA_TYPES.get(_extension(stored_path), "application/octet-stream")
