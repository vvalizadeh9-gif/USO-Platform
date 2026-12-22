"""Authentication endpoints, and the audit trail they leave behind.

Every event in this module is recorded: a successful sign-in, a refused one, a
sign-out, a password change, and a request for a reset. The refused ones are
the reason the audit log has a ``result`` column at all -- a trail that holds
only what worked cannot show anybody trying to get in.
"""
import math
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Form, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core import audit_actions, user_status
from app.core.config import get_settings
from app.core.database import get_db
from app.core.rate_limit import client_ip, login_rate_limiter
from app.core.deps import get_current_user_allowing_password_change
from app.core.passwords import PasswordError, validate_password
from app.core.security import (
    create_access_token,
    create_captcha_challenge,
    hash_password,
    needs_rehash,
    verify_captcha,
    verify_password,
    verify_password_or_dummy,
)
from app.core.session_cookies import clear_session_cookies, set_session_cookies
from app.models.auth import PasswordResetRequest
from app.models.reference import User
from app.schemas import (
    CaptchaChallenge,
    PasswordChange,
    PasswordChangePublic,
    PasswordResetRequestIn,
    SessionResponse,
    UserOut,
)
from app.services import signin_settings
from app.services.audit import record_audit, record_audit_now

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()

# The module every entry in this file is filed under, so the audit screen can
# show "everything that happened at the front door" as one filter.
_MODULE = "Auth"

# What the sign-in page shows. One sentence for an unknown username and a wrong
# password alike: anything more specific tells a stranger which usernames exist.
INCORRECT_CREDENTIALS = "Username or password is incorrect."


def lockout_message(retry_after_seconds: int) -> str:
    """The sentence for a locked-out sign-in, in whole minutes, rounded up."""
    minutes = max(1, math.ceil(retry_after_seconds / 60))
    unit = "minute" if minutes == 1 else "minutes"
    return f"Too many attempts. Try again in {minutes} {unit}."


def _refuse_locked_out(retry_after: int) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=lockout_message(retry_after),
        headers={"Retry-After": str(retry_after)},
    )


#: How long a browser (or proxy) may reuse the public sign-in settings.
SIGNIN_SETTINGS_MAX_AGE = 60


@router.get("/signin-settings")
def get_signin_settings(response: Response, db: Session = Depends(get_db)) -> dict:
    """The sign-in page's support contact and planned-update notice (UEP-26).

    Public: read before anyone signs in. Returns only
    ``{support: {name, hours, email, phone}, notice: {text} | null}``; the
    notice only while it is switched on and inside its window. Never a user's
    name or any other field of the row. Cached for 60 seconds.
    """
    row = signin_settings.get_row(db)
    db.commit()
    response.headers["Cache-Control"] = f"public, max-age={SIGNIN_SETTINGS_MAX_AGE}"
    return signin_settings.public_view(row)


@router.get("/captcha", response_model=CaptchaChallenge)
def get_captcha() -> CaptchaChallenge:
    """Issue a new "a + b" math captcha challenge for the login form."""
    return CaptchaChallenge(**create_captcha_challenge())


def _record_failed_login(
    db: Session, *, username: str, user: User | None, reason: str
) -> None:
    """Record a sign-in that was refused, and commit it.

    Committed on its own, through ``record_audit_now``, because the endpoint
    raises immediately afterwards: an entry left pending in a session that
    never commits is an entry that was never written, and these are exactly the
    ones worth having.

    ``user_id`` is set when the username matched a real account and left null
    when it did not. That distinction is the useful one when reading the log
    later: repeated failures against one account look different from someone
    working through a list of names, and both are visible here.
    """
    record_audit_now(
        db,
        user_id=user.id if user else None,
        action=audit_actions.LOGIN_FAILED,
        module=_MODULE,
        entity_type="User",
        entity_id=user.id if user else None,
        # The attempted username, so a failure against an account that does not
        # exist still says which name was tried. Never the password, or
        # anything derived from it.
        new_value={"username": username},
        reason=reason,
        result=audit_actions.FAILURE,
    )


def _check_captcha(
    db: Session,
    username: str,
    ip: str,
    captcha_token: str | None,
    captcha_answer: int | None,
) -> None:
    """Demand and verify the captcha, when ``login_captcha_enabled`` is on.

    Demanded only once that username or address has
    ``login_captcha_after_failures`` recent failures; a captcha that is sent is
    always checked, required or not. Raises a 400 with ``X-Captcha-Required``.
    """
    captcha_sent = captcha_token is not None and captcha_answer is not None
    captcha_required = (
        login_rate_limiter.recent_failures(db, username, ip)
        >= settings.login_captcha_after_failures
    )
    if captcha_required and not captcha_sent:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Answer the security check to sign in",
            headers={"X-Captcha-Required": "true"},
        )
    if captcha_sent and not verify_captcha(db, captcha_token, captcha_answer):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Captcha answer is incorrect or has expired",
            headers={"X-Captcha-Required": "true"},
        )


