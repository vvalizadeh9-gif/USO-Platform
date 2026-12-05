"""A migration never imports application code (UEP-42).

The ORM models describe the latest schema, so a revision that queries through
them breaks as soon as a later revision adds a column. Data repairs that need
the application run in ``app.scripts.migrate_with_lock`` after ``upgrade head``.
"""
import ast
from pathlib import Path

VERSIONS = Path(__file__).resolve().parents[1] / "alembic" / "versions"

ALLOWED = {
    # Older than d2b8f4a6c1e3 and applied everywhere; its helpers are pure functions.
    "d1e5a8b3c9f2_village_authority_status.py",
    # UEP-34: only downgrade() still reaches app code; see the test below.
    "a6d3f1b8c724_uep34_acceptance_after_dt_approval.py",
}


def _imports_app(path: Path) -> bool:
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level == 0:
            names = [node.module or ""]
        else:
            continue
        if any(n == "app" or n.startswith("app.") for n in names):
            return True
    return False


def _offenders(folder: Path) -> list[str]:
    return sorted(p.name for p in folder.glob("*.py")
                  if p.name not in ALLOWED and _imports_app(p))


def test_no_migration_imports_application_code():
    assert _offenders(VERSIONS) == []


def test_the_guard_catches_an_import(tmp_path):
    (tmp_path / "top.py").write_text("import app.models\n", encoding="utf-8")
    (tmp_path / "inside.py").write_text(
        "def upgrade():\n    from app.models import workitem\n", encoding="utf-8")
    (tmp_path / "clean.py").write_text("from alembic import op\n", encoding="utf-8")
    assert _offenders(tmp_path) == ["inside.py", "top.py"]


def test_the_uep34_upgrade_stays_free_of_application_code():
    path = VERSIONS / "a6d3f1b8c724_uep34_acceptance_after_dt_approval.py"
    tree = ast.parse(path.read_text(encoding="utf-8"))
    upgrade = next(n for n in tree.body
                   if isinstance(n, ast.FunctionDef) and n.name == "upgrade")
    called = {n.func.id for n in ast.walk(upgrade)
              if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)}
    assert called == {"print"}
