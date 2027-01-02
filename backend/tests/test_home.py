"""UEP Home's read: the rules it adds to the Action Center, and its endpoint.

* an item is exactly one of late, due soon or on time, at the window's edges;
* the endpoint is served to the board's four roles and Regional Managers, and
  refused to the rest;
* its figures add up: statuses to counts, tickets to totals, badges to tickets
  -- and the totals count only the tickets Home returns;
* Acceptance is Pending ICT and Pending CRA for every role: villages, once per
  site, site type and village code, inside each role's own scope;
* "done today" counts this user's own acts, in Tehran days (none for an RM);
* the trends are 14 days of this user's snapshot, with gaps where it is silent;
* the board itself is unchanged by any of this.
"""
import io
import os
import sys
from datetime import datetime, timedelta, timezone

import pytest

os.environ["DATABASE_URL"] = "sqlite:////tmp/uep_home_pytest.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import sqlalchemy.dialects.postgresql as _pg  # noqa: E402
from sqlalchemy import JSON  # noqa: E402

_pg.JSONB = JSON

from fastapi.testclient import TestClient  # noqa: E402

from app.core import jalali, user_status  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.services import cpm_columns as C  # noqa: E402
from app.services.action_queues import sla  # noqa: E402
from app.services.action_queues.types import PendingItem, SlaKind  # noqa: E402
from tests.conftest import create_schema, login_form  # noqa: E402

PASSWORD = "Owner@12345"
API = "/api/v1"
NOW = datetime(2026, 10, 9, 9, 0, tzinfo=timezone.utc)
WINDOW = timedelta(days=3)
HOME_USERS = ["h_pm", "h_coord", "h_sc", "h_power", "h_rm"]


# --------------------------------------------------------------------------
# Due soon: the window's edges
# --------------------------------------------------------------------------
def _due(delta: timedelta) -> PendingItem:
    return PendingItem("x", None, due_at=NOW + delta)


@pytest.mark.parametrize(
    ("delta", "expected"),
    [
        (timedelta(days=3), sla.DUE_SOON),                       # exactly at the edge
        (timedelta(days=3, seconds=1), sla.ON_TIME),             # just outside it
        (timedelta(seconds=0), sla.DUE_SOON),                    # due this instant
        (timedelta(seconds=-1), sla.LATE),                       # late is never also soon
    ],
)
def test_a_dated_item_is_late_due_soon_or_on_time(delta, expected):
    assert sla.item_status(_due(delta), SlaKind.DEADLINE, 14, NOW, WINDOW) == expected


def test_an_sla_item_is_due_soon_in_the_last_three_days_of_its_sla():
    started = NOW - timedelta(days=11)  # 14-day SLA: late in exactly 3 days
    item = PendingItem("x", started)
    assert sla.item_status(item, SlaKind.CONFIGURED, 14, NOW, WINDOW) == sla.DUE_SOON
    assert sla.item_status(item, SlaKind.CONFIGURED, 15, NOW, WINDOW) == sla.ON_TIME
    assert sla.item_status(item, SlaKind.CONFIGURED, 10, NOW, WINDOW) == sla.LATE


def test_late_on_home_is_exactly_late_on_the_board():
    for days in range(0, 30):
        item = PendingItem("x", NOW - timedelta(days=days, hours=3))
        late = sla.item_status(item, SlaKind.CONFIGURED, 14, NOW, WINDOW) == sla.LATE
        assert late == sla.is_overdue(item, SlaKind.CONFIGURED, 14, NOW)


def test_an_item_with_no_due_date_is_never_due_soon():
    item = PendingItem("x", None, due_at=None)
    assert sla.item_status(item, SlaKind.CATEGORY, 14, NOW, WINDOW) == sla.ON_TIME


def test_one_village_listed_for_3g_and_4g_counts_once():
    from app.services.action_queues.sources.acceptance import one_per_village

    # (village id, work item id, village code): codes compare trimmed and
    # case-blind; a village with no code is never merged with another.
    rows = [(3, 1, "V1"), (1, 1, "v1 "), (2, 1, None), (4, 2, "V1"), (5, 1, "")]
    assert [r[0] for r in one_per_village(rows)] == [1, 2, 4, 5]


