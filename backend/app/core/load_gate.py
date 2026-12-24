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

The two limits together stay under the database pool (``core/database.py``), so
a request that got in always finds a connection. A request still waiting after
``request_wait_seconds`` is told to try again.
"""
from __future__ import annotations

import asyncio

from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import get_settings

BUSY = "UEP is very busy right now. Please try again in a minute."
UPLOADS_BUSY = "Many files are being uploaded right now. Please try again in a minute."
#: Kubernetes asks these; an answer that waits would look like a dead pod.
UNGATED = "/api/health"


class LoadGateMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        settings = get_settings()
        self.app = app
        self.wait_seconds = settings.request_wait_seconds
        self.requests = asyncio.Semaphore(settings.max_requests_at_once)
        self.uploads = asyncio.Semaphore(settings.max_uploads_at_once)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"].startswith(UNGATED):
            await self.app(scope, receive, send)
            return
        is_upload = Headers(scope=scope).get("content-type", "").startswith("multipart/")
        line, busy = (self.uploads, UPLOADS_BUSY) if is_upload else (self.requests, BUSY)
        try:
            await asyncio.wait_for(line.acquire(), self.wait_seconds)
        except TimeoutError:
            response = JSONResponse({"detail": busy}, status_code=503, headers={"Retry-After": "30"})
            await response(scope, receive, send)
            return
        try:
            await self.app(scope, receive, send)
        finally:
            line.release()
