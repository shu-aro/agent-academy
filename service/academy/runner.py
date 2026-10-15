"""The trusted check runner.

A mission's checks run on a copy of the learner's target files, inside a fresh run folder, in a macOS sandbox
that allows reading, forbids the network, and forbids writing anywhere except the run folder. Command text
comes only from the mission manifest. Results are appended to the ledger.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

MISSION_ID = re.compile(r"[a-z0-9]+")
TEST_SPEC = re.compile(r"checks/[A-Za-z0-9_]+\.py::[A-Za-z0-9_]+")
CHECK_TIMEOUT = 20


@dataclass(frozen=True)
class CheckResult:
    """The outcome of one check, with a message written for the learner."""

    check_id: str
    passed: bool
    message: str


@dataclass(frozen=True)
class RunReport:
    """Everything one run of a mission's checks produced."""

    mission_id: str
    attempt_id: int
    code_hash: str
    results: tuple[CheckResult, ...]

    @property
    def passed_count(self) -> int:
        """How many checks passed."""
        return sum(1 for r in self.results if r.passed)

    @property
    def total(self) -> int:
        """How many checks ran."""
        return len(self.results)


def load_manifest(missions_dir: Path, mission_id: str) -> dict:
    """Read missions/<id>/manifest.json. A malformed id raises ValueError; an unknown one, KeyError."""
    if not MISSION_ID.fullmatch(mission_id):
        raise ValueError(f"invalid mission id: {mission_id!r}")
    path = missions_dir / mission_id / "manifest.json"
    if not path.is_file():
        raise KeyError(mission_id)
    return json.loads(path.read_text(encoding="utf-8"))


def code_hash(repo: Path, targets: list[str]) -> str:
    """SHA-256 over each target's relative path and bytes, in sorted order. A missing file counts as empty."""
    digest = hashlib.sha256()
    for rel in sorted(targets):
        digest.update(rel.encode("utf-8") + b"\0")
        path = repo / rel
        digest.update(path.read_bytes() if path.is_file() else b"<missing>")
    return digest.hexdigest()


def _temp_roots() -> list[Path]:
    """Folders that sandboxes treat as writable by default, so a learner repo must never live in them."""
    roots = {Path("/tmp").resolve(), Path(tempfile.gettempdir()).resolve()}
    if os.environ.get("TMPDIR"):
        roots.add(Path(os.environ["TMPDIR"]).resolve())
    return sorted(roots)


def _inside(path: Path, root: Path) -> bool:
    """True when path is root or somewhere under it."""
    return path == root or root in path.parents


def _sandbox_profile(run_dir: Path) -> str:
    """A sandbox-exec profile: read anything, write only the run folder, no network."""
    return (
        "(version 1)\n"
        "(deny default)\n"
        "(allow file-read*)\n"
        f'(allow file-write* (subpath "{run_dir}") (literal "/dev/null") (literal "/dev/tty"))\n'
        "(allow process-fork)\n"
        "(allow process-exec*)\n"
        "(allow signal (target same-sandbox))\n"
        "(allow sysctl-read)\n"
        "(allow mach-lookup)\n"
        "(allow ipc-posix-shm)\n"
        "(deny network*)\n"
    )


def _assertion_line(output: str) -> str | None:
    """The learner-readable reason a check failed: the check's own assertion message if it has one,
    otherwise the first error line pytest printed (not its diff markers)."""
    lines = [ln[1:].strip() for ln in output.splitlines() if ln.startswith("E ")]
    lines = [ln for ln in lines if ln]
    for ln in lines:
        if ln.startswith("AssertionError:"):
            return ln.removeprefix("AssertionError:").strip()
    return lines[0] if lines else None


def _run_pytest(spec: str, run_dir: Path, sandbox: bool) -> tuple[bool, str]:
    """Run one pytest node in the run folder, sandboxed on macOS. Returns (passed, combined output)."""
    if not TEST_SPEC.fullmatch(spec):
        return False, f"rejected test spec {spec!r}"
    argv = [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider", "--rootdir", str(run_dir), spec]
    if sandbox and sys.platform == "darwin":
        argv = ["/usr/bin/sandbox-exec", "-p", _sandbox_profile(run_dir), *argv]
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": str(Path.home()),
        "LANG": os.environ.get("LANG", "en_US.UTF-8"),
        "PYTHONDONTWRITEBYTECODE": "1",
        "TMPDIR": str(run_dir),
    }
    try:
        proc = subprocess.run(argv, check=False, cwd=run_dir, env=env, capture_output=True, text=True, timeout=CHECK_TIMEOUT)
    except subprocess.TimeoutExpired:
        return False, f"E   The check took longer than {CHECK_TIMEOUT} seconds and was stopped."
    return proc.returncode == 0, proc.stdout + proc.stderr


