"""The acceptance submission workflow: submit, review, and derive status.

Two people can put an approval into UEP — a contractor who obtained it, or a
coordinator following up with the province or region themselves — and in both
cases the same thing happens: a *claim* is recorded, and a coordinator or PM
turns it into a *fact*. Nothing a contractor types reaches the ``acceptances``
table until someone validates it, so a mistaken submission can never move a
date that has contractual consequences.

The rules that decide a verdict were set by the product owner and are not
negotiable in code:

* A village is judged only on the technologies **CPM requested** for its site.
  Asking about, or recording, a technology nobody requested is a data error.
* **Any** rejected technology rejects the whole village for that authority.
  A village approved for 3G and rejected for 4G is a rejected village.
* A village is finished only when ICT **and** CRA have both approved it.
* A site is Closed when all of its villages are approved, Partial when some
  are, and Open when none are.
* Acceptance is the approval of completed drive-test work, so a site whose
  drive test is not Done cannot be submitted at all.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import Select, func, select
from sqlalchemy.orm import Session

from app.models.acceptance import Acceptance
from app.models.acceptance_workflow import (
    AUTHORITIES,
    CLAIM_REJECTED,
    CLAIMS,
    REVIEW_PENDING,
    REVIEW_RETURNED,
    REVIEW_VALIDATED,
    REVIEW_WITHDRAWN,
    AcceptanceSubmission,
    AcceptanceSubmissionTech,
)
from app.models.reference import User
from app.models.workitem import Village, WorkItem
from app.services.tech_parser import parse_technologies
from app.services.visibility import visible_work_item_ids

# Verdicts. Deliberately the same three words the ``acceptances`` table uses.
APPROVED = "Approved"
REJECTED = "Rejected"
PENDING = "Pending"

# Where one village stands with one authority, as the queue needs to read it.
#
# This is a wider vocabulary than the three verdicts above, and deliberately
# so: a verdict answers "what has been decided", and the queue has to answer
# "whose move is it". A village rejected by ICT and already re-filed has the
# same verdict as one nobody has touched since the rejection, but only the
# second is work for the contractor.
STATUS_APPROVED = APPROVED       # validated, every requested technology approved
STATUS_REJECTED = REJECTED       # validated, at least one technology rejected
STATUS_RETURNED = "Returned"     # sent back to the submitter, awaiting a new round
STATUS_PENDING = PENDING         # awaiting a PM or coordinator's review
STATUS_NOT_FILED = "NotFiled"    # never submitted
AUTHORITY_STATUSES = (
    STATUS_APPROVED,
    STATUS_REJECTED,
    STATUS_RETURNED,
    STATUS_PENDING,
    STATUS_NOT_FILED,
)

# The same three words at every level of rollup — village and site — because
# they answer the same question about a different subject.
CLOSED = "Closed"
PARTIAL = "Partial"
OPEN = "Open"

# Village rollup: both authorities approved, one of them, or neither.
VILLAGE_CLOSED = CLOSED
VILLAGE_PARTIAL = PARTIAL
VILLAGE_OPEN = OPEN

# Site rollup, over the villages the site serves.
SITE_CLOSED = CLOSED
SITE_PARTIAL = PARTIAL
SITE_OPEN = OPEN

# Marks an ``acceptances`` verdict as decided in the app rather than seeded
# from the workbook. See models/acceptance.py for why this is recorded.
SOURCE_APP = "App"

# Acceptance is the approval step for work the drive test has finished.
DT_DONE = "Done"


class WorkflowError(ValueError):
    """A rule violation, with a message meant for the person who caused it.

    ``code`` is the machine-readable reason a client maps onto a field
    ("Reason missing" inside the 4G row, say); ``tech`` names the technology
    it concerns, when there is one.
    """

    def __init__(self, message: str, *, code: str = "invalid", tech: str | None = None):
        super().__init__(message)
        self.code = code
        self.tech = tech


def _now() -> datetime:
    return datetime.now(timezone.utc)


# --------------------------------------------------------------------------
# Scope
# --------------------------------------------------------------------------
def visible_villages(user: User, db: Session) -> Select:
    """A ``Village`` select restricted to what this user may see.

    Built on ``visible_work_item_ids`` rather than re-deriving the rules, so a
    contractor sees exactly the villages of the sites assigned to them and a
    coordinator sees exactly their provinces — the requirement that a
    contractor reaches only their own villages is inherited, not re-invented.
    """
    return select(Village).where(
        Village.deleted_at.is_(None),
        Village.work_item_id.in_(visible_work_item_ids(user, db)),
    )


def may_see_village(db: Session, user: User, village_id: int) -> bool:
    stmt = visible_villages(user, db).where(Village.id == village_id)
    return db.execute(stmt.with_only_columns(Village.id)).first() is not None


# --------------------------------------------------------------------------
# Aging
#
# One definition of "how long has this been sitting", used by My Work's village
# rows, the province table in Reports and the Action Center counters. There is
# exactly one of these on purpose: three screens quoting three different
# numbers of days for the same village is how a report stops being trusted.
# --------------------------------------------------------------------------
def last_activity(db: Session, village_ids) -> dict[int, datetime]:
    """Per village, when its acceptance last moved.

    The most recent of any submission's review or submission time — so a
    village that bounced four times reads "waiting 6 days" against its current
    round, not three hundred days against its first.
    """
    village_ids = list(village_ids)
    if not village_ids:
        return {}
    rows = db.execute(
        select(
            AcceptanceSubmission.village_id,
            func.max(
                func.coalesce(
                    AcceptanceSubmission.reviewed_at, AcceptanceSubmission.submitted_at
                )
            ),
        )
        .where(AcceptanceSubmission.village_id.in_(village_ids))
        .group_by(AcceptanceSubmission.village_id)
    ).all()
    return {village_id: moment for village_id, moment in rows if moment}


def days_since(moment) -> int | None:
    """Whole days between ``moment`` and now. None when nothing has happened."""
    if moment is None:
        return None
    # SQLite hands back naive datetimes; treat those as UTC rather than
    # letting the subtraction raise.
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return max((datetime.now(timezone.utc) - moment).days, 0)


# How old an eligible village is allowed to get before it reads as a problem.
# Measured from the drive test, not from the last letter — see dt_age_days.
# PLACEHOLDER VALUES: the programme has not set these yet. They colour the
# aging column and bucket the bars; no count is computed from them, so moving
# one changes what reads as urgent and never a total.
AGE_WARN_DAYS = 90
AGE_CRITICAL_DAYS = 180

AGE_FRESH = "lt_warn"
AGE_WARN = "warn"
AGE_CRITICAL = "critical"
AGE_UNKNOWN = "unknown"
AGE_BUCKETS = (AGE_FRESH, AGE_WARN, AGE_CRITICAL, AGE_UNKNOWN)


def dt_age_days(work_item: WorkItem | None) -> int | None:
    """Days since this work item's drive test was done. None when undated.

    The *programme* clock, as against :func:`days_since`'s authority clock.
    They answer different questions and both are needed: this one measures how
    long a village has been eligible for acceptance and not finished, which is
    the number a programme manager is accountable for; days_since measures how
    long the current round has sat with an office, which is the number you
    quote when you telephone them.

    Critically, this one is defined for a village nobody has ever filed. That
    village has no submissions, so the authority clock reads None, which the
    province table renders as an em dash — and a dash there reads as "nothing
    pending", i.e. as good news. A village drive-tested two years ago that
    nobody has submitted is the worst case in the programme, not the best.
    """
    if work_item is None or work_item.dt_date_gregorian is None:
        return None
    return max((date.today() - work_item.dt_date_gregorian).days, 0)


def dt_age_bucket(days: int | None) -> str:
    """Which severity band an age falls in. Undated is its own band.

    Undated is never folded into the youngest band: a village whose DT date
    never made it through the import is unmeasured, not new, and silently
    counting it as fresh would rebuild the blind spot this clock exists to
    remove.
    """
    if days is None:
        return AGE_UNKNOWN
    if days >= AGE_CRITICAL_DAYS:
        return AGE_CRITICAL
    if days >= AGE_WARN_DAYS:
        return AGE_WARN
    return AGE_FRESH


def oldest_waiting_days(db: Session, village_ids) -> int | None:
    """The largest :func:`days_since` across a set of villages.

    None when none of them has ever had a submission — an untouched village is
    not "waiting a long time", it is simply unstarted.
    """
    ages = [days_since(m) for m in last_activity(db, village_ids).values()]
    ages = [a for a in ages if a is not None]
    return max(ages) if ages else None


# --------------------------------------------------------------------------
# Verdicts
# --------------------------------------------------------------------------
def requested_technologies(village: Village) -> list[str]:
    """The technologies CPM requested for this village's site."""
    work_item = village.work_item
    if work_item is None:
        return []
    return parse_technologies(work_item.requested_technology)


