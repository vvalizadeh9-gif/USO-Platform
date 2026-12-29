"""One value that changed, as the history and the audit log keep it."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Change:
    name: str
    was: str
    now: str
    village_id: int | None = None

    def out(self) -> dict[str, str]:
        return {"name": self.name, "from": self.was or "Empty", "to": self.now or "Empty"}
