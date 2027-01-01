"""How much one worker process takes on at the same time.

Every request used to start at once. With 60 people that was 60 half-built
pages in memory, each holding or waiting for a database connection: the
process was killed for its memory, or requests ended in "QueuePool limit".
Building them a few at a time finishes no later, because one process runs one
request's Python at a time anyway, and the rest wait outside with nothing in
memory.

Uploads wait in a line of their own. They take as long as the sender's
connection does, so in the common line a few slow ones would hold up every
page; and each keeps its file in the memory-backed /tmp until it is stored.

Checking a site's ZIP and sending a large file have their own lines too: one
takes many seconds, the other as long as the receiver's connection, and in the
common line fifteen contractors at once would leave no place for a page.

The first two limits together stay under the database pool (``core/database.py``), so
a request that got in always finds a connection. A request still waiting after
``request_wait_seconds`` is told to try again.
"""
from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import get_settings

BUSY = "UEP is very busy right now. Please try again in a minute."
UPLOADS_BUSY = "Many files are being uploaded right now. Please try again in a minute."
#: Kubernetes asks these; an answer that waits would look like a dead pod.
UNGATED = "/api/health"


_CHECK = re.compile(r"/work-items/\d+/site-zip$")
_DOWNLOAD = re.compile(r"/(drive-tests/\d+/ssv\.zip|drive-tests/evidence/\d+/download"
                       r"|submissions/packages/[^/]+|submissions/share/zip|backup-files/\d+/download)$")
_RAW_UPLOAD = re.compile(r"/backup-files/restore/\d+/parts/\d+$")


@dataclass(frozen=True)
class Line:
    """Places for one kind of request, and how long the next may wait for one."""

    places: asyncio.Semaphore
    wait_seconds: int
    busy: str


class LoadGateMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        settings = get_settings()
        self.app = app
        wait = settings.request_wait_seconds
        self.requests = Line(asyncio.Semaphore(settings.max_requests_at_once), wait, BUSY)
        self.uploads = Line(asyncio.Semaphore(settings.max_uploads_at_once), wait, UPLOADS_BUSY)
        self.downloads = Line(asyncio.Semaphore(settings.max_downloads_at_once), wait, BUSY)
        self.checks = Line(asyncio.Semaphore(1), settings.check_wait_seconds, UPLOADS_BUSY)

    def _line_for(self, scope: Scope) -> Line:
        if (Headers(scope=scope).get("content-type", "").startswith("multipart/")
                or _RAW_UPLOAD.search(scope["path"])):
            return self.uploads
        if _CHECK.search(scope["path"]):
            return self.checks
        return self.downloads if _DOWNLOAD.search(scope["path"]) else self.requests

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"].startswith(UNGATED):
            await self.app(scope, receive, send)
            return
        line = self._line_for(scope)
        try:
            await asyncio.wait_for(line.places.acquire(), line.wait_seconds)
        except TimeoutError:
            response = JSONResponse({"detail": line.busy}, status_code=503, headers={"Retry-After": "30"})
            await response(scope, receive, send)
            return
        try:
            await self.app(scope, receive, send)
        finally:
            line.places.release()
