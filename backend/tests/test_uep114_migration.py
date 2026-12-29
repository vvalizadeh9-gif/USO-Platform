"""UEP-114's migration, up and down: two features, coordinators read the Assign
pages, one owner at a time. PostgreSQL too where ``UEP_TEST_POSTGRES_URL`` is set.
"""
import pytest
import sqlalchemy as sa

from tests.test_uep82_migration import _add, _migrate, engine  # noqa: F401

BEFORE, THIS = "c8f3d1a6e5b9", "d6a9f3c1e8b4"
LEVELS = sa.text("""SELECT r.name, g.feature_key, g.level FROM role_feature_grants g JOIN roles r ON r.id = g.role_id
                    WHERE g.feature_key IN ('hc_assign', 'dt_assignment', 'assign_all_provinces', 'assignment_owner')""")


def _levels(engine) -> dict[tuple[str, str], str]:  # noqa: F811
    with engine.connect() as conn:
        return {(role, key): level for role, key, level in conn.execute(LEVELS)}


def test_up_and_down(engine):  # noqa: F811
    _migrate(engine, "upgrade", BEFORE)
    old = _levels(engine)
    assert old["Coordinator", "hc_assign"] == old["Coordinator", "dt_assignment"] == "edit"

    _migrate(engine, "upgrade", THIS)
    new = _levels(engine)
    changed = {("Coordinator", "hc_assign"): "view", ("Coordinator", "dt_assignment"): "view",
               ("PM", "assignment_owner"): "edit", ("Admin", "assignment_owner"): "edit"}
    assert new == {**old, **changed}

    with engine.begin() as conn:
        role = conn.execute(sa.text("SELECT id FROM roles WHERE name = 'Coordinator'")).scalar_one()
        people = [_add(conn, "users", username=n, password_hash="x", first_name=n, family_name="T", role_id=role,
                       sees_all_provinces=False, status="Active") for n in ("one", "two")]
        _add(conn, "user_feature_overrides", user_id=people[0], feature_key="assign_all_provinces", level="edit", reason="Owner")
        # Any other exception is still for as many people as need it.
        for uid in people:
            _add(conn, "user_feature_overrides", user_id=uid, feature_key="exports", level="none", reason="Off")
    with pytest.raises(sa.exc.IntegrityError), engine.begin() as conn:
        _add(conn, "user_feature_overrides", user_id=people[1], feature_key="assign_all_provinces", level="edit", reason="Owner")

    _migrate(engine, "downgrade", BEFORE)
    assert _levels(engine) == old
    with engine.connect() as conn:
        left = conn.execute(sa.text("SELECT DISTINCT feature_key FROM user_feature_overrides")).scalars().all()
    assert left == ["exports"]
    _migrate(engine, "upgrade", THIS)
    assert _levels(engine) == new
