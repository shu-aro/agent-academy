"""Tests for the trusted check runner (W10)."""
from __future__ import annotations

import shutil
import sqlite3
import subprocess
import sys
import tempfile
import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest

from academy import runner
from academy.db import apply_schema, connect

SERVICE = Path(__file__).resolve().parents[1]
MISSIONS = SERVICE.parent / "missions"
FIXTURE_MISSIONS = SERVICE / "tests" / "fixtures" / "runner" / "missions"
STARTER = MISSIONS / "m1a" / "starter"
NOW = "2026-10-16T00:00:00Z"
GIT = ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"]


@pytest.fixture
def conn() -> Iterator[sqlite3.Connection]:
    c = connect(":memory:")
    apply_schema(c)
    yield c
    c.close()


@pytest.fixture
def home_repo() -> Iterator[Path]:
    """A learner repo outside every temp folder (sandboxed runs refuse temp folders). Removed afterwards."""
    base = Path.home() / ".academy-test" / uuid.uuid4().hex
    base.mkdir(parents=True)
    yield base
    shutil.rmtree(base.parent, ignore_errors=True)


def make_learner(path: Path, fixed: bool = False, commit: bool = False) -> Path:
    """Copy the 1a starter into path, optionally fix the line and commit it."""
    path.mkdir(parents=True, exist_ok=True)
    for f in STARTER.iterdir():
        shutil.copy2(f, path / f.name)
    if fixed:
        p = path / "first_light.py"
        p.write_text(p.read_text().replace('COMPANY = "????"', 'COMPANY = "HeyClicky"'))
    subprocess.run(["git", "init", "-q", str(path)], check=True)
    if commit:
        subprocess.run([*GIT, "-C", str(path), "add", "first_light.py"], check=True)
        subprocess.run([*GIT, "-C", str(path), "commit", "-q", "-m", "First light"], check=True)
    return path


def by_id(report: runner.RunReport) -> dict[str, runner.CheckResult]:
    return {r.check_id: r for r in report.results}


def test_rejects_bad_mission_id(conn: sqlite3.Connection, tmp_path: Path) -> None:
    learner = make_learner(tmp_path / "learner")
    for bad in ("../etc", "m1a\n", "M1A", ""):
        with pytest.raises(ValueError):
            runner.run_checks(conn, MISSIONS, bad, learner, now=NOW, sandbox=False)
    with pytest.raises(KeyError):
        runner.run_checks(conn, MISSIONS, "nope", learner, now=NOW, sandbox=False)


def test_starter_fails_company_check(conn: sqlite3.Connection, tmp_path: Path) -> None:
    report = runner.run_checks(conn, MISSIONS, "m1a", make_learner(tmp_path / "learner"), now=NOW, sandbox=False)
    r = by_id(report)
    assert r["runs"].passed and r["runs"].message == "passed"
    assert not r["company"].passed
    assert "got 'The first brief is about: ????'" in r["company"].message
    assert r["company"].message.startswith("The check expected the company from your brief")
    assert not r["committed"].passed
    assert conn.execute("SELECT COUNT(*) FROM check_run").fetchone()[0] == 3
    assert conn.execute("SELECT status FROM attempt WHERE id = ?", (report.attempt_id,)).fetchone()[0] == "open"
    assert conn.execute("SELECT title FROM mission WHERE id = 'm1a'").fetchone()[0] == "First light"


def test_fixed_and_committed_passes(conn: sqlite3.Connection, tmp_path: Path) -> None:
    learner = make_learner(tmp_path / "learner", fixed=True, commit=True)
    report = runner.run_checks(conn, MISSIONS, "m1a", learner, now=NOW, sandbox=False)
    assert all(r.passed for r in report.results), report.results
    status, ended = conn.execute("SELECT status, ended_at FROM attempt WHERE id = ?", (report.attempt_id,)).fetchone()
    assert status == "passed" and ended == NOW