# --------------------------------------------------------------------------
# The endpoint
# --------------------------------------------------------------------------
@pytest.fixture(scope="module")
def client():
    if os.path.exists("/tmp/uep_home_pytest.db"):
        os.remove("/tmp/uep_home_pytest.db")
    create_schema()
    from app.main import app

    with TestClient(app) as c:
        _seed()
        yield c


def _seed() -> None:
    from app.models.reference import Contractor, Province, Role, User
    from app.models.workitem import Site, Village, WorkItem

    db = SessionLocal()
    try:
        contractor = Contractor(name="Home Co", type="drive_test")
        other = Contractor(name="Other Co", type="drive_test")
        db.add_all([contractor, other])
        db.flush()
        roles = {r.name: r for r in db.query(Role).all()}
        home_province, far_province = db.query(Province).order_by(Province.id).limit(2).all()

        def user(username, role, provinces=(), **kw):
            db.add(User(
                username=username, password_hash=hash_password(PASSWORD),
                first_name=username, family_name="Home", role_id=roles[role].id,
                status=user_status.ACTIVE, provinces=list(provinces), **kw,
            ))

        user("h_pm", "PM", sees_all_provinces=True)
        user("h_coord", "Coordinator", sees_all_provinces=True)
        user("h_sc", "Contractor", contractor_id=contractor.id)
        user("h_power", "CpgPower", sees_all_provinces=True)
        user("h_rm", "RegionalManager", provinces=[home_province])
        user("h_viewer", "Viewer", sees_all_provinces=True)

        def work_item(code, province, contractor_id):
            site = Site(site_code=code, province_id=province.id)
            db.add(site)
            db.flush()
            wi = WorkItem(
                site_id=site.id, site_type="Greenfield", requested_technology="4G",
                last_stage=C.STAGE_PERM_ONAIR, dt_status="Done",
                dt_sc_contractor_id=contractor_id,
            )
            db.add(wi)
            db.flush()
            return wi

        def village(wi, code, ict="NotFiled", cra="NotFiled"):
            db.add(Village(
                work_item_id=wi.id, village_code=code, village_name=code,
                target_classification="هدف", ict_status=ict, cra_status=cra,
            ))

        mine = work_item("HOME-1", home_province, contractor.id)
        village(mine, "HOME-V1")
        village(mine, "HOME-V1")                                    # its 4G row
        village(mine, "HOME-V2", ict="Approved")                    # CRA pending
        village(mine, "HOME-V3", ict="Approved", cra="Approved")    # closed
        far = work_item("HOME-2", far_province, other.id)
        village(far, "FAR-V1")
        db.commit()
    finally:
        db.close()


def _headers(client, username, password=PASSWORD):
    r = client.post(f"{API}/auth/login", data=login_form(client, username, password))
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.cookies['uep_session']}"}


def _home(client, username):
    r = client.get(f"{API}/home/summary", headers=_headers(client, username))
    assert r.status_code == 200, r.text
    return r.json()


def _tickets(body):
    return [t for g in body["groups"] for t in g["tickets"]]


def _user_id(username):
    from app.models.reference import User

    db = SessionLocal()
    try:
        return db.query(User).filter_by(username=username).one().id
    finally:
        db.close()


@pytest.mark.parametrize(
    ("username", "role"),
    [("h_pm", "PM"), ("h_coord", "Coordinator"), ("h_sc", "Contractor"),
     ("h_power", "Problem owner"), ("h_rm", "Regional manager")],
)
def test_home_is_served_to_the_working_roles_and_regional_managers(client, username, role):
    body = _home(client, username)
    assert body["role"] == role
    assert body["due_soon_days"] == 7  # UEP-27: "Due soon" on Home


def test_a_viewer_is_refused(client):
    r = client.get(f"{API}/home/summary", headers=_headers(client, "h_viewer"))
    assert r.status_code == 403


def test_admin_is_refused(client):
    r = client.get(f"{API}/home/summary", headers=_headers(client, "admin", "Admin@12345"))
    assert r.status_code == 403