@router.post("/login", response_model=SessionResponse)
def login(
    request: Request,
    response: Response,
    form: OAuth2PasswordRequestForm = Depends(),
    captcha_token: str | None = Form(None),
    captcha_answer: int | None = Form(None),
    db: Session = Depends(get_db),
) -> SessionResponse:
    """Validate the captcha, then the credentials, and start a session.

    The session is a pair of cookies (see ``core/session_cookies.py``); the
    body carries only the user's profile. The token is never in the body, so no
    script on the page ever holds it.

    Failed attempts are counted per username and per source address; too many in
    a short time locks that username (or that address) out for a while. Counting
    only failures, and clearing on success, keeps this invisible to people who
    know their password.

    Since UEP-26 the captcha is off unless ``login_captcha_enabled`` is set.
    When it is on, it is demanded only once that username or address has
    ``login_captcha_after_failures`` recent failures. It was never the defence
    against guessing (see ``core/rate_limit.py``) -- a script reads the sum out
    of the challenge -- so asking everyone for it on every sign-in was a cost to
    every person and to anyone who finds arithmetic puzzles hard, for nothing a
    script noticed. The decision is the server's, from its own counters: a
    client that leaves the fields out once the threshold is passed gets a 400
    with ``X-Captcha-Required``, which is the login form's cue to show it. A
    captcha that is sent is always checked, required or not.
    """
    ip = client_ip(request)
    retry_after = login_rate_limiter.check(db, form.username, ip)
    if retry_after:
        # Recorded, so a run of refused attempts against a locked account is
        # visible in the log and not only the five that caused the lock.
        _record_failed_login(
            db,
            username=form.username,
            user=db.query(User).filter(User.username == form.username).one_or_none(),
            reason="Locked out after too many failed attempts",
        )
        raise _refuse_locked_out(retry_after)

    if settings.login_captcha_enabled:
        _check_captcha(db, form.username, ip, captcha_token, captcha_answer)
    # With the captcha switched off (UEP-26, the default) it is never required
    # and a captcha that is still sent is ignored, so an old browser tab keeps
    # working. The lockout above is unchanged either way.
    user = db.query(User).filter(User.username == form.username).one_or_none()
    if not verify_password_or_dummy(
        form.password, user.password_hash if user else None
    ):
        # Counted here, not on the captcha branch above: a wrong captcha is a
        # human mistyping, and locking someone out for it would be a nuisance
        # with no security benefit.
        login_rate_limiter.record_failure(db, form.username, ip)
        _record_failed_login(
            db,
            username=form.username,
            user=user,
            reason=(
                "Incorrect password"
                if user
                else "No account with that username"
            ),
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=INCORRECT_CREDENTIALS,
        )
    if not user_status.may_sign_in(user.status):
        # The password was right. Recorded as a failure with the status named,
        # because "the credentials of a suspended account are in use" is a
        # thing an administrator reviewing this log needs to see.
        _record_failed_login(
            db,
            username=form.username,
            user=user,
            reason=f"Account status is {user.status}",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=user_status.sign_in_refusal(user.status),
        )

    login_rate_limiter.record_success(db, form.username, ip)
    # Lazily ensure this Shamsi month has a KPI snapshot (for month-over-month
    # deltas). Failure here must never block login, so guard it.
    try:
        from app.services.snapshots import ensure_current_month_snapshot

        ensure_current_month_snapshot(db)
    except Exception:  # pragma: no cover - snapshot is best-effort
        db.rollback()

    user.last_login_at = datetime.now(timezone.utc)

    # The one moment the plaintext is in hand and known to be correct, which is
    # the only moment a stored hash can be upgraded without asking anybody for
    # anything. Applies to the bcrypt hashes written before the move to
    # Argon2id, and to any Argon2id hash whose cost is below the current
    # setting -- so raising the parameters in core/security.py takes effect on
    # its own as people sign in.
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(form.password)

    record_audit(
        db,
        user_id=user.id,
        action=audit_actions.LOGIN_SUCCESS,
        module=_MODULE,
        entity_type="User",
        entity_id=user.id,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(
        user.id, {"role": user.role.name, "ver": user.token_version}
    )
    set_session_cookies(response, request, token)
    return SessionResponse(user=UserOut.model_validate(user))


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user_allowing_password_change),
):
    """Record that this person signed out.

    The token itself is not revoked, and deliberately so. Revocation here means
    bumping ``token_version``, which invalidates *every* session the account
    has -- so signing out of the office desktop would also sign the same person
    out on their phone, which is not what the button says. Tokens are
    short-lived, and the client discards the one it holds; an administrator who
    genuinely needs to end every session has the password reset, which does
    exactly that and says so.

    What this endpoint is for is the audit trail. "Logout" is one of the
    authentication events the log is required to carry, and without a call
    there is nothing to record it from -- a session that simply stops being
    used leaves no trace of when its holder stopped working.
    """
    record_audit(
        db,
        user_id=user.id,
        action=audit_actions.LOGOUT,
        module=_MODULE,
        entity_type="User",
        entity_id=user.id,
    )
    db.commit()
    # This browser's session ends here; the token is gone from its jar.
    clear_session_cookies(response, request)
    return {"status": "ok"}


