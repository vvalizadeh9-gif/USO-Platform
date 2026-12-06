"""One small programme the Daybook tests and the notification-bell snapshot
share (UEP-43b).

"Now" is Wed 2 Dec 2026, 14:58 in Tehran (11 Azar 1405), and every figure the
tests expect names its arithmetic. Two contractors, two provinces, one PM and
one coordinator who record things. Sites:

    site  province  what UEP records
    S1    Tehran    Alpha held it and handed in the drive test, then it was
                    reassigned to Beta; the coordinator confirmed it today
                    (credit: Alpha). 3 target villages.
    S2    Mazand.   Beta; the PM confirmed its drive test today. 2 villages.
    S3    Tehran    an *imported* drive test, confirmed today (never counts)
    S4    Tehran    a confirmed drive test whose only assignment is imported
                    (counts, credited to nobody)
    S5    Tehran    Alpha; confirmed yesterday. 1 village.
    S6    Mazand.   Alpha; 2 villages with letterless decisions
    S7    Tehran    CPM says Done today; no drive test in UEP (never counts)

Filings today (submitted_at 11:00 Tehran = 07:30 UTC):
    F1  Alpha's user files ICT letter A-100 for the 3 villages of S1
    F2  the coordinator records CRA letter C-7 for the 2 villages of S2
    F3  an imported ("Import") CRA filing on S2 village 1 -- never counts
    F4  Alpha's user files ICT for the 2 villages of S6 with letter "-"

Decisions today (case events, created_at 12:00 Tehran = 08:30 UTC):
    E1  ICT approved, 3 villages of S1, letter A-100 (dated three weeks ago),
        one save, by the coordinator
    E2  CRA approved, S2 village 1, letter C-7, by the PM
    E3  ICT rejected, S2 village 2, letter R-1, by the coordinator
    E4  ICT approved, 2 villages of S3, meta import_batch -- never counts
    E5  CRA approved, S3 village 1, meta backfill -- never counts
    E6  ICT approved, S5 village 1, yesterday, by the coordinator
    E7  ICT approved, 2 villages of S6 with no letter, by the PM, one save

Expected for today (Day): DT done 3 sites (S1, S2, S4); filed ICT 5 + CRA 2;
ICT approved 5 (E1 3 + E7 2) + rejected 1; CRA approved 1 + rejected 0.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

from app.core.database import SessionLocal
from tests.conftest import login_form

TEHRAN, MAZANDARAN = "تهران", "مازندران"
ALPHA, BETA = "DB-Alpha", "DB-Beta"
ON_AIR = "راه_اندازی_دائم"
NOW = datetime(2026, 12, 2, 11, 28, tzinfo=timezone.utc)  # 14:58 Tehran
TODAY = date(2026, 12, 2)


def utc(month: int, day: int, hour: int = 0, minute: int = 0, year: int = 2026) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)


def admin(client) -> dict:
    response = client.post("/api/v1/auth/login", data=login_form(client))
    return {"Authorization": f"Bearer {response.cookies['uep_session']}"}


def contractor_account(client, admin_h: dict, contractor_id: int, username: str) -> dict:
    roles = client.get("/api/v1/reference/roles", headers=admin_h).json()
    role_id = next(r["id"] for r in roles if r["name"] == "Contractor")
    password = "Daybook-Passw0rd"
    created = client.post(
        "/api/v1/admin/users", headers=admin_h,
        json={"username": username, "password": password, "first_name": "Db",
              "family_name": "Contractor", "role_id": role_id,
              "contractor_id": contractor_id, "sees_all_provinces": False, "province_ids": []},
    )
    assert created.status_code == 201, created.text
    response = client.post("/api/v1/auth/login", data=login_form(client, username, password))
    return {"Authorization": f"Bearer {response.cookies['uep_session']}"}


def make_contractors() -> dict:
    from app.models.reference import Contractor

    db = SessionLocal()
    try:
        alpha, beta = (Contractor(name=n, type="drive_test") for n in (ALPHA, BETA))
        db.add_all([alpha, beta])
        db.commit()
        return {"alpha": alpha.id, "beta": beta.id}
    finally:
        db.close()


def seed(ids: dict) -> dict:
    """Build the programme (contractors and their users exist already)."""
    from app.models.acceptance_case import AcceptanceCase, AcceptanceCaseEvent
    from app.models.acceptance_workflow import AcceptanceSubmission, AcceptanceSubmissionTech
    from app.models.reference import Contractor, Province, User
    from app.models.workitem import Assignment, DriveTest, Site, Village, WorkItem

    db = SessionLocal()
    try:
        provinces = {p.name: p for p in db.query(Province).filter(Province.name.in_([TEHRAN, MAZANDARAN]))}
        alpha, beta = db.get(Contractor, ids["alpha"]), db.get(Contractor, ids["beta"])
        users = {u.username: u for u in db.query(User)}
        pm, coordinator = users["test_pm"], users["test_coordinator"]
        alpha_user = users["db_alpha"]

        def work_item(code, *, province, contractor, dt="Done", dt_day=date(2026, 11, 1)):
            site = Site(site_code=code, province_id=provinces[province].id)
            db.add(site)
            db.flush()
            wi = WorkItem(
                site_id=site.id, site_type="A", requested_technology="2G", last_stage=ON_AIR,
                launch_date_gregorian=date(2026, 8, 1), dt_status=dt, dt_date_gregorian=dt_day,
                dt_sc_contractor_id=contractor.id, site_contractor_id=contractor.id, current_stage="New",
            )
            db.add(wi)
            db.flush()
            return wi

        def villages(wi, count):
            made = [Village(work_item_id=wi.id, village_code=f"{wi.site.site_code}-v{i}",
                            village_name="روستا", target_classification="هدف") for i in range(count)]
            db.add_all(made)
            db.flush()
            return made

        def assign(wi, contractor, start, end=None, *, source="app"):
            db.add(Assignment(work_item_id=wi.id, assignment_type="first", contractor_id=contractor.id,
                              assigned_at=start, returned_at=end, is_active=end is None, source=source))

        def drive_test(wi, reviewer, *, submitted, reviewed, source="app"):
            db.add(DriveTest(work_item_id=wi.id, status="Approved", submitted_at=submitted,
                             coordinator_reviewed_by=reviewer.id, coordinator_reviewed_at=reviewed,
                             source=source))

        s1 = work_item("S1", province=TEHRAN, contractor=beta)
        assign(s1, alpha, utc(11, 1), utc(11, 25))
        assign(s1, beta, utc(11, 25))
        drive_test(s1, coordinator, submitted=utc(11, 20), reviewed=utc(12, 2, 7, 0))
        s2 = work_item("S2", province=MAZANDARAN, contractor=beta)
        assign(s2, beta, utc(10, 1))
        drive_test(s2, pm, submitted=utc(11, 28), reviewed=utc(12, 2, 5, 30))
        s3 = work_item("S3", province=TEHRAN, contractor=alpha)
        assign(s3, alpha, utc(10, 1))
        drive_test(s3, pm, submitted=utc(11, 28), reviewed=utc(12, 2, 4, 30), source="import")
        s4 = work_item("S4", province=TEHRAN, contractor=alpha)
        assign(s4, alpha, utc(10, 1), source="import")
        drive_test(s4, coordinator, submitted=utc(11, 29), reviewed=utc(12, 2, 8, 0))
        s5 = work_item("S5", province=TEHRAN, contractor=alpha)
        assign(s5, alpha, utc(10, 1))
        drive_test(s5, coordinator, submitted=utc(11, 28), reviewed=utc(12, 1, 8, 0))
        s6 = work_item("S6", province=MAZANDARAN, contractor=alpha)
        assign(s6, alpha, utc(10, 1))
        s7 = work_item("S7", province=TEHRAN, contractor=alpha, dt_day=TODAY)

        v1, v2, v3 = villages(s1, 3), villages(s2, 2), villages(s3, 2)
        v4, v5, v6, v7 = villages(s4, 1), villages(s5, 1), villages(s6, 2), villages(s7, 2)

        cases: dict[tuple[int, str], int] = {}

        def case_id(village, authority) -> int:
            if (village.id, authority) not in cases:
                made = AcceptanceCase(village_id=village.id, authority=authority, state="waiting",
                                      state_since=date(2026, 11, 1))
                db.add(made)
                db.flush()
                cases[(village.id, authority)] = made.id
            return cases[(village.id, authority)]

        def filing(village, authority, *, by, at, letter, source="Contractor", status="Pending"):
            sub = AcceptanceSubmission(
                village_id=village.id, authority=authority, round_no=1, letter_number=letter,
                source=source, review_status=status, submitted_by=by.id if by else None, submitted_at=at)
            sub.technologies = [AcceptanceSubmissionTech(technology="2G", claimed_status="Approved")]
            db.add(sub)

        def decision(village, authority, kind, *, by, at, letter, request_id=None, meta=None):
            db.add(AcceptanceCaseEvent(
                case_id=case_id(village, authority), kind=kind, letter_no=letter,
                letter_date=date(2026, 11, 10) if letter else None,
                actor_user_id=by.id if by else None, request_id=request_id, meta=meta, created_at=at))

        filed, decided = utc(12, 2, 7, 30), utc(12, 2, 8, 30)
        for v in v1:                                            # F1
            filing(v, "ICT", by=alpha_user, at=filed, letter="A-100")
        for v in v2:                                            # F2
            filing(v, "CRA", by=coordinator, at=filed, letter="C-7", source="Coordinator")
        filing(v2[0], "CRA", by=pm, at=filed, letter="IMP-1", source="Import", status="Validated")  # F3
        for v in v6:                                            # F4
            filing(v, "ICT", by=alpha_user, at=filed, letter="-")
        for v in v1:                                            # E1
            decision(v, "ICT", "approved", by=coordinator, at=decided, letter="A-100", request_id="req-1")
        decision(v2[0], "CRA", "approved", by=pm, at=decided, letter="C-7", request_id="req-2")  # E2
        decision(v2[1], "ICT", "rejected", by=coordinator, at=decided, letter="R-1", request_id="req-3")  # E3
        for v in v3:                                            # E4
            decision(v, "ICT", "approved", by=pm, at=decided, letter="IMP-2", meta={"import_batch": 3})
        decision(v3[0], "CRA", "approved", by=None, at=decided, letter=None, meta={"backfill": True})  # E5
        decision(v5[0], "ICT", "approved", by=coordinator, at=utc(12, 1, 8, 30), letter="Y-1",
                 request_id="req-6")                            # E6
        for v in v6:                                            # E7
            decision(v, "ICT", "approved", by=pm, at=decided, letter=None, request_id="req-7")
        db.commit()
        return {
            **ids, "pm": pm.id, "coordinator": coordinator.id, "alpha_user": alpha_user.id,
            "sites": {k: w.id for k, w in dict(s1=s1, s2=s2, s3=s3, s4=s4, s5=s5, s6=s6, s7=s7).items()},
            "villages": {"s1": [v.id for v in v1], "s2": [v.id for v in v2], "s3": [v.id for v in v3],
                         "s4": [v.id for v in v4], "s5": [v.id for v in v5], "s6": [v.id for v in v6],
                         "s7": [v.id for v in v7]},
        }
    finally:
        db.close()