@pytest.mark.parametrize("username", HOME_USERS)
def test_the_figures_add_up(client, username):
    body = _home(client, username)
    tickets = _tickets(body)
    for g in body["groups"]:
        for t in g["tickets"]:
            assert t["on_time"] + t["due_soon"] + t["late"] + t["no_date"] == t["count"]
            assert t["owners_total"] == len(t["owners"]) + t["owners_more"]
            if g["key"] != "acceptance":
                assert t["count"] > 0, "zero-count tickets are left off, as on the board"
    totals = body["totals"]
    assert totals["pending"] == sum(t["count"] for t in tickets)
    assert totals["overdue"] == sum(t["late"] for t in tickets)
    assert totals["due_soon"] == sum(t["due_soon"] for t in tickets)
    assert totals["queues"] == len(tickets)
    badges = body["app_badges"]
    assert sum(b["count"] for b in badges.values()) == totals["pending"]
    for path, badge in badges.items():
        assert badge["count"] == sum(p["count"] for p in badge["parts"])
        assert badge["count"] == sum(
            t["count"] for t in tickets if t["url"].split("?")[0] == path
        )
    assert "up_next" not in body


def test_queues_home_does_not_show_are_not_in_its_totals(client):
    """The headline is the cards, not every queue: a contractor owns the
    detailed filing queues, Home shows only Pending ICT and Pending CRA."""
    from app.services.action_queues.registry import queues_for
    from app.services.action_queues.types import CONTRACTOR

    headers = _headers(client, "h_sc")
    home = client.get(f"{API}/home/summary", headers=headers).json()
    owned = {q.key for q in queues_for(CONTRACTOR)}
    home_keys = {t["queue_key"] for t in _tickets(home)}
    assert {"ict_to_file", "cra_to_file"} <= owned
    assert not {"ict_to_file", "cra_to_file"} & home_keys
    assert home["totals"]["pending"] == sum(t["count"] for t in _tickets(home))


@pytest.mark.parametrize("username, assigns", [("h_pm", True), ("h_coord", False)])
def test_hc_assignment_is_off_home_but_still_counted_for_its_page(client, username, assigns):
    """UEP-73: no card and no total has it; the Assign page reads its count.
    UEP-114: only for a person who assigns."""
    body = _home(client, username)
    assert "hc_assign" not in {t["queue_key"] for t in _tickets(body)}
    assert ("hc_assign" in {t["queue_key"] for t in body["rail_tickets"]}) == assigns
    assert assigns or "dt_assign" not in {t["queue_key"] for t in _tickets(body)}
    totals = body["totals"]
    mine = [t for t in _tickets(body) if t["holder"] == "self"]
    assert totals["todo"] == sum(t["count"] for t in mine)
    assert totals["todo"] == sum(
        totals[f"todo_{part}"] for part in ("late", "due_soon", "on_time", "no_date"))


@pytest.mark.parametrize("role", ["PM", "COORDINATOR"])
def test_hc_assignment_stays_on_the_board_and_in_the_digest(role):
    from app.services.action_queues import registry, types

    role = getattr(types, role)
    assert "hc_assign" in {q.key for q in registry.queues_for(role)}
    assert "hc_assign" in {q.key for q in registry.queues_for(role, home_only=True)}
    assert "hc_assign" not in {q.key for q in registry.home_queues_for(role)}


def test_a_contractor_is_never_shown_as_the_owner_of_their_own_work(client):
    for t in _tickets(_home(client, "h_sc")):
        assert "Home Co" not in t["owners"]


# --------------------------------------------------------------------------
# Acceptance: Pending ICT and Pending CRA
# --------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("username", "scope", "ict", "cra"),
    [
        # HOME-V1 (listed twice: 3G and 4G) and FAR-V1 are open on both
        # sides; HOME-V2 only on CRA; HOME-V3 is closed.
        ("h_pm", "All project", 2, 3),
        ("h_coord", "Your regions", 2, 3),
        ("h_rm", "Your regions", 1, 2),   # their one province: no FAR-V1
    ],
)
def test_acceptance_is_pending_ict_and_cra_villages_in_scope(client, username, scope, ict, cra):
    body = _home(client, username)
    acceptance = next(g for g in body["groups"] if g["key"] == "acceptance")
    pending = [t for t in acceptance["tickets"] if t["queue_key"].endswith("_pending")]
    assert [t["queue_key"] for t in pending] == ["ict_pending", "cra_pending"]
    assert acceptance["scope_label"] == scope
    assert body["scope_label"] == scope
    assert [t["count"] for t in pending] == [ict, cra]
    # Every acceptance row counts villages, but the Mojri tracker (UEP-24 F9),
    # whose one item is worded by its age in days.
    assert {t["unit"] for t in acceptance["tickets"] if t["queue_key"] != "mojri_tracker"} == {"villages"}


