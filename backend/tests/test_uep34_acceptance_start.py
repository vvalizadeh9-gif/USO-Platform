"""UEP-34: approving a drive test starts acceptance for the contractor who did it.

Workflow: HC -> DT -> acceptance. Nothing starts when the contractor submits;
approval gives every eligible village an ICT and a CRA case in the basket of
the contractor holding the assignment the drive test was submitted under --
ahead of the CPM site contractor and the CPM drive-test contractor. Filing
follows the basket.

Also the contractor's date-only submission (Part B).

Run with:  cd backend && pytest tests/test_uep34_acceptance_start.py -q
"""
import itertools
import os
import sys
from datetime import date, datetime, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep34_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON, select  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models.acceptance import AuditLog  # noqa: E402
from app.models.acceptance_case import AcceptanceCase  # noqa: E402
from app.models.reference import Contractor, Province, User  # noqa: E402
from app.models.workitem import Assignment, DriveTest, Site, Village, WorkItem  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

DB_PATH = "/tmp/uep34_pytest.db"
API = "/api/v1"
ONAIR = "راه_اندازی_دائم"
OFFAIR = "نصب"
PDF = b"%PDF-1.4\n% test letter\n"
PASSWORD = "Test-Fixture-Passphrase"

IDS: dict[str, int] = {}
_serial = itertools.count(1)


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        db = SessionLocal()
        province = Province(name="Uep34Prov")
        companies = {k: Contractor(name=f"Uep34 {k}", type="drive_test") for k in "ABC"}
        db.add_all([province, *companies.values()])
        db.commit()
        IDS.update({k: v.id for k, v in companies.items()}, province=province.id)
        db.close()
        yield c