@router.get("/me", response_model=UserOut)
def read_me(
    user: User = Depends(get_current_user_allowing_password_change),
) -> UserOut:
    """The signed-in user, as the server currently sees them.

    The frontend restores its cached ``uep_user`` from localStorage on load and
    trusts it, including the role. Editing that cached object in developer
    tools makes the interface *show* administrator screens -- it grants no
    actual access, because every endpoint re-checks the role server-side, but
    the buttons appear. This endpoint is what lets the frontend revalidate
    instead of trusting the cache, and it also answers "am I still signed in"
    without a side effect.

    Reachable while ``must_change_password`` is set, because it is how the
    frontend learns that the flag is set at all.
    """
    return UserOut.model_validate(user)


def _replace_password(
    db: Session, user: User, payload: PasswordChange, *, ip: str, reason: str
) -> None:
    """Save a new password for someone who has just proved the current one.

    Shared by both ways of changing your own password. Clears the failure
    count, applies the rules the schema could not (it does not know whose
    password this is), ends every session the account has, and commits. Raises
    a 400 with the sentence to show when the new password is refused.
    """
    login_rate_limiter.record_success(db, user.username, ip)
    try:
        validate_password(payload.new_password, username=user.username)
    except PasswordError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from None

    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The new password must be different from the current one",
        )

    user.password_hash = hash_password(payload.new_password)
    # Whatever an administrator handed over has now been replaced by something
    # only this person knows, which is the whole point of the flag.
    user.must_change_password = False
    # Ends every other session this account has, including the one an attacker
    # would be holding -- which is the point of changing it.
    user.token_version += 1
    record_audit(
        db,
        user_id=user.id,
        action=audit_actions.PASSWORD_CHANGED,
        module=_MODULE,
        entity_type="User",
        entity_id=user.id,
        reason=reason,
    )
    db.commit()


@router.post("/me/password")
def change_my_password(
    request: Request,
    response: Response,
    payload: PasswordChange,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user_allowing_password_change),
):
    """Change your own password.

    There was no route for this. Only an Admin could change anyone's password,
    which means every password in the platform was set by, and known to, an
    administrator -- the wrong shape for a system that will see a decade of
    staff turnover.

    The current password is required even though the caller is already
    authenticated: it is what stops a borrowed unlocked laptop becoming a
    permanent takeover of the account. That holds for someone working off a
    temporary password too -- they were given it, so they can type it, and
    requiring it means an administrator's reset does not leave a window in
    which an unattended browser can be turned into a permanent account.
    """
    # Throttled on the same counters as login. Without this the endpoint is an
    # unlimited oracle for the account's current password: someone holding a
    # stolen token already has the session, but confirming the password is what
    # lets them try it on the user's other systems.
    ip = client_ip(request)
    retry_after = login_rate_limiter.check(db, user.username, ip)
    if retry_after:
        raise _refuse_locked_out(retry_after)

    if not verify_password(payload.current_password, user.password_hash):
        login_rate_limiter.record_failure(db, user.username, ip)
        record_audit_now(
            db,
            user_id=user.id,
            action=audit_actions.PASSWORD_CHANGED,
            module=_MODULE,
            entity_type="User",
            entity_id=user.id,
            reason="Current password was not correct",
            result=audit_actions.FAILURE,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your current password is not correct",
        )
    _replace_password(
        db, user, payload, ip=ip, reason="Password changed by the account holder"
    )

    # The caller's own token was just invalidated along with the rest, so start
    # a fresh session rather than signing them out for succeeding.
    token = create_access_token(
        user.id, {"role": user.role.name, "ver": user.token_version}
    )
    set_session_cookies(response, request, token)
    return {"status": "ok"}