def test_a_contractor_reads_their_own_acceptance_baskets(client):
    """UEP-22 §5.7: Waiting for ICT / CRA (their own site only), each with
    its no-comment figure, instead of Pending ICT / CRA."""
    body = _home(client, "h_sc")
    acceptance = next(g for g in body["groups"] if g["key"] == "acceptance")
    tickets = {t["queue_key"]: t for t in acceptance["tickets"]}
    assert not {"ict_pending", "cra_pending"} & set(tickets)
    assert (tickets["ict_case_waiting"]["count"], tickets["cra_case_waiting"]["count"]) == (1, 2)
    assert tickets["ict_case_waiting"]["acceptance"]["no_comment"] == 1
    assert acceptance["scope_label"] == "Your sites"


def test_a_problem_owner_gets_the_fix_and_basket_cards_and_no_plan(client):
    body = _home(client, "h_power")
    # UEP-22: a team basket role works its acceptance basket from Home too.
    assert [g["key"] for g in body["groups"]] == ["drive_test", "acceptance"]
    assert body["plan"] is None


def test_staff_get_all_three_cards_even_when_one_is_empty(client):
    assert [g["key"] for g in _home(client, "h_pm")["groups"]] == [
        "drive_test", "acceptance", "plans",
    ]


def test_a_regional_manager_gets_acceptance_and_no_done_today(client):
    body = _home(client, "h_rm")
    assert [g["key"] for g in body["groups"]] == ["acceptance"]
    assert body["totals"]["done_today"] is None
    assert body["trends"]["done"] is None


def test_the_header_carries_todays_shamsi_date(client):
    y, m, d = jalali.to_shamsi_date(jalali.tehran_today())
    assert _home(client, "h_pm")["shamsi_date"] == f"{y:04d}-{m:02d}-{d:02d}"


def test_done_today_counts_only_this_users_own_acts(client):
    from app.models.health_check import HcAssignment, HcTask
    from app.models.reference import Contractor
    from app.models.workitem import WorkItem

    pm, coord = _user_id("h_pm"), _user_id("h_coord")
    before = _home(client, "h_pm")["totals"]
    now = datetime.now(timezone.utc)
    db = SessionLocal()
    try:
        contractor = db.query(Contractor).filter_by(name="Home Co").one()
        wi = db.query(WorkItem).first()
        # One site per assignment (hc_tasks is unique on the pair), so two.
        first, second = (
            HcAssignment(code=f"HOME-HC-{n}", contractor_id=contractor.id,
                         assigned_by=coord, assigned_at=now - timedelta(days=5))
            for n in (1, 2)
        )
        db.add_all([first, second])
        db.flush()
        db.add_all([
            HcTask(hc_assignment_id=first.id, work_item_id=wi.id, round_no=1,
                   completed_at=now, reviewed_by=pm, reviewed_at=now),
            # Reviewed by someone else: not the PM's.
            HcTask(hc_assignment_id=second.id, work_item_id=wi.id, round_no=2,
                   completed_at=now, reviewed_by=coord, reviewed_at=now),
        ])
        db.commit()
    finally:
        db.close()
    after = _home(client, "h_pm")
    assert after["totals"]["done_today"] == before["done_today"] + 1
    assert after["trends"]["done"][-1] == after["totals"]["done_today"]


