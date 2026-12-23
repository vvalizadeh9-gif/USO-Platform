"""UEP-84: one permission per tab, provinces for coordinators, contractors per job.

* **Access.** The keys that several tabs shared are split, so each tab has its
  own. Every role grant and every personal exception still in force is copied
  to the new keys at the level it gave, and the old keys are deleted: nobody's
  access changes. An exception keeps its reason, who gave it and when it ends.
* ``province_assignment_history`` names the province, not only its CRA region:
  each old row becomes one row for every province of its region. Today's
  owners are not touched.
* ``contractors.show_in_drive_test`` becomes one switch for each job, all four
  with the value it had.
* ``users.phone``: optional.

Idempotent and reversible. Going back joins the keys again at the highest
level of their tabs.

Revision ID: a7d3e9f1b5c2
Revises: a7c3e9d5b182
Create Date: 2026-12-23
"""
import logging
from datetime import datetime, timezone

import sqlalchemy as sa
from alembic import op

revision = "a7d3e9f1b5c2"
down_revision = "a7c3e9d5b182"
branch_labels = None
depends_on = None

log = logging.getLogger("alembic.runtime.migration")

NONE, VIEW, EDIT = "none", "view", "edit"
RANK = {NONE: 0, VIEW: 1, EDIT: 2}

_time = sa.DateTime(timezone=True)
FEATURES = sa.table("features", *(sa.column(c) for c in ("key", "app", "label", "description", "levels", "sort_order")))
GRANTS = sa.table("role_feature_grants", *(sa.column(c) for c in ("role_id", "feature_key", "level")),
                  sa.column("hidden_in_menus", sa.Boolean))
EXCEPTIONS = sa.table("user_feature_overrides",
                      *(sa.column(c) for c in ("user_id", "feature_key", "level", "reason", "granted_by")),
                      sa.column("granted_at", _time), sa.column("expires_at", _time))
ROLES = sa.table("roles", sa.column("id"), sa.column("data_scope_type"))
USERS = sa.table("users", sa.column("id"), sa.column("role_id"))
HISTORY = "province_assignment_history"
JOBS = ("show_in_hc", "show_in_dt", "show_in_acceptance", "show_in_plan")

#: (key, app, label, description, levels, sort_order)
NEW = [
    ("hc_assign", "Drive test", "Health check: assign", "Give sites to a contractor for a health check", "view,edit", 30),
    ("hc_results", "Drive test", "Health check: results", "Review and confirm health check results", "view,edit", 32),
    ("hc_problematic", "Drive test", "Problematic", "Sites sent to a team, and requests to send them to another", "view,edit", 34),
    ("dt_history", "Drive test", "History", "Every site, with who did what", "view", 36),
    ("my_health_check", "Drive test", "My health checks", "A contractor's own health checks", "view,edit", 80),
    ("my_drive_tests", "Drive test", "My drive tests", "A contractor's own drive tests", "view,edit", 82),
    ("my_submissions", "Drive test", "My submissions", "Which of a contractor's sites went to ICT", "view", 84),
    ("ict_results", "Acceptance", "ICT results", "The ICT answer of each village, and its letters", "view,edit", 120),
    ("cra_results", "Acceptance", "CRA results", "The CRA answer of each village, and its letters", "view,edit", 122),
    ("ict_validation", "Acceptance", "ICT validation", "Confirm or send back what was filed for ICT", "view,edit", 124),
    ("cra_validation", "Acceptance", "CRA validation", "Confirm or send back what was filed for CRA", "view,edit", 126),
    ("my_basket", "Acceptance", "My basket", "The rejected villages a team owns", "view,edit", 128),
    ("insights_drive_test", "Insights", "Drive test", "The Drive test dashboard", "view", 220),
    ("insights_acceptance", "Insights", "Acceptance", "The Acceptance dashboard", "view", 222),
    ("insights_status", "Insights", "Status", "Why the rest is not done, and who holds it", "view", 224),
    ("insights_map", "Insights", "Map", "ICT and CRA approval on the map", "view", 226),
    ("insights_activity", "Insights", "Activity", "The work done, day by day", "view", 228),
    ("insights_ranking", "Insights", "Ranking", "Quantity, percentage and grade, league by league", "view", 230),
    ("import_history", "Admin", "Import history", "Every CPM file that came in", "view", 372),
    ("mojri_template", "Admin", "Mojri template", "The Excel form of the Mojri tracker", "view", 392),
]
OLD = [
    ("hc_work", "Drive test", "Health check work", "Assign, review and confirm health checks", "view,edit", 30),
    ("contractor_work", "Drive test", "Contractor work queues", "A contractor's own health checks and drive tests", "view,edit", 80),
    ("acceptance_cases", "Acceptance", "Filing", "The acceptance cases inbox", "view", 120),
    ("acceptance_filing", "Acceptance", "Acceptance outcome filing", "File ICT and CRA submissions, letters and evidence", "edit", 140),
    ("acceptance_approve", "Acceptance", "Approve acceptance", "Approve or reject filed acceptance", "edit", 150),
    ("validation", "Acceptance", "ICT and CRA validation", "Validate filed letters against CPM", "view", 160),
    ("insights_dashboards", "Insights", "Dashboards", "Drive test and Acceptance dashboards", "view", 220),
    ("roles_performance", "Insights", "Roles performance", "Delivery and acceptance against national", "view", 230),
]