def test_check_runs_are_append_only_records(conn: sqlite3.Connection, tmp_path: Path) -> None:
    learner = make_learner(tmp_path / "learner")
    first = runner.run_checks(conn, MISSIONS, "m1a", learner, now=NOW, sandbox=False)
    second = runner.run_checks(conn, MISSIONS, "m1a", learner, now="2026-10-16T00:00:05Z", sandbox=False)
    assert conn.execute("SELECT COUNT(*) FROM check_run").fetchone()[0] == 6
    assert first.attempt_id == second.attempt_id
    with pytest.raises(sqlite3.DatabaseError):
        conn.execute("UPDATE check_run SET passed = 1")


def test_code_hash_changes_with_content(tmp_path: Path) -> None:
    learner = make_learner(tmp_path / "learner")
    h1 = runner.code_hash(learner, ["first_light.py"])
    (learner / "README.md").write_text("changed")
    assert runner.code_hash(learner, ["first_light.py"]) == h1
    (learner / "first_light.py").write_text("print('x')\n")
    assert runner.code_hash(learner, ["first_light.py"]) != h1


def test_refuses_tmp_learner_repo_when_sandboxed(conn: sqlite3.Connection) -> None:
    learner = make_learner(Path(tempfile.mkdtemp()) / "learner")
    with pytest.raises(ValueError, match="temp folder"):
        runner.run_checks(conn, MISSIONS, "m1a", learner, now=NOW, sandbox=True)
    assert conn.execute("SELECT COUNT(*) FROM check_run").fetchone()[0] == 0


def test_missing_target_is_a_failed_check_not_a_crash(conn: sqlite3.Connection, tmp_path: Path) -> None:
    learner = make_learner(tmp_path / "learner")
    (learner / "first_light.py").unlink()
    report = runner.run_checks(conn, MISSIONS, "m1a", learner, now=NOW, sandbox=False)
    assert not any(r.passed for r in report.results)
    assert all("first_light.py wasn't found" in r.message for r in report.results)


def test_resume_notes_survive_a_check_run(conn: sqlite3.Connection, tmp_path: Path) -> None:
    conn.execute("INSERT INTO resume_state(id, worked, open_issue, next_step, saved_at) VALUES (1, 'w', 'o', 'n', ?)", (NOW,))
    conn.commit()
    report = runner.run_checks(conn, MISSIONS, "m1a", make_learner(tmp_path / "learner"), now=NOW, sandbox=False)
    row = conn.execute("SELECT mission_id, code_hash, worked, open_issue, next_step FROM resume_state").fetchone()
    assert tuple(row) == ("m1a", report.code_hash, "w", "o", "n")


@pytest.mark.skipif(sys.platform != "darwin", reason="sandbox-exec exists only on macOS")
def test_sandbox_allows_the_real_mission(conn: sqlite3.Connection, home_repo: Path) -> None:
    """Positive control: inside the sandbox, normal Python (including a subprocess) still works."""
    learner = make_learner(home_repo / "learner", fixed=True, commit=True)
    report = runner.run_checks(conn, MISSIONS, "m1a", learner, now=NOW, sandbox=True)
    assert all(r.passed for r in report.results), report.results


@pytest.mark.skipif(sys.platform != "darwin", reason="sandbox-exec exists only on macOS")
def test_sandbox_blocks_network_and_outside_writes(conn: sqlite3.Connection, home_repo: Path) -> None:
    probe = Path.home() / "academy_sandbox_probe.txt"
    probe.unlink(missing_ok=True)
    learner = home_repo / "learner"
    learner.mkdir()
    shutil.copy2(FIXTURE_MISSIONS / "mx" / "probe_template.py", learner / "probe.py")
    report = runner.run_checks(conn, FIXTURE_MISSIONS, "mx", learner, now=NOW, sandbox=True)
    r = by_id(report)
    assert not r["write_home"].passed, "a check wrote to the home folder"
    assert not r["network"].passed, "a check opened a network connection"
    assert r["write_run_dir"].passed, "writing inside the run folder should be allowed"
    assert not probe.exists()