def _login(client, username, password=PASSWORD) -> dict:
    r = client.post(f"{API}/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


@pytest.fixture(scope="module")
def who(client):
    admin = _login(client, "admin", "Admin@12345")
    roles = {r["name"]: r["id"] for r in client.get(f"{API}/reference/roles", headers=admin).json()}
    people = {"pm": ("PM", None), "coord": ("Coordinator", None),
              "A": ("Contractor", "A"), "B": ("Contractor", "B"), "C": ("Contractor", "C")}
    out = {}
    for key, (role, company) in people.items():
        username = f"uep34_{key.lower()}"
        r = client.post(f"{API}/admin/users", headers=admin, json={
            "username": username, "password": PASSWORD, "first_name": key, "family_name": role,
            "role_id": roles[role], "contractor_id": IDS[company] if company else None,
            "sees_all_provinces": True, "province_ids": [],
        })
        assert r.status_code == 201, r.text
        out[key] = _login(client, username)
    return out


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _site(*, assigned="A", dt=None, builder=None, stage=ONAIR, villages=1,
          dt_status="Ongoing") -> tuple[int, list[int]]:
    """A site with its assignment: (work item id, village ids)."""
    n = next(_serial)
    db = SessionLocal()
    try:
        site = Site(site_code=f"U34-{n:03d}", province_id=IDS["province"])
        db.add(site)
        db.flush()
        wi = WorkItem(site_id=site.id, site_type="Target", requested_technology="2G/4G",
                      last_stage=stage, current_stage="Assigned", dt_status=dt_status,
                      dt_sc_contractor_id=IDS.get(dt), site_contractor_id=IDS.get(builder))
        db.add(wi)
        db.flush()
        rows = [Village(work_item_id=wi.id, village_code=f"U34V-{n}-{i}", village_name=f"v{n}-{i}",
                        target_classification="هدف") for i in range(villages)]
        db.add_all(rows)
        if assigned:
            db.add(Assignment(work_item_id=wi.id, assignment_type="official",
                              contractor_id=IDS[assigned], is_active=True,
                              assigned_at=datetime.now(timezone.utc) - timedelta(days=3)))
        db.commit()
        return wi.id, [v.id for v in rows]
    finally:
        db.close()


def _submit(client, headers, wi_id, day: date | None = None):
    body = {"execution_date": (day or jalali.tehran_today()).isoformat()}
    return client.post(f"{API}/work-items/{wi_id}/drive-test", headers=headers, json=body)


def _review(client, headers, drive_test_id, decision="Approved"):
    return client.post(f"{API}/drive-tests/{drive_test_id}/coordinator-review", headers=headers,
                       json={"decision": decision, "comment": "checked"})


def _approve_site(client, who, wi_id, by="A", reviewer="coord") -> int:
    r = _submit(client, who[by], wi_id)
    assert r.status_code == 200, r.text
    drive_test_id = r.json()["drive_test_id"]
    r = _review(client, who[reviewer], drive_test_id)
    assert r.status_code == 200, r.text
    return drive_test_id


def _cases(village_ids) -> list[tuple[int, str]]:
    """The case rows as they are in the database, without any read creating them."""
    db = SessionLocal()
    try:
        return sorted(db.execute(
            select(AcceptanceCase.village_id, AcceptanceCase.authority)
            .where(AcceptanceCase.village_id.in_(village_ids))
        ).tuples())
    finally:
        db.close()


def _inbox(client, headers, authority="ICT") -> dict[int, str]:
    r = client.get(f"{API}/acceptance/inbox", headers=headers, params={"authority": authority})
    assert r.status_code == 200, r.text
    return {row["village_id"]: row["basket_owner"] for g in r.json()["groups"] for row in g["rows"]}


def _dt_contractor(wi_id) -> int | None:
    db = SessionLocal()
    try:
        return db.get(WorkItem, wi_id).dt_sc_contractor_id
    finally:
        db.close()


def _scan(client, headers) -> str:
    r = client.post(f"{API}/acceptance/scans", headers=headers, files={"file": ("l.pdf", PDF)})
    assert r.status_code == 201, r.text
    return r.json()["scan_id"]


def _file_in_filing(client, headers, village_id, number):
    return client.post(f"{API}/acceptance/cases/update", headers=headers, json={
        "village_ids": [village_id], "authority": "ICT", "choice": "approved", "comment": "letter",
        "letter_no": number, "letter_date": jalali.format_shamsi(jalali.tehran_today()),
        "scan_ids": [_scan(client, headers)],
    })


def _file_by_letter(client, headers, village_id, number):
    return client.post(f"{API}/acceptance/letters", headers=headers, json={
        "authority": "ICT", "letter_number": number,
        "letter_date": jalali.format_shamsi(jalali.tehran_today()),
        "scan_id": _scan(client, headers),
        "items": [{"village_id": village_id, "claims": [
            {"tech": "2G", "result": "approved"}, {"tech": "4G", "result": "approved"}]}],
    })


# ---------------------------------------------------------------------------
# Part A
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    "dt,builder",
    [(None, None), ("B", None), (None, "C"), ("B", "C")],
    ids=["empty-dt", "other-dt", "other-builder", "both-other"],
)
@pytest.mark.parametrize("reviewer", ["coord", "pm"])
def test_approval_gives_the_assigned_contractor_both_cases(client, who, dt, builder, reviewer):
    wi_id, villages = _site(dt=dt, builder=builder, villages=2)
    r = _submit(client, who["A"], wi_id)
    assert r.status_code == 200, r.text
    # Submitted, not approved: acceptance has not started.
    assert _cases(villages) == []
    assert not set(villages) & set(_inbox(client, who["A"]))

    assert _review(client, who[reviewer], r.json()["drive_test_id"]).status_code == 200
    # Created in the approval itself, before anyone reads Filing.
    assert _cases(villages) == sorted((v, a) for v in villages for a in ("ICT", "CRA"))
    assert _dt_contractor(wi_id) == IDS["A"]
    for authority in ("ICT", "CRA"):
        mine = _inbox(client, who["A"], authority)
        assert {v: mine.get(v) for v in villages} == {v: "Uep34 A" for v in villages}
        for other in ("B", "C"):
            assert not set(villages) & set(_inbox(client, who[other], authority))


