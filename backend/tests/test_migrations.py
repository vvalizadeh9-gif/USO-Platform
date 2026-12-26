"""Tests for the Alembic migration chain, against a real PostgreSQL database.

The rest of the suite runs on SQLite, which is fine for application logic but
cannot check the things that actually went wrong here: foreign key constraints,
``timestamptz`` versus ``timestamp``, and ``ALTER TABLE`` behaviour. Those are
PostgreSQL-specific, so these tests need a real PostgreSQL server.

They are skipped unless ``UEP_TEST_POSTGRES_URL`` is set. The GitHub Actions
workflow sets it, so they run on every push and pull request.

To run them locally against a scratch database::

    UEP_TEST_POSTGRES_URL=postgresql+psycopg://user:pass@localhost/uep_test \\
        pytest tests/test_migrations.py

WARNING: the database named in that URL is emptied by these tests. Never point
it at anything you care about.
"""
import os

import pytest
import sqlalchemy as sa

PG_URL = os.environ.get("UEP_TEST_POSTGRES_URL")

pytestmark = pytest.mark.skipif(
    not PG_URL, reason="UEP_TEST_POSTGRES_URL not set; PostgreSQL migration tests skipped"
)

# The five columns that drifted, and the type the old raw-DDL bootstrap gave them.
LEGACY_DRIFT = [
    ("hc_tasks", "reviewed_at", "TIMESTAMP"),
    ("assignments", "returned_at", "TIMESTAMP"),
    ("hc_tasks", "reviewed_by", "INTEGER"),
    ("work_items", "dt_sc_contractor_id", "INTEGER"),
    ("problem_categories", "owner_role_id", "INTEGER"),
]

EXPECTED_FOREIGN_KEYS = [
    ("hc_tasks", "reviewed_by", "users"),
    ("work_items", "dt_sc_contractor_id", "contractors"),
    ("problem_categories", "owner_role_id", "roles"),
]

EXPECTED_TIMESTAMPTZ = [
    ("hc_tasks", "reviewed_at"),
    ("assignments", "returned_at"),
]


@pytest.fixture
def engine():
    eng = sa.create_engine(PG_URL)
    yield eng
    eng.dispose()


def _wipe(engine) -> None:
    with engine.begin() as conn:
        conn.execute(sa.text("DROP SCHEMA public CASCADE"))
        conn.execute(sa.text("CREATE SCHEMA public"))


def _upgrade(engine, revision: str = "head") -> None:
    from alembic import command
    from alembic.config import Config

    from tests.conftest import BACKEND_DIR

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.upgrade(cfg, revision)


def _stamp(engine, revision: str) -> None:
    from alembic import command
    from alembic.config import Config

    from tests.conftest import BACKEND_DIR

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.stamp(cfg, revision)


def _build_legacy_database(engine, stamped: bool) -> None:
    """Recreate the shape the old startup code left behind.

    ``create_all`` made the tables correctly; the drift came from databases
    created by an earlier model version that then had columns bolted on by the
    raw ``ADDITIVE_COLUMNS`` DDL. Reproduce that by creating everything, then
    knocking the five columns back to the types that DDL used.
    """
    from app.core.database import Base
    import app.models  # noqa: F401  (registers every model on the metadata)

    _wipe(engine)
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        # Other test modules in this suite replace postgresql.JSONB with plain
        # JSON so they can build a SQLite database, which leaves create_all
        # emitting `json` here. The real legacy database was never subject to
        # that patch and has `jsonb`, so put it back before comparing.
        for column in ("old_value", "new_value"):
            conn.execute(sa.text(
                f"ALTER TABLE audit_logs ALTER COLUMN {column} TYPE jsonb "
                f"USING {column}::jsonb"
            ))
        for table, column, legacy_type in LEGACY_DRIFT:
            conn.execute(sa.text(f"ALTER TABLE {table} DROP COLUMN {column}"))
            conn.execute(sa.text(f"ALTER TABLE {table} ADD COLUMN {column} {legacy_type}"))
    if stamped:
        _stamp(engine, "97e73674816a")