# --------------------------------------------------------------------------
# Trends
# --------------------------------------------------------------------------
def _snapshot(username, days_ago, rows, *, due_soon=True):
    """Write one day of this user's snapshot: ``rows`` maps a queue key to
    (count, overdue, due soon)."""
    from app.models.action_center import ActionDailySnapshot

    db = SessionLocal()
    try:
        for key, (count, overdue, soon) in rows.items():
            db.add(ActionDailySnapshot(
                snapshot_date=jalali.tehran_today() - timedelta(days=days_ago),
                user_id=_user_id(username), queue_key=key, count=count, overdue=overdue,
                due_soon=soon if due_soon else None,
            ))
        db.commit()
    finally:
        db.close()


def test_trends_are_fourteen_days_ending_today_with_gaps(client):
    body = _home(client, "h_sc")
    trends, totals = body["trends"], body["totals"]
    assert len(trends["days"]) == 14
    assert trends["days"][-1] == jalali.tehran_today().isoformat()
    for series in ("pending", "overdue", "due_soon", "done"):
        assert len(trends[series]) == 14
    # No snapshot yet: every earlier day is a gap, not a zero.
    assert trends["pending"][:-1] == [None] * 13
    assert trends["pending"][-1] == totals["pending"]
    assert trends["overdue"][-1] == totals["overdue"]
    assert trends["due_soon"][-1] == totals["due_soon"]
    assert totals["pending_week_delta"] is None


def _home_keys(role):
    """Every queue this role's Home reads -- what the snapshot job writes,
    zero counts included. A coordinator who is not the assignment owner has no
    drive tests to assign (UEP-114) and no problem sites to send (UEP-130)."""
    from app.services.action_queues.registry import home_queues_for

    return [q.key for q in home_queues_for(role) if role == "PM" or q.key not in ("dt_assign", "hc_reroutes")]


def test_the_week_change_reads_the_snapshot_of_every_queue_home_shows(client):
    keys = _home_keys("Coordinator")
    assert _home(client, "h_coord")["totals"]["pending_week_delta"] is None

    # A day missing one of Home's queues says nothing about Home's total.
    _snapshot("h_coord", 7, {keys[0]: (1, 0, 0)})
    assert _home(client, "h_coord")["totals"]["pending_week_delta"] is None

    _snapshot("h_coord", 7, {k: (1, 1, 0) for k in keys[1:]})
    body = _home(client, "h_coord")
    totals = body["totals"]
    assert body["trends"]["pending"][-8] == len(keys)
    assert totals["pending_week_delta"] == totals["pending"] - len(keys)
    assert totals["overdue_week_delta"] == totals["overdue"] - (len(keys) - 1)
    assert totals["due_soon_week_delta"] == totals["due_soon"]


def test_a_day_snapshotted_before_due_soon_was_recorded_is_a_gap_for_due_soon(client):
    keys = _home_keys("PM")
    _snapshot("h_pm", 3, {k: (2, 0, 0) for k in keys}, due_soon=False)
    trends = _home(client, "h_pm")["trends"]
    assert trends["pending"][-4] == 2 * len(keys)
    assert trends["due_soon"][-4] is None


def test_the_snapshot_job_records_due_soon_and_home_only_queues(client):
    from app.models.action_center import ActionDailySnapshot
    from app.services import action_digest

    class NoMail:
        def send(self, message):
            raise AssertionError("send is off in this test")

    day = jalali.tehran_today() + timedelta(days=30)  # clear of the other tests
    db = SessionLocal()
    try:
        action_digest.run(db, NoMail(), day=day, send=False)

        def keys(username):
            rows = db.query(ActionDailySnapshot).filter_by(
                snapshot_date=day, user_id=_user_id(username)).all()
            assert all(r.due_soon is not None for r in rows)
            return {r.queue_key for r in rows}

        assert keys("h_rm") == {"ict_pending", "cra_pending"}
        assert {"ict_case_waiting", "ict_to_file"} <= keys("h_sc")
    finally:
        db.close()


# --------------------------------------------------------------------------
# GET /me/home (UEP-02): the summary in one round-trip, plus the footer
# --------------------------------------------------------------------------
def test_me_home_is_the_summary_plus_status_and_version(client):
    headers = _headers(client, "h_pm")
    summary = client.get(f"{API}/home/summary", headers=headers).json()
    me = client.get(f"{API}/me/home", headers=headers).json()
    assert me["system"]["status"] == "normal"
    assert me["version"]
    assert me["totals"] == summary["totals"]
    assert me["groups"] == summary["groups"]