def test_filing_access_follows_the_basket(client, who):
    wi_id, (v1, v2) = _site(dt="B", builder="C", villages=2)
    _approve_site(client, who, wi_id)
    for other, number in (("B", "34-1"), ("C", "34-2")):
        assert _file_in_filing(client, who[other], v1, number).status_code == 404
        assert _file_by_letter(client, who[other], v1, number + "x").status_code in (400, 404)
    assert _file_in_filing(client, who["A"], v1, "34-3").status_code == 200
    r = _file_by_letter(client, who["A"], v2, "34-4")
    assert r.status_code == 201, r.text
    assert r.json()["decided"] is False  # a contractor's letter still goes to validation


def test_an_earlier_holder_cannot_file(client, who):
    """B held the site before A: its history stays readable, filing does not."""
    wi_id, (village,) = _site(assigned="B")
    db = SessionLocal()
    old = db.execute(select(Assignment).where(Assignment.work_item_id == wi_id)).scalar_one()
    old.is_active = False
    db.add(Assignment(work_item_id=wi_id, assignment_type="official", contractor_id=IDS["A"],
                      is_active=True, assigned_at=datetime.now(timezone.utc) - timedelta(days=1)))
    db.commit()
    db.close()
    _approve_site(client, who, wi_id)

    assert village in _inbox(client, who["A"])
    assert village not in _inbox(client, who["B"])
    assert _file_by_letter(client, who["B"], village, "34-5").status_code in (400, 404)


def test_reassigned_after_submission_keeps_the_contractor_who_drove(client, who):
    wi_id, (village,) = _site()
    r = _submit(client, who["A"], wi_id)
    db = SessionLocal()
    for a in db.execute(select(Assignment).where(Assignment.work_item_id == wi_id)).scalars():
        a.is_active = False
    db.add(Assignment(work_item_id=wi_id, assignment_type="official", contractor_id=IDS["B"],
                      is_active=True, assigned_at=datetime.now(timezone.utc)))
    db.commit()
    db.close()
    assert _review(client, who["coord"], r.json()["drive_test_id"]).status_code == 200
    assert _dt_contractor(wi_id) == IDS["A"]
    assert village in _inbox(client, who["A"])
    assert village not in _inbox(client, who["B"])


@pytest.mark.parametrize("decision", ["Returned", "Rejected"])
def test_sent_back_changes_nothing_in_acceptance(client, who, decision):
    wi_id, villages = _site(dt="B")
    r = _submit(client, who["A"], wi_id)
    assert _review(client, who["coord"], r.json()["drive_test_id"], decision).status_code == 200
    assert _cases(villages) == []
    assert _dt_contractor(wi_id) == IDS["B"]


def test_completing_twice_creates_no_duplicates(client, who):
    from app.services.drive_test_completion import complete_drive_test

    wi_id, villages = _site(villages=2)
    drive_test_id = _approve_site(client, who, wi_id)
    before = _cases(villages)
    db = SessionLocal()
    actor = db.execute(select(User).where(User.username == "uep34_pm")).scalar_one()
    complete_drive_test(db, db.get(WorkItem, wi_id), db.get(DriveTest, drive_test_id), actor)
    db.commit()
    db.close()
    assert _cases(villages) == before and len(before) == 4


def test_the_contractor_change_is_audited_with_old_and_new(client, who):
    wi_id, _ = _site(dt="B")
    _approve_site(client, who, wi_id)
    db = SessionLocal()
    entry = db.execute(
        select(AuditLog).where(AuditLog.module == "DriveTest", AuditLog.entity_type == "WorkItem",
                               AuditLog.entity_id == wi_id, AuditLog.old_value.isnot(None))
        .order_by(AuditLog.id.desc())
    ).scalars().first()
    db.close()
    assert entry.old_value["dt_sc_contractor_id"] == IDS["B"]
    assert entry.new_value["dt_sc_contractor_id"] == IDS["A"]