def _schema_facts(engine) -> list[tuple]:
    """Every column type, constraint and index, as comparable tuples."""
    with engine.begin() as conn:
        columns = conn.execute(sa.text(
            "SELECT table_name, column_name, data_type, is_nullable "
            "FROM information_schema.columns WHERE table_schema='public' "
            "ORDER BY table_name, column_name"
        )).fetchall()
        constraints = conn.execute(sa.text(
            "SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid) "
            "FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY 1, 2"
        )).fetchall()
        indexes = conn.execute(sa.text(
            "SELECT tablename, indexname, indexdef FROM pg_indexes "
            "WHERE schemaname='public' ORDER BY 1, 2"
        )).fetchall()
    return [tuple(r) for r in columns + constraints + indexes]


def _assert_repaired(engine) -> None:
    inspector = sa.inspect(engine)

    for table, column, parent in EXPECTED_FOREIGN_KEYS:
        targets = {
            fk["referred_table"]
            for fk in inspector.get_foreign_keys(table)
            if column in fk["constrained_columns"]
        }
        assert parent in targets, f"{table}.{column} has no foreign key to {parent}"

    for table, column in EXPECTED_TIMESTAMPTZ:
        col = next(c for c in inspector.get_columns(table) if c["name"] == column)
        assert col["type"].timezone, f"{table}.{column} is not timezone-aware"


def test_fresh_database_upgrades_to_head(engine):
    """A brand-new database gets the whole schema from the migrations alone."""
    _wipe(engine)
    _upgrade(engine)

    _assert_repaired(engine)
    assert len(sa.inspect(engine).get_table_names()) > 20


@pytest.mark.parametrize("stamped", [True, False], ids=["stamped", "never-stamped"])
def test_legacy_database_is_repaired(engine, stamped):
    """A database carrying the old drift is brought into line with the models.

    Both cases matter: a database Alembic already knows about, and one that was
    only ever built by ``create_all`` and has no ``alembic_version`` row at all.
    """
    _build_legacy_database(engine, stamped=stamped)

    inspector = sa.inspect(engine)
    reviewed_at = next(c for c in inspector.get_columns("hc_tasks") if c["name"] == "reviewed_at")
    assert not reviewed_at["type"].timezone, "harness did not reproduce the drift"

    _upgrade(engine)
    _assert_repaired(engine)


def test_repaired_legacy_matches_a_fresh_database(engine):
    """The two paths converge: same columns, same constraints, same indexes.

    This is the property the whole schema consolidation exists to provide. If it
    ever fails, a database that was upgraded and a database that was created
    fresh have diverged again.
    """
    _wipe(engine)
    _upgrade(engine)
    fresh = _schema_facts(engine)

    _build_legacy_database(engine, stamped=True)
    _upgrade(engine)
    repaired = _schema_facts(engine)

    assert repaired == fresh


def test_running_the_repair_twice_changes_nothing(engine):
    """Applying the repair to an already-correct database is a no-op."""
    _build_legacy_database(engine, stamped=True)
    _upgrade(engine)
    after_first = _schema_facts(engine)

    # Rewind the bookmark without undoing the work, so the repair runs again
    # against a database that is already correct.
    _stamp(engine, "97e73674816a")
    _upgrade(engine)

    assert _schema_facts(engine) == after_first


def test_orphaned_rows_abort_the_migration_without_changing_anything(engine):
    """Rows pointing at a deleted parent stop the migration, and nothing changes.

    Silently nulling them would erase who reviewed a health check, so the
    migration refuses and reports the offending rows instead.
    """
    _build_legacy_database(engine, stamped=True)
    with engine.begin() as conn:
        conn.execute(sa.text(
            "INSERT INTO roles (id, name, is_category_owner, created_at, updated_at) "
            "VALUES (1, 'Admin', false, now(), now())"
        ))
        conn.execute(sa.text(
            "INSERT INTO problem_categories "
            "(id, name, active, owner_role_id, sla_days, created_at, updated_at) VALUES "
            "(1, 'Real', true, 1, 7, now(), now()), "
            "(2, 'Ghost', true, 404, 7, now(), now())"
        ))
    before = _schema_facts(engine)

    with pytest.raises(RuntimeError) as excinfo:
        _upgrade(engine)

    message = str(excinfo.value)
    assert "problem_categories.owner_role_id" in message
    assert "404" in message, "the error must name the orphaned value"
    assert "MIGRATION-RUNBOOK.md" in message, "the error must point somewhere useful"

    # The transaction rolled back, so not even the foreign keys added before the
    # failing one survive.
    assert _schema_facts(engine) == before


