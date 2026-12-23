"""UEP-84's migration: one permission per tab, and nobody's access changes.

What a person could open and change before is worked out from the old tables
with the old rule (exception, else role) and compared with the new ones. Up
and down. SQLite always; PostgreSQL too where ``UEP_TEST_POSTGRES_URL`` is set.
"""
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import sqlalchemy as sa

from tests.test_uep82_migration import _add, _migrate, _table, engine  # noqa: F401

BEFORE, THIS = "a7c3e9d5b182", "a7d3e9f1b5c2"
RANK = {"none": 0, "view": 1, "edit": 2}
NOW = datetime.now(timezone.utc)

#: Every page or action as it was guarded -> as it is guarded.
SAME = [
    (("hc_work", "view"), ("hc_assign", "view")), (("hc_work", "edit"), ("hc_assign", "edit")),
    (("hc_work", "view"), ("hc_results", "view")), (("hc_work", "edit"), ("hc_results", "edit")),
    (("hc_work", "edit"), ("hc_problematic", "view")), (("hc_work", "edit"), ("hc_problematic", "edit")),
    (("hc_work", "view"), ("dt_history", "view")),
    (("contractor_work", "view"), ("my_health_check", "view")),
    (("contractor_work", "edit"), ("my_drive_tests", "edit")),
    (("contractor_work", "view"), ("my_submissions", "view")),
    *((("insights_dashboards", "view"), (k, "view")) for k in ("insights_drive_test", "insights_acceptance")),
    *((("roles_performance", "view"), (k, "view"))
      for k in ("insights_status", "insights_map", "insights_activity", "insights_ranking")),
    (("cpm_import", "view"), ("import_history", "view")), (("cpm_import", "edit"), ("cpm_import", "edit")),
    (("mojri_upload", "view"), ("mojri_template", "view")), (("mojri_upload", "edit"), ("mojri_upload", "edit")),
]
#: The pages of an authority, apart for the roles that record results and the
#: teams that work a basket.
RESULTS = [(("acceptance_cases", "view"), "view"), (("acceptance_filing", "edit"), "edit")]
VALIDATION = [(("validation", "view"), "view"), (("acceptance_approve", "edit"), "edit")]


def _levels(conn) -> dict[int, dict[str, str]]:
    """user id -> feature -> effective level, by the rule in core/access.py."""
    grants, own = _table(conn, "role_feature_grants"), _table(conn, "user_feature_overrides")
    roles: dict[int, dict[str, str]] = {}
    for g in conn.execute(sa.select(grants)):
        roles.setdefault(g.role_id, {})[g.feature_key] = g.level
    users = _table(conn, "users")
    out = {u.id: dict(roles.get(u.role_id, {})) for u in conn.execute(sa.select(users.c.id, users.c.role_id))}
    for o in conn.execute(sa.select(own)):
        ends = o.expires_at and (o.expires_at if o.expires_at.tzinfo else o.expires_at.replace(tzinfo=timezone.utc))
        if ends is None or ends > NOW:
            out[o.user_id][o.feature_key] = o.level
    return out


def _may(levels: dict[str, str], need: tuple[str, str]) -> bool:
    return RANK[levels.get(need[0], "none")] >= RANK[need[1]]


#: One person per built-in role, and some with exceptions of their own.
EXCEPTIONS = [
    ("PM", {"hc_work": "view"}), ("Viewer", {"hc_work": "edit"}), ("Coordinator", {"hc_work": "none"}),
    ("PM", {"acceptance_filing": "none"}), ("Viewer", {"acceptance_cases": "view"}),
    ("Coordinator", {"acceptance_approve": "none", "validation": "view"}),
    ("PM", {"acceptance_approve": "none", "validation": "none"}),
    ("CpgPower", {"acceptance_cases": "none"}), ("Contractor", {"contractor_work": "view"}),
    ("RegionalManager", {"insights_dashboards": "view"}), ("PM", {"roles_performance": "none"}),
    ("Viewer", {"cpm_import": "view", "mojri_upload": "view"}),
]


@pytest.fixture
def people(engine):  # noqa: F811
    _migrate(engine, "upgrade", BEFORE)
    with engine.begin() as conn:
        roles = dict(conn.execute(sa.text("SELECT name, id FROM roles")).all())
        ids = {}

        def person(name, role):
            ids[name] = _add(conn, "users", username=name, password_hash="x", first_name=name, family_name="T",
                             role_id=roles[role], sees_all_provinces=True, status="Active")
            return ids[name]

        for role in roles:
            person(role, role)
        for n, (role, own) in enumerate(EXCEPTIONS):
            uid = person(f"own{n}", role)
            for key, level in own.items():
                _add(conn, "user_feature_overrides", user_id=uid, feature_key=key, level=level, reason=f"Why {key}",
                     granted_by=ids["Admin"], granted_at=NOW, expires_at=NOW + timedelta(days=9 if n else 5))
        gone = person("expired", "Viewer")
        _add(conn, "user_feature_overrides", user_id=gone, feature_key="hc_work", level="edit", reason="Over",
             granted_at=NOW, expires_at=NOW - timedelta(days=1))
    return ids