def test_every_ticket_carries_an_owner_type_and_its_oldest_age(client):
    for t in _tickets(_home(client, "h_pm")):
        assert t["owner_type"] in {None, "contractors", "coordinators", "teams"}
        if t["count"] and t["oldest_started_at"]:
            assert t["oldest_days"] >= 0


def test_oldest_days_counts_whole_days():
    from datetime import datetime, timedelta, timezone

    from app.services.home import oldest_days

    now = datetime(2026, 10, 10, 12, tzinfo=timezone.utc)
    assert oldest_days(None, now) is None
    assert oldest_days(now - timedelta(days=21, hours=3), now) == 21
    assert oldest_days(now + timedelta(hours=1), now) == 0


# ==========================================================================
# UEP-27: the lists behind Home's numbers (endpoints; the rules on their own
# are in test_home_drilldown.py)
# ==========================================================================
from datetime import date  # noqa: E402

from openpyxl import load_workbook  # noqa: E402

from app.services import home_export  # noqa: E402
from app.services.action_queues import done  # noqa: E402

# --------------------------------------------------------------------------
# The items endpoint
# --------------------------------------------------------------------------
def _items(client, user, key, **params):
    return client.get(f"{API}/me/queues/{key}/items", headers=_headers(client, user), params=params)


def test_a_queue_list_is_the_count_on_its_home_row(client):
    tickets = {t["queue_key"]: t for t in _tickets(_home(client, "h_pm"))}
    for key, ticket in tickets.items():
        body = _items(client, "h_pm", key).json()
        assert body["total"] == ticket["count"], key
        assert body["counts_by_status"] == {
            "late": ticket["late"], "due_soon": ticket["due_soon"],
            "on_time": ticket["on_time"], "no_date": ticket["no_date"],
        }, key


def test_an_item_says_its_site_village_province_and_holder(client):
    items = _items(client, "h_pm", "ict_pending").json()["items"]
    home_v1 = next(i for i in items if i["label"] == "HOME-V1")
    assert home_v1["site_id"] == "HOME-1"
    assert home_v1["village_name"] == "HOME-V1"
    assert home_v1["province"]
    assert home_v1["holder_name"] == "Home Co"
    assert home_v1["url"].startswith("/explorer/sites/")
    assert home_v1["sla_days"] and home_v1["age_days"] is not None


def test_undated_items_list_as_no_date_with_no_age(client):
    body = _items(client, "h_pm", "submit_to_ict").json()
    assert body["counts_by_status"]["no_date"] == body["total"] > 0
    assert all(i["status"] == "no_date" and i["age_days"] is None and i["due_at"] is None
               for i in body["items"])


def test_search_status_group_and_paging_on_the_endpoint(client):
    assert _items(client, "h_pm", "ict_pending", q="far").json()["total"] == 1
    assert _items(client, "h_pm", "ict_pending", status="late").json()["total"] == 0
    grouped = _items(client, "h_pm", "cra_pending", group="province").json()
    assert sum(g["count"] for g in grouped["groups"]) == grouped["total"]
    paged = _items(client, "h_pm", "cra_pending", size=1, page=2).json()
    assert len(paged["items"]) == 1 and paged["total"] == 3


def test_bad_parameters_are_refused(client):
    assert _items(client, "h_pm", "ict_pending", status="soon").status_code == 422
    assert _items(client, "h_pm", "ict_pending", group="village").status_code == 422
    assert _items(client, "h_pm", "ict_pending", size=5000).status_code == 422


def test_a_contractor_sees_only_their_own_items(client):
    items = _items(client, "h_sc", "cra_case_waiting").json()["items"]
    assert items and all(i["site_id"] == "HOME-1" for i in items)
    assert all(i["holder_name"] in (None, "Home Co") for i in items)


def test_a_queue_outside_the_users_home_is_not_found(client):
    assert _items(client, "h_sc", "ict_pending").status_code == 404
    assert _items(client, "h_pm", "no_such_queue").status_code == 404