@pytest.mark.parametrize(
    "stored_zone, expected_zone",
    [("UTC", "UTC"), ("Asia/Tehran", "Asia/Tehran")],
)
def test_timestamp_conversion_detects_the_zone_values_were_written_in(
    engine, stored_zone, expected_zone, capfd
):
    """The conversion measures which clock the naive values were on.

    Guessing wrong shifts every health-check review date by 3.5 hours, and those
    dates carry contractual weight, so the migration compares each value against
    ``updated_at`` (which does record its zone) instead of assuming.
    """
    _build_legacy_database(engine, stamped=True)
    with engine.begin() as conn:
        conn.execute(sa.text(
            "INSERT INTO contractors (id, name, type, active, created_at, updated_at) "
            "VALUES (1, 'C', 'drive_test', true, now(), now())"
        ))
        conn.execute(sa.text(
            "INSERT INTO sites (id, site_code, created_at, updated_at) "
            "VALUES (1, 'S1', now(), now())"
        ))
        conn.execute(sa.text(
            "INSERT INTO work_items (id, site_id, site_type, current_stage, created_at, updated_at) "
            "VALUES (1, 1, 'type', 'stage', now(), now())"
        ))
        conn.execute(sa.text(
            "INSERT INTO assignments (id, work_item_id, assignment_type, contractor_id, "
            "assigned_at, is_active, created_at, updated_at, returned_at) VALUES "
            f"(1, 1, 'dt', 1, now(), true, now(), now(), (now() AT TIME ZONE '{stored_zone}'))"
        ))

    _upgrade(engine)

    assert f"Converting as {expected_zone}" in capfd.readouterr().out
    _assert_repaired(engine)


def test_inconsistent_timestamps_abort_rather_than_guess(engine):
    """Values that disagree about their zone stop the migration.

    Mixed offsets mean the dates came from more than one source, so no single
    conversion is right for all of them. That needs a person.
    """
    _build_legacy_database(engine, stamped=True)
    with engine.begin() as conn:
        conn.execute(sa.text(
            "INSERT INTO contractors (id, name, type, active, created_at, updated_at) "
            "VALUES (1, 'C', 'drive_test', true, now(), now())"
        ))
        conn.execute(sa.text(
            "INSERT INTO sites (id, site_code, created_at, updated_at) "
            "VALUES (1, 'S1', now(), now())"
        ))
        conn.execute(sa.text(
            "INSERT INTO work_items (id, site_id, site_type, current_stage, created_at, updated_at) "
            "VALUES (1, 1, 'type', 'stage', now(), now())"
        ))
        conn.execute(sa.text(
            "INSERT INTO assignments (id, work_item_id, assignment_type, contractor_id, "
            "assigned_at, is_active, created_at, updated_at, returned_at) VALUES "
            "(1, 1, 'dt', 1, now(), true, now(), now(), (now() AT TIME ZONE 'UTC')), "
            "(2, 1, 'dt', 1, now(), false, now(), now(), (now() AT TIME ZONE 'Asia/Tehran'))"
        ))

    with pytest.raises(RuntimeError) as excinfo:
        _upgrade(engine)

    assert "assignments.returned_at" in str(excinfo.value)


def test_baseline_refuses_to_drop_the_database(engine):
    """Downgrading past the baseline would drop every table, so it is blocked."""
    from alembic import command
    from alembic.config import Config

    from tests.conftest import BACKEND_DIR

    _wipe(engine)
    _upgrade(engine)

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    with pytest.raises(RuntimeError, match="cannot be downgraded"):
        with engine.begin() as conn:
            cfg.attributes["connection"] = conn
            command.downgrade(cfg, "base")

    assert "users" in sa.inspect(engine).get_table_names()


