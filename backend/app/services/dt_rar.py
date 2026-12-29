"""A contractor's RAR, rewritten as the ZIP that ``dt_site_zip`` reads.

libarchive reads the RAR once, front to back, so solid archives cost no more
than others and the RAR itself never touches ``/tmp``; only the ZIP does.
Nothing is unpacked to a path, so an entry cannot name its way anywhere.
"""
from __future__ import annotations

import io
import zipfile
from collections.abc import Callable, Iterator
from typing import IO

#: The first bytes of every RAR, old and new.
MAGIC = b"Rar!\x1a\x07"
CANNOT_OPEN = "RAR cannot be opened"
TOO_LARGE = "RAR is too large when opened"


class RarProblem(ValueError):
    """What is wrong with the RAR, in a few words."""


class _Stream(io.RawIOBase):
    """The RAR's pieces as one readable file."""

    def __init__(self, pieces: Iterator[bytes]) -> None:
        self._pieces = pieces
        self._held = memoryview(b"")
        self.failure: Exception | None = None

    def readable(self) -> bool:
        return True

    def readinto(self, buffer) -> int:
        try:
            while not self._held:
                piece = next(self._pieces, None)
                if piece is None:
                    return 0
                self._held = memoryview(piece)
        except Exception as exc:  # raised inside libarchive's C callback it would be lost
            self.failure = exc
            return 0
        count = min(len(buffer), len(self._held))
        buffer[:count] = self._held[:count]
        self._held = self._held[count:]
        return count

    def finish(self) -> None:
        """Read what libarchive left, so every piece is seen; then re-raise."""
        spare = bytearray(1024 * 1024)
        while self.readinto(spare):
            pass
        if self.failure:
            raise self.failure


def _copy(
    stream: _Stream, out: zipfile.ZipFile, target: IO[bytes], wanted: Callable[[str], bool],
    unpacked_limit: int, zip_limit: int,
) -> None:
    import libarchive  # needs the system's libarchive (see the Dockerfile)

    unpacked = 0
    with libarchive.stream_reader(stream) as archive:
        for entry in archive:
            name = entry.pathname
            if not wanted(name):
                continue
            if entry.isdir:
                out.writestr(name.rstrip("/") + "/", b"")
            elif entry.isfile:
                with out.open(name, "w", force_zip64=True) as member:
                    for block in entry.get_blocks():
                        unpacked += len(block)
                        member.write(block)
                        if unpacked > unpacked_limit or target.tell() > zip_limit:
                            raise RarProblem(TOO_LARGE)


def to_zip(
    pieces: Iterator[bytes], target: IO[bytes], *, wanted: Callable[[str], bool],
    unpacked_limit: int, zip_limit: int,
) -> None:
    """Write the wanted entries of the RAR into ``target`` as a ZIP."""
    stream = _Stream(pieces)
    try:
        with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as out:
            _copy(stream, out, target, wanted, unpacked_limit, zip_limit)
    except RarProblem:
        raise
    except Exception as exc:
        stream.finish()
        # ArchiveError: damaged, password or split. UnicodeError: a name libarchive cannot read.
        if type(exc).__name__ == "ArchiveError" or isinstance(exc, UnicodeError):
            raise RarProblem(CANNOT_OPEN) from None
        raise
    stream.finish()
