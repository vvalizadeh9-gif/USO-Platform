"""Acceptance cases (UEP-22): Filing's inbox, saves, history, Baskets, roles.

What is protected, by the brief's sections:

* **Rules** (§4.2, §5.6): days in basket, the stale-comment rule, the age
  buckets, the backfill mapping, and the waiting start (Submissions sent_at,
  else the app's DT approval, else CPM's drive-test date, else the first import).
* **States** (§4.2): three only; waiting is the contractor's basket; a
  rejection lands in its category's basket; Fixed returns it and resets the
  clock; approved leaves the inbox.
* **Validation link** (§5.3): a contractor's filing waits for the
  coordinator, who confirms or changes the category.
* **Roles** (§4.4) on every endpoint, and **one count** across inbox, Home
  and Baskets (§5.7).

Run with:  cd backend && pytest tests/test_acceptance_cases.py -q
"""
import os
import sys
from datetime import date, datetime, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_acceptance_cases_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

DB_PATH = "/tmp/uep_acceptance_cases_pytest.db"
API = "/api/v1/acceptance"
INSIGHTS = "/api/v1/insights/acceptance-baskets"
ONAIR = "راه_اندازی_دائم"
PDF = b"%PDF-1.4\n% test letter\n"
PASSWORD = "Test-Fixture-Passphrase"

#: label -> village id
V: dict[str, int] = {}
IDS: dict[str, int] = {}


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        _seed()
        yield c