def _downgrade(engine, revision: str) -> None:
    from alembic import command
    from alembic.config import Config

    from tests.conftest import BACKEND_DIR

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    with engine.begin() as conn:
        cfg.attributes["connection"] = conn
        command.downgrade(cfg, revision)


def test_internal_target_converts_to_monthly_and_round_trips(engine):
    """c4f9a2e7d318: existing targets become ACCEPTANCE and monthly amounts,
    with the original cumulative kept in the note; the downgrade refuses
    while a DT target exists, and otherwise restores every number exactly."""
    _wipe(engine)
    _upgrade(engine, "b3e8d1f5a927")
    # (year, month, version, is_current, cumulative, note)
    seed = [
        (1405, 6, 1, False, 1000, None),
        (1405, 6, 2, True, 1100, "raised"),
        (1405, 7, 1, True, 1250, None),
        (1405, 8, 1, True, 1200, None),   # lower than the month before
    ]
    with engine.begin() as conn:
        for year, month, version, current, count, note in seed:
            conn.execute(
                sa.text(
                    "INSERT INTO acceptance_monthly_targets "
                    "(shamsi_year, shamsi_month, version, is_current, target_count, note) "
                    "VALUES (:y, :m, :v, :c, :n, :note)"
                ),
                {"y": year, "m": month, "v": version, "c": current, "n": count, "note": note},
            )

    def _all():
        with engine.begin() as conn:
            return [
                tuple(r)
                for r in conn.execute(sa.text(
                    "SELECT stream, shamsi_year, shamsi_month, version, target_count, note "
                    "FROM acceptance_monthly_targets ORDER BY id"
                ))
            ]

    _upgrade(engine)
    rows = _all()
    assert [r[0] for r in rows] == ["ACCEPTANCE"] * 4
    assert [r[4] for r in rows] == [1000, 1100, 150, 0]
    assert "no earlier month" in rows[0][5]
    assert rows[1][5].startswith("raised [Converted from cumulative target 1100")
    assert rows[2][5] == "[Converted from cumulative target 1250]"
    assert "was higher (1250), set to 0" in rows[3][5]

    # A target set after the upgrade is monthly already.
    with engine.begin() as conn:
        conn.execute(sa.text(
            "INSERT INTO acceptance_monthly_targets "
            "(stream, shamsi_year, shamsi_month, version, is_current, target_count) "
            "VALUES ('ACCEPTANCE', 1405, 9, 1, true, 40), ('DT', 1405, 7, 1, true, 140)"
        ))
    with pytest.raises(RuntimeError, match="Refusing to downgrade"):
        _downgrade(engine, "b3e8d1f5a927")
    assert len(_all()) == 6 and _all()[2][4] == 150   # untouched

    with engine.begin() as conn:
        conn.execute(sa.text("DELETE FROM acceptance_monthly_targets WHERE stream = 'DT'"))
    _downgrade(engine, "b3e8d1f5a927")
    columns = {c["name"] for c in sa.inspect(engine).get_columns("acceptance_monthly_targets")}
    assert "stream" not in columns
    with engine.begin() as conn:
        restored = [
            tuple(r)
            for r in conn.execute(sa.text(
                "SELECT shamsi_year, shamsi_month, version, target_count, note "
                "FROM acceptance_monthly_targets ORDER BY id"
            ))
        ]
    assert restored == [
        (1405, 6, 1, 1000, None),
        (1405, 6, 2, 1100, "raised"),
        (1405, 7, 1, 1250, None),
        (1405, 8, 1, 1200, None),
        (1405, 9, 1, 1240, None),   # 1200 before it + 40
    ]

    _upgrade(engine)
    assert [r[4] for r in _all()] == [1000, 1100, 150, 0, 40]