def test_nobody_gains_or_loses_a_page_or_an_action(engine, people):  # noqa: F811
    with engine.connect() as conn:
        before = _levels(conn)
        teams = set(conn.execute(sa.text(
            "SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.data_scope_type = 'team_basket'")).scalars())
    _migrate(engine, "upgrade", THIS)
    with engine.connect() as conn:
        after = _levels(conn)
        left = set(conn.execute(sa.text("SELECT key FROM features")).scalars())
    assert not left & {"hc_work", "contractor_work", "acceptance_cases", "acceptance_filing",
                       "acceptance_approve", "validation", "insights_dashboards", "roles_performance"}

    names = {uid: name for name, uid in people.items()}
    for uid, old in before.items():
        new = after[uid]
        for was, now in SAME:
            assert _may(old, was) == _may(new, now), (names[uid], was, now)
        for key in ("ict_validation", "cra_validation"):
            for was, level in VALIDATION:
                if was[1] == "view" and _may(old, ("acceptance_approve", "edit")):
                    continue  # The action without its page is the page now.
                assert _may(old, was) == _may(new, (key, level)), (names[uid], was, key)
        if uid in teams:
            for level in ("view", "edit"):
                assert _may(old, ("acceptance_cases", "view")) == _may(new, ("my_basket", level)), names[uid]
            assert not _may(new, ("ict_results", "view"))
        else:
            for key in ("ict_results", "cra_results"):
                for was, level in RESULTS:
                    assert _may(old, was) == _may(new, (key, level)), (names[uid], was, key)
            assert not _may(new, ("my_basket", "view"))


def test_an_exception_keeps_its_reason_its_giver_and_its_end(engine, people):  # noqa: F811
    _migrate(engine, "upgrade", THIS)
    with engine.connect() as conn:
        own = _table(conn, "user_feature_overrides")
        rows = {r.feature_key: r for r in conn.execute(sa.select(own).where(own.c.user_id == people["own0"]))}
        gone = conn.execute(sa.select(own).where(own.c.user_id == people["expired"])).all()
    assert set(rows) == {"hc_assign", "hc_results", "hc_problematic", "dt_history"}
    row = rows["hc_assign"]
    assert (row.reason, row.granted_by) == ("Why hc_work", people["Admin"])
    assert abs(row.expires_at.replace(tzinfo=timezone.utc) - (NOW + timedelta(days=5))) < timedelta(seconds=2)
    assert not gone, "an exception that had ended gives nothing"


def test_down_again_gives_the_old_access_back(engine, people):  # noqa: F811
    with engine.connect() as conn:
        before = _levels(conn)
    _migrate(engine, "upgrade", THIS)
    _migrate(engine, "downgrade", BEFORE)
    with engine.connect() as conn:
        after = _levels(conn)
    for name in ("Admin", "PM", "Coordinator", "Viewer", "RegionalManager", "Contractor", "CpgPower", "CpgPso"):
        assert after[people[name]] == before[people[name]], name
    _migrate(engine, "upgrade", THIS)


def test_contractor_switches_and_the_history_of_provinces(engine):  # noqa: F811
    _migrate(engine, "upgrade", BEFORE)
    change = uuid.uuid4() if engine.dialect.name == "postgresql" else uuid.uuid4().hex
    with engine.begin() as conn:
        _add(conn, "contractors", name="Shown", type="drive_test", active=True, show_in_drive_test=True)
        _add(conn, "contractors", name="Hidden", type="drive_test", active=True, show_in_drive_test=False)
        role = conn.execute(sa.text("SELECT id FROM roles WHERE name = 'Coordinator'")).scalar()
        a, b = (_add(conn, "users", username=n, password_hash="x", first_name=n, family_name="T", role_id=role,
                     sees_all_provinces=False, status="Active") for n in ("a", "b"))
        for fa in ("P1", "P2"):
            _add(conn, "province_mapping", province_fa=fa, province_en=fa, cra_region="Test region",
                 pso_coordinator="b", regional_manager="r", effective_from=NOW.date())
        _add(conn, "province_assignment_history", change_id=change, cra_region="Test region",
             old_coordinator_user_id=a, new_coordinator_user_id=b, changed_at=NOW)
    _migrate(engine, "upgrade", THIS)
    with engine.connect() as conn:
        jobs = conn.execute(sa.text(
            "SELECT name, show_in_hc, show_in_dt, show_in_acceptance, show_in_plan FROM contractors "
            "WHERE name IN ('Shown', 'Hidden')")).all()
        assert {r[0]: [bool(x) for x in r[1:]] for r in jobs} == {"Shown": [True] * 4, "Hidden": [False] * 4}
        history = _table(conn, "province_assignment_history")
        rows = conn.execute(sa.select(history).where(history.c.cra_region == "Test region")).all()
        assert sorted(r.province_fa for r in rows) == ["P1", "P2"]
        assert {(r.change_id, r.old_coordinator_user_id, r.new_coordinator_user_id) for r in rows} == {(change, a, b)}
    _migrate(engine, "downgrade", BEFORE)
    with engine.connect() as conn:
        assert conn.execute(sa.text(
            "SELECT count(*) FROM province_assignment_history WHERE cra_region = 'Test region'")).scalar() == 1
