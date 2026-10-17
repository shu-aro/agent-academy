"""The real lesson workspace, using isolated learner homes and real macOS confinement."""
from __future__ import annotations

import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

from academy import lesson_engine, runner
from academy.db import connect

ROOT = Path(__file__).resolve().parents[2]
PREFIX = "/api/lessons/cs101-01"


def test_routes_token_content_and_state(workspace: SimpleNamespace) -> None:
    """The new endpoints inherit authentication and return precisely the bound shapes."""
    client = workspace.client
    assert client.get("/api/lessons", headers={"X-Academy-Token": ""}).status_code == 401
    listing = client.get("/api/lessons").json()
    assert listing == [{"id": "cs101-01", "course": "CS101", "title": "Which updates deserve a look?",
                        "build": "scout", "step_count": 11, "step": 0, "done": False},
                       {"id": "cs101-02", "course": "CS101", "title": "Rules that compete",
                        "build": "scout", "step_count": 9, "step": 0, "done": False},
                       {"id": "cs101-03", "course": "CS101", "title": "An update is a record",
                        "build": "scout", "step_count": 10, "step": 0, "done": False}]
    content = client.get(PREFIX).json()
    assert set(content) == {"id", "course", "title", "build", "learner_repo", "targets", "concepts", "steps"}
    assert client.get(PREFIX + "/state").json() == {"step": 0, "answers": {}, "last_check": None, "done": False}
    saved = client.put(PREFIX + "/state", json={"step": 4, "answers": {
        "gut_picks": [1, 3], "gut_rule": "A source matters", "s4-p1": "The headline"}}).json()
    assert saved["step"] == 4 and saved["answers"]["s4-p1"] == "The headline"
    assert client.get(PREFIX + "/state").json() == saved
    client.put(PREFIX + "/state", json={"answers": {"gut_rule": "Hiring matters"}})
    assert workspace.engine.state("cs101-01")["answers"]["gut_rule"] == "Hiring matters"
    with workspace.engine.db() as conn:
        assert conn.execute("SELECT count(*) FROM lesson_event WHERE kind='answer' AND key='gut_rule'").fetchone()[0] == 2
    assert client.get("/api/lessons/unknown").status_code == 404


def test_a_signal_can_be_cleared(workspace: SimpleNamespace) -> None:
    """Removing his own signal persists as null, and the checks then use Scout's fields only."""
    url = "/api/lessons/cs101-01/state"
    assert workspace.client.put(url, json={"answers": {"my_signal": {"name": "raised_money", "has": [2]}}}).status_code == 200
    cleared = workspace.client.put(url, json={"answers": {"my_signal": None}})
    assert cleared.status_code == 200 and cleared.json()["answers"]["my_signal"] is None
    assert workspace.client.get(url).json()["answers"]["my_signal"] is None


def test_any_set_of_picks_saves_on_the_way(workspace: SimpleNamespace) -> None:
    """Marking all six, or unmarking all of them, saves; the one-of-each rule is the page's gate on Next."""
    url = "/api/lessons/cs101-01/state"
    for picks in ([1, 2, 3, 4, 5, 6], [], [6]):
        response = workspace.client.put(url, json={"answers": {"gut_picks": picks}})
        assert response.status_code == 200 and response.json()["answers"]["gut_picks"] == picks


@pytest.mark.parametrize("body", [
    {"step": -1}, {"step": 11}, {"step": True}, {"step": "1"}, {"answers": {"made_up": "x"}},
    {"answers": {"gut_picks": [1, 1]}}, {"answers": {"gut_picks": [7]}},
    {"answers": {"gut_picks": [True]}}, {"answers": {"gut_picks": "1"}},
    {"answers": {"my_signal": {"name": "print", "has": [1]}}},
    {"answers": {"my_signal": {"name": "if", "has": [1]}}},
    {"answers": {"my_signal": {"name": "headline", "has": [1]}}},
    {"answers": {"my_signal": {"name": "two words", "has": [1]}}},
    {"answers": {"my_signal": {"name": "raised_money", "has": [0]}}},
    {"answers": {"my_signal": {"name": "raised_money"}}},
    {"answers": {"gut_rule": "é" * 4096}}, {"step": 3, "answers": {"bad": 1}},
])
def test_bad_state_is_atomic_422(workspace: SimpleNamespace, body: dict) -> None:
    """Invalid values append no events, even when another field in the request was valid."""
    response = workspace.client.put(PREFIX + "/state", json=body)
    assert response.status_code == 422 and set(response.json()) == {"error"}
    assert workspace.engine.state("cs101-01")["step"] == 0
    with workspace.engine.db() as conn:
        assert conn.execute("SELECT count(*) FROM lesson_event").fetchone()[0] == 0