def _record_refused_change(
    db: Session, *, username: str, user: User | None, reason: str
) -> None:
    """Record a refused change from the sign-in page, and commit it.

    The attempted username is kept, never a password. See
    ``_record_failed_login`` for why ``user_id`` may be null.
    """
    record_audit_now(
        db,
        user_id=user.id if user else None,
        action=audit_actions.PASSWORD_CHANGED,
        module=_MODULE,
        entity_type="User",
        entity_id=user.id if user else None,
        new_value={"username": username},
        reason=reason,
        result=audit_actions.FAILURE,
    )


def _prove_current_password(
    db: Session, payload: PasswordChangePublic, user: User | None, ip: str
) -> User:
    """The account, once the caller has shown they could sign in to it.

    The same checks in the same order as ``login``, on the same counters, so
    this endpoint is not a second way to guess: lockout, captcha (when on),
    credentials, then account status. An unknown username and a wrong password
    get one answer; a suspended account is named only to someone who holds its
    password. Raises the refusal, already recorded.
    """
    def refuse(reason: str) -> None:
        _record_refused_change(db, username=payload.username, user=user, reason=reason)

    retry_after = login_rate_limiter.check(db, payload.username, ip)
    if retry_after:
        refuse("Locked out after too many failed attempts")
        raise _refuse_locked_out(retry_after)

    if settings.login_captcha_enabled:
        try:
            _check_captcha(
                db, payload.username, ip, payload.captcha_token, payload.captcha_answer
            )
        except HTTPException as exc:
            refuse(str(exc.detail))
            raise

    correct = verify_password_or_dummy(
        payload.current_password, user.password_hash if user else None
    )
    if user is None or not correct:
        login_rate_limiter.record_failure(db, payload.username, ip)
        refuse("Incorrect password" if user else "No account with that username")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail=INCORRECT_CREDENTIALS
        )
    if not user_status.may_sign_in(user.status):
        refuse(f"Account status is {user.status}")
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=user_status.sign_in_refusal(user.status),
        )
    return user


@router.post("/change-password")
def change_password_from_sign_in(
    request: Request,
    payload: PasswordChangePublic,
    db: Session = Depends(get_db),
) -> dict:
    """Change your password from the sign-in page, without signing in (UEP-72).

    Public, because the button sits on the sign-in page. It starts no session
    and sets no cookie: the person signs in with the new password next, and
    every session the account had is ended.
    """
    ip = client_ip(request)
    account = db.query(User).filter(User.username == payload.username).one_or_none()
    user = _prove_current_password(db, payload, account, ip)
    try:
        _replace_password(
            db, user, payload, ip=ip, reason="Password changed from the sign-in page"
        )
    except HTTPException as exc:
        _record_refused_change(
            db, username=payload.username, user=user, reason=str(exc.detail)
        )
        raise
    return {"status": "ok"}


@router.post("/password-reset-request")
def request_password_reset(
    request: Request,
    payload: PasswordResetRequestIn,
    db: Session = Depends(get_db),
):
    """Tell the administrators that you cannot get in.

    This platform sends no mail, so there is no "we have emailed you a link".
    Building one would mean an SMTP server, a token table and an unauthenticated
    endpoint that mints credentials -- the largest new attack surface in the
    system, for a few dozen internal users who all know their administrator. So
    this records a request and grants nothing at all; an administrator verifies
    the person by the means they already use and issues a temporary password
    from the console.

    The response is identical whether or not the identifier matches an account.
    An unauthenticated endpoint that answers "no such user" is a way to
    enumerate who works here, and this one is deliberately reachable by anybody
    who can load the login page.
    """
    identifier = payload.identifier.strip()
    ip = client_ip(request)

    user = (
        db.query(User)
        .filter((User.username == identifier) | (User.email == identifier))
        .one_or_none()
    )

    # Recorded even when nothing matched: an administrator seeing a run of
    # requests for names that do not exist is seeing someone probing, and that
    # is worth knowing.
    db.add(
        PasswordResetRequest(
            submitted_identifier=identifier[:255],
            user_id=user.id if user else None,
            requested_at=datetime.now(timezone.utc),
            requested_ip=ip,
            status="Pending",
        )
    )
    record_audit(
        db,
        user_id=user.id if user else None,
        action=audit_actions.PASSWORD_RESET_REQUESTED,
        module=_MODULE,
        entity_type="User",
        entity_id=user.id if user else None,
        new_value={"identifier": identifier[:255]},
        reason="Password reset requested from the sign-in page",
        # A request for an account nobody has is not a thing that succeeded.
        result=audit_actions.SUCCESS if user else audit_actions.FAILURE,
    )
    db.commit()

    return {
        "status": "ok",
        "detail": (
            "If that account exists, an administrator has been notified and "
            "will be in touch to reset the password."
        ),
    }