def authority_verdict(village: Village, authority: str) -> str:
    """This village's ICT or CRA verdict, across every requested technology.

    Rejected wins over everything: one rejected technology rejects the village.
    """
    technologies = requested_technologies(village)
    if not technologies:
        return PENDING

    field = f"{authority.lower()}_status"
    by_tech = {a.technology: a for a in village.acceptances}
    statuses = [
        getattr(by_tech[t], field) if t in by_tech else PENDING for t in technologies
    ]

    if REJECTED in statuses:
        return REJECTED
    if all(s == APPROVED for s in statuses):
        return APPROVED
    return PENDING


def authority_verdict_date(village: Village, authority: str) -> date | None:
    """The date this village's *whole* ICT or CRA verdict became Approved.

    None unless ``authority_verdict(village, authority) == APPROVED``. When it
    is, this is the latest of the per-technology approval dates -- the date
    the *last* outstanding technology cleared, which is when the village-level
    verdict actually flipped to Approved.
    """
    if authority_verdict(village, authority) != APPROVED:
        return None
    technologies = requested_technologies(village)
    by_tech = {a.technology: a for a in village.acceptances}
    field = f"{authority.lower()}_date"
    dates = [
        d
        for d in (getattr(by_tech[t], field) for t in technologies)
        if d is not None
    ]
    # Every technology is guaranteed Approved with a non-null date at this
    # point -- authority_verdict already confirmed every status is Approved --
    # but a genuinely None date is guarded against defensively, so a data
    # inconsistency reads as "no date" rather than crashing the endpoint.
    return max(dates) if dates else None