def test_a_role_without_home_is_refused(client):
    assert _items(client, "h_viewer", "ict_pending").status_code == 403


# --------------------------------------------------------------------------
# Export
# --------------------------------------------------------------------------
def _sheets(response):
    return load_workbook(io.BytesIO(response.content), read_only=True)


def _audits(username):
    from app.models.acceptance import AuditLog

    db = SessionLocal()
    try:
        return db.query(AuditLog).filter_by(user_id=_user_id(username), action="home.export").all()
    finally:
        db.close()


def test_the_export_is_the_whole_filtered_list_with_the_listed_columns(client):
    before = len(_audits("h_pm"))
    r = client.get(f"{API}/me/queues/cra_pending/export.xlsx", headers=_headers(client, "h_pm"),
                   params={"q": "home"})
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == home_export.XLSX_MEDIA_TYPE
    assert 'filename="UEP_Pending-CRA_' in r.headers["content-disposition"]
    wb = _sheets(r)
    rows = list(wb.worksheets[0].iter_rows(values_only=True))
    assert list(rows[0]) == [c[0] for c in home_export.ITEM_COLUMNS]
    assert len(rows) - 1 == _items(client, "h_pm", "cra_pending", q="home").json()["total"]
    assert wb.sheetnames[-1] == "About"
    audits = _audits("h_pm")
    assert len(audits) == before + 1
    assert audits[-1].new_value["queue"] == "cra_pending"


def test_a_grouped_export_has_a_sheet_per_group(client):
    r = client.get(f"{API}/me/queues/cra_pending/export.xlsx", headers=_headers(client, "h_pm"),
                   params={"group": "province"})
    groups = _items(client, "h_pm", "cra_pending", group="province").json()["groups"]
    assert _sheets(r).sheetnames == [g["key"] for g in groups] + ["About"]


def test_the_export_needs_the_export_feature(client):
    from app.core import access
    from app.models.access import UserFeatureOverride

    db = SessionLocal()
    try:
        db.add(UserFeatureOverride(user_id=_user_id("h_coord"), feature_key="exports",
                                   level="none", reason="test"))
        access.bump_version(db)
        db.commit()
        h = _headers(client, "h_coord")
        assert client.get(f"{API}/me/queues/ict_pending/export.xlsx", headers=h).status_code == 403
        assert client.get(f"{API}/me/home/export.xlsx", headers=h,
                          params={"panel": "done"}).status_code == 403
        assert client.get(f"{API}/me/queues/ict_pending/items", headers=h).status_code == 200
    finally:
        db.query(UserFeatureOverride).filter_by(user_id=_user_id("h_coord")).delete()
        access.bump_version(db)
        db.commit()
        db.close()


def test_a_summary_panel_exports_one_row_per_line(client):
    tickets = [t for t in _tickets(_home(client, "h_pm")) if t["holder"] == "others"]
    r = client.get(f"{API}/me/home/export.xlsx", headers=_headers(client, "h_pm"), params={
        "panel": "summary", "title": "Waiting on others",
        "queues": ",".join(t["queue_key"] for t in tickets) + ",not_mine",
    })
    assert r.status_code == 200, r.text
    rows = list(_sheets(r).worksheets[0].iter_rows(values_only=True))
    assert [row[0] for row in rows[1:]] == [t["short_label"] for t in tickets]


# --------------------------------------------------------------------------
# Done this week and the PIP by contractor
# --------------------------------------------------------------------------
def test_done_is_this_weeks_acts_from_saturday(client):
    body = client.get(f"{API}/me/done", headers=_headers(client, "h_pm")).json()
    assert date.fromisoformat(body["since"]).weekday() == done.SATURDAY
    assert body["total"] == len(body["items"])
    totals = _home(client, "h_pm")["totals"]
    assert body["total"] == totals["done_this_week"]


def test_done_has_only_the_week_period_and_needs_a_home(client):
    h = _headers(client, "h_pm")
    assert client.get(f"{API}/me/done", headers=h, params={"period": "month"}).status_code == 422
    assert client.get(f"{API}/me/done", headers=_headers(client, "h_viewer")).status_code == 403
    rm = client.get(f"{API}/me/done", headers=_headers(client, "h_rm")).json()
    assert rm["items"] == []


