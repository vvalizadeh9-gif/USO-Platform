"""UEP-82: a rejected village has a reason and an owner, and its owner recovers it.

* **Reasons and owners** (§1): every reason brings its owner; only the PM and
  coordinators choose another; "Other" and a chosen owner need a comment; the
  days start again only for a new owner.
* **Recovery** (§2): a team's or contractor's recovery waits in validation, a
  PM's does not; approve, send back, 409 while one waits, a retry once.
* **One count** on the page, Home and the badge, and **pasted pairs** (§4).
"""
import os
import sys
from datetime import date, timedelta

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_82_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

DB_PATH = "/tmp/uep_82_pytest.db"
API = "/api/v1/acceptance"
ONAIR = "راه_اندازی_دائم"
PDF = b"%PDF-1.4\n% test letter\n"
PASSWORD = "Test-Fixture-Passphrase"
IDS: dict[str, int] = {}

#: The brief's table: code -> owner role (None: must be picked).
OWNERS = {
    "ict_down_site": "CpgRolloutPM", "ict_drive_test": "Contractor", "ict_route": "Contractor",
    "ict_coverage": "NwgPlanning", "ict_distance": "NwgPlanning", "ict_blocked": "NwgPlanning",
    "ict_other": None,
    "cra_resolution_283": "Contractor", "cra_incomplete_route": "Contractor",
    "cra_documentation": "Contractor", "cra_down_site": "CpgRolloutPM", "cra_other": None,
}


@pytest.fixture(scope="module")
def client():
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        _reference()
        yield c


def _reference() -> None:
    from app.models.reference import Contractor, Province

    with SessionLocal() as db:
        p1, p2 = Province(name="R82 North"), Province(name="R82 South")
        ca, cb = Contractor(name="Alpha Co", type="drive_test"), Contractor(name="Beta Co", type="drive_test")
        db.add_all([p1, p2, ca, cb])
        db.commit()
        IDS.update(p1=p1.id, p2=p2.id, ca=ca.id, cb=cb.id)


