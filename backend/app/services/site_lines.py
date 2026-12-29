"""Reading a pasted list of sites, "Site ID-Site type" on each line (UEP-114).

People paste from Excel, mail and chat, so a line is read generously: Persian
digits, any dash or space between the two parts, any letter case, "New" for
"New site". Site IDs themselves may hold a dash ("No Site ID-2417001"), so
every cut of the line is a possible ID and the longest one UEP knows wins.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from app.services.cpm_columns import normalize_persian

_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_DASHES = re.compile(r"[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]")
_GAP = re.compile(r"[\s\-_/|:]+")
_NOT_A_WORD = re.compile(r"[\W_]+")


@dataclass(frozen=True, slots=True)
class SiteLine:
    text: str
    #: (possible site ID, the rest as a type key), the longest ID first.
    cuts: tuple[tuple[str, str], ...]


def type_key(text: str | None) -> str:
    """"New Site", "new-site" and "NEW" are one type."""
    return _NOT_A_WORD.sub("", (text or "").casefold()).removesuffix("site")


def read_line(text: str) -> SiteLine:
    line = _DASHES.sub("-", (normalize_persian(text) or "").translate(_DIGITS)).strip(" -").upper()
    cuts = [(line, "")]
    cuts += [(line[:gap.start()], type_key(line[gap.end():])) for gap in _GAP.finditer(line)]
    return SiteLine(text, tuple(sorted(cuts, key=lambda cut: -len(cut[0]))))
