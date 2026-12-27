"""Parse CPM's concatenated technology strings into a clean list.

CPM stores requested technologies as a single joined string, e.g.
"2G3G4G", "2G4G", "3G". The health check must ask the subcontractor about
exactly (and only) the requested technologies for each site, so we split
these consistently in one place.
"""
from __future__ import annotations

from functools import lru_cache

# Recognised technology tokens, longest-first isn't needed since each is 2 chars.
KNOWN_TECHNOLOGIES = ("2G", "3G", "4G", "5G")


def parse_technologies(raw: str | None) -> list[str]:
    """Split a concatenated tech string into an ordered list of technologies.

    "2G3G4G" -> ["2G", "3G", "4G"]
    "2G4G"   -> ["2G", "4G"]
    None/""  -> []
    Unknown fragments are ignored rather than raising, so bad data degrades
    gracefully instead of blocking a whole health check.
    """
    return list(_tokens(str(raw))) if raw else []


@lru_cache(maxsize=2048)
def _tokens(raw: str) -> tuple[str, ...]:
    """The work of ``parse_technologies``, once per distinct CPM string.

    A file has a dozen of them and the dashboards ask a hundred thousand
    times. A tuple, so that no caller can change what the next one gets.
    """
    text = raw.upper().replace(" ", "").replace("/", "").replace(",", "")
    found: list[str] = []
    i = 0
    while i < len(text):
        chunk = text[i : i + 2]
        if chunk in KNOWN_TECHNOLOGIES:
            if chunk not in found:
                found.append(chunk)
            i += 2
        else:
            i += 1  # skip an unrecognised character
    return tuple(found)
