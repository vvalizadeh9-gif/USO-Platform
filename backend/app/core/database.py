"""Database engine, session factory and declarative base.

Uses SQLAlchemy 2.0 style (typed, ``DeclarativeBase``).
"""
from collections.abc import Generator
from datetime import datetime

from sqlalchemy import DateTime, create_engine, event, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

from app.core.config import get_settings

settings = get_settings()

# A URL object built in app/core/config.py from DATABASE_URL or the DB_* parts
# (UEP-23); passing the object rather than a string keeps the password out of
# anything that renders it.
engine = create_engine(
    settings.sqlalchemy_url,
    pool_pre_ping=True,  # transparently recover dropped connections
    future=True,
)


@event.listens_for(engine, "connect")
def _limit_connection(connection, _record) -> None:
    """Time limits for every PostgreSQL connection of the application.

    ``jit`` off: PostgreSQL compiles a query it expects to be long, which took
    0.3 s of the 0.4 s that Home's largest query needed.
    """
    if engine.dialect.name != "postgresql":
        return
    limits = {
        "statement_timeout": settings.db_statement_timeout_seconds,
        "lock_timeout": settings.db_lock_timeout_seconds,
        "idle_in_transaction_session_timeout": settings.db_idle_transaction_timeout_seconds,
    }
    with connection.cursor() as cursor:
        cursor.execute("SET jit = off")
        for name, seconds in limits.items():
            cursor.execute(f"SET {name} = {int(seconds) * 1000}")
    connection.commit()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """Declarative base with common audit timestamp columns.

    Every table inherits ``created_at`` and ``updated_at`` automatically,
    avoiding repetition across models (DRY).
    """

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


def get_db() -> Generator:
    """FastAPI dependency that yields a database session and closes it."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