INSIGHTS = ("insights_status", "insights_map", "insights_activity", "insights_ranking")
RESULTS, VALIDATION = ("ict_results", "cra_results"), ("ict_validation", "cra_validation")


def _capped(level: str, most: str) -> str:
    return min(level, most, key=RANK.get)


def _split(old: dict[str, tuple[str, bool]], team: bool) -> dict[str, tuple[str, bool]]:
    """New key -> (level, hidden in menus), from the old keys' levels. A key
    missing from ``old`` was not asked about and gives nothing."""
    out: dict[str, tuple[str, bool]] = {}
    if "hc_work" in old:
        level, hidden = old["hc_work"]
        # Its pages were offered, and Problematic answered, at Edit only.
        out |= dict.fromkeys(("hc_assign", "hc_results"), (level, hidden or level == VIEW))
        out["hc_problematic"] = (level if level == EDIT else NONE, hidden)
        out["dt_history"] = (_capped(level, VIEW), hidden or level == VIEW)
    if "contractor_work" in old:
        level, hidden = old["contractor_work"]
        out |= dict.fromkeys(("my_health_check", "my_drive_tests"), (level, hidden))
        out["my_submissions"] = (_capped(level, VIEW), hidden)
    if "acceptance_cases" in old:
        (see, hidden), (change, _) = old["acceptance_cases"], old["acceptance_filing"]
        if team:  # A team worked its basket with the inbox alone.
            out["my_basket"] = (EDIT if see != NONE else NONE, hidden)
        else:
            out |= dict.fromkeys(RESULTS, _joined(see, hidden, change))
    if "validation" in old:
        (see, hidden), (change, _) = old["validation"], old["acceptance_approve"]
        out |= dict.fromkeys(VALIDATION, _joined(see, hidden, change))
    if "insights_dashboards" in old:
        out |= dict.fromkeys(("insights_drive_test", "insights_acceptance"), old["insights_dashboards"])
    if "roles_performance" in old:
        out |= dict.fromkeys(INSIGHTS, old["roles_performance"])
    for key, copy in (("cpm_import", "import_history"), ("mojri_upload", "mojri_template")):
        if key in old:
            level, hidden = old[key]
            out[copy] = (_capped(level, VIEW), hidden)
    return out


def _joined(see: str, hidden: bool, change: str) -> tuple[str, bool]:
    """A page and the action on it, as one key. The action alone worked
    without a page to offer."""
    return (EDIT, hidden or see == NONE) if change == EDIT else (see, hidden)


#: Old keys that were one page and the action on it: both are read together.
PAIRS = {"acceptance_cases": "acceptance_filing", "validation": "acceptance_approve"}
SOURCES = ("hc_work", "contractor_work", *PAIRS, *PAIRS.values(),
           "insights_dashboards", "roles_performance", "cpm_import", "mojri_upload")


def _role_levels(bind, keys) -> dict[int, dict[str, tuple[str, bool]]]:
    out: dict[int, dict[str, tuple[str, bool]]] = {}
    for g in bind.execute(sa.select(GRANTS).where(GRANTS.c.feature_key.in_(keys))):
        out.setdefault(g.role_id, {})[g.feature_key] = (g.level, bool(g.hidden_in_menus))
    return out