def techs_to_file(village: Village, authority: str) -> list[str]:
    """The requested technologies this authority has not approved yet.

    What the next round must claim when it carries the approvals over. Read
    from the ``acceptances`` projection -- the record of what was decided,
    including verdicts seeded from the CPM workbook with no submission behind
    them -- so an approval can never be asked for twice.
    """
    return techs_to_file_from(
        requested_technologies(village), village.acceptances, authority
    )


def techs_to_file_from(requested: list[str], acceptances, authority: str) -> list[str]:
    """:func:`techs_to_file` over plain rows, for callers reading in bulk.

    ``acceptances`` is anything with ``.technology`` and ``.ict_status`` /
    ``.cra_status`` -- ORM rows or result rows.
    """
    field = f"{authority.lower()}_status"
    approved = {
        a.technology for a in acceptances if getattr(a, field) == APPROVED
    }
    return [t for t in requested if t not in approved]


def village_verdict(village: Village) -> str:
    """Approved only when both authorities approved; Rejected if either did not."""
    ict = authority_verdict(village, "ICT")
    cra = authority_verdict(village, "CRA")
    if REJECTED in (ict, cra):
        return REJECTED
    if ict == APPROVED and cra == APPROVED:
        return APPROVED
    return PENDING


def derive_authority_status(
    *,
    verdict: str,
    has_pending: bool,
    latest_review_status: str | None,
) -> str:
    """One authority's queue status for one village, from three plain facts.

    Kept pure and free of ORM objects so that the Alembic backfill in
    ``d1e5a8b3c9f2`` derives exactly what the running application does rather
    than a second implementation of the same paragraph.

    The precedence is the point. What is *in flight* outranks the last verdict
    recorded, because the queue answers "whose move is it": a village rejected
    by ICT and already re-filed is the reviewer's problem, not the
    contractor's, even though its verdict is still Rejected.
    """
    if verdict == APPROVED:
        return STATUS_APPROVED
    if has_pending:
        return STATUS_PENDING
    if latest_review_status == REVIEW_RETURNED:
        return STATUS_RETURNED
    if verdict == REJECTED:
        return STATUS_REJECTED
    return STATUS_NOT_FILED


