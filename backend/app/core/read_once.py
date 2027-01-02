"""One answer, asked once while a page is being read (UEP-130).

Home and the Monthly Plan page are built by many small functions, and several
of them ask the database the same question: which villages are a target, which
contractors are expected to have a plan. Each question costs the distance to
the database server, so a page that asks two hundred waits for two hundred.

``reading(db)`` marks a piece of code that only reads. Within it
:func:`read_once` keeps each answer for that session; outside it every call
asks again, so code that writes never sees an old answer.
"""
from __future__ import annotations

from collections.abc import Callable, Hashable, Iterator
from contextlib import contextmanager
from typing import TypeVar

from sqlalchemy.orm import Session

T = TypeVar("T")
_KEPT = "read_once"


@contextmanager
def reading(db: Session) -> Iterator[None]:
    """Keep the answers of :func:`read_once` until this block ends."""
    if _KEPT in db.info:
        yield
        return
    db.info[_KEPT] = {}
    try:
        yield
    finally:
        db.info.pop(_KEPT, None)


def read_once(db: Session, key: Hashable, ask: Callable[[], T]) -> T:
    """``ask()``, or its answer to the same key earlier in this reading.

    The answer is shared, so a caller must not change it."""
    kept = db.info.get(_KEPT)
    if kept is None:
        return ask()
    if key not in kept:
        kept[key] = ask()
    return kept[key]