def _git_head_contains(repo: Path, path: str, needle: str) -> bool:
    """True if the file at HEAD in the learner repo contains needle. Read-only; hooks and monitors off."""
    argv = ["git", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-C", str(repo), "show", f"HEAD:{path}"]
    env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": str(Path.home()), "GIT_CONFIG_NOSYSTEM": "1"}
    try:
        proc = subprocess.run(argv, check=False, env=env, capture_output=True, text=True, timeout=CHECK_TIMEOUT)
    except (subprocess.SubprocessError, OSError):
        return False
    return proc.returncode == 0 and needle in proc.stdout


def _register_mission(conn: sqlite3.Connection, manifest: dict, mission_id: str) -> int:
    """Make sure the mission row exists and matches the manifest. Returns the manifest version."""
    version = int(manifest.get("version", 1))
    conn.execute(
        "INSERT INTO mission(id, course_code, number, title, manifest_version, manifest_json) VALUES (?, ?, ?, ?, ?, ?) "
        "ON CONFLICT(id) DO UPDATE SET course_code = excluded.course_code, number = excluded.number, "
        "title = excluded.title, manifest_version = excluded.manifest_version, manifest_json = excluded.manifest_json",
        (mission_id, manifest.get("course", "CS101"), str(manifest.get("number", mission_id)),
         manifest.get("title", mission_id), version, json.dumps(manifest, sort_keys=True)),
    )
    return version


def _record(conn: sqlite3.Connection, manifest: dict, mission_id: str, digest: str, now: str,
            results: tuple[CheckResult, ...]) -> int:
    """Append this run to the ledger in one transaction and return the attempt id."""
    with conn:
        version = _register_mission(conn, manifest, mission_id)
        row = conn.execute(
            "SELECT id FROM attempt WHERE mission_id = ? AND manifest_version = ? AND status = 'open' ORDER BY id DESC LIMIT 1",
            (mission_id, version),
        ).fetchone()
        attempt_id = row[0] if row else conn.execute(
            "INSERT INTO attempt(mission_id, manifest_version, code_hash, started_at, status) VALUES (?, ?, ?, ?, 'open')",
            (mission_id, version, digest, now),
        ).lastrowid
        for r in results:
            conn.execute(
                "INSERT INTO check_run(attempt_id, check_id, passed, total, code_hash, ran_at) VALUES (?, ?, ?, 1, ?, ?)",
                (attempt_id, r.check_id, 1 if r.passed else 0, digest, now),
            )
        if results and all(r.passed for r in results):
            conn.execute("UPDATE attempt SET status = 'passed', ended_at = ? WHERE id = ?", (now, attempt_id))
        conn.execute(
            "INSERT INTO resume_state(id, mission_id, code_hash, saved_at) VALUES (1, ?, ?, ?) "
            "ON CONFLICT(id) DO UPDATE SET mission_id = excluded.mission_id, code_hash = excluded.code_hash, "
            "saved_at = excluded.saved_at",
            (mission_id, digest, now),
        )
    assert attempt_id is not None
    return int(attempt_id)


def run_checks(conn: sqlite3.Connection, missions_dir: Path, mission_id: str, learner_repo: Path, *,
               now: str, sandbox: bool = True) -> RunReport:
    """Run every check in the mission's manifest against the learner's files and record the results."""
    manifest = load_manifest(missions_dir, mission_id)
    repo = learner_repo.expanduser().resolve()
    if sandbox and any(_inside(repo, root) for root in _temp_roots()):
        raise ValueError(f"learner repo {repo} is inside a temp folder; sandboxed runs refuse it")
    targets: list[str] = list(manifest.get("targets", []))
    missing = [t for t in targets if not (repo / t).is_file()]
    results: list[CheckResult] = []
    with tempfile.TemporaryDirectory(prefix="academy-run-") as tmp:
        run_dir = Path(tmp).resolve()
        for rel in targets:
            if rel not in missing:
                (run_dir / rel).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(repo / rel, run_dir / rel)
        checks_src = missions_dir / mission_id / "checks"
        if checks_src.is_dir():
            shutil.copytree(checks_src, run_dir / "checks")
        for check in manifest.get("checks", []):
            cid, kind, on_fail = check["id"], check["kind"], check.get("on_fail", "")
            if missing:
                results.append(CheckResult(cid, False, f"Your file {missing[0]} wasn't found in your project."))
                continue
            if kind == "pytest":
                ok, output = _run_pytest(check["test"], run_dir, sandbox)
                detail = _assertion_line(output)
                results.append(CheckResult(cid, ok, "passed" if ok else (f"{on_fail}\n{detail}" if detail else on_fail)))
            elif kind == "git_head_contains":
                ok = _git_head_contains(repo, check["path"], check["contains"])
                results.append(CheckResult(cid, ok, "passed" if ok else on_fail))
            else:
                results.append(CheckResult(cid, False, f"unknown check kind {kind!r}"))
    digest = code_hash(repo, targets)
    attempt_id = _record(conn, manifest, mission_id, digest, now, tuple(results))
    return RunReport(mission_id, attempt_id, digest, tuple(results))