@pytest.mark.parametrize("dt,builder,owner", [
    (None, None, "No contractor"), ("B", None, "Uep34 B"), ("B", "C", "Uep34 B"),
    (None, "C", "No contractor"),
])
def test_no_assignment_keeps_the_current_contractor(client, who, dt, builder, owner):
    """The PM submits a site nobody is assigned to: nothing is guessed."""
    wi_id, (village,) = _site(assigned=None, dt=dt, builder=builder)
    _approve_site(client, who, wi_id, by="pm")
    assert _dt_contractor(wi_id) == IDS.get(dt)
    assert _inbox(client, who["pm"])[village] == owner


def test_a_returned_assignment_is_not_the_one_that_drove(client, who):
    wi_id, (village,) = _site(dt="B")
    r = client.post(f"{API}/work-items/{wi_id}/return-to-coordinator", headers=who["A"],
                    json={"reason": "road blocked"})
    assert r.status_code == 200, r.text
    _approve_site(client, who, wi_id, by="pm")
    assert _dt_contractor(wi_id) == IDS["B"]
    assert village not in _inbox(client, who["A"])


def test_an_off_air_site_gets_no_cases_until_it_is_on_air(client, who):
    wi_id, villages = _site(stage=OFFAIR)
    _approve_site(client, who, wi_id)
    assert _cases(villages) == []
    db = SessionLocal()
    db.get(WorkItem, wi_id).last_stage = ONAIR
    db.commit()
    db.close()
    assert set(villages) <= set(_inbox(client, who["A"]))


def test_a_cpm_re_import_keeps_the_drive_test_contractor(client, who):
    from app.services import cpm_columns as C
    from app.services.cpm_import import CpmImportService

    wi_id, _ = _site(dt="B")
    _approve_site(client, who, wi_id)
    db = SessionLocal()
    raw = [None] * 80
    raw[C.COL_HISTORY["dt_status"]] = "Problematic"
    raw[C.COL_HISTORY["dt_sc"]] = "Uep34 B"
    CpmImportService.__new__(CpmImportService)._apply_dt_seed(db.get(WorkItem, wi_id), raw)
    db.commit()
    db.close()
    assert _dt_contractor(wi_id) == IDS["A"]


def test_the_drive_test_contractor_keeps_the_cases_over_the_builder(client, who):
    """With or without an in-app approval in force, the cases follow the
    drive-test contractor, never the company that built the site."""
    wi_id, (village,) = _site(builder="C")
    drive_test_id = _approve_site(client, who, wi_id)
    db = SessionLocal()
    db.get(DriveTest, drive_test_id).is_active = False
    db.commit()
    db.close()
    assert village in _inbox(client, who["A"])
    assert village not in _inbox(client, who["C"])


def _site_sc() -> int:
    from app.models.reference import Contractor
    from app.services import cpm_columns as C

    db = SessionLocal()
    row = db.execute(select(Contractor).where(Contractor.name == C.SITE_SC)).scalar_one_or_none()
    if row is None:
        row = Contractor(name=C.SITE_SC, type="drive_test")
        db.add(row)
        db.commit()
    IDS["Site SC"] = row.id
    db.close()
    return IDS["Site SC"]


def _waiting(client, headers) -> int:
    groups = client.get(f"{API}/me/home", headers=headers).json()["groups"]
    return sum(t["count"] for g in groups for t in g["tickets"] if t["queue_key"] == "ict_case_waiting")


@pytest.mark.parametrize("dt,builder,holder", [
    ("B", "C", "B"), ("B", None, "B"), (None, "C", None), ("Site SC", "C", None),
])
def test_cpm_pending_acceptance_is_on_the_drive_test_contractors_home(client, who, dt, builder, holder):
    """A site CPM reports Done: its pending villages are on the Home of the
    DT SC. Where CPM names none or says "Site SC", no contractor has them."""
    _site_sc()
    before = {c: _waiting(client, who[c]) for c in "ABC"}
    _, villages = _site(assigned=None, dt=dt, builder=builder, dt_status="Done", villages=2)
    assert set(villages) <= set(_inbox(client, who["pm"]))
    for c in "ABC":
        mine = c == holder
        assert (set(villages) <= set(_inbox(client, who[c]))) is mine
        assert _waiting(client, who[c]) - before[c] == (2 if mine else 0)


