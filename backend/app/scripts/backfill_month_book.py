"""Freeze every closed Month book month that has no row yet (UEP-48).

Run once after the deploy::

    python -m app.scripts.backfill_month_book

Months from Farvardin 1404 to the last closed month are computed from today's
data and saved with ``backfilled: true``; the page says "Rebuilt on <date>"
for them. A month that already has a row is left alone, so running it twice
changes nothing.
"""
from __future__ import annotations

import logging

from app.core.database import SessionLocal
from app.services.month_book import store

log = logging.getLogger("uep.month_book.backfill")


def main() -> list[str]:
    db = SessionLocal()
    try:
        done = store.backfill(db)
        db.commit()
    finally:
        db.close()
    print(f"Month book: {len(done)} months rebuilt: {', '.join(done) or 'none'}")
    return done


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    main()