def test_mojri_cleanup_empties_statuses_and_keeps_the_runs(engine):
    """e9a4c7b2d153: every Mojri status was matched on the primary key and is
    deleted; the import runs are audit history and stay. The downgrade is a
    no-op."""
    _wipe(engine)
    _upgrade(engine, "c4f9a2e7d318")
    with engine.begin() as conn:
        # Only the two Mojri tables matter here; the village rows the statuses
        # point at are beside the point, so foreign keys are not enforced for
        # this seed.
        conn.execute(sa.text("SET LOCAL session_replication_role = replica"))
        conn.execute(sa.text(
            "INSERT INTO mojri_import_runs (id, filename) VALUES (1, 'mojri.xlsx')"
        ))
        conn.execute(sa.text(
            "INSERT INTO mojri_tracker_status (village_id, ict_status, cra_status, source_import_id) "
            "VALUES (101, 'in_tracker', 'not_in_tracker', 1), (102, 'needs_look', 'in_tracker', 1)"
        ))

    def _counts():
        with engine.begin() as conn:
            return tuple(
                conn.execute(sa.text(f"SELECT count(*) FROM {table}")).scalar()
                for table in ("mojri_tracker_status", "mojri_import_runs")
            )

    assert _counts() == (2, 1)
    _upgrade(engine)
    assert _counts() == (0, 1)
    _downgrade(engine, "c4f9a2e7d318")
    assert _counts() == (0, 1)


def _submission_indexes(engine) -> dict[str, list[str]]:
    inspector = sa.inspect(engine)
    return {
        i["name"]: i["column_names"]
        for i in inspector.get_indexes("acceptance_submissions")
    }


def test_round_index_replaces_the_village_authority_index(engine):
    """b7d3e5a1c826: (village_id, authority, round_no) replaces the index on
    its own prefix, is not unique (withdrawn duplicates share a round), and
    the downgrade puts the old one back."""
    _wipe(engine)
    _upgrade(engine, "e9a4c7b2d153")
    before = _submission_indexes(engine)
    assert before["ix_acc_sub_village_authority"] == ["village_id", "authority"]

    _upgrade(engine)
    after = _submission_indexes(engine)
    assert "ix_acc_sub_village_authority" not in after
    assert after["ix_acc_sub_village_authority_round"] == [
        "village_id", "authority", "round_no",
    ]
    unique = {
        i["name"]: i["unique"]
        for i in sa.inspect(engine).get_indexes("acceptance_submissions")
    }
    assert not unique["ix_acc_sub_village_authority_round"]

    _downgrade(engine, "e9a4c7b2d153")
    assert _submission_indexes(engine) == before


def test_village_package_links_round_trip_with_links_of_both_kinds(engine):
    """d8b1f4c6a2e9 (UEP-83): batch links survive up and down; a village link
    is deleted by the downgrade, before ``batch_id`` is required again."""
    def nullable() -> bool:
        columns = sa.inspect(engine).get_columns("submission_package_links")
        return next(c["nullable"] for c in columns if c["name"] == "batch_id")

    _wipe(engine)
    _upgrade(engine, "c5e8b2d7f1a3")
    assert not nullable()
    add = "INSERT INTO submission_package_links (batch_id, token, expires_at) VALUES ({}, '{}', now())"
    with engine.begin() as conn:
        batch = conn.execute(sa.text(
            "INSERT INTO submission_batches (number, status) VALUES (1, 'sent') RETURNING id")).scalar()
        conn.execute(sa.text(add.format(batch, "batch")))
    _upgrade(engine)
    assert nullable()
    with engine.begin() as conn:
        site = conn.execute(sa.text("INSERT INTO sites (site_code) VALUES ('S-1') RETURNING id")).scalar()
        item = conn.execute(sa.text(
            f"INSERT INTO work_items (site_id, site_type, current_stage) VALUES ({site}, 'New', 'New')"
            " RETURNING id")).scalar()
        village = conn.execute(sa.text(
            f"INSERT INTO villages (work_item_id) VALUES ({item}) RETURNING id")).scalar()
        link = conn.execute(sa.text(add.format("NULL", "villages") + " RETURNING id")).scalar()
        conn.execute(sa.text("INSERT INTO submission_package_link_villages (link_id, village_id)"
                             f" VALUES ({link}, {village})"))
    _downgrade(engine, "c5e8b2d7f1a3")
    assert not nullable()
    with engine.connect() as conn:
        assert conn.execute(sa.text("SELECT token FROM submission_package_links")).scalars().all() == ["batch"]
    _upgrade(engine)
    assert nullable()


