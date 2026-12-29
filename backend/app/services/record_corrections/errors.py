"""What stops a correction, in words the page shows."""
from __future__ import annotations


class CorrectionError(ValueError):
    def __init__(self, message: str, status: int = 422) -> None:
        super().__init__(message)
        self.status = status