def test_a_coordinator_sees_pending_acceptance_of_their_provinces_only(client, who):
    """Every contractor's villages, but only inside the coordinator's provinces."""
    from app.models.reference import Province

    here, inside = _site(assigned=None, dt="B", dt_status="Done")
    away, outside = _site(assigned=None, dt="B", dt_status="Done")
    db = SessionLocal()
    other = Province(name="Uep34 elsewhere")
    db.add(other)
    db.flush()
    db.get(Site, db.get(WorkItem, away).site_id).province_id = other.id
    coordinator = db.execute(select(User).where(User.username == "uep34_coord")).scalar_one()
    coordinator.sees_all_provinces = False
    coordinator.provinces = [db.get(Province, IDS["province"])]
    db.commit()
    try:
        seen = set(_inbox(client, who["coord"]))
        assert set(inside) <= seen and not set(outside) & seen
        assert set(inside + outside) <= set(_inbox(client, who["pm"]))
    finally:
        coordinator.sees_all_provinces = True
        coordinator.provinces = []
        db.commit()
        db.close()


def test_home_rail_and_inbox_counts_match(client, who):
    wi_id, _ = _site(builder="C", villages=3)
    _approve_site(client, who, wi_id)
    inbox = {a: len(_inbox(client, who["A"], a)) for a in ("ICT", "CRA")}
    home = client.get(f"{API}/me/home", headers=who["A"]).json()
    rail = {t["queue_key"]: t["count"] for t in home["rail_tickets"]}
    assert rail["acceptance_filing"] == inbox["ICT"] + inbox["CRA"]


# ---------------------------------------------------------------------------
# The data repair (run after migrations) and the migration's downgrade
# ---------------------------------------------------------------------------
def _approved_before_uep34(**site) -> tuple[int, list[int]]:
    """A site as the old code left it: approved in the app, DT Done, the
    drive-test contractor never set and no case created."""
    wi_id, villages = _site(dt_status="Done", **site)
    now = datetime.now(timezone.utc)
    db = SessionLocal()
    db.add(DriveTest(work_item_id=wi_id, status="Approved", is_active=True,
                     execution_date=jalali.tehran_today(), submitted_at=now - timedelta(days=2),
                     coordinator_reviewed_at=now - timedelta(days=1)))
    db.commit()
    db.close()
    return wi_id, villages