def _live_exceptions(bind, keys) -> dict[int, dict[str, sa.Row]]:
    live = EXCEPTIONS.c.expires_at.is_(None) | (EXCEPTIONS.c.expires_at > datetime.now(timezone.utc))
    out: dict[int, dict[str, sa.Row]] = {}
    for e in bind.execute(sa.select(EXCEPTIONS).where(EXCEPTIONS.c.feature_key.in_(keys), live)):
        out.setdefault(e.user_id, {})[e.feature_key] = e
    return out


def _add_features(bind, rows) -> None:
    have = set(bind.execute(sa.select(FEATURES.c.key)).scalars())
    for row in rows:
        if row[0] not in have:
            bind.execute(sa.insert(FEATURES).values(
                dict(zip(("key", "app", "label", "description", "levels", "sort_order"), row, strict=True))))


def _drop_features(bind, keys) -> None:
    for table in (GRANTS, EXCEPTIONS):
        bind.execute(sa.delete(table).where(table.c.feature_key.in_(keys)))
    bind.execute(sa.delete(FEATURES).where(FEATURES.c.key.in_(keys)))


def _add_grants(bind, role_id: int, grants: dict[str, tuple[str, bool]]) -> None:
    have = _role_levels(bind, grants).get(role_id, {}) if grants else {}
    for key, (level, hidden) in grants.items():
        if level != NONE and key not in have:
            bind.execute(sa.insert(GRANTS).values(role_id=role_id, feature_key=key, level=level, hidden_in_menus=hidden))


def _add_exceptions(bind, user_id: int, levels: dict[str, str], sources: list[sa.Row]) -> None:
    """The same words, giver and end as the exceptions these come from; two
    that become one keep the earlier end."""
    first = min(sources, key=lambda e: e.granted_at)
    ends = [e.expires_at for e in sources if e.expires_at is not None]
    for key, level in levels.items():
        bind.execute(sa.insert(EXCEPTIONS).values(
            user_id=user_id, feature_key=key, level=level,
            reason="; ".join(dict.fromkeys(e.reason for e in sources))[:500],
            granted_by=first.granted_by, granted_at=first.granted_at, expires_at=min(ends) if ends else None,
        ))


def _teams(bind) -> set[int]:
    return set(bind.execute(sa.select(ROLES.c.id).where(ROLES.c.data_scope_type == "team_basket")).scalars())


def _split_access(bind) -> None:
    teams, roles = _teams(bind), _role_levels(bind, SOURCES)
    for role_id, old in roles.items():
        full = dict.fromkeys(SOURCES, (NONE, False)) | old
        _add_grants(bind, role_id, _split(full, role_id in teams))

    role_of = dict(bind.execute(sa.select(USERS.c.id, USERS.c.role_id)).all())
    have = _live_exceptions(bind, [row[0] for row in NEW])
    for user_id, mine in _live_exceptions(bind, SOURCES).items():
        if user_id in have:
            continue
        role_id = role_of[user_id]
        # One old key at a time (a page with its action), so each new key
        # carries the reason of the exception it comes from.
        for key in SOURCES:
            group = (key, PAIRS[key]) if key in PAIRS else (key,)
            sources = [mine[k] for k in group if k in mine]
            if key in PAIRS.values() or not sources:
                continue
            usual = roles.get(role_id, {})
            levels = {k: (mine[k].level, False) if k in mine else usual.get(k, (NONE, False)) for k in group}
            new = _split(levels, role_id in teams)
            _add_exceptions(bind, user_id, {k: level for k, (level, _) in new.items()}, sources)


def _expand_history(bind) -> None:
    """One row per province of the region each old row named."""
    history = sa.table(HISTORY, *(sa.column(c) for c in (
        "id", "cra_region", "province_fa", "old_coordinator_user_id", "new_coordinator_user_id", "changed_by")),
        sa.column("change_id", sa.Uuid), sa.column("changed_at", _time))
    mapping = sa.table("province_mapping", *(sa.column(c) for c in ("cra_region", "province_fa", "effective_to")))
    regions: dict[str, list[str]] = {}
    for region, province in bind.execute(
        sa.select(mapping.c.cra_region, mapping.c.province_fa).where(mapping.c.effective_to.is_(None))
        .order_by(mapping.c.province_fa)
    ):
        regions.setdefault(region, []).append(province)
    for row in bind.execute(sa.select(history).where(history.c.province_fa == "").order_by(history.c.id)).all():
        first, *others = regions.get(row.cra_region) or [row.cra_region]
        bind.execute(sa.update(history).where(history.c.id == row.id).values(province_fa=first))
        same = {k: v for k, v in row._mapping.items() if k not in ("id", "province_fa")}
        for province in others:
            bind.execute(sa.insert(history).values(**same, province_fa=province))


