"""Who can own a rejected village, and what each owner is called (UEP-82).

The one map from a role code to the name every screen, export, history step
and notification shows. A reason ("Coverage") is never used as a team name.
"""
from __future__ import annotations

from app.core.deps import CPG_POWER, CPG_PSO, CPG_ROLLOUT_PM, MANAGED_SERVICE, NWG_PLANNING
from app.models.acceptance_case import BASKET_CONTRACTOR, BASKET_PM

#: Role code -> name, in the order the owner lists offer them.
OWNER_NAMES: dict[str, str] = {
    BASKET_CONTRACTOR: "Contractor",
    CPG_ROLLOUT_PM: "CPG Project",
    NWG_PLANNING: "NWG RND",
    CPG_POWER: "CPG Power",
    CPG_PSO: "CPG PSO",
    MANAGED_SERVICE: "MS",
    BASKET_PM: "PM",
}
NO_CONTRACTOR = "No contractor"


def is_owner(role: str | None) -> bool:
    return role in OWNER_NAMES


def owner_name(role: str | None, contractor_name: str | None = None) -> str | None:
    """The owner in words; the contractor by its own name where it is known."""
    if role is None:
        return None
    if role == BASKET_CONTRACTOR and contractor_name:
        return contractor_name
    return OWNER_NAMES.get(role, role)


def owner_options() -> list[dict]:
    return [{"role": role, "name": name} for role, name in OWNER_NAMES.items()]