@pytest.mark.parametrize(("username", "code"), [
    ("h_pm", 200), ("h_viewer", 200), ("h_coord", 403), ("h_sc", 403),
])
def test_pip_by_contractor_is_for_pm_and_viewer(client, username, code):
    r = client.get(f"{API}/me/pip/by-contractor", headers=_headers(client, username))
    assert r.status_code == code, r.text
    if code == 200:
        body = r.json()
        assert body["days_left"] >= 0
        assert all(row["delivered"] >= 0 for row in body["rows"])


# --------------------------------------------------------------------------
# Unfinished work: what stays on Home until it reaches the end
# --------------------------------------------------------------------------
def _parts(breakdown):
    return {p["key"]: p["count"] for p in breakdown["parts"]}


@pytest.mark.parametrize(
    ("facts", "step"),
    [
        ({}, "hc_assign"),
        ({"hc_open": True}, "hc_check"),
        ({"hc_to_review": True}, "hc_review"),
        ({"fix_open": True, "hc_open": True}, "fix"),
        ({"hc_passed": True}, "dt_assign"),
        ({"assigned": True, "fix_open": True}, "dt_test"),
        ({"assigned": True, "test_status": "Rejected"}, "dt_test"),
        ({"assigned": True, "test_status": "Submitted"}, "dt_review"),
    ],
)
def test_an_unfinished_site_is_in_exactly_one_step(facts, step):
    from app.services.home_progress import SiteFacts, staff_dt_step

    base = dict(test_status=None, assigned=False, fix_open=False, hc_open=False,
                hc_to_review=False, hc_passed=False)
    assert staff_dt_step(SiteFacts(**{**base, **facts})) == step


@pytest.mark.parametrize("username", ["h_pm", "h_coord"])
def test_staff_see_villages_until_both_sides_approve(client, username):
    acceptance = _home(client, username)["progress"]["acceptance"]
    assert _parts(acceptance) == {"both": 2, "ict_only": 0, "cra_only": 1}
    assert acceptance["total"] == 3


def test_a_contractor_sees_their_own_unfinished_villages(client):
    acceptance = _home(client, "h_sc")["progress"]["acceptance"]
    assert _parts(acceptance) == {"both": 1, "ict_only": 0, "cra_only": 1}


@pytest.mark.parametrize("username", ["h_power", "h_rm"])
def test_other_homes_have_no_unfinished_cards(client, username):
    assert _home(client, username)["progress"] is None


def test_a_site_stays_until_its_drive_test_is_done_whoever_holds_it(client):
    from app.models.health_check import HcAssignment, HcTask
    from app.models.reference import Contractor, Province
    from app.models.workitem import Site, WorkItem

    db = SessionLocal()
    contractor = db.query(Contractor).filter_by(name="Home Co").one()
    province = db.query(Province).order_by(Province.id).first()
    sites = [Site(site_code=f"OPEN-{n}", province_id=province.id) for n in (1, 2)]
    db.add_all(sites)
    db.flush()
    items = [
        WorkItem(site_id=s.id, site_type="Greenfield", requested_technology="4G",
                 last_stage=C.STAGE_PERM_ONAIR)
        for s in sites
    ]
    batch = HcAssignment(code="HC-HOME-OPEN", contractor_id=contractor.id,
                         assigned_at=datetime.now(timezone.utc))
    db.add_all([*items, batch])
    db.flush()
    task = HcTask(hc_assignment_id=batch.id, work_item_id=items[1].id)
    db.add(task)
    db.commit()
    try:
        drive_test = _home(client, "h_pm")["progress"]["drive_test"]
        assert drive_test["total"] == 2
        assert (_parts(drive_test)["hc_assign"], _parts(drive_test)["hc_check"]) == (1, 1)
        own = _home(client, "h_sc")["progress"]["drive_test"]
        assert (own["total"], _parts(own)["hc_submit"]) == (1, 1)
    finally:
        for row in (task, batch, *items, *sites):
            db.delete(row)
            db.flush()
        db.commit()
        db.close()