def _submission_facts(db: Session, village_id: int, authority: str) -> tuple:
    """``(has_pending, latest_review_status)`` for one village and authority."""
    rows = db.execute(
        select(
            AcceptanceSubmission.review_status,
            AcceptanceSubmission.round_no,
            AcceptanceSubmission.id,
        ).where(
            AcceptanceSubmission.village_id == village_id,
            AcceptanceSubmission.authority == authority,
        )
    ).all()
    if not rows:
        return False, None
    has_pending = any(status == REVIEW_PENDING for status, _r, _i in rows)
    latest = max(rows, key=lambda r: (r[1], r[2]))[0]
    return has_pending, latest


def authority_status(db: Session, village: Village, authority: str) -> str:
    """Derive this village's ICT or CRA queue status. The source of truth."""
    has_pending, latest = _submission_facts(db, village.id, authority)
    return derive_authority_status(
        verdict=authority_verdict(village, authority),
        has_pending=has_pending,
        latest_review_status=latest,
    )


def refresh_authority_status(db: Session, village: Village, authority: str) -> str:
    """Write the derived status through to the cached column. Caller commits.

    ``villages.ict_status`` / ``cra_status`` are a cache of what
    :func:`authority_status` computes, kept only so the queue can filter, group
    and count in SQL instead of loading every village to sort them in Python.
    The cache is refreshed in the same transaction as the state change that
    invalidated it, so the two can never be seen disagreeing.
    """
    db.flush()
    status = authority_status(db, village, authority)
    setattr(village, f"{authority.lower()}_status", status)
    return status


def recompute_authority_statuses(db: Session, villages) -> None:
    """Rebuild the cached columns for a set of villages in one pass.

    For the paths that change an acceptance without going through a submission
    — a coordinator's direct per-technology correction, and the stale-cell case
    in a CPM re-import — where refreshing one village at a time would mean two
    queries per village across a whole workbook. Caller commits.
    """
    villages = [v for v in villages if v is not None]
    if not villages:
        return

    rows = db.execute(
        select(
            AcceptanceSubmission.village_id,
            AcceptanceSubmission.authority,
            AcceptanceSubmission.review_status,
            AcceptanceSubmission.round_no,
            AcceptanceSubmission.id,
        ).where(AcceptanceSubmission.village_id.in_([v.id for v in villages]))
    ).all()

    facts: dict[tuple[int, str], list] = {}
    for village_id, authority, status, round_no, submission_id in rows:
        facts.setdefault((village_id, authority), []).append(
            (status, round_no, submission_id)
        )

    for village in villages:
        for authority in AUTHORITIES:
            rounds = facts.get((village.id, authority), [])
            status = derive_authority_status(
                verdict=authority_verdict(village, authority),
                has_pending=any(s == REVIEW_PENDING for s, _r, _i in rounds),
                latest_review_status=(
                    max(rounds, key=lambda r: (r[1], r[2]))[0] if rounds else None
                ),
            )
            setattr(village, f"{authority.lower()}_status", status)


# The four queue buckets, in the order a village is tested against them. This
# is the Python twin of api/acceptance.py's _bucket_clause; the two are
# asserted to agree in tests/test_my_work_endpoint.py. It lives here rather
# than in the API module because the Acceptance dashboard counts the same four
# groups, and two copies of this rule would let the report and the queue
# disagree about what a village is.
BUCKET_CLOSED = "closed"
BUCKET_NEEDS_ATTENTION = "needs_attention"
BUCKET_AWAITING_REVIEW = "awaiting_review"
BUCKET_READY = "ready"
QUEUE_BUCKETS = (
    BUCKET_CLOSED,
    BUCKET_NEEDS_ATTENTION,
    BUCKET_AWAITING_REVIEW,
    BUCKET_READY,
)

# What "needs someone on our side to act" means: an authority refused it, or a
# reviewer sent it back to the submitter.
NEEDS_ATTENTION_STATUSES = (STATUS_RETURNED, STATUS_REJECTED)


def queue_bucket(ict_status: str, cra_status: str) -> str:
    """Which of the four groups a village belongs to, from its cached statuses.

    Exclusive and exhaustive: every village is in exactly one, so the four
    counts sum to the universe. That is what lets the dashboard show them as
    one bar and the queue show them as chips over one list.
    """
    if ict_status == STATUS_APPROVED and cra_status == STATUS_APPROVED:
        return BUCKET_CLOSED
    if ict_status in NEEDS_ATTENTION_STATUSES or cra_status in NEEDS_ATTENTION_STATUSES:
        return BUCKET_NEEDS_ATTENTION
    if STATUS_PENDING in (ict_status, cra_status):
        return BUCKET_AWAITING_REVIEW
    return BUCKET_READY


