"""Content-addressed snapshot store and refresh runs for watched sources.

Every fetch is kept exactly once as an unchangeable, read-only snapshot. Files are named
by the SHA-256 of their own bytes, so identical content is never written twice. A refresh
compares visible text hashes, never raw bytes, and a failed refresh leaves earlier evidence
and the watched source untouched.
"""
from __future__ import annotations

import hashlib
import os
import sqlite3
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

from academy.research.fetcher import FetchError, FetchResult
from academy.research.text import extract_text, text_hash


def _remove_quietly(path: str) -> None:
    """Delete a file if it is still there, ignoring a missing-file error."""
    try:
        os.unlink(path)
    except FileNotFoundError:
        pass


def _add_days(now: str, days: int) -> str:
    """Return ``now`` moved forward by ``days``, as an ISO-8601 string ending in ``Z``."""
    start = datetime.fromisoformat(now)
    return (start + timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


class SnapshotStore:
    """A root directory of content-addressed, read-only snapshot files."""

    def __init__(self, root: Path) -> None:
        """Remember the root directory that holds every snapshot file."""
        self.root = Path(root)

    def save(self, kind: str, data: bytes, suffix: str) -> Path:
        """Write ``data`` under ``root/kind`` named by its SHA-256, then make it read-only.

        Return the path. If a file with identical bytes is already there, return it
        unwritten. If a file is there but its bytes differ, raise RuntimeError.
        """
        digest = hashlib.sha256(data).hexdigest()
        directory = self.root / kind
        directory.mkdir(parents=True, exist_ok=True)
        path = directory / f"{digest}.{suffix}"
        if path.exists():
            if path.read_bytes() == data:
                return path
            raise RuntimeError("snapshot store corruption")
        fd, tmp_name = tempfile.mkstemp(dir=directory, prefix=f".{digest}.", suffix=".tmp")
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
            os.replace(tmp_name, path)
        except BaseException:
            _remove_quietly(tmp_name)
            raise
        os.chmod(path, 0o444)
        return path


def ingest(
    conn: sqlite3.Connection,
    store: SnapshotStore,
    result: FetchResult,
    *,
    publisher: str | None = None,
    author: str | None = None,
) -> int:
    """Store one fetched page as raw and text snapshots, then record a source_snapshot row.

    Return the new row's id. Paths stored in the row are relative to the store root.
    It never commits: the caller owns the transaction, so a larger operation (like seeding a
    brief) can succeed or fail as a whole.
    """
    html = result.body.decode("utf-8", errors="replace")
    text = extract_text(html)
    raw_path = store.save("raw", result.body, "html")
    text_path = store.save("text", text.encode("utf-8"), "txt")
    cursor = conn.execute(
        "INSERT INTO source_snapshot(url, final_url, fetched_at, http_status, content_type, "
        "publisher, author, text_hash, raw_path, text_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            result.url,
            result.final_url,
            result.fetched_at,
            result.status,
            result.content_type,
            publisher,
            author,
            text_hash(text),
            str(raw_path.relative_to(store.root)),
            str(text_path.relative_to(store.root)),
        ),
    )
    snapshot_id = cursor.lastrowid
    assert snapshot_id is not None
    return snapshot_id


@dataclass(frozen=True)
class RefreshOutcome:
    """What one refresh run did: its id, status, the snapshot it saved, and any error."""

    run_id: int
    status: str
    snapshot_id: int | None
    error: str | None


def refresh(
    conn: sqlite3.Connection,
    store: SnapshotStore,
    watched_source_id: int,
    *,
    fetch: Callable[[str], FetchResult],
    now: str,
) -> RefreshOutcome:
    """Fetch one watched source, snapshot it, and detect a visible-text change.

    A failed fetch marks the run failed and leaves the watched source untouched. A
    successful fetch records the snapshot either way and moves the next due date on.
    """
    watcher = conn.execute(
        "SELECT url, cadence_days FROM watched_source WHERE id = ?", (watched_source_id,)
    ).fetchone()
    if watcher is None:
        raise ValueError(f"no watched_source with id {watched_source_id}")
    url: str = watcher["url"]
    cadence_days: int = watcher["cadence_days"]
    run_id = conn.execute(
        "INSERT INTO refresh_run(watched_source_id, started_at, status) VALUES (?, ?, 'running')",
        (watched_source_id, now),
    ).lastrowid
    conn.commit()
    assert run_id is not None

    try:
        result = fetch(url)
    except FetchError as exc:
        conn.execute(
            "UPDATE refresh_run SET status = 'failed', error = ?, finished_at = ? WHERE id = ?",
            (exc.reason, now, run_id),
        )
        conn.commit()
        return RefreshOutcome(run_id=run_id, status="failed", snapshot_id=None, error=exc.reason)

    snapshot_id = ingest(conn, store, result)
    digest = conn.execute(
        "SELECT text_hash FROM source_snapshot WHERE id = ?", (snapshot_id,)
    ).fetchone()["text_hash"]
    earlier = conn.execute(
        "SELECT text_hash FROM source_snapshot WHERE url = ? AND id < ? ORDER BY id DESC LIMIT 1",
        (result.url, snapshot_id),
    ).fetchone()
    status = "changed" if earlier is None or earlier["text_hash"] != digest else "unchanged"
    conn.execute(
        "UPDATE refresh_run SET status = ?, snapshot_id = ?, finished_at = ? WHERE id = ?",
        (status, snapshot_id, now, run_id),
    )
    conn.execute(
        "UPDATE watched_source SET last_success_at = ?, next_due_at = ? WHERE id = ?",
        (now, _add_days(now, cadence_days), watched_source_id),
    )
    conn.commit()
    return RefreshOutcome(run_id=run_id, status=status, snapshot_id=snapshot_id, error=None)