def _login(client, username, password=PASSWORD) -> dict:
    r = client.post("/api/v1/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


@pytest.fixture(scope="module")
def who(client):
    admin = _login(client, "admin", "Admin@12345")
    roles = {x["name"]: x["id"] for x in client.get("/api/v1/reference/roles", headers=admin).json()}

    def user(name, role, *, provinces=None, contractor=None):
        r = client.post("/api/v1/admin/users", headers=admin, json={
            "username": name, "password": PASSWORD, "first_name": name.title(), "family_name": role,
            "role_id": roles[role], "contractor_id": contractor,
            "sees_all_provinces": provinces is None, "province_ids": provinces or []})
        assert r.status_code == 201, r.text
        return _login(client, name)

    return {
        "admin": admin, "pm": user("r82pm", "PM"),
        "coord": user("r82coord", "Coordinator", provinces=[IDS["p1"]]),
        "south": user("r82south", "Coordinator", provinces=[IDS["p2"]]),
        "co_a": user("r82a", "Contractor", contractor=IDS["ca"]),
        "co_b": user("r82b", "Contractor", contractor=IDS["cb"]),
        "nwg": user("r82nwg", "NwgPlanning"), "project": user("r82project", "CpgRolloutPM"),
        "power": user("r82power", "CpgPower"), "viewer": user("r82viewer", "Viewer"),
    }


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
_made = iter(range(1, 10_000))


def _village(client, pm, *, site=None, code=None, province="p1", contractor="ca") -> int:
    """A fresh village on air, with its cases."""
    from app.models.workitem import Site, Village, WorkItem

    n = next(_made)
    with SessionLocal() as db:
        row = Site(site_code=site or f"R{n:03d}", province_id=IDS[province])
        db.add(row)
        db.flush()
        wi = WorkItem(site_id=row.id, site_type="Target", requested_technology="2G", dt_status="Done",
                      dt_sc_contractor_id=IDS[contractor], dt_date_gregorian=date(2026, 1, 1),
                      current_stage="DT Done", last_stage=ONAIR)
        db.add(wi)
        db.flush()
        v = Village(work_item_id=wi.id, village_code=code or f"V{n:03d}", village_name=f"روستا {n}",
                    target_classification="هدف", ict_status="NotFiled")
        db.add(v)
        db.commit()
        vid = v.id
    _rows(client, pm)
    return vid


def _payload(client, h, authority="ICT") -> dict:
    r = client.get(f"{API}/inbox", headers=h, params={"authority": authority, "view": "villages"})
    assert r.status_code == 200, r.text
    return r.json()


def _rows(client, h, authority="ICT") -> dict[int, dict]:
    return {r["village_id"]: r for r in _payload(client, h, authority)["rows"]}


def _check_page(client, h, authority="ICT") -> dict:
    r = client.get(f"{API}/my-work/validation/villages", headers=h, params={"authority": authority})
    assert r.status_code == 200, r.text
    return r.json()


def _letter(client, h) -> dict:
    r = client.post(f"{API}/scans", headers=h, files={"file": ("letter.pdf", PDF)})
    assert r.status_code == 201, r.text
    return {"letter_no": "8282", "letter_date": "1405/08/21", "scan_ids": [r.json()["scan_id"]]}


def _reject(client, h, vid, category="ict_coverage", authority="ICT", comment="Weak signal", **extra):
    return client.post(f"{API}/cases/update", headers=h, json={
        "village_ids": [vid], "authority": authority, "choice": "rejected", "comment": comment,
        "category": category, **_letter(client, h), **extra})


def _save(client, h, vid, choice, comment="Done", authority="ICT", **extra):
    return client.post(f"{API}/cases/update", headers=h, json={
        "village_ids": [vid], "authority": authority, "choice": choice, "comment": comment, **extra})


def _review(client, h, case_ids, decision="approve", **extra):
    return client.post(f"{API}/recoveries/review", headers=h,
                       json={"case_ids": case_ids, "decision": decision, **extra})


def _case(vid, authority="ICT"):
    from app.models.acceptance_case import AcceptanceCase

    with SessionLocal() as db:
        return db.query(AcceptanceCase).filter_by(village_id=vid, authority=authority).one()


def _age(vid, days=9, authority="ICT") -> date:
    """Move a case's start back, so a restart of its days can be seen."""
    from app.models.acceptance_case import AcceptanceCase

    with SessionLocal() as db:
        case = db.query(AcceptanceCase).filter_by(village_id=vid, authority=authority).one()
        case.state_since -= timedelta(days=days)
        db.commit()
        return case.state_since


def _rejected(client, who, **kw) -> int:
    vid = _village(client, who["pm"])
    r = _reject(client, who["pm"], vid, **kw)
    assert r.status_code == 200, r.text
    return vid


def _errors(r) -> set[tuple[str, str]]:
    return {(e["field"], e["code"]) for e in r.json()["detail"]["errors"]}


def _pending(vid) -> dict:
    from app.models.acceptance_workflow import AcceptanceSubmission

    with SessionLocal() as db:
        sub = db.query(AcceptanceSubmission).filter_by(village_id=vid, review_status="Pending").one()
        return {"submission_id": sub.id, "version": sub.version}


def _confirm(client, h, vid, authority="ICT", **item):
    return client.post(f"{API}/letters/review", headers=h, json={
        "authority": authority, "decision": "confirm", "items": [{**_pending(vid), **item}]})


# ---------------------------------------------------------------------------
# §1 Reasons and owners
# ---------------------------------------------------------------------------
def test_the_two_lists_are_the_agreed_ones(client, who):
    found = {}
    for authority in ("ICT", "CRA"):
        r = client.get(f"{API}/categories", headers=who["pm"], params={"authority": authority})
        assert r.status_code == 200 and r.json()["can_choose_owner"] is True
        assert {x["authority"] for x in r.json()["reasons"]} == {authority}
        found |= {x["code"]: x["owner_role"] for x in r.json()["reasons"]}
    assert found == OWNERS
    assert [o["name"] for o in r.json()["owners"]] == [
        "Contractor", "CPG Project", "NWG RND", "CPG Power", "CPG PSO", "MS", "PM"]
    assert client.get(f"{API}/categories", headers=who["co_a"]).json()["can_choose_owner"] is False


@pytest.mark.parametrize("code", sorted(c for c, owner in OWNERS.items() if owner))
def test_every_reason_brings_its_owner(client, who, code):
    authority = code[:3].upper()
    vid = _village(client, who["pm"])
    assert _reject(client, who["pm"], vid, code, authority).status_code == 200
    assert _case(vid, authority).basket_role == OWNERS[code]


def test_other_needs_an_owner_and_a_comment(client, who):
    vid = _village(client, who["pm"])
    assert ("owner", "missing") in _errors(_reject(client, who["pm"], vid, "ict_other"))
    r = client.post(f"{API}/cases/update", headers=who["pm"], json={
        "authority": "ICT", "comment": "The letter", **_letter(client, who["pm"]),
        "items": [{"village_id": v, "techs": {"2G": "rejected"}, "category": "ict_other", "owner": "PM"}
                  for v in (vid, _village(client, who["pm"]))]})
    assert r.status_code == 400 and ("comment", "missing") in _errors(r)
    assert _reject(client, who["pm"], vid, "ict_other", owner="CpgPower", comment="No mains").status_code == 200
    assert _case(vid).basket_role == "CpgPower"


def test_a_reason_of_the_other_authority_is_refused(client, who):
    vid = _village(client, who["pm"])
    assert ("category", "invalid") in _errors(_reject(client, who["pm"], vid, "cra_documentation"))


def test_only_staff_choose_another_owner(client, who):
    vid = _village(client, who["pm"])
    # The contractor's choice of owner is not stored: the reason's own is.
    r = _reject(client, who["co_a"], vid, "ict_coverage", owner="CpgPower")
    assert r.status_code == 200 and r.json()["in_validation"] == [vid]
    row = next(x for x in _check_page(client, who["pm"])["rows"] if x["village_id"] == vid)
    assert (row["proposed_category"], row["proposed_owner"], row["proposed_owner_name"]) == (
        "ict_coverage", "NwgPlanning", "NWG RND")
    # Confirming the village approves its reason and owner.
    assert _confirm(client, who["coord"], vid).status_code == 200
    assert _case(vid).basket_role == "NwgPlanning"


def test_a_contractor_picks_the_owner_of_other(client, who):
    vid = _village(client, who["pm"])
    assert _reject(client, who["co_a"], vid, "ict_other", owner="CpgPower", comment="No mains").status_code == 200
    assert _confirm(client, who["pm"], vid).status_code == 200
    assert _case(vid).basket_role == "CpgPower"


def test_the_checker_corrects_reason_and_owner_before_confirming(client, who):
    vid = _village(client, who["pm"])
    assert _reject(client, who["co_a"], vid, "ict_route").status_code == 200
    r = _confirm(client, who["pm"], vid, category="ict_coverage", owner="CpgPower")
    assert r.status_code in (400, 409, 422) and "comment" in r.text
    r = _confirm(client, who["pm"], vid, category="ict_coverage", owner="CpgPower", comment="It is the power")
    assert r.status_code == 200, r.text
    case = _case(vid)
    assert case.basket_role == "CpgPower"


def test_days_start_again_only_for_a_new_owner(client, who):
    vid = _rejected(client, who)
    since = _age(vid)
    url = f"{API}/cases/{_case(vid).id}/basket"
    assert client.post(url, headers=who["pm"], json={"category": "ict_distance"}).status_code == 200
    assert _case(vid).state_since == since
    r = client.post(url, headers=who["pm"], json={"category": "ict_distance", "owner": "CpgPso"})
    assert r.status_code == 400 and ("comment", "missing") in _errors(r)
    r = client.post(url, headers=who["pm"], json={"category": "ict_distance", "owner": "CpgPso", "comment": "PSO asks"})
    assert r.status_code == 200 and _case(vid).state_since > since
    # The same again changes nothing, and says so.
    r = client.post(url, headers=who["pm"], json={"category": "ict_distance", "owner": "CpgPso", "comment": "PSO asks"})
    assert r.status_code == 400 and ("category", "unchanged") in _errors(r)
    steps = client.get(f"{API}/cases/{vid}/history", headers=who["pm"], params={"authority": "ICT"}).json()["steps"]
    titles = [s["title"] for s in steps if s["kind"] == "basket_changed"]
    assert titles == ["Reason changed · Distance", "Owner changed · CPG PSO"]


def test_who_may_change_the_owner(client, who):
    vid = _rejected(client, who)
    url, body = f"{API}/cases/{_case(vid).id}/basket", {"category": "ict_down_site"}
    for name in ("co_a", "nwg"):
        assert client.post(url, headers=who[name], json=body).status_code == 403
    assert client.post(url, headers=who["south"], json=body).status_code == 404
    assert client.post(url, headers=who["coord"], json=body).status_code == 200
    assert _case(vid).basket_role == "CpgRolloutPM"


def test_a_new_owner_rule_leaves_hand_chosen_owners(client, who):
    admin = who["admin"]
    by_rule = _rejected(client, who, category="ict_blocked")
    by_hand = _rejected(client, who, category="ict_blocked", owner="CpgPower")
    listed = client.get("/api/v1/admin/rejection-categories", headers=admin).json()
    cat = next(c for c in listed["categories"] if c["code"] == "ict_blocked")
    url = f"/api/v1/admin/rejection-categories/{cat['id']}"
    r = client.patch(url, headers=admin, json={"basket_role": "ManagedService"})
    assert r.status_code == 409 and "to MS" in r.json()["detail"]
    try:
        r = client.patch(url, headers=admin, json={"basket_role": "ManagedService", "confirm_move": True})
        assert r.status_code == 200
        assert _case(by_rule).basket_role == "ManagedService"
        assert _case(by_hand).basket_role == "CpgPower"
    finally:
        client.patch(url, headers=admin, json={"basket_role": "NwgPlanning", "confirm_move": True})


# ---------------------------------------------------------------------------
# §2 Recovery
# ---------------------------------------------------------------------------
def test_a_team_recovery_waits_then_approved_returns_to_the_contractor(client, who):
    vid = _rejected(client, who)
    since = _age(vid)
    scan = _letter(client, who["nwg"])["scan_ids"]
    r = _save(client, who["nwg"], vid, "waiting", "New antenna", scan_ids=scan)
    assert r.status_code == 200 and r.json()["recovering"] == [vid] and r.json()["applied"] == []
    case = _case(vid)
    assert (case.state, case.basket_role, case.state_since) == ("rejected", "NwgPlanning", since)
    assert vid not in _rows(client, who["nwg"])
    assert _rows(client, who["pm"])[vid]["status_bucket"] == "in_validation"

    found = next(x for x in _check_page(client, who["coord"])["recoveries"] if x["village_id"] == vid)
    assert found["owner"] == "NWG RND" and found["reason"] == "Coverage" and found["due_days"] >= 0
    assert found["recovery"]["comment"] == "New antenna" and found["rejected"]["comment"] == "Weak signal"
    file = f"{API}/recoveries/{found['recovery']['event_id']}/files/0"
    assert client.get(file, headers=who["pm"]).content == PDF
    assert client.get(file, headers=who["south"]).status_code == 404
    assert client.get(file.replace("/0", "/7"), headers=who["pm"]).status_code == 404

    assert _review(client, who["coord"], [case.id]).status_code == 200
    row = _rows(client, who["co_a"])[vid]
    assert row["state"] == "waiting" and row["recovered"] is True and row["status_bucket"] == "not_filled"
    # A comment ends "No result yet", as on any other village.
    assert _save(client, who["co_a"], vid, "comment", "Letter asked").status_code == 200
    assert _rows(client, who["co_a"])[vid]["status_bucket"] == "waiting"


def test_a_recovery_sent_back_stays_with_its_owner(client, who):
    vid = _rejected(client, who)
    since = _age(vid)
    assert _save(client, who["nwg"], vid, "waiting", "Tilted").status_code == 200
    case_id = _case(vid).id
    assert _review(client, who["pm"], [case_id], "return").status_code == 422
    assert _review(client, who["pm"], [case_id], "return", reason="Other").status_code == 422
    assert _review(client, who["pm"], [case_id], "return", reason="Proof is missing").status_code == 200
    row = _rows(client, who["nwg"])[vid]
    assert row["status_bucket"] == "rejected" and _case(vid).state_since == since
    assert row["recovery"]["status"] == "returned" and row["recovery"]["comment"] == "Proof is missing"
    feed = client.get("/api/v1/me/notifications/feed", headers=who["nwg"]).json()["items"]
    assert any(i["kind"] == "recovery_returned" and i["target"]["village_id"] == vid for i in feed)
    # The owner may recover it again.
    assert _save(client, who["nwg"], vid, "waiting", "Photos added").status_code == 200


def test_contractor_recovery_waits_and_a_staff_one_does_not(client, who):
    mine = _rejected(client, who, category="ict_route")
    r = _save(client, who["co_a"], mine, "waiting", "Route driven again")
    assert r.status_code == 200 and r.json()["recovering"] == [mine]
    staff = _rejected(client, who, category="ict_route")
    r = _save(client, who["coord"], staff, "waiting", "Checked by phone")
    assert r.status_code == 200 and r.json()["applied"] == [staff]
    assert _case(staff).state == "waiting" and _case(staff).basket_role == "Contractor"


def test_nothing_else_moves_while_a_recovery_waits(client, who):
    vid = _rejected(client, who, category="ict_route")
    assert _save(client, who["co_a"], vid, "waiting", "Done").status_code == 200
    case_id = _case(vid).id
    assert _save(client, who["co_a"], vid, "waiting", "Again").status_code == 409
    assert _reject(client, who["co_a"], vid, "ict_route").status_code == 409
    assert _save(client, who["pm"], vid, "approved", **_letter(client, who["pm"])).status_code == 409
    r = client.post(f"{API}/letters", headers=who["co_a"], json={
        "authority": "ICT", "letter_number": "77", "letter_date": "1405/08/21",
        "scan_ids": _letter(client, who["co_a"])["scan_ids"],
        "items": [{"village_id": vid, "claims": [{"tech": "2G", "result": "approved"}]}]})
    assert r.status_code == 409, r.text
    body = {"category": "ict_down_site"}
    assert client.post(f"{API}/cases/{case_id}/basket", headers=who["pm"], json=body).status_code == 409
    # A comment is always possible.
    assert _save(client, who["pm"], vid, "comment", "Looking at it").status_code == 200
    assert _case(vid).recovery_since is not None
    assert _review(client, who["pm"], [case_id]).status_code == 200
    r = _review(client, who["pm"], [case_id])
    assert r.status_code == 409 and ("case_ids", "stale") in _errors(r)


def test_a_retry_counts_once(client, who):
    vid = _rejected(client, who)
    for replayed in (False, True):
        r = _save(client, who["nwg"], vid, "waiting", "Done", request_id="r82-recover")
        assert r.status_code == 200 and r.json()["replayed"] is replayed
    case_id = _case(vid).id
    for replayed in (False, True):
        r = _review(client, who["pm"], [case_id], request_id="r82-approve")
        assert r.status_code == 200 and r.json()["replayed"] is replayed
    from app.models.acceptance_case import AcceptanceCaseEvent

    with SessionLocal() as db:
        kinds = [e.kind for e in db.query(AcceptanceCaseEvent).filter_by(case_id=case_id)]
    assert kinds.count("recovered") == 1 and kinds.count("fixed") == 1


def test_who_may_check_a_recovery(client, who):
    vid = _rejected(client, who)
    assert _save(client, who["nwg"], vid, "waiting", "Done").status_code == 200
    case_id = _case(vid).id
    for name in ("co_a", "nwg", "viewer"):
        assert _review(client, who[name], [case_id]).status_code == 403
    assert _review(client, who["south"], [case_id]).status_code == 404
    # All or nothing: one unknown case refuses the rest.
    assert _review(client, who["coord"], [case_id, 999_999]).status_code == 404
    assert _case(vid).recovery_since is not None


def test_teams_and_contractors_act_only_on_their_own(client, who):
    vid = _rejected(client, who)
    assert vid not in _rows(client, who["power"]) and vid not in _rows(client, who["co_b"])
    assert _save(client, who["power"], vid, "waiting").status_code == 404
    assert _save(client, who["co_b"], vid, "comment").status_code == 404
    assert _save(client, who["co_a"], vid, "waiting").status_code == 403
    assert _save(client, who["co_a"], vid, "comment", "Asked NWG").status_code == 200


def test_page_badge_and_home_show_one_number(client, who):
    vid = _rejected(client, who)

    def numbers(name):
        body = client.get("/api/v1/home/summary", headers=who[name]).json()
        tickets = {t["queue_key"]: t["count"] for g in body["groups"] for t in g["tickets"]}
        tickets |= {t["queue_key"]: t["count"] for t in body["rail_tickets"]}
        page = _payload(client, who[name])["buckets"]
        checks = _check_page(client, who[name])["counts"]["villages"]
        listed = client.get(f"{API}/my-work/validation", headers=who[name], params={"authority": "ICT"}).json()
        assert tickets["ict_to_validate"] == checks == listed["counts"]["waiting"] == page["in_validation"]
        assert tickets["ict_pending"] == sum(page.values()) - page["in_validation"]
        return tickets["ict_pending"], tickets["ict_to_validate"]

    before = {n: numbers(n) for n in ("pm", "coord")}
    assert _save(client, who["nwg"], vid, "waiting", "Done").status_code == 200
    for name, (results, checks) in before.items():
        assert numbers(name) == (results - 1, checks + 1)


def test_status_shows_the_cases_owner_not_the_reasons(client, who):
    from app.services.performance import status

    vid = _rejected(client, who, category="ict_coverage", owner="CpgPower")
    with SessionLocal() as db:
        facts = status._load_acceptance_facts(db, {vid})
    assert facts.cases[(vid, "ICT")].basket == "CpgPower"


# ---------------------------------------------------------------------------
# §4 Pasted pairs
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(("line", "pair"), [
    ("T1234-0567", ("T1234", "0567")), ("T1234\t0567", ("T1234", "0567")), ("T1234  0567", ("T1234", "0567")),
    ("KH-T1234-0567", ("KH-T1234", "0567")), ("T1234 - 0567", ("T1234", "0567")),
    ("T۱۲۳۴–۰۵۶۷", ("T1234", "0567")), ("0567", None), ("", None),
])
def test_a_line_splits_at_its_last_separator(line, pair):
    from app.services.acceptance_cases.pairs import split_pair

    assert split_pair(line) == pair


def test_pasted_pairs_are_found_or_refused_with_a_reason(client, who):
    pm = who["pm"]
    one, two = _village(client, pm, site="KH-900", code="7001"), _village(client, pm, site="KH-901", code="7001")
    foreign = _village(client, pm, site="KH-902", code="7002", contractor="cb")
    team = _village(client, pm, site="KH-903", code="7003")
    assert _reject(client, pm, team).status_code == 200
    filed = _village(client, pm, site="KH-904", code="7004")
    assert _save(client, who["co_a"], filed, "approved", **_letter(client, who["co_a"])).status_code == 200

    def resolve(name, *lines):
        r = client.post(f"{API}/villages/resolve", headers=who[name], json={"authority": "ICT", "lines": lines})
        assert r.status_code == 200, r.text
        return [v["village_id"] for v in r.json()["villages"]], {x["line"]: x["reason"] for x in r.json()["refused"]}

    # The same village ID on two sites: each line takes its own site's.
    found, refused = resolve("co_a", "KH-901-7001", "kh-900\t7001", "KH-900-7001")
    assert found == [two, one] and refused == {}
    found, refused = resolve("co_a", "KH-902-7002", "KH-900-7003", "7001", "KH-903 7003", "KH-904-7004", "")
    assert found == []
    assert refused == {
        "KH-902-7002": "not found", "KH-900-7003": "village is not in KH-900",
        "7001": "needs site ID-village ID", "KH-903 7003": "with NWG RND",
        "KH-904-7004": "already in validation"}
    assert resolve("pm", "KH-902-7002")[0] == [foreign]
    r = client.post(f"{API}/villages/resolve", headers=pm, json={"authority": "ICT", "lines": ["x"] * 501})
    assert r.status_code == 422
