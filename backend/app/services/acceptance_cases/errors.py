"""The one refusal every acceptance-case action answers with."""
from __future__ import annotations


class UpdateError(Exception):
    """Nothing was saved; ``errors`` names every field and village at fault."""

    def __init__(self, message: str, errors: list[dict] | None = None, status: int = 400):
        super().__init__(message)
        self.message = message
        self.errors = errors or []
        self.status = status