def _columns(bind, table: str) -> set[str]:
    return {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if "phone" not in _columns(bind, "users"):
        op.add_column("users", sa.Column("phone", sa.String(40), nullable=True))

    have = _columns(bind, "contractors")
    for column in JOBS:
        if column not in have:
            op.add_column("contractors", sa.Column(column, sa.Boolean(), nullable=False, server_default=sa.true()))
    if "show_in_drive_test" in have:
        op.execute(sa.text(f"UPDATE contractors SET {', '.join(f'{c} = show_in_drive_test' for c in JOBS)}"))
        op.drop_column("contractors", "show_in_drive_test")

    if "province_fa" not in _columns(bind, HISTORY):
        op.add_column(HISTORY, sa.Column("province_fa", sa.String(100), nullable=False, server_default=""))
    _expand_history(bind)

    _add_features(bind, NEW)
    _split_access(bind)
    _drop_features(bind, [row[0] for row in OLD])
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))
    log.info("UEP-84: access split into one key per tab")


def _join(new: dict[str, str]) -> dict[str, str]:
    """Old key -> level: the highest of the tabs it covered."""
    def most(*keys: str) -> str:
        return max((new.get(k, NONE) for k in keys), key=RANK.get)

    results, basket, validation = most(*RESULTS), most("my_basket"), most(*VALIDATION)
    return {
        "hc_work": most("hc_assign", "hc_results", "hc_problematic", "dt_history"),
        "contractor_work": most("my_health_check", "my_drive_tests", "my_submissions"),
        "acceptance_cases": _capped(max(results, basket, key=RANK.get), VIEW),
        "acceptance_filing": EDIT if results == EDIT else NONE,
        "validation": _capped(validation, VIEW),
        "acceptance_approve": EDIT if validation == EDIT else NONE,
        "insights_dashboards": most("insights_drive_test", "insights_acceptance"),
        "roles_performance": most(*INSIGHTS),
    }


def downgrade() -> None:
    bind = op.get_bind()
    keys = [row[0] for row in NEW]
    _add_features(bind, OLD)
    roles = _role_levels(bind, keys)
    for role_id, new in roles.items():
        hidden = bool(new) and all(h for _, h in new.values())
        old = _join({k: level for k, (level, _) in new.items()})
        _add_grants(bind, role_id, {
            # The one view that was hidden is Admin's Insights dashboards.
            k: (level, hidden or (k == "insights_dashboards" and new["insights_drive_test"][1]))
            for k, level in old.items() if level != NONE})
    role_of = dict(bind.execute(sa.select(USERS.c.id, USERS.c.role_id)).all())
    for user_id, mine in _live_exceptions(bind, keys).items():
        usual = {k: level for k, (level, _) in roles.get(role_of[user_id], {}).items()}
        before, after = _join(usual), _join(usual | {k: e.level for k, e in mine.items()})
        _add_exceptions(bind, user_id, {k: v for k, v in after.items() if v != before[k]}, list(mine.values()))
    _drop_features(bind, keys)
    bind.execute(sa.text("UPDATE access_version SET version = version + 1"))

    op.execute(sa.text(
        f"DELETE FROM {HISTORY} WHERE id NOT IN (SELECT MIN(id) FROM {HISTORY} "
        "GROUP BY change_id, cra_region, old_coordinator_user_id, new_coordinator_user_id)"))
    op.drop_column(HISTORY, "province_fa")
    op.add_column("contractors", sa.Column("show_in_drive_test", sa.Boolean(), nullable=False, server_default=sa.true()))
    op.execute(sa.text("UPDATE contractors SET show_in_drive_test = show_in_dt"))
    for column in JOBS:
        op.drop_column("contractors", column)
    op.drop_column("users", "phone")
