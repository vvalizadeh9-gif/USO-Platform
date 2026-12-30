"""The English names of what a comparison holds, as the page writes them
(``frontend/src/pages/admin/data/whatChanged/model.js``)."""
from __future__ import annotations

from app.services import cpm_columns as C
from app.services.cpm_comparison import states

_VILLAGE_TYPES = {
    "هدف": "Target",
    "هدف (Verbally)": "Target, verbal",
    "هدف (Removed Verbally)": "Target, removed",
    "اقماری": "Satellite",
    "اقماری جهت بررسی پوشش": "Satellite, to check",
    "اقماری (Removed Verbally)": "Satellite, removed",
    C.NO_SITE_ID: "No site ID yet",
}
KINDS = {"added": "Added", "removed": "Removed", "type": "Changed type", "moved": "Moved"}
FIELDS = {
    "stage": "Stage", "on_air": "On air date", "technology": "Technology", "power": "Power",
    "site_contractor": "Site contractor", "plan": "Monthly plan", "project": "Project", "equipment": "Equipment",
    "referral": "Referral letter", "province": "Province", "ict": "ICT result", "ict_letter": "ICT letter",
    "cra": "CRA result", "cra_letter": "CRA letter", "households": "Households", "population": "Population",
}
STATES = {
    states.TAKEN: "In UEP",
    states.WAITING: "Waits for an answer",
    states.REFUSED: "PM kept the old value",
    states.KEPT: "UEP keeps its own value",
    states.STAYS: "Still in UEP, not in the CPM",
    states.OUTSIDE: "Not used in UEP",
    states.LATER: "Comes with the next CPM file",
    states.UNANSWERED: "Not answered before the erase",
    states.ASKED_AGAIN: "Asked again with a newer file",
}


def type_name(value: str | None) -> str:
    return _VILLAGE_TYPES.get(value or "", value or "Blank")