def _migrate(step: str) -> None:
    import importlib.util

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    from app.core.database import engine
    from tests.conftest import BACKEND_DIR

    path = BACKEND_DIR / "alembic" / "versions" / "a6d3f1b8c724_uep34_acceptance_after_dt_approval.py"
    spec = importlib.util.spec_from_file_location("uep34_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        getattr(module, step)()


def test_the_migration_repairs_approved_in_app_sites_and_undoes_it(client, who, capsys):
    wrong, wrong_villages = _approved_before_uep34(dt="B")
    nobody, nobody_villages = _approved_before_uep34(assigned=None)
    # CPM only: DT Done with no drive test in the app. Left alone.
    cpm_only, cpm_villages = _site(dt="B", dt_status="Done", assigned="A")

    from app.scripts.migrate_with_lock import run_one_time_repairs

    _migrate("upgrade")  # the migration itself no longer touches data (UEP-42)
    assert "moved to after migrations" in capsys.readouterr().out
    assert _dt_contractor(wrong) == IDS["B"] and _cases(nobody_villages) == []

    run_one_time_repairs()
    printed = capsys.readouterr().out
    assert "fixed=" in printed and "created=" in printed and "moved=" in printed
    assert "no_contractor=" in printed
    assert _dt_contractor(wrong) == IDS["A"]
    assert len(_cases(wrong_villages)) == 2 and len(_cases(nobody_villages)) == 2
    assert _dt_contractor(nobody) is None
    assert _dt_contractor(cpm_only) == IDS["B"] and _cases(cpm_villages) == []

    from app.services import drive_test_repair

    db = SessionLocal()
    again = drive_test_repair.repair(db)
    db.commit()
    db.close()
    assert (again["fixed"], again["created"]) == (0, 0)

    # A case worked on since the repair survives the downgrade.
    r = client.post(f"{API}/acceptance/cases/update", headers=who["pm"], json={
        "village_ids": wrong_villages, "authority": "CRA", "choice": "comment", "comment": "called"})
    assert r.status_code == 200, r.text
    _migrate("downgrade")
    assert _dt_contractor(wrong) == IDS["B"]
    assert _cases(wrong_villages) == [(wrong_villages[0], "CRA")]
    assert _cases(nobody_villages) == []


def test_the_migration_counts_cases_it_moves(client, who):
    from app.services import drive_test_repair

    wi_id, _ = _approved_before_uep34(builder="C", villages=2)
    _inbox(client, who["pm"])  # the old read path created the cases, in nobody's basket
    db = SessionLocal()
    counts = drive_test_repair.repair(db)
    db.commit()
    db.close()
    # dt_sc was empty, so the site is "fixed", and its four cases move to A.
    assert counts["fixed"] >= 1 and counts["moved"] >= 4


# ---------------------------------------------------------------------------
# Part B
# ---------------------------------------------------------------------------
def test_a_drive_test_needs_only_its_date(client, who):
    wi_id, _ = _site()
    assert _submit(client, who["A"], wi_id).status_code == 200


def test_the_date_is_required(client, who):
    wi_id, _ = _site()
    r = client.post(f"{API}/work-items/{wi_id}/drive-test", headers=who["A"], json={})
    assert r.status_code == 422


def test_future_and_pre_on_air_dates_are_refused(client, who):
    wi_id, _ = _site()
    db = SessionLocal()
    wi = db.get(WorkItem, wi_id)
    wi.launch_date_gregorian = jalali.tehran_today() - timedelta(days=10)
    db.commit()
    db.close()
    tomorrow = jalali.tehran_today() + timedelta(days=1)
    early = jalali.tehran_today() - timedelta(days=11)
    assert _submit(client, who["A"], wi_id, tomorrow).status_code == 422
    assert _submit(client, who["A"], wi_id, early).status_code == 422
    assert _submit(client, who["A"], wi_id, early + timedelta(days=1)).status_code == 200


def test_the_contractor_queues_carry_what_the_panel_shows(client, who):
    wi_id, villages = _site(villages=2)
    db = SessionLocal()
    db.get(WorkItem, wi_id).launch_date_gregorian = date(2026, 10, 5)
    db.commit()
    db.close()

    def row(tab):
        r = client.get(f"{API}/drive-tests/my/queue", headers=who["A"], params={"tab": tab})
        assert r.status_code == 200, r.text
        return next(x for x in r.json() if x["work_item_id"] == wi_id)

    todo = row("todo")
    assert todo["on_air_date"] == "2026-10-05"
    assert [v["id"] for v in todo["villages"]] == villages
    assert todo["requested_technologies"] == ["2G", "4G"] and todo["site_type"] == "Target"
    assert todo["province"] == "Uep34Prov" and todo["sla_days"] > 0

    day = jalali.tehran_today()
    assert _submit(client, who["A"], wi_id, day).status_code == 200
    sent = row("submitted")
    assert sent["execution_date"] == day.isoformat() and sent["submitted_at"]
    assert [v["id"] for v in sent["villages"]] == villages
    assert sent["on_air_date"] == "2026-10-05" and sent["requested_technologies"] == ["2G", "4G"]
