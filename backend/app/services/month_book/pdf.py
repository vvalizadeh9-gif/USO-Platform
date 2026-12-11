"""One Month book month on one A4 landscape page (UEP-48).

Drawn from the payload the page shows, never from a second query, so the PDF
of a frozen month is exactly that month. Names are drawn as given; the page is
English, as the screen is.
"""
from __future__ import annotations

import io

from app.core import jalali

#: The palette's two inks and the teal accent (tokens --uep-text-1/2, --gold).
INK, MUTED, TEAL, LINE = "#16202E", "#5B6676", "#0F766E", "#D7DCE3"


def _fmt(value) -> str:
    return "—" if value is None else f"{value:,}"


def _signed(value) -> str:
    return "—" if value is None else f"{value:+,}"


def _state_line(view: dict) -> str:
    label = view["month"]["label"]
    if view.get("open"):
        return f"Open: freezes on {view['month']['last_day']} at 23:59 Tehran time."
    if view.get("backfilled"):
        return f"Rebuilt on {view.get('computed_on')} from the data of that day."
    if view.get("frozen"):
        return f"Frozen at the end of {label}, 23:59 Tehran time. Never recalculated."
    return "Not frozen yet: computed live."


def build(view: dict) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    out = io.BytesIO()
    doc = SimpleDocTemplate(out, pagesize=landscape(A4), leftMargin=14 * mm, rightMargin=14 * mm,
                            topMargin=12 * mm, bottomMargin=10 * mm,
                            title=f"UEP Month book {view['month']['label']}")
    h1 = ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=16, textColor=colors.HexColor(INK))
    h2 = ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=10.5, textColor=colors.HexColor(INK),
                        spaceBefore=6, spaceAfter=3)
    body = ParagraphStyle("b", fontName="Helvetica", fontSize=8.5, textColor=colors.HexColor(MUTED))

    def table(rows: list[list], widths: list[float]) -> Table:
        t = Table(rows, colWidths=[w * mm for w in widths], repeatRows=1)
        t.setStyle(TableStyle([
            ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 8),
            ("FONT", (0, 1), (-1, -1), "Helvetica", 8),
            ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor(INK)),
            ("LINEBELOW", (0, 0), (-1, 0), 0.6, colors.HexColor(TEAL)),
            ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor(LINE)),
            ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
            ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]))
        return t

    tiles = [["Measure", "In the month", "Unit", "PIP", "Gap"]] + [
        [t["label"], _fmt(t["value"]) if t["recorded"] else "Not recorded", t["unit"],
         _fmt(t["pip"]), _signed(t["gap"])] for t in view["tiles"]
    ]
    running = [["Running total at month end", "Actual", "PIP", "Gap"]] + [
        [r["label"], _fmt(r["actual"]), _fmt(r["pip"]), _signed(r["gap"])] for r in view["running"]
    ]
    delivered = [["Who delivered it", "DT done", "Approvals", "Points"]] + [
        [r["name"], _fmt(r["dt"]), _fmt(r["approvals"]), _fmt(r["points"])] for r in view["delivered"][:14]
    ]
    coordinators = [["Coordinator", "Filed", "Validated"]] + [
        [r["name"], _fmt(r["filed"]), _fmt(r["validated"])] for r in view["coordinators"][:10]
    ]
    left = [Paragraph("In the month", h2), table(tiles, [40, 26, 18, 22, 20]), Spacer(1, 4),
            Paragraph("Running total", h2), table(running, [52, 26, 24, 24])]
    right = [Paragraph("Who delivered it", h2), table(delivered, [56, 22, 24, 22]), Spacer(1, 4),
             Paragraph("Coordinators", h2), table(coordinators, [64, 30, 30])]
    grid = Table([[left, right]], colWidths=[136 * mm, 134 * mm])
    grid.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story = [
        Paragraph(f"Month book · {view['month']['label']}", h1),
        Paragraph(_state_line(view), body),
        Spacer(1, 4),
        grid,
    ]
    if view.get("note"):
        story += [Paragraph("PM note", h2), Paragraph(view["note"], body)]
    story.append(Spacer(1, 4))
    story.append(Paragraph(f"UEP · exported {jalali.format_shamsi(jalali.tehran_today())}", body))
    doc.build(story)
    return out.getvalue()
