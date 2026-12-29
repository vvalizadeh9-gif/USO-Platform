"""Answers that send a file: its name, and a large one while it is read.

``X-Accel-Buffering: no`` tells nginx to pass the file on as it comes. Without
it nginx keeps what the browser has not taken yet in its own /tmp, 64 MB on
Kubernetes, and cuts the download off when that is full.
"""
from __future__ import annotations

from collections.abc import Iterator
from urllib.parse import quote

from fastapi.responses import StreamingResponse


def disposition(filename: str, kind: str = "attachment") -> str:
    """The Content-Disposition of a file. A header holds Latin letters only, so
    any other name, a Persian one for example, goes along encoded (RFC 6266)."""
    name = filename.replace('"', "'").replace("\r", "").replace("\n", "")
    if name.isascii():
        return f'{kind}; filename="{name}"'
    plain = name.encode("ascii", "replace").decode().replace("?", "_")
    return f"{kind}; filename=\"{plain}\"; filename*=UTF-8''{quote(name)}"


def send_file(
    chunks: Iterator[bytes], filename: str, media_type: str = "application/zip", size: int | None = None,
) -> StreamingResponse:
    headers = {"Content-Disposition": disposition(filename), "X-Content-Type-Options": "nosniff",
               "X-Accel-Buffering": "no"}
    if size is not None:
        headers["Content-Length"] = str(size)
    return StreamingResponse(chunks, media_type=media_type, headers=headers)
