"""A drive test report laid out like the regulator's form, without its maps.

The cells are where TEMS Discovery's "USO Report (MP-NEMO)" has them, so the
tests read the same places as a real 27 MB report.
"""
import io
import zipfile

from openpyxl import Workbook

NO_MNC, MNC = "No MNC Filter", "With MNC Filter"
BANDS = {
    "RXLEV": ("dbm", "RXLEV  >= -90", " -93 <= RXLEV < -90", "RXLEV < -93"),
    "RXQUAL": ("db", "RXQUAL < 5", " 5 <= RXQUAL < 6", "RXQUAL >= 6"),
    "RSCP": ("dbm", "RSCP  >= -105", " -113 <= RSCP < -105", "RSCP < -113"),
    "ECIO": ("db", "ECIO  >= -16", " -18 <= ECIO < -16", "ECIO < -18"),
    "RSRP": ("dbm", "RSRP  >= -108", " -116 <= RSRP < -108", "RSRP < -116"),
    "RSRQ": ("db", "RSRQ  >= -16", " -18 <= RSRQ < -16", "RSRQ < -18"),
}
#: sheet -> [(heading row, measurement)]
SIGNAL_SHEETS = {
    "GSM-IDLE": [(51, "RXLEV")], "GSM-CALL": [(87, "RXLEV"), (99, "RXQUAL")],
    "WCDMA-IDLE": [(87, "RSCP"), (99, "ECIO")], "LTE-IDLE": [(87, "RSRP"), (99, "RSRQ")],
}
SPEED_BANDS = {
    "WCDMA-FTP-DL": (("[512, +inf)", "[256, 512)", "[0, 256)"), 10_000),
    "WCDMA-FTP-UL": (("[192, +inf)", "[112, 192)", "[0, 112)"), 1_800),
    "LTE-FTP-DL": (("[2000, +inf)", "[1000, 2000)", "[0, 1000)"), 60_000),
    "LTE-FTP-UL": (("[1000, +inf)", "[500, 1000)", "[0, 500)"), 20_000),
}


def report(project="E4818_252416_TelGerdoo", *, counts=None, averages=None, headings=None, cover_refuses=(), without=()) -> bytes:
    """``counts``: {"RSCP" or "LTE-FTP-DL": (best, tolerated, bad, none)} of the
    operator's row; ``averages``: {sheet: kbps}; ``headings``: {"RSRP": first heading}."""
    counts, averages, headings = counts or {}, averages or {}, headings or {}
    book = Workbook()
    cover = book.active
    cover.title = "Cover"
    cover["D22"] = f"Project: {project}, Dataset: {project}"
    cover["D26"], cover["H26"] = " تحلیل شبکه با رومینگ فعال", " تحلیل شبکه اپراتور (الزام تایید پروژه USO)"
    for row, name in enumerate(("GSM", "WCDMA", "LTE", "WCDMA - FTP", "LTE - FTP"), start=28):
        for column in "DFHJ":
            cover[f"{column}{row}"] = "عدم تایید" if name in cover_refuses and column == "J" else "تایید"
        cover[f"L{row}"] = f"وضعیت {name}"
    for sheet, tables in SIGNAL_SHEETS.items():
        ws = book.create_sheet(sheet)
        for row, metric in tables:
            unit, *bands = BANDS[metric]
            bands[0] = headings.get(metric, bands[0])
            ws[f"K{row}"] = f"{metric}\n({unit})"
            for column, text in zip("NRVZ", (*bands, "NoCoverage"), strict=True):
                ws[f"{column}{row}"] = text
            ws[f"K{row + 5}"], ws[f"K{row + 7}"] = NO_MNC, MNC
            for column, n in zip("NRVZ", counts.get(metric, (1000, 0, 0, 0)), strict=True):
                ws[f"{column}{row + 5}"], ws[f"{column}{row + 7}"] = 1000, n
    for sheet, (bands, usual) in SPEED_BANDS.items():
        ws = book.create_sheet(sheet)
        n = counts.get(sheet, (1000, 0, 0, 0))
        ws["D51"], ws["D52"] = 1, averages.get(sheet, usual) * sum(n)
        for top, label in ((53, NO_MNC), (71, MNC)):
            ws[f"H{top}"] = label
            for column, text in zip(("K", "Q", "W", "AC"), (*bands, "NoCoverage"), strict=True):
                ws[f"{column}{top}"] = text
            for column in ("M", "S", "Y", "AC"):
                ws[f"{column}{top + 2}"] = "sam"
            for column, sam, count in zip(("K", "Q", "W"), ("M", "S", "Y"), n[:3], strict=True):
                for step, share in ((6, count), (8, 0), (10, 0)):
                    ws[f"{column}{top + step}"], ws[f"{sam}{top + step}"] = "[1, 2)", share
            ws[f"AC{top + 4}"] = n[3]
    for sheet in without:
        del book[sheet]
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def ssv_zip(*reports: bytes, folder="ICT") -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        archive.writestr(f"V/{folder}/drive.nmf", b"log")
        for i, content in enumerate(reports):
            archive.writestr(f"V/{folder}/report{i}.xlsx", content)
    return out.getvalue()