# ---------------------------------------------------------------------------
# Seed
# ---------------------------------------------------------------------------
def _seed() -> None:
    """Two provinces, two contractors, and the villages each case stands for.

    * ``a1``, ``a2``  P1, contractor A, waiting (a2 CPM-dated 2015: legacy)
    * ``rej``         P1, contractor A, ICT already Rejected: Needs category
    * ``ok``          P1, contractor A, ICT already Approved
    * ``sent``        P1, contractor A, sent to ICT HQ 30 days ago
    * ``app``         P1, contractor A, drive test approved in the app 10 days ago
    * ``b1``          P2, contractor B, waiting
    * ``offair``      not on air: no case
    """
    from app.models.reference import Contractor, Province
    from app.models.submission import SubmissionItem
    from app.models.workitem import DriveTest, Site, Village, WorkItem

    db = SessionLocal()
    try:
        p1, p2 = Province(name="CaseProv1"), Province(name="CaseProv2")
        ca, cb = Contractor(name="Contractor A", type="drive_test"), Contractor(name="Contractor B", type="drive_test")
        db.add_all([p1, p2, ca, cb])
        db.flush()
        IDS.update(p1=p1.id, p2=p2.id, ca=ca.id, cb=cb.id)
        now = datetime.now(timezone.utc)

        def village(label, province, contractor, *, ict="NotFiled", stage=ONAIR,
                    first_seen=None):
            site = Site(site_code=f"CS-{label}", province_id=province.id)
            db.add(site)
            db.flush()
            wi = WorkItem(site_id=site.id, site_type="Target", requested_technology="2G",
                          dt_status="Done", dt_sc_contractor_id=contractor.id,
                          dt_date_gregorian=date(2015, 1, 1), current_stage="DT Done",
                          last_stage=stage)
            db.add(wi)
            db.flush()
            v = Village(work_item_id=wi.id, village_code=f"C-{label}", village_name=f"روستا {label}",
                        target_classification="هدف", ict_status=ict, first_seen_at=first_seen)
            db.add(v)
            db.flush()
            V[label] = v.id
            IDS[f"wi_{label}"] = wi.id
            return wi

        village("a1", p1, ca)
        village("a2", p1, ca, first_seen=now - timedelta(days=20))
        village("rej", p1, ca, ict="Rejected")
        village("ok", p1, ca, ict="Approved")
        village("sent", p1, ca)
        # A calendar date, so counted from Tehran's today like the case clock.
        from app.services.acceptance_cases.rules import tehran_today

        db.add(SubmissionItem(village_id=V["sent"], reason="outside", source="mojri",
                              sent_at=tehran_today() - timedelta(days=30)))
        app_wi = village("app", p1, ca)
        db.add(DriveTest(work_item_id=app_wi.id, status="Approved", is_active=True,
                         coordinator_reviewed_at=now - timedelta(days=10)))
        village("b1", p2, cb)
        village("offair", p1, ca, stage="نصب")
        db.commit()
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------
def _login(client, username, password=PASSWORD) -> dict:
    r = client.post("/api/v1/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


def _user(client, admin, username, role, *, provinces=None, contractor_id=None) -> dict:
    roles = client.get("/api/v1/reference/roles", headers=admin).json()
    r = client.post("/api/v1/admin/users", headers=admin, json={
        "username": username, "password": PASSWORD, "first_name": username.title(),
        "family_name": role, "role_id": next(x["id"] for x in roles if x["name"] == role),
        "contractor_id": contractor_id, "sees_all_provinces": provinces is None,
        "province_ids": provinces or [],
    })
    assert r.status_code == 201, r.text
    return _login(client, username)


@pytest.fixture(scope="module")
def who(client):
    admin = _login(client, "admin", "Admin@12345")
    return {
        "admin": admin,
        "pm": _user(client, admin, "casepm", "PM"),
        "coord": _user(client, admin, "casecoord", "Coordinator", provinces=[IDS["p1"]]),
        "co_a": _user(client, admin, "caseco_a", "Contractor", contractor_id=IDS["ca"]),
        "co_b": _user(client, admin, "caseco_b", "Contractor", contractor_id=IDS["cb"]),
        "power": _user(client, admin, "casepower", "CpgPower"),
        "pso": _user(client, admin, "casepso", "CpgPso"),
        "viewer": _user(client, admin, "caseviewer", "Viewer"),
        "rm": _user(client, admin, "caserm", "RegionalManager", provinces=[IDS["p1"]]),
    }


def _inbox(client, h, authority="ICT", **params) -> dict:
    r = client.get(f"{API}/inbox", headers=h, params={"authority": authority, **params})
    assert r.status_code == 200, r.text
    return r.json()


def _rows(payload) -> dict[int, dict]:
    return {row["village_id"]: row for g in payload["groups"] for row in g["rows"]}


def _save(client, h, ids, choice, comment="Followed up", **extra):
    return client.post(f"{API}/cases/update", headers=h, json={
        "village_ids": ids, "authority": extra.pop("authority", "ICT"), "choice": choice,
        "comment": comment, **extra,
    })


def _scan(client, h) -> str:
    r = client.post(f"{API}/scans", headers=h, files={"file": ("letter.pdf", PDF)})
    assert r.status_code == 201, r.text
    return r.json()["scan_id"]


def _letter(client, h) -> dict:
    return {"letter_no": "9870", "letter_date": "1405/08/21", "scan_ids": [_scan(client, h)]}


# ---------------------------------------------------------------------------
# Rules (no database)
# ---------------------------------------------------------------------------
def test_age_buckets_follow_days_in_basket():
    from app.services.acceptance_cases.rules import bucket_of

    assert [bucket_of(d) for d in (0, 90, 91, 182, 183, 365, 366, 4341)] == [
        "u3", "u3", "m3_6", "m3_6", "m6_12", "m6_12", "o1y", "o1y"]


def test_stale_comment_rule():
    from app.services.acceptance_cases.rules import Clock, is_stale

    today = date(2026, 11, 20)
    clock = Clock(today, sla_days=14, fresh_days=7)
    fresh = datetime(2026, 11, 14, 9, tzinfo=timezone.utc)
    old = datetime(2026, 11, 1, 9, tzinfo=timezone.utc)
    assert is_stale("waiting", None, clock)
    assert not is_stale("waiting", fresh, clock)
    assert is_stale("rejected", old, clock)
    assert not is_stale("approved", None, clock)


def test_backfill_mapping_and_waiting_start():
    from app.services.acceptance_cases import sync

    assert [sync.state_for_status(s) for s in ("Approved", "Rejected", "Returned", "Pending", "NotFiled", None)] == [
        "approved", "rejected", "waiting", "waiting", "waiting", "waiting"]
    facts = sync.Facts(dt={}, sent={1: date(2026, 10, 1)}, first_import=date(2026, 9, 30))
    dt = sync.DtApproval(date(2026, 10, 10), None)
    assert sync.waiting_start(1, dt, date(2026, 9, 30), facts) == date(2026, 10, 1)
    assert sync.waiting_start(2, dt, date(2026, 9, 30), facts) == date(2026, 10, 10)
    assert sync.waiting_start(2, None, date(2026, 9, 30), facts) == date(2026, 9, 30)
    # Legacy: CPM's drive-test date, else first_seen_at, else the first import.
    today = date(2026, 11, 20)
    assert sync.legacy_date(date(2023, 3, 5), None, None, facts, today) == date(2023, 3, 5)
    assert sync.legacy_date(None, None, None, facts, today) == date(2026, 9, 30)
    assert sync.legacy_date(date(2027, 1, 1), None, None, facts, today) == date(2026, 9, 30)  # a typing mistake


def test_required_fields_per_choice():
    from app.services.acceptance_cases.update import UpdateRequest, field_errors

    def fields(**kw):
        req = UpdateRequest(village_ids=(1,), authority="ICT", **kw)
        return {e["field"] for e in field_errors(req)}

    assert fields(choice="waiting", comment=" ") == {"comment"}
    assert fields(choice="waiting", comment="ok") == set()
    assert fields(choice="approved", comment="ok") == {"letter_no", "letter_date"}
    assert fields(choice="rejected", comment="ok", letter_no="1", letter_date="1405/08/01") == {"category"}


# ---------------------------------------------------------------------------
# The universe, backfill and dates
# ---------------------------------------------------------------------------
def test_pm_inbox_holds_the_open_universe_cases(client, who):
    rows = _rows(_inbox(client, who["pm"]))
    assert set(rows) == {V["a1"], V["a2"], V["rej"], V["sent"], V["app"], V["b1"]}
    assert V["ok"] not in rows and V["offair"] not in rows
    assert rows[V["rej"]]["state"] == "rejected" and rows[V["rej"]]["basket_key"] == "needs_category"
    assert rows[V["a1"]]["basket_owner"] == "Contractor A"


def rules_today():
    from app.services.acceptance_cases import rules

    return rules.tehran_today()


def _dt_date(village_id):
    from app.models.workitem import Village

    with SessionLocal() as db:
        return db.get(Village, village_id).work_item.dt_date_gregorian.isoformat()


def test_waiting_starts_at_sent_then_dt_approval_then_the_cpm_date(client, who):
    rows = _rows(_inbox(client, who["pm"]))
    assert rows[V["sent"]]["days_in_basket"] == 30
    assert rows[V["app"]]["days_in_basket"] == 10
    # Legacy: the drive test CPM reports, as Acceptance and Explorer count it.
    tested = date.fromisoformat(_dt_date(V["a2"]))
    assert rows[V["a2"]]["days_in_basket"] == (rules_today() - tested).days


def test_uep120_the_village_view_says_who_has_the_ssv_letter(client, who):
    from app.services.acceptance_cases.rules import tehran_today

    rows = {r["village_id"]: r for r in _villages(client, who["pm"])["rows"]}
    # Sent outside UEP: a day, and no letter.
    assert rows[V["sent"]]["ssv_letters"] == {
        "sent_on": (tehran_today() - timedelta(days=30)).isoformat(), "mtn": None, "ict": None, "cra": None}
    assert rows[V["a1"]]["ssv_letters"] is None


def test_a_case_opened_before_the_rule_moves_to_its_drive_test(client, who):
    from app.models.acceptance_case import AcceptanceCase
    from app.services.acceptance_cases import sync

    with SessionLocal() as db:
        case = db.query(AcceptanceCase).filter_by(village_id=V["a2"], authority="ICT").one()
        right, case.state_since = case.state_since, date(2026, 9, 30)
        db.commit()
        sync.refresh_waiting_starts(db, rules_today())
        db.commit()
        db.refresh(case)
        assert case.state_since == right


def test_every_open_case_without_a_comment_is_flagged(client, who):
    payload = _inbox(client, who["pm"])
    assert payload["counts"]["no_comment"] == payload["counts"]["all"] == 6


def test_history_shows_imported_and_submitted_steps(client, who):
    r = client.get(f"{API}/cases/{V['sent']}/history", headers=who["pm"], params={"authority": "ICT"})
    assert r.status_code == 200, r.text
    steps = r.json()["steps"]
    assert [s["kind"] for s in steps] == ["dt", "submitted", "now"]
    assert steps[0]["title"] == "Imported from CPM"
    assert steps[-1]["delta_days"] == 30


# ---------------------------------------------------------------------------
# Saves
# ---------------------------------------------------------------------------
def test_comment_is_required(client, who):
    r = _save(client, who["co_a"], [V["a1"]], "waiting", comment="")
    assert r.status_code == 400
    assert {"field": "comment", "code": "missing"} in r.json()["detail"]["errors"]


def test_contractor_comment_drops_the_no_comment_count(client, who):
    before = _inbox(client, who["co_a"])["counts"]["no_comment"]
    r = _save(client, who["co_a"], [V["a1"]], "waiting", comment="Followed up with ICT")
    assert r.status_code == 200, r.text
    after = _inbox(client, who["co_a"])["counts"]["no_comment"]
    assert after == before - 1
    box = client.get(f"{API}/cases/{V['a1']}", headers=who["co_a"], params={"authority": "ICT"}).json()["boxes"][0]
    assert box["comment"]["text"] == "Followed up with ICT" and not box["comment"]["stale"]


def test_a_retried_save_is_applied_once(client, who):
    body = dict(request_id="retry-1")
    assert _save(client, who["co_a"], [V["a2"]], "waiting", **body).json()["replayed"] is False
    assert _save(client, who["co_a"], [V["a2"]], "waiting", **body).json()["replayed"] is True
    steps = client.get(f"{API}/cases/{V['a2']}/history", headers=who["pm"], params={"authority": "ICT"}).json()["steps"]
    assert sum(1 for s in steps if s["kind"] == "comment") == 1


def test_coordinator_rejects_with_cpg_power_and_it_lands_in_that_basket(client, who):
    r = _save(client, who["coord"], [V["a2"]], "rejected", comment="Temporary power",
              category="ict_coverage", owner="CpgPower", **_letter(client, who["coord"]))
    assert r.status_code == 200, r.text
    assert r.json()["applied"] == [V["a2"]]
    power = _rows(_inbox(client, who["power"]))
    assert set(power) == {V["a2"]} and power[V["a2"]]["basket_key"] == "team:CpgPower"
    assert V["a2"] not in _rows(_inbox(client, who["co_a"]))
    assert _rows(_inbox(client, who["pso"])) == {}


def test_team_cannot_record_a_verdict(client, who):
    r = _save(client, who["power"], [V["a2"]], "approved", **_letter(client, who["pm"]))
    assert r.status_code == 403


def _approve_recovery(client, h, village, authority="ICT"):
    case_id = _box(client, h, village, authority, authority)["case_id"]
    r = client.post(f"{API}/recoveries/review", headers=h, json={"case_ids": [case_id], "decision": "approve"})
    assert r.status_code == 200, r.text


def test_team_recovers_and_the_approved_case_returns_to_the_contractor(client, who):
    r = _save(client, who["power"], [V["a2"]], "waiting", comment="Grid connected")
    assert r.status_code == 200, r.text
    assert r.json()["recovering"] == [V["a2"]]
    assert _rows(_inbox(client, who["power"])) == {} and V["a2"] not in _rows(_inbox(client, who["co_a"]))
    _approve_recovery(client, who["pm"], V["a2"])
    row = _rows(_inbox(client, who["co_a"]))[V["a2"]]
    assert row["state"] == "waiting" and row["days_in_basket"] == 0
    steps = client.get(f"{API}/cases/{V['a2']}/history", headers=who["pm"], params={"authority": "ICT"}).json()["steps"]
    kinds = [s["kind"] for s in steps]
    assert kinds[-4:] == ["rejected", "recovered", "fixed", "now"]
    rejected = next(s for s in steps if s["kind"] == "rejected")
    assert rejected["note"] == "Temporary power" and rejected["letter"]["no"] == "9870"


def test_approve_leaves_the_inbox(client, who):
    r = _save(client, who["pm"], [V["app"]], "approved", comment="ICT letter received",
              **_letter(client, who["pm"]))
    assert r.status_code == 200, r.text
    assert V["app"] not in _rows(_inbox(client, who["pm"]))
    boxes = client.get(f"{API}/cases/{V['app']}", headers=who["pm"], params={"authority": "ICT"}).json()["boxes"]
    assert boxes[0]["state"] == "approved" and boxes[1]["authority"] == "CRA"


def test_multi_village_save_is_all_or_nothing(client, who):
    r = _save(client, who["coord"], [V["a1"], V["b1"]], "waiting", comment="Batch note")
    assert r.status_code == 404            # b1 is outside the coordinator's provinces
    steps = client.get(f"{API}/cases/{V['a1']}/history", headers=who["pm"], params={"authority": "ICT"}).json()["steps"]
    assert not any(s.get("note") == "Batch note" for s in steps)
    r = _save(client, who["pm"], [V["a1"], V["b1"]], "waiting", comment="Batch note")
    assert r.status_code == 200 and sorted(r.json()["applied"]) == sorted([V["a1"], V["b1"]])


def test_contractor_filing_waits_for_validation_and_the_coordinator_sets_the_category(client, who):
    from app.models.acceptance_workflow import AcceptanceSubmission

    r = _save(client, who["co_a"], [V["sent"]], "rejected", comment="Report page missing",
              category="ict_route", **_letter(client, who["co_a"]))
    assert r.status_code == 200, r.text
    assert r.json()["in_validation"] == [V["sent"]]
    row = _rows(_inbox(client, who["pm"]))[V["sent"]]
    assert row["state"] == "waiting" and row["in_validation"]

    db = SessionLocal()
    try:
        sub = db.query(AcceptanceSubmission).filter_by(village_id=V["sent"], review_status="Pending").one()
        sid, version = sub.id, sub.version
    finally:
        db.close()
    r = client.post(f"{API}/letters/review", headers=who["coord"], json={
        "authority": "ICT", "decision": "confirm",
        "items": [{"submission_id": sid, "version": version, "category": "ict_other",
                   "owner": "CpgPso", "comment": "Land papers"}],
    })
    assert r.status_code == 200, r.text
    assert set(_rows(_inbox(client, who["pso"]))) == {V["sent"]}
    assert V["sent"] not in _rows(_inbox(client, who["co_a"]))


def test_only_pm_and_coordinators_change_a_basket(client, who):
    case_id = _rows(_inbox(client, who["pm"]))[V["rej"]]["case_id"]
    body = {"category": "ict_other", "owner": "PM", "comment": "Land issue"}
    assert client.post(f"{API}/cases/{case_id}/basket", headers=who["co_a"], json=body).status_code in (403, 404)
    r = client.post(f"{API}/cases/{case_id}/basket", headers=who["coord"], json=body)
    assert r.status_code == 200, r.text
    assert _rows(_inbox(client, who["pm"]))[V["rej"]]["basket_key"] == "parked"
    steps = client.get(f"{API}/cases/{V['rej']}/history", headers=who["pm"], params={"authority": "ICT"}).json()["steps"]
    changed = next(s for s in steps if s["kind"] == "basket_changed")
    assert changed["note"] == "Land issue" and changed["actor"]


# ---------------------------------------------------------------------------
# Roles and one count
# ---------------------------------------------------------------------------
def test_roles_on_every_endpoint(client, who):
    for name in ("rm", "admin"):
        assert client.get(f"{API}/inbox", headers=who[name], params={"authority": "ICT"}).status_code == 403
    # UEP-48: Acceptance baskets is retired. Its readers get a 410 that says
    # where to look; everyone else is still refused by the feature check.
    for name in ("viewer", "coord"):
        gone = client.get(INSIGHTS, headers=who[name])
        assert gone.status_code == 410 and "Status" in gone.json()["detail"]
    for name in ("co_a", "power", "rm"):
        assert client.get(INSIGHTS, headers=who[name]).status_code == 403
    assert _save(client, who["viewer"], [V["a1"]], "waiting").status_code == 403
    coord = _rows(_inbox(client, who["coord"]))
    assert V["b1"] not in coord and V["a1"] in coord
    assert set(_rows(_inbox(client, who["co_b"]))) == {V["b1"]}


def _home(client, h) -> dict:
    r = client.get("/api/v1/home/summary", headers=h)
    assert r.status_code == 200, r.text
    return {t["queue_key"]: t for g in r.json()["groups"] for t in g["tickets"]}


def test_counts_agree_across_inbox_and_home(client, who):
    ict, cra = _inbox(client, who["pm"], "ICT"), _inbox(client, who["pm"], "CRA")
    home = _home(client, who["pm"])
    # UEP-37: a village in validation is in the validation count, not here.
    waiting_filing = [r for r in _rows(ict).values() if not r["in_validation"]]
    assert home["ict_pending"]["count"] == len(waiting_filing)
    assert home["cra_pending"]["count"] == sum(not r["in_validation"] for r in _rows(cra).values())
    assert home["ict_pending"]["acceptance"]["no_comment"] == ict["counts"]["no_comment"]
    co = _home(client, who["co_a"])
    mine = _inbox(client, who["co_a"], "ICT")
    assert co["ict_case_waiting"]["count"] == sum(
        r["state"] == "waiting" and not r["in_validation"] for r in _rows(mine).values())


def test_basket_cell_is_gone(client, who):
    assert client.get(f"{INSIGHTS}/cell", headers=who["pm"],
                      params={"basket": "x", "bucket": "total"}).status_code == 410


def test_explorer_side_carries_the_case(client, who):
    r = client.get(f"/api/v1/explorer/sites/{IDS['wi_a1']}", headers=who["pm"])
    assert r.status_code == 200, r.text
    village = r.json()["villages"][0]
    assert village["ict"]["case"]["state"] == "waiting"
    assert village["ict"]["case"]["basket"] == "Contractor A"


# ---------------------------------------------------------------------------
# UEP-24 F5: ICT and CRA are separate tasks -- either may be approved first
# ---------------------------------------------------------------------------
def _box(client, h, village, authority, side):
    boxes = client.get(f"{API}/cases/{village}", headers=h, params={"authority": authority}).json()["boxes"]
    return next(b for b in boxes if b["authority"] == side)


def test_f5_cra_may_be_approved_while_ict_is_still_waiting(client, who):
    r = _save(client, who["pm"], [V["b1"]], "approved", authority="CRA",
              comment="CRA letter received", **_letter(client, who["pm"]))
    assert r.status_code == 200, r.text
    # Filing's CRA side still says ICT is waiting.
    assert _box(client, who["pm"], V["b1"], "CRA", "ICT")["label"] == "Waiting for ICT"
    assert _box(client, who["pm"], V["b1"], "CRA", "CRA")["state"] == "approved"
    r = _save(client, who["pm"], [V["b1"]], "approved", comment="ICT letter received",
              **_letter(client, who["pm"]))
    assert r.status_code == 200, r.text


def test_f5_ict_first_then_cra_also_works(client, who):
    r = _save(client, who["pm"], [V["sent"]], "approved", comment="ICT letter received",
              **_letter(client, who["pm"]))
    assert r.status_code == 200, r.text
    r = _save(client, who["pm"], [V["sent"]], "approved", authority="cra",
              comment="CRA letter received", **_letter(client, who["pm"]))
    assert r.status_code == 200, r.text


# ---------------------------------------------------------------------------
# UEP-24 F10: a rejection owner comments on, and marks fixed, its own cases
# ---------------------------------------------------------------------------
def test_f10_cpg_power_comments_and_marks_fixed_its_own_case(client, who):
    r = _save(client, who["pm"], [V["a1"]], "rejected", comment="No mains power",
              category="ict_coverage", owner="CpgPower", **_letter(client, who["pm"]))
    assert r.status_code == 200, r.text
    case_id = _box(client, who["pm"], V["a1"], "ICT", "ICT")["case_id"]
    assert _inbox(client, who["power"])["can"]["owner_fix"] is True

    # Another team's case is not there for them; neither is a move or a verdict.
    assert client.post(f"{API}/cases/{case_id}/owner", headers=who["pso"],
                       json={"action": "fixed", "comment": "x"}).status_code == 404
    assert client.post(f"{API}/cases/{case_id}/basket", headers=who["power"],
                       json={"category": "ict_other", "owner": "PM", "comment": "not ours"}).status_code == 403
    assert client.post(f"{API}/cases/{case_id}/owner", headers=who["power"],
                       json={"action": "fixed", "comment": "  "}).status_code == 400

    r = client.post(f"{API}/cases/{case_id}/owner", headers=who["power"],
                    json={"action": "comment", "comment": "Generator ordered"})
    assert r.status_code == 200, r.text
    assert V["a1"] in _rows(_inbox(client, who["power"]))

    r = client.post(f"{API}/cases/{case_id}/owner", headers=who["power"], json={
        "action": "fixed", "comment": "Grid connected", "scan_ids": [_scan(client, who["power"])]})
    assert r.status_code == 200, r.text
    assert V["a1"] not in _rows(_inbox(client, who["power"]))
    _approve_recovery(client, who["pm"], V["a1"])
    assert _rows(_inbox(client, who["co_a"]))[V["a1"]]["state"] == "waiting"
    steps = client.get(f"{API}/cases/{V['a1']}/history", headers=who["pm"],
                       params={"authority": "ICT"}).json()["steps"]
    assert [s["kind"] for s in steps][-5:] == ["rejected", "comment", "recovered", "fixed", "now"]

    from app.models.acceptance import AuditLog

    db = SessionLocal()
    try:
        logged = db.query(AuditLog).filter(AuditLog.entity_type == "AcceptanceCase",
                                           AuditLog.entity_id == case_id).all()
        assert {(e.new_value or {}).get("owner_action") for e in logged} >= {"comment", "fixed"}
    finally:
        db.close()


# ---------------------------------------------------------------------------
# UEP-32: Filing's village view and a result per technology
# ---------------------------------------------------------------------------
def _xlsx_bytes(rows=(("Code", "Result"), ("C-m1", "OK"))) -> bytes:
    import io

    from openpyxl import Workbook

    book = Workbook()
    for r in rows:
        book.active.append(list(r))
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _upload(client, h, name, body) -> str:
    r = client.post(f"{API}/scans", headers=h, files={"file": (name, body)})
    assert r.status_code == 201, r.text
    return r.json()["scan_id"]


def _add_village(label, tech, *, province="p1", contractor="ca") -> int:
    """A fresh on-air village after the seed (its case is made on the next inbox read)."""
    from app.models.workitem import Site, Village, WorkItem

    db = SessionLocal()
    try:
        site = Site(site_code=f"CS-{label}", province_id=IDS[province])
        db.add(site)
        db.flush()
        wi = WorkItem(site_id=site.id, site_type="Target", requested_technology=tech, dt_status="Done",
                      dt_sc_contractor_id=IDS[contractor], dt_date_gregorian=date(2015, 1, 1),
                      current_stage="DT Done", last_stage=ONAIR)
        db.add(wi)
        db.flush()
        v = Village(work_item_id=wi.id, village_code=f"C-{label}", village_name=f"روستا {label}",
                    target_classification="هدف", ict_status="NotFiled")
        db.add(v)
        db.commit()
        V[label] = v.id
        return v.id
    finally:
        db.close()


def _villages(client, h, authority="ICT", **params) -> dict:
    return _inbox(client, h, authority, view="villages", **params)


def _items(client, h, items, comment="Letter received", authority="ICT", scans=None):
    return client.post(f"{API}/cases/update", headers=h, json={
        "authority": authority, "comment": comment, "letter_no": "9941", "letter_date": "1405/08/21",
        "scan_ids": scans if scans is not None else [_scan(client, h)], "items": items,
    })


def _claims_of(village_id) -> dict[str, str]:
    from app.models.acceptance_workflow import AcceptanceSubmission

    db = SessionLocal()
    try:
        sub = (db.query(AcceptanceSubmission).filter_by(village_id=village_id, authority="ICT")
               .order_by(AcceptanceSubmission.id.desc()).first())
        return {t.technology: t.claimed_status for t in sub.technologies}
    finally:
        db.close()


def test_uep32_village_view_rows_carry_province_contractor_techs_and_bucket(client, who):
    _add_village("m1", "2G3G4G")
    payload = _villages(client, who["pm"])
    rows = {r["village_id"]: r for r in payload["rows"]}
    m1 = rows[V["m1"]]
    assert m1["province"] == "CaseProv1" and m1["contractor"] == "Contractor A"
    assert [t["tech"] for t in m1["techs"]] == ["2G", "3G", "4G"]
    assert {t["state"] for t in m1["techs"]} == {"waiting"}
    assert m1["status_bucket"] == "not_filled" and m1["read_only"] is False
    assert sum(payload["buckets"].values()) == len(payload["rows"])
    # Not filled first, then rejected, then the rest.
    order = [r["status_bucket"] for r in payload["rows"]]
    assert order == sorted(order, key=["not_filled", "rejected", "waiting", "rejected_teams", "in_validation"].index)
    # A commented village has a last comment and is no longer "not filled".
    a2 = rows[V["a2"]]
    assert a2["last_comment"]["text"] and a2["last_comment"]["age_days"] == 0
    assert m1["ssv_letters"] is None  # never left MTN
    # The groups view is untouched.
    assert _inbox(client, who["pm"])["groups"]


def test_uep82_contractor_only_comments_on_another_owners_village(client, who):
    # ``rej`` (contractor A) is with the PM since the basket test.
    payload = _villages(client, who["co_a"])
    rows = {r["village_id"]: r for r in payload["rows"]}
    assert rows[V["rej"]]["with_others"] is True
    assert rows[V["rej"]]["status_bucket"] == "rejected_teams"
    assert payload["buckets"]["rejected_teams"] >= 1
    # The inbox's own scope and counts stay narrow (To do is only their own move).
    assert V["rej"] not in _rows(_inbox(client, who["co_a"]))
    assert payload["counts"] == _inbox(client, who["co_a"])["counts"]
    # No letter and no recovery (UEP-36 allowed the letter), but a comment.
    r = _items(client, who["co_a"], [{"village_id": V["rej"], "techs": {"2G": "approved"}}])
    assert r.status_code == 403
    assert _save(client, who["co_a"], [V["rej"]], "waiting", comment="Done").status_code == 403
    assert _save(client, who["co_a"], [V["rej"]], "comment", comment="Asked the PM").status_code == 200


def test_uep36_another_contractor_still_cannot_act_on_it(client, who):
    r = _items(client, who["co_b"], [{"village_id": V["rej"], "techs": {"2G": "approved"}}])
    assert r.status_code == 404


def test_uep36_a_returned_round_carries_who_why_and_what_was_filed(client, who):
    vid = _add_village("m6", "2G3G4G")
    _villages(client, who["co_a"])
    r = _items(client, who["co_a"], [{"village_id": vid, "category": "ict_route",
                                      "techs": {"2G": "approved", "3G": "approved", "4G": "rejected"}}])
    assert r.status_code == 200, r.text
    from app.models.acceptance_workflow import AcceptanceSubmission
    db = SessionLocal()
    try:
        sub = db.query(AcceptanceSubmission).filter_by(village_id=vid, review_status="Pending").one()
        sid, version = sub.id, sub.version
    finally:
        db.close()
    r = client.post(f"{API}/letters/review", headers=who["coord"], json={
        "authority": "ICT", "decision": "return", "reason": "Scan is unreadable",
        "items": [{"submission_id": sid, "version": version}],
    })
    assert r.status_code == 200, r.text
    row = {x["village_id"]: x for x in _villages(client, who["co_a"])["rows"]}[vid]
    ret = row["returned"]
    assert ret["reason"] == "Scan is unreadable" and ret["role"] == "Coordinator"
    assert ret["techs"] == {"2G": "approved", "3G": "approved", "4G": "rejected"}
    assert ret["category"] == "ict_route" and ret["letter_no"] == "9941"


FEED = "/api/v1/me/notifications/feed"


def _feed(client, headers) -> list[dict]:
    return client.get(FEED, headers=headers).json()["items"]


def test_uep37_updates_feed_shows_what_others_did_on_my_villages(client, who):
    # UEP-41: the bell's feed moved to /me/notifications/feed; the rule stands.
    # The PM comments on a village that sits in a team basket; contractor A hears of it.
    r = _save(client, who["pm"], [V["rej"]], "comment", comment="Power confirmed the date")
    assert r.status_code == 200, r.text
    items = _feed(client, who["co_a"])
    mine = [i for i in items if i["target"].get("village_id") == V["rej"]
            and (i["sub"] or "").startswith("Power confirmed the date")]
    assert len(mine) == 1 and mine[0]["kind"] == "comment" and mine[0]["title"].startswith("ICT")
    assert mine[0]["unread"] and mine[0]["target"]["authority"] == "ICT"
    # My own comment is not news to me.
    r = _save(client, who["co_a"], [V["rej"]], "comment", comment="Called Power twice")
    assert r.status_code == 200, r.text
    assert not [i for i in _feed(client, who["co_a"]) if "Called Power twice" in (i["sub"] or "")]
    # Another contractor sees nothing of it; the PM's feed has no case comments.
    assert not [i for i in _feed(client, who["co_b"]) if i["target"].get("village_id") == V["rej"]]
    assert not [i for i in _feed(client, who["pm"]) if i["kind"] == "comment"]


def test_uep32_one_rejected_tech_rejects_the_village_with_per_tech_claims(client, who):
    r = _items(client, who["pm"], [{"village_id": V["m1"], "category": "ict_coverage", "owner": "CpgPower",
                                    "techs": {"2G": "approved", "3G": "approved", "4G": "rejected"}}])
    assert r.status_code == 200, r.text
    assert r.json()["applied"] == [V["m1"]] and r.json()["choice"] == "rejected"
    assert _claims_of(V["m1"]) == {"2G": "Approved", "3G": "Approved", "4G": "Rejected"}
    assert set(_rows(_inbox(client, who["power"]))) == {V["m1"]}


def test_uep32_items_need_a_category_and_only_open_techs(client, who):
    vid = _add_village("m2", "2G3G")
    _villages(client, who["pm"])
    r = _items(client, who["pm"], [{"village_id": vid, "techs": {"2G": "approved", "3G": "rejected"}}])
    assert r.status_code == 400
    assert {"field": "category", "code": "missing", "village_id": vid} in r.json()["detail"]["errors"]
    r = _items(client, who["pm"], [{"village_id": vid, "techs": {"2G": "approved", "3G": "approved", "4G": "approved"}}])
    assert r.status_code == 400
    assert any(e["code"] == "unknown" and e.get("tech") == "4G" for e in r.json()["detail"]["errors"])
    r = _items(client, who["pm"], [{"village_id": vid, "techs": {"2G": "waiting", "3G": "approved"}}])
    assert r.status_code == 400
    r = _items(client, who["pm"], [{"village_id": vid, "techs": {}}])
    assert r.status_code == 400


def test_uep35_partial_letter_approves_some_techs_and_keeps_the_village_waiting(client, who):
    vid = _add_village("p1", "2G3G")
    _villages(client, who["pm"])
    r = _items(client, who["pm"], [{"village_id": vid, "techs": {"2G": "approved"}}], comment="2G only so far")
    assert r.status_code == 200, r.text
    assert _claims_of(vid) == {"2G": "Approved"}
    row = {x["village_id"]: x for x in _villages(client, who["pm"])["rows"]}[vid]
    assert row["state"] == "waiting"
    assert {t["tech"]: t["state"] for t in row["techs"]}["2G"] == "approved"
    assert row["last_comment"]["text"] == "2G only so far"
    r = _items(client, who["pm"], [{"village_id": vid, "techs": {"3G": "approved"}}], comment="3G now")
    assert r.status_code == 200, r.text
    assert vid not in {x["village_id"] for x in _villages(client, who["pm"])["rows"]}


def test_uep35_files_are_optional_scans_and_attachments(client, who):
    vid = V["m2"]
    body = [{"village_id": vid, "techs": {"2G": "approved", "3G": "approved"}}]
    docx = _upload(client, who["pm"], "notes.docx", _xlsx_bytes())
    r = _items(client, who["pm"], body, scans=[docx])
    assert r.status_code == 400 and r.json()["detail"]["errors"][0]["field"] == "attachment"
    png = _upload(client, who["pm"], "photo.png", b"\x89PNG\r\n\x1a\n" + b"0" * 64)
    csv = _upload(client, who["pm"], "villages.csv", "code,name\nC-m2,روستا\n".encode())
    xlsx = _upload(client, who["pm"], "villages.xlsx", _xlsx_bytes())
    r = _items(client, who["pm"], body, scans=[png, _scan(client, who["pm"]), csv, xlsx, xlsx])
    assert r.status_code == 200, r.text
    assert r.json()["choice"] == "approved" and r.json()["applied"] == [vid]


def test_uep35_no_files_and_a_gregorian_date_are_accepted(client, who):
    vid = _add_village("p2", "2G")
    late = _add_village("p3", "2G")
    _villages(client, who["pm"])
    r = client.post(f"{API}/cases/update", headers=who["pm"], json={
        "authority": "ICT", "comment": "ok", "letter_no": "9942", "letter_date": "2026-11-20",
        "scan_ids": [], "items": [{"village_id": vid, "techs": {"2G": "approved"}}]})
    assert r.status_code == 200, r.text
    r = client.post(f"{API}/cases/update", headers=who["pm"], json={
        "authority": "ICT", "comment": "ok", "letter_no": "9943", "letter_date": "2099-01-01",
        "scan_ids": [], "items": [{"village_id": late, "techs": {"2G": "approved"}}]})
    assert r.status_code == 400 and r.json()["detail"]["errors"][0]["field"] == "letter_date"


def test_uep32_contractor_items_go_to_validation_and_old_body_still_works(client, who):
    vid = _add_village("m3", "2G3G")
    _villages(client, who["co_a"])
    r = _items(client, who["co_a"], [{"village_id": vid, "category": "ict_route",
                                      "techs": {"2G": "rejected", "3G": "approved"}}])
    assert r.status_code == 200, r.text
    assert r.json()["in_validation"] == [vid] and r.json()["applied"] == []
    row = {x["village_id"]: x for x in _villages(client, who["pm"])["rows"]}[vid]
    assert row["status_bucket"] == "in_validation"
    assert {t["state"] for t in row["techs"]} == {"in_validation"}
    # The UEP-22 single-choice body is unchanged.
    other = _add_village("m4", "2G")
    _villages(client, who["pm"])
    r = _save(client, who["pm"], [other], "approved", comment="ok", **_letter(client, who["pm"]))
    assert r.status_code == 200, r.text
    assert r.json()["choice"] == "approved"


def test_uep32_save_comment_keeps_a_rejected_village_where_it_is(client, who):
    # ``m1`` is rejected into CPG Power (above); a comment alone does not fix it.
    r = _save(client, who["pm"], [V["m1"]], "comment", comment="Asked CPG Power for a date")
    assert r.status_code == 200, r.text
    assert set(_rows(_inbox(client, who["power"]))) == {V["m1"]}
    row = {x["village_id"]: x for x in _villages(client, who["pm"])["rows"]}[V["m1"]]
    assert row["last_comment"]["text"] == "Asked CPG Power for a date" and row["state"] == "rejected"


# ---------------------------------------------------------------------------
# UEP-37: an open village is in exactly one badge, Filing or Validation
# ---------------------------------------------------------------------------
def _badge(client, h, key) -> int:
    body = client.get("/api/v1/home/summary", headers=h).json()
    tickets = [t for g in body["groups"] for t in g["tickets"]] + body["rail_tickets"]
    return next((t["count"] for t in tickets if t["queue_key"] == key), 0)


def _staff_badges(client, h, prefix="ict") -> tuple[int, int]:
    return _badge(client, h, f"{prefix}_pending"), _badge(client, h, f"{prefix}_to_validate")


def _pending_submission(village_id) -> dict:
    from app.models.acceptance_workflow import AcceptanceSubmission

    db = SessionLocal()
    try:
        sub = db.query(AcceptanceSubmission).filter_by(village_id=village_id, review_status="Pending").one()
        return {"submission_id": sub.id, "version": sub.version}
    finally:
        db.close()


def _decide(client, h, village_id, decision, **extra) -> None:
    r = client.post(f"{API}/letters/review", headers=h, json={
        "authority": "ICT", "decision": decision, "items": [_pending_submission(village_id)], **extra})
    assert r.status_code == 200, r.text


def _assert_badges_add_up(client, who) -> None:
    for name in ("pm", "coord"):
        for authority in ("ICT", "CRA"):
            cases = list(_rows(_inbox(client, who[name], authority)).values())
            filing, validation = _staff_badges(client, who[name], authority.lower())
            assert validation == sum(c["in_validation"] for c in cases), (name, authority)
            assert filing + validation == len(cases), (name, authority)
    mine = list(_rows(_inbox(client, who["co_a"])).values())
    filed = sum(c["in_validation"] for c in mine)
    assert _badge(client, who["co_a"], "ict_case_filing") + filed == len(mine)


def test_uep37_a_filed_village_moves_from_filing_to_validation(client, who):
    vid, other = _add_village("u37a", "2G"), _add_village("u37b", "2G")
    _villages(client, who["pm"])
    _assert_badges_add_up(client, who)
    filing, validation = _staff_badges(client, who["pm"])
    mine = _badge(client, who["co_a"], "ict_case_filing")

    for village in (vid, other):
        r = _items(client, who["co_a"], [{"village_id": village, "techs": {"2G": "approved"}}])
        assert r.status_code == 200, r.text
        filing, validation, mine = filing - 1, validation + 1, mine - 1
        assert _staff_badges(client, who["pm"]) == (filing, validation)
        assert _badge(client, who["co_a"], "ict_case_filing") == mine
        _assert_badges_add_up(client, who)

    _decide(client, who["pm"], vid, "confirm")
    assert _staff_badges(client, who["pm"]) == (filing, validation - 1)
    _decide(client, who["pm"], other, "return", shared_reason="Letter missing")
    assert _staff_badges(client, who["pm"]) == (filing + 1, validation - 2)
    assert _badge(client, who["co_a"], "ict_case_filing") == mine + 1
    _assert_badges_add_up(client, who)
    row = {x["village_id"]: x for x in _villages(client, who["co_a"])["rows"]}[other]
    assert row["returned"]["reason"] == "Letter missing"


# --------------------------------------------------------------------------
# UEP-40: a returned filing is the contractor's own work on Home
# --------------------------------------------------------------------------
def test_uep40_a_returned_filing_is_in_returned_not_waiting(client, who):
    vid = _add_village("r40", "2G")
    _villages(client, who["co_a"])
    assert _items(client, who["co_a"], [{"village_id": vid, "techs": {"2G": "approved"}}]).status_code == 200
    waiting, returned = _badge(client, who["co_a"], "ict_case_waiting"), _badge(client, who["co_a"], "case_returned")
    filing = _badge(client, who["co_a"], "ict_case_filing")

    _decide(client, who["pm"], vid, "return", shared_reason="Wrong attachment")
    # Out of "Waiting for ICT", into the contractor's own "Returned" row.
    assert _badge(client, who["co_a"], "ict_case_waiting") == waiting
    assert _badge(client, who["co_a"], "case_returned") == returned + 1
    ticket = _home(client, who["co_a"])["case_returned"]
    assert ticket["short_label"] == "Returned" and ticket["url"] == "/filing?tab=returned"
    # The Filing rail badge counts it as soon as it is out of validation.
    assert _badge(client, who["co_a"], "ict_case_filing") == filing + 1
    assert vid in {x["village_id"] for x in _villages(client, who["co_a"])["rows"] if x["returned"]}

    # Filed again: back in validation, out of Returned.
    assert _items(client, who["co_a"], [{"village_id": vid, "techs": {"2G": "approved"}}]).status_code == 200
    assert _badge(client, who["co_a"], "case_returned") == returned
    assert _badge(client, who["co_a"], "ict_case_waiting") == waiting


def test_uep40_a_return_reason_that_needs_a_note_needs_one(client, who):
    vid = _add_village("r41", "2G")
    _villages(client, who["co_a"])
    assert _items(client, who["co_a"], [{"village_id": vid, "techs": {"2G": "approved"}}]).status_code == 200
    body = {"authority": "ICT", "decision": "return", "items": [_pending_submission(vid)]}
    r = client.post(f"{API}/letters/review", headers=who["pm"], json={**body, "shared_reason": "Other"})
    assert r.status_code == 422, r.text
    r = client.post(f"{API}/letters/review", headers=who["pm"], json={**body, "shared_reason": "Other · blurred"})
    assert r.status_code == 200, r.text

# --------------------------------------------------------------------------
# UEP-40 G: Admin › Reasons keeps the three lists people pick from
# --------------------------------------------------------------------------
ADMIN_API = "/api/v1/admin"


def _labels(client, h, path) -> list[str]:
    r = client.get(f"/api/v1{path}", headers=h)
    assert r.status_code == 200, r.text
    return [x["label"] for x in r.json()]


@pytest.mark.parametrize(("kind", "picker"), [("dt-send-back", "/reasons/dt-send-back"),
                                              ("validation-return", "/reasons/validation-return")])
def test_uep40_g_admin_adds_renames_switches_off_and_reorders_a_reason(client, who, kind, picker):
    admin, pm = who["admin"], who["pm"]
    seeded = _labels(client, admin, f"/admin/reasons/{kind}")
    assert seeded and seeded == _labels(client, pm, picker)

    r = client.post(f"{ADMIN_API}/reasons/{kind}", headers=admin, json={"label": "Photo blurred"})
    assert r.status_code == 201, r.text
    new = r.json()
    assert _labels(client, pm, picker)[-1] == "Photo blurred"
    assert client.post(f"{ADMIN_API}/reasons/{kind}", headers=admin,
                       json={"label": "photo BLURRED"}).status_code == 409

    r = client.patch(f"{ADMIN_API}/reasons/{kind}/{new['id']}", headers=admin, json={"label": "Photos blurred"})
    assert r.status_code == 200 and r.json()["label"] == "Photos blurred"

    # Reorder: swap the new one with the first.
    rows = client.get(f"{ADMIN_API}/reasons/{kind}", headers=admin).json()
    first = rows[0]
    assert client.patch(f"{ADMIN_API}/reasons/{kind}/{new['id']}", headers=admin,
                        json={"sort": first["sort"]}).status_code == 200
    assert client.patch(f"{ADMIN_API}/reasons/{kind}/{first['id']}", headers=admin,
                        json={"sort": new["sort"]}).status_code == 200
    assert _labels(client, pm, picker)[0] == "Photos blurred"

    # Switched off: gone from the picker, kept in the admin list.
    assert client.patch(f"{ADMIN_API}/reasons/{kind}/{new['id']}", headers=admin,
                        json={"active": False}).status_code == 200
    assert "Photos blurred" not in _labels(client, pm, picker)
    assert "Photos blurred" in _labels(client, admin, f"/admin/reasons/{kind}")


def test_uep40_g_only_admin_writes_reasons_and_pm_reads_them(client, who):
    for name in ("pm", "coord", "co_a", "viewer"):
        h = who[name]
        assert client.post(f"{ADMIN_API}/reasons/dt-send-back", headers=h,
                           json={"label": "Nope"}).status_code == 403, name
        assert client.patch(f"{ADMIN_API}/rejection-categories/1", headers=h,
                            json={"label": "Nope"}).status_code == 403, name
    assert client.get(f"{ADMIN_API}/reasons/validation-return", headers=who["pm"]).status_code == 200
    assert client.get(f"{ADMIN_API}/rejection-categories", headers=who["pm"]).status_code == 200
    assert client.get(f"{ADMIN_API}/rejection-categories", headers=who["co_a"]).status_code == 403
    assert client.get(f"{ADMIN_API}/reasons/kinds-unknown", headers=who["admin"]).status_code == 404


def test_uep40_g_a_new_owner_moves_open_villages_only_once_confirmed(client, who):
    admin = who["admin"]
    r = client.post(f"{ADMIN_API}/rejection-categories", headers=admin,
                    json={"authority": "ICT", "label": "Tower lease", "basket_role": "CpgPower"})
    assert r.status_code == 201, r.text
    cat = r.json()
    assert cat["code"] == "ict_tower_lease"
    assert client.post(f"{ADMIN_API}/rejection-categories", headers=admin,
                       json={"authority": "ICT", "label": "Elsewhere", "basket_role": "NoSuchRole"}).status_code == 422

    vid = _add_village("g40", "2G")
    _villages(client, who["pm"])
    r = _save(client, who["pm"], [vid], "rejected", comment="Lease expired",
              category="ict_tower_lease", **_letter(client, who["pm"]))
    assert r.status_code == 200, r.text
    assert vid in _rows(_inbox(client, who["power"]))
    listed = {c["id"]: c for c in client.get(f"{ADMIN_API}/rejection-categories", headers=admin).json()["categories"]}
    assert listed[cat["id"]]["open_cases"] == 1

    url = f"{ADMIN_API}/rejection-categories/{cat['id']}"
    r = client.patch(url, headers=admin, json={"basket_role": "CpgPso"})
    assert r.status_code == 409 and "1 open villages" in r.json()["detail"]
    assert vid in _rows(_inbox(client, who["power"]))

    r = client.patch(url, headers=admin, json={"basket_role": "CpgPso", "confirm_move": True})
    assert r.status_code == 200 and r.json()["moved"] == 1
    assert vid in _rows(_inbox(client, who["pso"]))
    assert vid not in _rows(_inbox(client, who["power"]))


# --------------------------------------------------------------------------
# UEP-41 A: Filing's History tab (GET /acceptance/filings)
# --------------------------------------------------------------------------
def _filings(client, h, authority="ICT", **params):
    return client.get(f"{API}/filings", headers=h, params={"authority": authority, **params})


def _filing_rows(client, h, **params) -> dict[int, dict]:
    r = _filings(client, h, **params)
    assert r.status_code == 200, r.text
    return {x["submission_id"]: x for x in r.json()["rows"]}


def test_uep41_history_lists_rounds_in_scope_with_status_and_chain(client, who):
    vid = _add_village("h41", "2G3G")
    other = _add_village("h41b", "2G", province="p2", contractor="cb")
    _villages(client, who["co_a"])
    _villages(client, who["co_b"])
    assert _items(client, who["co_a"], [{"village_id": vid, "techs": {"2G": "approved", "3G": "approved"}}],
                  comment="Both techs signed").status_code == 200
    assert _items(client, who["co_b"], [{"village_id": other, "techs": {"2G": "approved"}}]).status_code == 200
    first = _pending_submission(vid)["submission_id"]
    theirs = _pending_submission(other)["submission_id"]

    # Waiting for check, seen by the PM, the filer's company and the region's coordinator.
    for name in ("pm", "co_a", "coord"):
        row = _filing_rows(client, who[name])[first]
        assert row["status"] == "waiting" and row["village_id"] == vid and row["round"] == 1
        assert row["techs"] == [{"tech": "2G", "result": "approved"}, {"tech": "3G", "result": "approved"}]
        assert row["letter_no"] == "9941" and row["by_staff"] is False and row["province"] == "CaseProv1"
    # Another company's round and another region's are not theirs.
    assert theirs not in _filing_rows(client, who["co_a"])
    assert theirs not in _filing_rows(client, who["coord"])
    assert first not in _filing_rows(client, who["co_b"]) and theirs in _filing_rows(client, who["co_b"])
    # A basket team does not use Filing.
    assert _filings(client, who["power"]).status_code == 403

    # Returned, then filed again and confirmed: each round keeps its own status.
    _decide(client, who["pm"], vid, "return", shared_reason="Wrong attachment")
    assert _filing_rows(client, who["co_a"], status="returned")[first]["review_comment"] == "Wrong attachment"
    assert _items(client, who["co_a"], [{"village_id": vid, "techs": {"2G": "approved", "3G": "approved"}}]).status_code == 200
    second = _pending_submission(vid)["submission_id"]
    _decide(client, who["pm"], vid, "confirm")
    confirmed = _filing_rows(client, who["co_a"], status="confirmed")
    assert second in confirmed and first not in confirmed
    assert set(_filing_rows(client, who["co_a"], status="waiting")).isdisjoint({first, second})

    detail = client.get(f"{API}/filings/{second}", headers=who["co_a"]).json()
    chain = detail["chain"]
    assert [s["title"] for s in chain] == ["Result filed", "Returned", "Result filed", "Confirmed"]
    assert chain[0]["sub"].startswith("UEP, by ") and chain[0]["sub"].endswith("2G approved, 3G approved")
    assert chain[0]["note"] == "Both techs signed" and chain[0]["letter"] == {"no": "9941"}
    assert chain[1]["note"] == "Wrong attachment" and chain[1]["dot"] == "returned"
    assert chain[3]["dot"] == "approved"
    assert client.get(f"{API}/filings/{second}", headers=who["co_b"]).status_code == 404
    first_detail = client.get(f"{API}/filings/{first}", headers=who["pm"]).json()
    assert first_detail["comment"] == "Both techs signed"


def test_uep41_history_search_month_and_cursor(client, who, monkeypatch):
    from app.services.acceptance_cases import filings

    rows = _filing_rows(client, who["pm"], q="h41b")
    assert rows and all(r["village_code"] == "C-h41b" for r in rows.values())
    assert _filings(client, who["pm"], month="2001-01").json() == {
        "rows": [], "total": 0, "counts": {"waiting": 0, "confirmed": 0, "returned": 0}, "next_cursor": None}
    assert _filings(client, who["pm"], month="2026-13").status_code == 400

    everything = _filings(client, who["pm"]).json()
    monkeypatch.setattr(filings, "PAGE", 2)
    seen, cursor = [], None
    while True:
        page = _filings(client, who["pm"], **({"cursor": cursor} if cursor else {})).json()
        assert page["total"] == everything["total"] and len(page["rows"]) <= 2
        assert sum(page["counts"].values()) == everything["total"]
        seen += [r["submission_id"] for r in page["rows"]]
        cursor = page["next_cursor"]
        if not cursor:
            break
    assert seen == [r["submission_id"] for r in everything["rows"]]
    filed = [r["filed_at"] for r in everything["rows"]]
    assert filed == sorted(filed, reverse=True)


def test_uep41_a_staff_entry_is_a_confirmed_round(client, who):
    # VERIFY A4: a PM or coordinator letter makes an AcceptanceSubmission too.
    vid = _add_village("h41s", "2G")
    _villages(client, who["pm"])
    r = _items(client, who["pm"], [{"village_id": vid, "techs": {"2G": "approved"}}])
    assert r.status_code == 200 and r.json()["applied"] == [vid]
    row = next(x for x in _filings(client, who["coord"]).json()["rows"] if x["village_id"] == vid)
    assert row["status"] == "confirmed" and row["by_staff"] is True
    chain = client.get(f"{API}/filings/{row['submission_id']}", headers=who["pm"]).json()["chain"]
    assert [(s["title"], s["dot"]) for s in chain] == [("Result recorded", "approved")]


# --------------------------------------------------------------------------
# UEP-41 B: a village's history carries its filings and returns (VERIFY B5)
# --------------------------------------------------------------------------
def test_uep41_village_history_has_filed_and_returned_steps(client, who):
    vid = V["h41"]
    steps = client.get(f"{API}/cases/{vid}/history", headers=who["co_a"], params={"authority": "ICT"}).json()["steps"]
    kinds = [s["kind"] for s in steps]
    assert kinds.count("filed") == 2 and kinds.count("returned") == 1
    filed = [s for s in steps if s["kind"] == "filed"]
    assert filed[0]["title"] == "Filed · 2G approved, 3G approved"
    assert filed[1]["title"].startswith("Re-filed")
    returned = next(s for s in steps if s["kind"] == "returned")
    assert returned["title"].startswith("Returned by") and "(PM)" in returned["title"]
    assert returned["sub"] == "Wrong attachment"


# --------------------------------------------------------------------------
# UEP-41 C: the notification center
# --------------------------------------------------------------------------
def _feed_body(client, h, **params) -> dict:
    r = client.get(FEED, headers=h, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def test_uep41_viewer_and_regional_manager_have_no_bell(client, who):
    for name in ("viewer", "rm", "admin"):
        body = _feed_body(client, who[name])
        assert body["enabled"] is False and body["items"] == [] and body["unread_count"] == 0


def test_uep41_a_filing_reaches_the_checkers_and_a_return_reaches_the_filer(client, who):
    vid = _add_village("n41", "2G")
    _villages(client, who["co_a"])
    assert _items(client, who["co_a"], [{"village_id": vid, "techs": {"2G": "approved"}}]).status_code == 200
    sid = _pending_submission(vid)["submission_id"]
    key = f"sub:{sid}:filed"
    # The PM and the region's coordinator have it to check; the filer does not.
    for name in ("pm", "coord"):
        item = next(i for i in _feed_body(client, who[name])["items"] if i["key"] == key)
        assert item["kind"] == "filing_to_check" and item["unread"]
        assert item["target"] == {"page": "filing", "authority": "ICT", "village_id": vid}
    assert key not in {i["key"] for i in _feed_body(client, who["co_a"])["items"]}

    _decide(client, who["coord"], vid, "return", shared_reason="Letter missing")
    mine = {i["key"]: i for i in _feed_body(client, who["co_a"])["items"]}
    returned = mine[f"sub:{sid}:returned"]
    assert returned["kind"] == "returned" and "Letter missing" in returned["sub"]
    # No longer to check; the coordinator who returned it is not told of it.
    assert key not in {i["key"] for i in _feed_body(client, who["pm"])["items"]}
    assert f"sub:{sid}:returned" not in {i["key"] for i in _feed_body(client, who["coord"])["items"]}
    # Two contractors in the same programme: B never hears of A's village.
    assert not [i for i in _feed_body(client, who["co_b"])["items"] if i["target"].get("village_id") == vid]


def test_uep41_read_state_is_kept_on_the_server(client, who):
    body = _feed_body(client, who["co_a"])
    unread = [i for i in body["items"] if i["unread"]]
    assert unread and body["unread_count"] == len(unread)
    one = unread[0]["key"]
    assert client.post(f"{FEED.rsplit('/', 1)[0]}/read", headers=who["co_a"], json={"keys": [one]}).status_code == 204
    # Twice is the same as once.
    assert client.post(f"{FEED.rsplit('/', 1)[0]}/read", headers=who["co_a"], json={"keys": [one]}).status_code == 204
    after = _feed_body(client, who["co_a"])
    assert after["unread_count"] == body["unread_count"] - 1
    assert not next(i for i in after["items"] if i["key"] == one)["unread"]
    assert one not in {i["key"] for i in _feed_body(client, who["co_a"], unread=1)["items"]}
    # Another person's read state is their own.
    pm = _feed_body(client, who["pm"])
    assert client.post(f"{FEED.rsplit('/', 1)[0]}/read-all", headers=who["co_a"]).status_code == 204
    assert _feed_body(client, who["co_a"])["unread_count"] == 0
    assert _feed_body(client, who["pm"])["unread_count"] == pm["unread_count"]
    # Something new after "read all" is unread again. (SQLite stamps events to
    # the second, so "read all" is moved a moment back first.)
    from app.models.reference import User

    db = SessionLocal()
    try:
        u = db.query(User).filter_by(username="caseco_a").one()
        u.notifications_read_all_at = datetime.now(timezone.utc) - timedelta(seconds=2)
        db.commit()
    finally:
        db.close()
    vid = V["n41"]
    assert _save(client, who["pm"], [vid], "comment", comment="Chasing ICT HQ").status_code == 200
    fresh = _feed_body(client, who["co_a"])
    assert fresh["unread_count"] >= 1
    assert any(i["unread"] and "Chasing ICT HQ" in (i["sub"] or "") for i in fresh["items"])


def test_uep41_drive_test_results_reach_the_contractor_and_submissions_the_checkers(client, who):
    from app.models.reference import User
    from app.models.workitem import Assignment, DriveTest

    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        pm_id = db.query(User).filter_by(username="casepm").one().id
        wi_ok, wi_back, wi_new = IDS["wi_a1"], IDS["wi_a2"], IDS["wi_b1"]
        db.add_all([
            Assignment(work_item_id=wi_ok, assignment_type="official", contractor_id=IDS["ca"], assigned_at=now - timedelta(days=5)),
            Assignment(work_item_id=wi_back, assignment_type="official", contractor_id=IDS["ca"], assigned_at=now - timedelta(days=5)),
            Assignment(work_item_id=wi_new, assignment_type="official", contractor_id=IDS["cb"], assigned_at=now - timedelta(days=5)),
        ])
        ok = DriveTest(work_item_id=wi_ok, status="Approved", source="app", submitted_at=now - timedelta(days=2),
                       coordinator_reviewed_by=pm_id, coordinator_reviewed_at=now - timedelta(days=1))
        back = DriveTest(work_item_id=wi_back, status="Returned", source="app", submitted_at=now - timedelta(days=2),
                         coordinator_reviewed_by=pm_id, coordinator_reviewed_at=now - timedelta(hours=3),
                         coordinator_comment="Route incomplete")
        new = DriveTest(work_item_id=wi_new, status="Submitted", source="app", submitted_at=now - timedelta(hours=1))
        db.add_all([ok, back, new])
        db.commit()
        ok_id, back_id, new_id = ok.id, back.id, new.id
    finally:
        db.close()

    mine = {i["key"]: i for i in _feed_body(client, who["co_a"])["items"]}
    assert mine[f"dt:{ok_id}:confirmed"]["kind"] == "dt_confirmed"
    assert mine[f"dt:{ok_id}:confirmed"]["target"] == {"page": "drive_test", "site_code": "CS-a1", "work_item_id": wi_ok}
    assert mine[f"dt:{back_id}:sent_back"]["sub"] == "Route incomplete · round 1"
    assert f"dt:{new_id}:submitted" not in mine
    theirs = {i["key"] for i in _feed_body(client, who["co_b"])["items"]}
    assert f"dt:{ok_id}:confirmed" not in theirs and f"dt:{back_id}:sent_back" not in theirs
    # Checkers hear of the submission, in scope: the PM yes, the P1 coordinator not (CS-b1 is P2).
    assert _feed_body(client, who["pm"])["items"] and f"dt:{new_id}:submitted" in {
        i["key"] for i in _feed_body(client, who["pm"])["items"]}
    assert f"dt:{new_id}:submitted" not in {i["key"] for i in _feed_body(client, who["coord"])["items"]}
    # The PM confirmed the first: it is not news to them.
    assert f"dt:{ok_id}:confirmed" not in {i["key"] for i in _feed_body(client, who["pm"])["items"]}


# ---------------------------------------------------------------------------
# The approval journey
# ---------------------------------------------------------------------------
def _journey(client, h, village) -> dict:
    r = client.get(f"{API}/villages/{village}/journey", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _actions(client, h, person, authority="ICT", **params) -> dict:
    r = client.get(f"{API}/actions", headers=h, params={"authority": authority, "person": person, **params})
    assert r.status_code == 200, r.text
    return r.json()


def _people(client, h, authority="ICT") -> dict[str, int]:
    r = client.get(f"{API}/people", headers=h, params={"authority": authority})
    assert r.status_code == 200, r.text
    return {p["name"]: p["id"] for p in r.json()["people"]}


def test_journey_tells_who_filed_and_who_confirmed(client, who):
    village = _add_village("jr1", "2G")
    _villages(client, who["pm"])
    assert _items(client, who["co_a"], [{"village_id": village, "techs": {"2G": "approved"}}]).status_code == 200
    filed = _journey(client, who["pm"], village)
    step = next(s for s in filed["steps"] if s["kind"] == "filed")
    assert (step["who"], step["role"], step["result"]) == ("Caseco_A Contractor", "Contractor A", "2G approved")
    assert step["letter"]["no"] == "9941"
    ict = filed["sides"][0]
    assert (ict["authority"], ict["name"], ict["holder"]) == ("ICT", "In validation", "With MTN")
    assert [s["authority"] for s in filed["sides"]] == ["ICT", "CRA"]


def test_journey_of_a_direct_approval(client, who):
    village = _add_village("jr2", "2G")
    _villages(client, who["pm"])
    assert _items(client, who["coord"], [{"village_id": village, "techs": {"2G": "approved"}}]).status_code == 200
    seen = _journey(client, who["co_a"], village)
    step = seen["steps"][-1]
    assert (step["kind"], step["title"], step["role"]) == ("approved", "Approved by ICT", "Coordinator")
    assert seen["sides"][0]["name"] == "Approved"


def test_journey_reads_the_drive_test_and_the_send_to_hq(client, who):
    _villages(client, who["pm"])
    app_steps = _journey(client, who["pm"], V["app"])["steps"]
    assert app_steps[0]["kind"] == "dt_approved"
    sent = [s for s in _journey(client, who["pm"], V["sent"])["steps"] if s["kind"] == "submitted"]
    assert [(s["authority"], s["day_only"]) for s in sent] == [("ICT", True), ("CRA", True)]


def test_journey_follows_the_village_scope(client, who):
    for h in (who["co_b"], who["power"]):
        assert client.get(f"{API}/villages/{V['a1']}/journey", headers=h).status_code == 404
    assert client.get(f"{API}/villages/{V['b1']}/journey", headers=who["coord"]).status_code == 404


def test_people_and_their_steps(client, who):
    village = _add_village("jr3", "2G")
    _villages(client, who["pm"])
    assert _save(client, who["coord"], [village], "waiting", "Called the office").status_code == 200
    person = _people(client, who["pm"])["Casecoord Coordinator"]
    body = _actions(client, who["pm"], person, q="C-jr3")
    assert (body["name"], body["role"], body["more"]) == ("Casecoord Coordinator", "Coordinator", False)
    assert [(r["title"], r["note"], r["village_code"], r["site_code"]) for r in body["rows"]] == [
        ("Comment", "Called the office", "C-jr3", "CS-jr3")]
    assert _actions(client, who["pm"], person, q="C-jr3", month="2001-01")["rows"] == []
    assert _actions(client, who["pm"], person, q="nowhere")["rows"] == []
    # Another contractor sees none of it.
    assert _actions(client, who["co_b"], person)["rows"] == []


def test_actions_refuse_a_bad_month_and_a_team(client, who):
    params = {"authority": "ICT", "person": 1, "month": "soon"}
    assert client.get(f"{API}/actions", headers=who["pm"], params=params).status_code == 400
    assert client.get(f"{API}/people", headers=who["power"], params={"authority": "ICT"}).status_code == 403


def test_ict_approval_leaves_cra_open_and_the_contractor_keeps_the_journey(client, who):
    """An ICT letter never answers CRA, and once both have approved the village
    its contractor still opens the journey from the History tab."""
    village = _add_village("jr4", "2G")
    _villages(client, who["pm"])
    approved = [{"village_id": village, "techs": {"2G": "approved"}}]
    assert _items(client, who["coord"], approved).status_code == 200
    seen = _journey(client, who["co_a"], village)
    assert [(s["authority"], s["name"]) for s in seen["sides"]] == [("ICT", "Approved"), ("CRA", "No result yet")]
    assert not [s for s in seen["steps"] if s["authority"] == "CRA"]

    assert _items(client, who["coord"], approved, authority="CRA").status_code == 200
    seen = _journey(client, who["co_a"], village)
    assert [s["name"] for s in seen["sides"]] == ["Approved", "Approved"]
    assert client.get(f"{API}/villages/{village}/journey", headers=who["co_b"]).status_code == 404