def village_status(ict_status: str, cra_status: str) -> str:
    """Closed / Partial / Open, from the two authority statuses.

    Closed needs both. Partial means one authority is done and the other is
    not — which is the state that costs the programme time, so it is named
    rather than folded into Open.
    """
    approved = [s == STATUS_APPROVED for s in (ict_status, cra_status)]
    if all(approved):
        return VILLAGE_CLOSED
    if any(approved):
        return VILLAGE_PARTIAL
    return VILLAGE_OPEN


def site_status(work_item: WorkItem) -> str:
    """Closed / Partial / Open, rolled up from the site's villages."""
    villages = [v for v in work_item.villages if v.deleted_at is None]
    if not villages:
        return SITE_OPEN
    verdicts = [village_verdict(v) for v in villages]
    if all(v == APPROVED for v in verdicts):
        return SITE_CLOSED
    if any(v == APPROVED for v in verdicts):
        return SITE_PARTIAL
    return SITE_OPEN


# --------------------------------------------------------------------------
# Submitting
# --------------------------------------------------------------------------
def _validate_claims(
    village: Village, claims: list[dict], *, expected: list[str] | None = None,
    partial: bool = False,
) -> list[dict]:
    """Check a set of per-technology claims against what CPM requested.

    ``expected`` is the technologies the claims must cover exactly -- every
    requested one by default, or only the ones still to file when approvals
    carry over (:func:`techs_to_file`). A requested technology outside
    ``expected`` is an approval being claimed a second time.

    Returns the claims in the requested-technology order. Raises for a missing
    technology, an unrequested one, an unknown verdict, or a rejection with no
    stated reason.
    """
    requested = requested_technologies(village)
    if not requested:
        raise WorkflowError(
            "This village's site has no requested technology in CPM, so there "
            "is nothing to approve",
            code="tech_not_requested",
        )
    expected = requested if expected is None else expected

    given = {}
    for claim in claims:
        technology = str(claim.get("technology", "")).upper().strip()
        if technology in given:
            raise WorkflowError(
                f"{technology} was given twice", code="duplicate_tech", tech=technology
            )
        given[technology] = claim

    unexpected = sorted(set(given) - set(requested))
    if unexpected:
        raise WorkflowError(
            f"{', '.join(unexpected)} was not requested for this site "
            f"(requested: {', '.join(requested)})",
            code="tech_not_requested",
            tech=unexpected[0],
        )
    carried = sorted(set(given) - set(expected))
    if carried:
        raise WorkflowError(
            f"{', '.join(carried)} is already approved and carries over",
            code="tech_carried",
            tech=carried[0],
        )
    missing = [t for t in expected if t not in given]
    # UEP-35: a letter may answer only some technologies (e.g. 2G now, 3G/4G
    # on a later letter); the others stay waiting.
    if missing and not (partial and given):
        raise WorkflowError(
            f"A status is required for {', '.join(missing)}",
            code="tech_missing",
            tech=missing[0],
        )

    ordered = []
    for technology in (t for t in requested if t in given):
        claim = given[technology]
        status = str(claim.get("claimed_status", "")).strip().title()
        if status not in CLAIMS:
            raise WorkflowError(
                f"{technology} status must be {' or '.join(CLAIMS)}",
                code="invalid_result",
                tech=technology,
            )
        comment = (claim.get("comment") or "").strip() or None
        if status == CLAIM_REJECTED and not comment:
            raise WorkflowError(
                f"A comment is required explaining why {technology} was rejected",
                code="reason_missing",
                tech=technology,
            )
        ordered.append(
            {"technology": technology, "claimed_status": status, "comment": comment}
        )
    return ordered


def _open_submission(
    db: Session, village_id: int, authority: str
) -> AcceptanceSubmission | None:
    return db.execute(
        select(AcceptanceSubmission).where(
            AcceptanceSubmission.village_id == village_id,
            AcceptanceSubmission.authority == authority,
            AcceptanceSubmission.review_status == REVIEW_PENDING,
        )
    ).scalar_one_or_none()


