"""A CPM workbook made in a test, row by row (UEP-113, UEP-117)."""
from __future__ import annotations

import io

import pandas as pd

from app.services import cpm_columns as C

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
KERMAN, FARS = "کرمان", "فارس"
TARGET, SATELLITE = "هدف", "اقماری"
DESIGN, LAUNCHED, ON_AIR = "طراحی", "راه_اندازی_موقت", "راه_اندازی_دائم"
WIDTH = 70
HEADER = [f"c{i}" for i in range(WIDTH)]
for _field, _at in {**C.COL, **C.COL_HISTORY}.items():
    HEADER[_at] = C.HEADERS[_field]


def row_of(site, village, *, site_type="New Site", province=KERMAN, flag=TARGET, tech="2G3G4G", stage=DESIGN, **more) -> list:
    row = [None] * WIDTH
    given = {"site_code": site, "site_type": site_type, "village_code": village, "village_name": f"V{village}",
             "province": province, "target_flag": flag, "requested_tech": tech, "last_stage": stage, **more}
    for name, value in given.items():
        row[{**C.COL, **C.COL_HISTORY}[name]] = value
    return row


def workbook(rows) -> bytes:
    out = io.BytesIO()
    pd.DataFrame([HEADER, *rows]).to_excel(out, sheet_name=C.SHEET_NAME, header=False, index=False, startrow=C.HEADER_ROW)
    return out.getvalue()
