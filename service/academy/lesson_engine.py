"""Lesson state and the narrow filesystem/process operations the workspace exposes."""
from __future__ import annotations

import builtins
import json
import keyword
import os
import shlex
import shutil
import stat
import sys
import tempfile
import threading
import unicodedata
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from academy.db import apply_schema, connect
from academy.lessons import Lesson, index_lessons, relative_name
from academy.processes import run_bounded
from academy.runner import _sandbox_profile, _temp_roots, run_checks

FILE_LIMIT = 100 * 1024
ANSWER_LIMIT = 8 * 1024
RUN_TIMEOUT = 10


class LessonError(Exception):
    """An expected workspace problem with a learner-facing HTTP status."""

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def now() -> str:
    """Return an unambiguous timestamp for an append-only event."""
    return datetime.now(UTC).isoformat()


def reject_symlinks(path: Path) -> None:
    """Reject every symlink in a learner-controlled path."""
    for part in (path, *path.parents):
        if part.is_symlink():
            raise LessonError(422, "symlinks are not allowed in the project path")


class LessonEngine:
    """Coordinate lesson content, append-only progress, and per-project operations."""

    def __init__(self, *, db_path: Path, course_dir: Path, repository: Path):
        self.db_path = db_path
        self.course_dir = course_dir
        self.repository = repository.resolve()
        self.lessons = index_lessons(course_dir)
        # Courses revisit projects, so writes and runs share a lock by project path.
        self.locks: dict[str, threading.RLock] = {}
        self.lesson_locks: dict[str, threading.RLock] = {}
        for lid, lesson in self.lessons.items():
            key = str(Path(lesson.manifest["learner_repo"]).expanduser().resolve())
            self.lesson_locks[lid] = self.locks.setdefault(key, threading.RLock())
        with self.db() as conn:
            apply_schema(conn)

    @contextmanager
    def db(self) -> Iterator[Any]:
        """Close each connection promptly, including exceptional requests."""
        conn = connect(self.db_path)
        try:
            yield conn
        finally:
            conn.close()

    def lesson(self, lid: str) -> Lesson:
        """Return an indexed lesson without resolving user input as a path."""
        if lid not in self.lessons:
            raise LessonError(404, "unknown lesson")
        return self.lessons[lid]

    def lock(self, lid: str) -> threading.RLock:
        """Serialize writes, snapshots, and execution within one learner project."""
        self.lesson(lid)
        return self.lesson_locks[lid]

    def append(self, lid: str, kind: str, value: Any, key: str | None = None) -> None:
        """Append one event; never persist editor text as a file event."""
        with self.db() as conn, conn:
            self._insert(conn, lid, kind, value, key)

    @staticmethod
    def _insert(conn: Any, lid: str, kind: str, value: Any, key: str | None = None) -> None:
        conn.execute(
            "INSERT INTO lesson_event(lesson_id,kind,key,value_json,created_at) VALUES(?,?,?,?,?)",
            (lid, kind, key, json.dumps(value, ensure_ascii=False, allow_nan=False), now()),
        )

    def latest(self, lid: str, kind: str) -> Any:
        """Read the last run or tutor event for context."""
        with self.db() as conn:
            row = conn.execute(
                "SELECT value_json FROM lesson_event WHERE lesson_id=? AND kind=? ORDER BY id DESC LIMIT 1",
                (lid, kind),
            ).fetchone()
        return json.loads(row[0]) if row else None

    def state(self, lid: str) -> dict:
        """Fold events, preserving earlier graded passes even after later failed runs."""
        lesson = self.lesson(lid)
        state = {"step": 0, "answers": {}, "last_check": None, "done": False}
        reached_last = len(lesson.steps) == 1
        passed: set[str] = set()
        with self.db() as conn:
            for event in conn.execute("SELECT * FROM lesson_event WHERE lesson_id=? ORDER BY id", (lid,)):
                value = json.loads(event["value_json"])
                if event["kind"] == "step":
                    state["step"] = value
                    reached_last |= value == len(lesson.steps) - 1
                elif event["kind"] == "answer":
                    state["answers"][event["key"]] = value
                elif event["kind"] == "check":
                    state["last_check"] = value
                    passed.update(r["id"] for r in value["results"] if r["passed"] and r["role"] == "graded")
        graded = {c["id"] for c in lesson.manifest.get("checks", []) if c.get("role", "graded") == "graded"}
        state["done"] = reached_last and graded <= passed
        return state

    def check_state(self, lid: str) -> dict:
        """This lesson's answers, plus any "<lesson>:<key>" answers its checks read from earlier lessons."""
        state = dict(self.state(lid)["answers"])
        for check in self.lesson(lid).manifest.get("checks", []):
            for key in check.get("state", []):
                if ":" in key and key not in state:
                    other, answer = key.split(":", 1)
                    value = self.state(other)["answers"].get(answer)
                    if value is not None:
                        state[key] = value
        return state

    def validate_step(self, lid: str, step: int) -> None:
        """Reject coercion and out-of-range navigation."""
        if type(step) is not int or not 0 <= step < len(self.lesson(lid).steps):
            raise LessonError(422, "step must be a valid step index")

    @staticmethod
    def _picks(value: Any, items: list[dict]) -> None:
        choices = {item["n"] for item in items}
        if (not isinstance(value, list) or any(type(n) is not int or n not in choices for n in value)
                or len(set(value)) != len(value)):
            raise LessonError(422, "choose distinct update numbers from the fixture")

    def validate_answer(self, block: dict, value: Any) -> None:
        """Validate JSON size and the semantics of an authored answer control."""
        try:
            encoded = json.dumps(value, ensure_ascii=False, allow_nan=False).encode("utf-8")
        except (ValueError, TypeError, UnicodeError) as exc:
            raise LessonError(422, "answer must be valid JSON") from exc
        if len(encoded) > ANSWER_LIMIT:
            raise LessonError(422, "answer exceeds 8 KB")
        if block["kind"] == "choose":
            self._picks(value, block["items"])
            # Any set of distinct updates saves, so marking all six (or none) on the way to a choice never errors.
            # min_each is the page's gate on moving on, not a rule for every click.
        elif block["kind"] == "decide":
            if value is not None and value not in block["options"]:
                raise LessonError(422, "pick one of the lesson's options")
        elif block["kind"] == "policy":
            cells = {"TT", "TF", "FT", "FF"}
            if not isinstance(value, dict) or not set(value) <= cells | {"max_days"}:
                raise LessonError(422, "a policy maps TT, TF, FT and FF to verdicts")
            if any(value[c] not in block["verdicts"] for c in cells & set(value)):
                raise LessonError(422, "each policy cell needs one of the lesson's verdicts")
            if "max_days" in value:
                days = value["max_days"]
                if not block.get("fresh") or (days is not None and (type(days) is not int or not 0 <= days <= 365)):
                    raise LessonError(422, "max_days must be a whole number of days from 0 to 365, or null")
        elif block["kind"] == "signal":
            if value is None:
                return  # clearing the signal: the checks then run with Scout's own fields only
            if not isinstance(value, dict) or set(value) != {"name", "has"}:
                raise LessonError(422, "signal needs name and has")
            name = value["name"]
            fields = {key for item in block["items"] for key in item}
            normalized = unicodedata.normalize("NFKC", name) if isinstance(name, str) else ""
            if (not isinstance(name, str) or not name.isidentifier() or keyword.iskeyword(name)
                    or keyword.iskeyword(normalized) or normalized in vars(builtins) or normalized in fields):
                raise LessonError(422, "signal name must be a new Python identifier")
            self._picks(value["has"], block["items"])

    def update_state(self, lid: str, *, step: int | None, answers: dict | None) -> dict:
        """Validate the entire request before appending any part of it."""
        lesson = self.lesson(lid)
        if step is not None:
            self.validate_step(lid, step)
        declarations = lesson.answer_blocks()
        for key, value in (answers or {}).items():
            if key not in declarations:
                raise LessonError(422, f"undeclared answer: {key}")
            self.validate_answer(declarations[key], value)
        with self.lock(lid):
            with self.db() as conn, conn:
                if step is not None:
                    self._insert(conn, lid, "step", step)
                for key, value in (answers or {}).items():
                    self._insert(conn, lid, "answer", value, key)
            return self.state(lid)

    def repo(self, lid: str) -> Path:
        """Keep learner operations inside HOME and outside temporary or service trees."""
        path = Path(self.lesson(lid).manifest["learner_repo"]).expanduser()
        if not path.is_absolute():
            raise LessonError(422, "project path must be absolute or start with ~")
        reject_symlinks(path)
        repo, home = path.resolve(), Path.home().resolve()
        if (repo == home or not repo.is_relative_to(home) or repo.is_relative_to(self.repository)
                or any(repo.is_relative_to(root) for root in _temp_roots())):
            raise LessonError(422, "project must be inside home, outside temp folders and the academy repository")
        return repo

    def target(self, lid: str, name: str) -> Path:
        """Only exact manifest targets may be edited or read."""
        if name not in self.lesson(lid).manifest["targets"]:
            raise LessonError(404, "unknown target")
        path = self.repo(lid) / relative_name(name)
        reject_symlinks(path)
        if path.exists() and not path.is_file():
            raise LessonError(422, "target is not a regular file")
        return path

    def setup(self, lid: str) -> dict:
        """Copy the starter once, with exclusive creation protecting existing work."""
        with self.lock(lid):
            repo = self.repo(lid)
            starter = self.lesson(lid).folder / "starter"
            sources = sorted(starter.rglob("*")) if starter.exists() else []
            if starter.is_symlink() or any(p.is_symlink() for p in sources):
                raise LessonError(422, "starter symlinks are not allowed")
            new_directory = not repo.exists()
            repo.mkdir(mode=0o755, parents=True, exist_ok=True)
            if new_directory:
                repo.chmod(0o755)
            created, existing = [], []
            for source in sources:
                name = source.relative_to(starter).as_posix()
                dest = repo / name
                reject_symlinks(dest)
                if source.is_dir():
                    dest.mkdir(mode=0o755, parents=True, exist_ok=True)
                    continue
                if not source.is_file():
                    raise LessonError(422, "starter contains a non-regular file")
                dest.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
                try:
                    fd = os.open(dest, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644)
                except FileExistsError:
                    if not dest.is_file():
                        raise LessonError(422, "a starter file conflicts with an existing directory")
                    existing.append(name)
                else:
                    with os.fdopen(fd, "wb") as handle:
                        handle.write(source.read_bytes())
                    created.append(name)
            result = {"repo": str(repo), "created": created, "existing": existing}
            self.append(lid, "setup", result)
            return result

    def read_file(self, lid: str, name: str) -> dict:
        """Read one regular target and its mtime from the same descriptor."""
        with self.lock(lid):
            return self._read_path(self.target(lid, name), name)

    def _read_path(self, path: Path, name: str) -> dict:
        """Read one regular text file and its mtime from the same descriptor."""
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        except FileNotFoundError as exc:
            raise LessonError(404, "file is missing; set up the project first") from exc
        with os.fdopen(fd, "rb") as handle:
            info = os.fstat(handle.fileno())
            if not stat.S_ISREG(info.st_mode):
                raise LessonError(422, "target is not a regular file")
            data = handle.read(FILE_LIMIT + 1)
            if len(data) > FILE_LIMIT:
                raise LessonError(422, "file exceeds 100 KB")
            try:
                text = data.decode("utf-8")
            except UnicodeError as exc:
                raise LessonError(422, "file must be UTF-8 text") from exc
        return {"name": name, "text": text, "mtime": info.st_mtime}

    def write_file(self, lid: str, name: str, text: str, base_mtime: float | None) -> dict:
        """Replace a target atomically, checking an optional external-edit guard."""
        with self.lock(lid):
            path = self.target(lid, name)
            if not path.parent.is_dir():
                raise LessonError(409, "set up the project first")
            return self._write_path(lid, path, name, text, base_mtime)

    def _write_path(self, lid: str, path: Path, name: str, text: str, base_mtime: float | None) -> dict:
        """Replace one file atomically, checking an optional external-edit guard."""
        try:
            data = text.encode("utf-8")
        except UnicodeError as exc:
            raise LessonError(422, "file must be UTF-8 text") from exc
        if len(data) > FILE_LIMIT:
            raise LessonError(422, "file exceeds 100 KB")
        info = path.stat() if path.exists() else None
        if base_mtime is not None and (info is None or base_mtime != info.st_mtime):
            raise LessonError(409, "file changed on disk; reload before saving")
        fd, temp = tempfile.mkstemp(prefix=".academy-", dir=path.parent)
        try:
            with os.fdopen(fd, "wb") as handle:
                os.fchmod(handle.fileno(), stat.S_IMODE(info.st_mode) if info else 0o644)
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
            # Check again after writing the temporary file, before committing it.
            if base_mtime is not None and (not path.exists() or path.stat().st_mtime != base_mtime):
                raise LessonError(409, "file changed on disk; reload before saving")
            reject_symlinks(path)
            os.replace(temp, path)
        finally:
            Path(temp).unlink(missing_ok=True)
        result = {"mtime": path.stat().st_mtime}
        self.append(lid, "file", {"name": name, "bytes": len(data), **result}, name)
        return result

    # ---------- the playground: his whole project folder ----------
    SKIP = frozenset({".git", "__pycache__", ".venv", "venv", "node_modules", ".mypy_cache", ".pytest_cache",
                      ".ruff_cache", ".DS_Store"})

    def workspace_path(self, lid: str, rel: str) -> Path:
        """A path inside his project folder: no traversal, no symlinks, nothing inside .git or caches."""
        try:
            relative = relative_name(rel)
        except (ValueError, TypeError) as exc:
            raise LessonError(422, str(exc)) from exc
        if any(part in self.SKIP for part in relative.parts):
            raise LessonError(422, "that folder isn't part of the playground")
        repo = self.repo(lid)
        path = repo / relative
        reject_symlinks(path)
        if not path.resolve().is_relative_to(repo):
            raise LessonError(422, "path escapes the project folder")
        return path

    def tree(self, lid: str) -> dict:
        """His project folder as a list of files and folders, caches and .git left out."""
        repo = self.repo(lid)
        if not repo.is_dir():
            return {"repo": str(repo), "exists": False, "entries": []}
        entries: list[dict] = []
        for folder, dirs, files in os.walk(repo, followlinks=False):
            dirs[:] = sorted(d for d in dirs if d not in self.SKIP and not Path(folder, d).is_symlink())
            base = Path(folder).relative_to(repo)
            if len(base.parts) > 6:
                dirs[:] = []
                continue
            for d in dirs:
                entries.append({"path": (base / d).as_posix(), "kind": "dir"})
            for f in sorted(files):
                full = Path(folder, f)
                if f in self.SKIP or full.is_symlink() or not full.is_file():
                    continue
                entries.append({"path": (base / f).as_posix(), "kind": "file", "size": full.stat().st_size})
            if len(entries) > 400:
                break
        return {"repo": str(repo), "exists": True, "entries": entries[:400]}

    def read_any(self, lid: str, rel: str) -> dict:
        with self.lock(lid):
            return self._read_path(self.workspace_path(lid, rel), rel)

    def write_any(self, lid: str, rel: str, text: str, base_mtime: float | None) -> dict:
        """Save any text file in his project; a new file's folders are made inside the project."""
        with self.lock(lid):
            path = self.workspace_path(lid, rel)
            if not self.repo(lid).is_dir():
                raise LessonError(409, "set up the project first")
            if path.exists() and not path.is_file():
                raise LessonError(422, "that's a folder, not a file")
            path.parent.mkdir(parents=True, exist_ok=True)
            reject_symlinks(path.parent)
            return self._write_path(lid, path, rel, text, base_mtime)

    def run(self, lid: str, command: str) -> dict:
        """Run only an authored Python command in a write-limited, offline sandbox."""
        if command not in self.lesson(lid).commands():
            raise LessonError(422, "command is not declared by this lesson")
        python = shutil.which("python3")
        if sys.platform != "darwin" or not Path("/usr/bin/sandbox-exec").is_file():
            raise LessonError(503, "sandboxed runs require macOS sandbox-exec")
        if python is None:
            raise LessonError(503, "python3 was not found on PATH")
        with self.lock(lid), tempfile.TemporaryDirectory(prefix="academy-python-") as temp:
            repo = self.repo(lid)
            name = shlex.split(command)[1]
            self.read_file(lid, name)
            run_dir = Path(temp).resolve()
            env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": str(Path.home()),
                   "LANG": os.environ.get("LANG", "en_US.UTF-8"), "TMPDIR": str(run_dir),
                   "PYTHONDONTWRITEBYTECODE": "1"}
            argv = ["/usr/bin/sandbox-exec", "-p", _sandbox_profile(run_dir, repo), python, name]
            result = {"command": command, **run_bounded(argv, cwd=repo, env=env, timeout=RUN_TIMEOUT)}
            self.append(lid, "run", result)
            return result

    def check(self, lid: str, ids: list[str] | None) -> dict:
        """Run checks on copied files and append their graded or comparison results."""
        with self.lock(lid):
            repo = self.repo(lid)
            for name in self.lesson(lid).manifest["targets"]:
                self.target(lid, name)
            try:
                with self.db() as conn:
                    report = run_checks(conn, self.course_dir, lid, repo, now=now(),
                                        state=self.check_state(lid), ids=ids)
            except ValueError as exc:
                raise LessonError(422, str(exc)) from exc
            result = {"attempt_id": report.attempt_id, "results": [
                {"id": r.check_id, "role": r.role, "passed": r.passed, "message": r.message}
                for r in report.results
            ]}
            self.append(lid, "check", result)
            return result