def _next_round(db: Session, village_id: int, authority: str) -> int:
    rounds = db.execute(
        select(AcceptanceSubmission.round_no).where(
            AcceptanceSubmission.village_id == village_id,
            AcceptanceSubmission.authority == authority,
        )
    ).scalars().all()
    return (max(rounds) + 1) if rounds else 1


def lock_villages(db: Session, village_ids) -> None:
    """Take row locks on these villages, in id order, until the commit.

    Round numbers are read-then-written (:func:`_next_round`). The partial
    unique index on pending rounds serialises two contractor filings, but a
    staff filing is decided in the same transaction and is never pending at
    commit, so two of those could both take round N. Locking the village rows
    first makes the second wait for the first. Id order means two letters
    sharing villages lock them in the same order and cannot deadlock. SQLite,
    which the tests use, has no row locks and serialises writers anyway.
    """
    ids = sorted(set(village_ids))
    if ids:
        db.execute(
            select(Village.id).where(Village.id.in_(ids)).order_by(Village.id)
            .with_for_update()
        ).all()


def submit(
    db: Session,
    *,
    village: Village,
    authority: str,
    letter_number: str,
    letter_date: date | None,
    claims: list[dict],
    user: User,
    source: str,
    carry_over: bool = False,
    partial: bool = False,
) -> AcceptanceSubmission:
    """Record a claimed ICT or CRA verdict for one village. Caller commits.

    With ``carry_over`` the claims cover only :func:`techs_to_file` -- a
    re-filed round names just the technologies refused before, and the ones
    already approved keep their approval and its date.
    """
    authority = str(authority).upper().strip()
    if authority not in AUTHORITIES:
        raise WorkflowError(
            f"Authority must be {' or '.join(AUTHORITIES)}", code="invalid_authority"
        )

    work_item = village.work_item
    if work_item is None or work_item.deleted_at is not None:
        raise WorkflowError(
            "This village is not attached to an active site", code="not_found"
        )
    if work_item.dt_status != DT_DONE:
        raise WorkflowError(
            "Acceptance can only be submitted once the drive test is Done",
            code="dt_not_done",
        )

    letter_number = (letter_number or "").strip()
    if not letter_number:
        raise WorkflowError("A letter number is required", code="missing")

    if _open_submission(db, village.id, authority) is not None:
        raise WorkflowError(
            f"A {authority} submission for this village is already awaiting review",
            code="not_editable",
        )
    if authority_verdict(village, authority) == APPROVED:
        raise WorkflowError(
            f"This village is already {authority}-approved for every requested "
            "technology",
            code="not_editable",
        )

    expected = techs_to_file(village, authority) if carry_over else None
    validated = _validate_claims(village, claims, expected=expected, partial=partial)

    submission = AcceptanceSubmission(
        village_id=village.id,
        authority=authority,
        round_no=_next_round(db, village.id, authority),
        letter_number=letter_number,
        letter_date=letter_date,
        source=source,
        review_status=REVIEW_PENDING,
        submitted_by=user.id,
        submitted_at=_now(),
    )
    submission.technologies = [AcceptanceSubmissionTech(**c) for c in validated]
    db.add(submission)
    refresh_authority_status(db, village, authority)
    return submission


def update(
    db: Session,
    *,
    submission: AcceptanceSubmission,
    letter_number: str,
    letter_date: date | None,
    claims: list[dict],
) -> AcceptanceSubmission:
    """Correct a submission that has not been reviewed yet. Caller commits."""
    if submission.review_status != REVIEW_PENDING:
        raise WorkflowError("Only a submission awaiting review can be changed")

    letter_number = (letter_number or "").strip()
    if not letter_number:
        raise WorkflowError("A letter number is required")

    validated = _validate_claims(submission.village, claims)

    submission.letter_number = letter_number
    submission.letter_date = letter_date
    # Replaced wholesale rather than merged: a correction states the complete
    # set of verdicts, and delete-orphan clears what is no longer claimed.
    submission.technologies = [AcceptanceSubmissionTech(**c) for c in validated]
    bump_version(submission)
    return submission


def bump_version(submission: AcceptanceSubmission) -> None:
    """Mark a state change, so a review made against the old state is stale."""
    submission.version = (submission.version or 0) + 1