def test_setup_and_atomic_file_edit(workspace: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    """Setup preserves work; atomic writes preserve old readers and reject stale edits."""
    client = workspace.client
    first = client.post(PREFIX + "/setup").json()
    assert first == {"repo": str(workspace.repo), "created": ["scout.py"], "existing": []}
    assert workspace.repo.stat().st_mode & 0o777 == 0o755
    old = client.get(PREFIX + "/files/scout.py").json()
    real_replace = os.replace
    observed = []

    def replace(source: str, dest: Path) -> None:
        assert Path(source).parent == dest.parent
        assert dest.read_text() == old["text"]
        observed.append(True)
        real_replace(source, dest)

    monkeypatch.setattr(lesson_engine.os, "replace", replace)
    response = client.put(PREFIX + "/files/scout.py", json={"text": "print('saved')\n", "base_mtime": old["mtime"]})
    assert response.status_code == 200 and observed
    assert set(response.json()) == {"mtime"}
    assert client.post(PREFIX + "/setup").json()["existing"] == ["scout.py"]
    assert (workspace.repo / "scout.py").read_text() == "print('saved')\n"
    assert client.put(PREFIX + "/files/scout.py", json={"text": "lost", "base_mtime": old["mtime"]}).status_code == 409
    assert client.get(PREFIX + "/files/manifest.json").status_code == 404
    assert client.put(PREFIX + "/files/scout.py", json={"text": "a" * (100 * 1024 + 1)}).status_code == 422
    assert not list(workspace.repo.glob(".academy-*"))
    assert "saved" not in json.dumps(workspace.engine.latest("cs101-01", "file"))


@pytest.mark.parametrize("destination", ["temp", "repository", "outside", "alias"])
def test_setup_refuses_unsafe_repositories(workspace: SimpleNamespace, tmp_path: Path, destination: str) -> None:
    """Unsafe manifest paths cannot turn setup into an arbitrary file writer."""
    if destination == "temp":
        path = tmp_path / "learner"
    elif destination == "repository":
        path = ROOT / "do-not-create"
    elif destination == "outside":
        path = workspace.home.parent / "do-not-create"
    else:
        path = workspace.home / "alias"
        path.symlink_to(tmp_path, target_is_directory=True)
    workspace.engine.lesson("cs101-01").manifest["learner_repo"] = str(path)
    assert workspace.client.post(PREFIX + "/setup").status_code == 422


def test_target_symlink_refused(workspace: SimpleNamespace) -> None:
    """The editor and command runner never follow a learner target symlink."""
    client = workspace.client
    client.post(PREFIX + "/setup")
    outside = workspace.home / "keep.txt"
    outside.write_text("keep")
    target = workspace.repo / "scout.py"
    target.unlink()
    target.symlink_to(outside)
    assert client.get(PREFIX + "/files/scout.py").status_code == 422
    assert client.put(PREFIX + "/files/scout.py", json={"text": "lost"}).status_code == 422
    assert client.post(PREFIX + "/run", json={"command": "python3 scout.py"}).status_code == 422
    assert outside.read_text() == "keep"


def test_run_output_limits_and_timeout(workspace: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    """A real sandbox returns output, caps both pipes, and stops a runaway program."""
    client = workspace.client
    client.post(PREFIX + "/setup")
    assert client.post(PREFIX + "/run", json={"command": "python3 scout.py; ls"}).status_code == 422
    first = client.post(PREFIX + "/run", json={"command": "python3 scout.py"}).json()
    assert first["exit_code"] == 0 and "Launches self-serve" in first["stdout"] and not first["timed_out"]
    assert set(first) == {"command", "exit_code", "stdout", "stderr", "duration_ms", "timed_out"}
    (workspace.repo / "scout.py").write_text("import sys\nprint('x'*100000)\nprint('y'*100000,file=sys.stderr)\n")
    result = client.post(PREFIX + "/run", json={"command": "python3 scout.py"}).json()
    assert len(result["stdout"].encode()) == 65536 and len(result["stderr"].encode()) == 65536
    monkeypatch.setattr(lesson_engine, "RUN_TIMEOUT", 0.2)
    (workspace.repo / "scout.py").write_text("while True: pass\n")
    result = client.post(PREFIX + "/run", json={"command": "python3 scout.py"}).json()
    assert result["timed_out"] and result["exit_code"] != 0 and result["duration_ms"] < 2000
    assert workspace.engine.latest("cs101-01", "run") == result


def test_run_denies_network_and_outside_writes(workspace: SimpleNamespace) -> None:
    """Verify confinement with actual denied syscalls, not just a profile string."""
    client = workspace.client
    client.post(PREFIX + "/setup")
    outside = workspace.home / "outside.txt"
    (workspace.repo / "scout.py").write_text(
        "import socket\nfrom pathlib import Path\n"
        f"try: Path({str(outside)!r}).write_text('bad')\n"
        "except PermissionError: print('write blocked')\n"
        "try: socket.socket().connect(('127.0.0.1', 9))\nexcept PermissionError: print('network blocked')\n"
        "Path('allowed.txt').write_text('okay')\n"
    )
    result = client.post(PREFIX + "/run", json={"command": "python3 scout.py"}).json()
    assert result["exit_code"] == 0, result
    assert result["stdout"] == "write blocked\nnetwork blocked\n"
    assert not outside.exists() and (workspace.repo / "allowed.txt").read_text() == "okay"


def test_a_check_never_passes_a_file_that_does_not_run(workspace: SimpleNamespace) -> None:
    """Codex's audit: broken code above the marker used to pass. The saved file must run before any rule check counts."""
    client = workspace.client
    client.post(PREFIX + "/setup")
    target = workspace.repo / "scout.py"
    target.write_text("this is not python\n" + target.read_text() + 'if has_source:\n    print("Worth a look")\nelse:\n    print("Skip for now")\n')
    client.put(PREFIX + "/state", json={"answers": {"gut_picks": [2]}})
    result = client.post(PREFIX + "/check", json={}).json()
    decides = next(r for r in result["results"] if r["id"] == "decides")
    assert decides["passed"] is False and "doesn't run as you saved it" in decides["message"]


def test_real_lesson_checks_use_answers_and_comparison_is_not_a_gate(workspace: SimpleNamespace) -> None:
    """The six-case rule uses his custom signal; disagreement never blocks completion."""
    client = workspace.client
    client.post(PREFIX + "/setup")
    target = workspace.repo / "scout.py"
    # As the lesson says: his own signal gets a line above the marker, so the file runs as he saved it.
    text = target.read_text().replace("is_repost = False\n", "is_repost = False\nraised_money = False\n")
    target.write_text(text + '\nif raised_money:\n    print("Worth a look")\nelse:\n    print("Skip for now")\n')
    assert client.put(PREFIX + "/state", json={"step": 10, "answers": {
        "gut_picks": [1], "my_signal": {"name": "raised_money", "has": [2]}}}).status_code == 200
    response = client.post(PREFIX + "/check", json={})
    assert response.status_code == 200, response.text
    result = response.json()
    decides, gut = result["results"]
    assert decides == {"id": "decides", "role": "graded", "passed": True, "message": "passed"}
    assert gut["id"] == "gut_agreement" and gut["role"] == "compare" and not gut["passed"]
    assert "4 of 6" in gut["message"]
    assert client.get(PREFIX + "/state").json()["done"]
    with workspace.engine.db() as conn:
        assert conn.execute("SELECT status FROM attempt WHERE id=?", (result["attempt_id"],)).fetchone()[0] == "passed"
    target.write_text("print('broken')")
    failed = client.post(PREFIX + "/check", json={"ids": ["decides"]}).json()
    assert len(failed["results"]) == 1 and not failed["results"][0]["passed"]
    client.put(PREFIX + "/state", json={"step": 2})
    state = client.get(PREFIX + "/state").json()
    assert state["done"] and state["last_check"] == failed
    for ids in (["nope"], [], ["decides", "decides"]):
        assert client.post(PREFIX + "/check", json={"ids": ids}).status_code == 422


def test_runner_filters_answers_and_isolates_checks(workspace: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    """Each trusted check gets only its declared answers and fresh unpoisoned files."""
    workspace.client.post(PREFIX + "/setup")
    seen = []

    def fake_check(spec: str, run_dir: Path, sandbox: bool) -> tuple[bool, str]:
        saved = json.loads((run_dir / "state.json").read_text())
        seen.append(saved)
        assert (run_dir / "fixtures/updates.json").is_file()
        assert "POISON" not in (run_dir / "checks/test_lesson.py").read_text()
        (run_dir / "checks/test_lesson.py").write_text("POISON")
        (run_dir / "state.json").unlink()
        (run_dir / "state.json").symlink_to(workspace.home / "must-not-write")
        return True, ""

    monkeypatch.setattr(runner, "_run_pytest", fake_check)
    with workspace.engine.db() as conn:
        runner.run_checks(conn, workspace.course, "cs101-01", workspace.repo, now="now",
                          state={"my_signal": {"name": "x", "has": [2]}, "gut_picks": [1], "gut_rule": "private"})
    assert set(seen[0]) == {"my_signal"} and set(seen[1]) == {"my_signal", "gut_picks"}
    assert not (workspace.home / "must-not-write").exists()


def test_upgrade_keeps_old_ledger(tmp_path: Path) -> None:
    """Applying version two to an existing database preserves the old version record."""
    from academy.db import apply_schema

    conn = connect(tmp_path / "upgrade.sqlite")
    conn.execute("CREATE TABLE schema_version(version INTEGER PRIMARY KEY, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)")
    conn.execute("INSERT INTO schema_version(version) VALUES(1)")
    conn.commit()
    apply_schema(conn)
    assert [r[0] for r in conn.execute("SELECT version FROM schema_version ORDER BY version")] == [1, 2]
    conn.close()


def test_policy_answers_are_validated(workspace: SimpleNamespace) -> None:
    """A policy may be saved a box at a time, but only with the lesson's verdicts and a sane age limit."""
    url = "/api/lessons/cs101-02/state"
    ok = workspace.client.put(url, json={"answers": {"policy": {"TT": "Skip for now", "max_days": 7}}})
    assert ok.status_code == 200 and ok.json()["answers"]["policy"]["max_days"] == 7
    assert workspace.client.put(url, json={"answers": {"policy": {"max_days": None}}}).status_code == 200
    for bad in ({"TT": "Maybe"}, {"XX": "Skip for now"}, {"max_days": 400}, {"max_days": 2.5}, {"max_days": True}, "Skip"):
        assert workspace.client.put(url, json={"answers": {"policy": bad}}).status_code == 422, bad


def test_lesson_two_checks_read_lesson_one_gut(workspace: SimpleNamespace) -> None:
    """Lesson 2's meter compares with the gut picks he made in lesson 1."""
    workspace.client.put("/api/lessons/cs101-01/state", json={"answers": {"gut_picks": [2, 3]}})
    state = workspace.engine.check_state("cs101-02")
    assert state["cs101-01:gut_picks"] == [2, 3]
    assert "cs101-01:gut_picks" not in workspace.client.get("/api/lessons/cs101-02/state").json()["answers"]


def test_decide_answers_must_be_an_option(workspace: SimpleNamespace) -> None:
    """A decision saves only as one of the lesson's options (or null to clear)."""
    url = "/api/lessons/cs101-03/state"
    assert workspace.client.put(url, json={"answers": {"no_date": "Mark it Needs a source"}}).status_code == 200
    assert workspace.client.put(url, json={"answers": {"no_date": None}}).status_code == 200
    for bad in ("Maybe later", 3, ["Mark it Needs a source"]):
        assert workspace.client.put(url, json={"answers": {"no_date": bad}}).status_code == 422, bad


def test_feedback_is_recorded_and_reported(workspace: SimpleNamespace) -> None:
    """One-tap reactions and end-of-lesson answers land in the quality report as hotspots and notes."""
    c = workspace.client
    url = "/api/lessons/cs101-01/feedback"
    assert c.post(url, json={"step": 1, "kind": "reaction", "value": "confusing", "note": "what do I tap?"}).status_code == 200
    assert c.post(url, json={"step": 10, "kind": "useful", "value": "somewhat"}).status_code == 200
    for bad in ({"step": 1, "kind": "reaction", "value": "meh"}, {"step": 99, "kind": "reaction", "value": "clear"},
                {"step": 1, "kind": "vibes", "value": "clear"}, {"step": 1, "kind": "useful", "value": "clear"}):
        assert c.post(url, json=bad).status_code == 422, bad
    c.put("/api/lessons/cs101-01/state", json={"step": 1})
    report = c.get("/api/quality").json()
    lesson = report["lessons"][0]
    assert lesson["pilot"] == {"useful": "somewhat"}
    assert any("confusing" in h["why"] and h["severity"] == "high" for h in lesson["hotspots"])
    assert "what do I tap?" in report["markdown"] and "cs101-02" in report["unstarted"]