def test_one_active_assignment_keeps_the_newest(engine):
    """f3c8e0a2b5d7 (UEP-94): a site two contractors held keeps the newest
    assignment, the one its pages showed; a third is then refused."""
    _wipe(engine)
    _upgrade(engine, "e2b7d9f1a4c6")
    add = sa.text("INSERT INTO assignments (work_item_id, assignment_type, contractor_id, assigned_at, is_active)"
                  " VALUES (:item, 'official', :contractor, now(), true) RETURNING id")
    with engine.begin() as conn:
        site = conn.execute(sa.text("INSERT INTO sites (site_code) VALUES ('S-1') RETURNING id")).scalar()
        item = conn.execute(sa.text(
            f"INSERT INTO work_items (site_id, site_type, current_stage) VALUES ({site}, 'New', 'Assigned')"
            " RETURNING id")).scalar()
        contractor = conn.execute(sa.text("INSERT INTO contractors (name, type, active) VALUES ('A', 'drive_test', true) RETURNING id")).scalar()
        newest = [conn.execute(add, {"item": item, "contractor": contractor}).scalar() for _ in range(2)][-1]
    _upgrade(engine, "f3c8e0a2b5d7")
    with engine.connect() as conn:
        assert conn.execute(sa.text("SELECT id FROM assignments WHERE is_active")).scalars().all() == [newest]
    with pytest.raises(sa.exc.IntegrityError), engine.begin() as conn:
        conn.execute(add, {"item": item, "contractor": contractor})


def test_contractors_named_after_a_site_leave(engine):
    """c6f1a9d3e7b4: deleted, or put away while a person or a job in UEP still
    points to them; companies stay."""
    _wipe(engine)
    _upgrade(engine, "b2e8d4f6a1c9")
    names = ("YZ01-New Site", "YZ02-New Site", "KR77-New Site", "DT Co", "Both Co", "Site-2 New Co")
    with engine.begin() as conn:
        ids = {n: conn.execute(sa.text("INSERT INTO contractors (name, type, active) VALUES (:n, :t, true) RETURNING id"),
                               {"n": n, "t": "site" if n == "Both Co" else "drive_test"}).scalar() for n in names}
        items = []
        for code, name in (("YZ01", names[0]), ("YZ02", names[1]), ("YZ03", "Both Co"), ("YZ04", "DT Co")):
            site = conn.execute(sa.text("INSERT INTO sites (site_code) VALUES (:c) RETURNING id"), {"c": code}).scalar()
            items.append(conn.execute(sa.text(
                "INSERT INTO work_items (site_id, site_type, current_stage, dt_sc_contractor_id)"
                " VALUES (:s, 'New Site', 'New', :c) RETURNING id"), {"s": site, "c": ids[name]}).scalar())
        for item, name, source, remarks in ((items[0], names[0], "import", "CPM import"), (items[1], names[1], "app", None),
                                            (items[3], "DT Co", "import", "CPM import")):
            conn.execute(sa.text(
                "INSERT INTO assignments (work_item_id, assignment_type, contractor_id, assigned_at, is_active, source, remarks)"
                " VALUES (:i, 'official', :c, now(), true, :s, :r)"), {"i": item, "c": ids[name], "s": source, "r": remarks})
    _upgrade(engine, "c6f1a9d3e7b4")
    with engine.connect() as conn:
        left = {n: (a, t) for n, a, t in conn.execute(sa.text("SELECT name, active, type FROM contractors"))}
        assert left == {"YZ02-New Site": (False, "drive_test"), "DT Co": (True, "drive_test"),
                        "Both Co": (True, "drive_test"), "Site-2 New Co": (True, "drive_test")}
        held = conn.execute(sa.text("SELECT dt_sc_contractor_id FROM work_items ORDER BY id")).scalars().all()
        assert held == [None, None, ids["Both Co"], ids["DT Co"]]
        assert conn.execute(sa.text("SELECT count(*) FROM assignments")).scalar() == 2