def withdraw(db: Session, *, submission: AcceptanceSubmission) -> AcceptanceSubmission:
    """Take back a submission before anyone has reviewed it. Caller commits."""
    if submission.review_status != REVIEW_PENDING:
        raise WorkflowError("Only a submission awaiting review can be withdrawn")
    submission.review_status = REVIEW_WITHDRAWN
    bump_version(submission)
    refresh_authority_status(db, submission.village, submission.authority)
    return submission


# --------------------------------------------------------------------------
# Reviewing
# --------------------------------------------------------------------------
def _project(db: Session, submission: AcceptanceSubmission) -> None:
    """Write a validated submission through to the ``acceptances`` table.

    This is the only path by which a verdict reaches the table the Acceptance
    dashboard counts.
    """
    village = submission.village
    authority = submission.authority.lower()
    by_tech = {a.technology: a for a in village.acceptances}

    for claim in submission.technologies:
        row = by_tech.get(claim.technology)
        if row is None:
            row = Acceptance(technology=claim.technology)
            village.acceptances.append(row)
            by_tech[claim.technology] = row
        setattr(row, f"{authority}_status", claim.claimed_status)
        setattr(row, f"{authority}_date", submission.letter_date)
        setattr(row, f"{authority}_source", SOURCE_APP)


def review(
    db: Session,
    *,
    submission: AcceptanceSubmission,
    decision: str,
    comment: str | None,
    user: User,
) -> AcceptanceSubmission:
    """Validate a submission, or return it to the submitter. Caller commits."""
    if submission.review_status != REVIEW_PENDING:
        raise WorkflowError(
            "This submission has already been reviewed", code="not_pending"
        )

    # The separation this module's docstring promises: a claim becomes a fact
    # only when someone *else* agrees. Coordinator and PM are in both the
    # submit and the review role lists -- correctly, because a coordinator who
    # chased the approval themselves should be able to file it -- so without
    # this check one person could file a claim and validate it into the
    # acceptances table in two API calls. Admin is kept out of both lists for
    # the same reason, and that intent was undermined by its absence here.
    if submission.submitted_by is not None and submission.submitted_by == user.id:
        raise WorkflowError(
            "You cannot review your own submission. Acceptance is recorded by "
            "one person and validated by another, so that no single person can "
            "move a date with contractual consequences.",
            code="own_submission",
        )
    return _decide(db, submission=submission, decision=decision, comment=comment, user=user)


def _decide(
    db: Session,
    *,
    submission: AcceptanceSubmission,
    decision: str,
    comment: str | None,
    user: User,
) -> AcceptanceSubmission:
    """Record a decision on a pending submission. The guards are the caller's."""
    decision = str(decision).strip().title()
    comment = (comment or "").strip() or None

    if decision == REVIEW_VALIDATED:
        _project(db, submission)
    elif decision == REVIEW_RETURNED:
        if not comment:
            raise WorkflowError(
                "A reason is required when returning a submission, so the "
                "submitter knows what to correct",
                code="reason_missing",
            )
    else:
        raise WorkflowError(
            f"Decision must be {REVIEW_VALIDATED} or {REVIEW_RETURNED}",
            code="invalid_decision",
        )

    submission.review_status = decision
    submission.review_comment = comment
    submission.reviewed_by = user.id
    submission.reviewed_at = _now()
    bump_version(submission)
    refresh_authority_status(db, submission.village, submission.authority)
    return submission


def record_decided(
    db: Session,
    *,
    village: Village,
    authority: str,
    letter_number: str,
    letter_date: date | None,
    claims: list[dict],
    user: User,
    source: str,
    partial: bool = False,
) -> AcceptanceSubmission:
    """File a round that a coordinator or PM has already decided. Caller commits.

    The one sanctioned exception to "a claim becomes a fact only when someone
    else agrees": a coordinator or PM recording a letter they received from
    the province or region themselves. The letter is the evidence, the round
    is recorded as reviewed by them, and it is audited as such by the caller.
    It is not a way round :func:`review`'s guard -- confirming somebody's
    *pending* filing still needs a second person.
    """
    submission = submit(
        db,
        village=village,
        authority=authority,
        letter_number=letter_number,
        letter_date=letter_date,
        claims=claims,
        user=user,
        source=source,
        carry_over=True,
        partial=partial,
    )
    db.flush()
    return _decide(
        db, submission=submission, decision=REVIEW_VALIDATED, comment=None, user=user
    )
