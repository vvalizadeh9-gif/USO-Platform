"""Site ZIPs of 150 to 250 MB: read and written in pieces, sent past nginx's
/tmp, and never in the way of a page."""
import hashlib
import io
import os
import sys
import zipfile

import pytest

DB = "/tmp/uep_large_files_pytest.db"
os.environ["DATABASE_URL"] = f"sqlite:///{DB}"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import SessionLocal  # noqa: E402
from app.core.load_gate import LoadGateMiddleware  # noqa: E402
from app.core.streaming import disposition, send_file  # noqa: E402
from app.models.stored_file import StoredFile  # noqa: E402
from app.services import evidence_store  # noqa: E402
from tests.conftest import create_schema  # noqa: E402


@pytest.fixture(scope="module", autouse=True)
def schema():
    if os.path.exists(DB):
        os.remove(DB)
    create_schema()


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


def _zip() -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr("ict/a.nmf", os.urandom(300_000))
        archive.writestr("ict/b.nmf", os.urandom(300_000))
    return out.getvalue()


def test_a_file_stored_in_pieces_is_the_same_file(db):
    content = _zip()
    # The second and third piece are the same bytes.
    pieces = [content, b"x" * 1000, b"x" * 1000, b"", b"end"]
    whole = b"".join(pieces)
    stored = evidence_store.store_pieces(db, "zip", iter(pieces), limit_mb=1)
    db.commit()
    assert stored["sha256"] == hashlib.sha256(whole).hexdigest() and stored["size_bytes"] == len(whole)
    assert evidence_store.read(db, stored["stored_path"]) == whole
    assert not db.query(StoredFile).filter(StoredFile.extension == evidence_store.PIECE_TYPE).count()


def test_a_file_of_one_piece_keeps_its_type(db):
    stored = evidence_store.store_pieces(db, "zip", iter([b"PK one piece"]), limit_mb=1)
    db.commit()
    assert db.get(StoredFile, stored["sha256"]).extension == "zip"


def test_a_file_over_the_limit_is_refused(db):
    with pytest.raises(evidence_store.EvidenceError):
        evidence_store.store_pieces(db, "zip", iter([b"a" * 700_000, b"b" * 700_000]), limit_mb=1)
    db.rollback()


def test_a_stored_zip_is_opened_without_reading_it_whole(db, monkeypatch):
    monkeypatch.setattr(evidence_store, "PIECE_BYTES", 50_000)
    content = _zip()
    stored = evidence_store.store(db, "a.zip", content)
    db.commit()
    with evidence_store.open_file(db, stored["stored_path"]) as file, zipfile.ZipFile(file) as archive:
        assert archive.testzip() is None and archive.namelist() == ["ict/a.nmf", "ict/b.nmf"]
    assert b"".join(evidence_store.chunks(stored["stored_path"])) == content
    with pytest.raises(evidence_store.FileMissing):
        evidence_store.open_file(db, "acceptance/00/00/" + "0" * 64 + ".zip")


def test_a_download_is_not_kept_by_nginx_and_may_have_a_persian_name():
    response = send_file(iter([b"x"]), "252416_ده.zip", size=1)
    assert response.headers["x-accel-buffering"] == "no" and response.headers["content-length"] == "1"
    assert response.headers["content-disposition"].endswith("filename*=UTF-8''252416_%D8%AF%D9%87.zip")
    assert disposition('a"b.zip') == "attachment; filename=\"a'b.zip\""


def test_a_letter_with_a_persian_name_can_be_opened():
    from fastapi import Response

    from app.services.evidence_files import file_headers

    response = Response(b"%PDF", headers=file_headers("نامه.pdf", inline=True))
    assert response.headers["content-disposition"].startswith("inline; filename=\"____.pdf\"; filename*=UTF-8''%D9%86")


@pytest.mark.parametrize("path, line", [
    ("/api/v1/work-items/7/site-zip", "checks"), ("/api/v1/drive-tests/7/ssv.zip", "downloads"),
    ("/api/v1/drive-tests/evidence/7/download", "downloads"), ("/api/v1/submissions/packages/abc", "downloads"),
    ("/api/v1/submissions/share/zip", "downloads"), ("/api/v1/drive-tests/my/queue", "requests"),
])
def test_long_work_waits_in_its_own_line(path, line):
    gate = LoadGateMiddleware(app=None)
    assert gate._line_for({"type": "http", "path": path, "headers": []}) is getattr(gate, line)
    upload = {"type": "http", "path": path, "headers": [(b"content-type", b"multipart/form-data; boundary=x")]}
    assert gate._line_for(upload) is gate.uploads
