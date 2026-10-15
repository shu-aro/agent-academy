"""Tests for the content-addressed snapshot store and refresh runs."""
from __future__ import annotations

import os
import sqlite3
import stat
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest

from academy.db import apply_schema, connect
from academy.research.fetcher import FetchError, FetchResult
from academy.research.store import RefreshOutcome, SnapshotStore, ingest, refresh
from academy.research.text import extract_text, text_hash

FIXTURES = Path(__file__).parent / "fixtures"
NOW = "2026-10-16T00:00:00Z"
LATER = "2026-10-17T00:00:00Z"
YC_URL = "https://www.ycombinator.com/companies/heyclicky"
FARZA_URL = "https://farza.com/"


def load_fixture(name: str) -> str:
    """Return one fixture file's HTML as text."""
    return (FIXTURES / name).read_text(encoding="utf-8")


def make_result(
    body: bytes,
    *,
    url: str = YC_URL,
    final_url: str | None = None,
    fetched_at: str = NOW,
) -> FetchResult:
    """Build a FetchResult from a body and URL for tests."""
    return FetchResult(
        url=url,
        final_url=final_url or url,
        status=200,
        content_type="text/html",
        body=body,
        fetched_at=fetched_at,
        redirects=(),
    )


def make_fetch(*items: FetchResult | Exception) -> Callable[[str], FetchResult]:
    """Return a fake fetch that serves scripted results or raises scripted errors in order."""
    queue = list(items)

    def fetch(url: str) -> FetchResult:
        item = queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    return fetch


def is_read_only(path: Path) -> bool:
    """True when the file's permission bits allow no writing."""
    return stat.S_IMODE(path.stat().st_mode) == 0o444


def add_watched_source(
    conn: sqlite3.Connection, *, url: str = YC_URL, cadence_days: int = 7
) -> int:
    """Insert one watched source and return its id."""
    return conn.execute(
        "INSERT INTO watched_source(url, cadence_days) VALUES (?, ?)",
        (url, cadence_days),
    ).lastrowid


@pytest.fixture
def conn() -> Iterator[sqlite3.Connection]:
    """A fresh in-memory database with the schema applied."""
    connection = connect(":memory:")
    apply_schema(connection)
    yield connection
    connection.close()


def test_ingest_writes_files_and_row(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """The row's text hash matches the visible text and both files exist read-only."""
    html = load_fixture("farza_home.html")
    store = SnapshotStore(tmp_path)
    snapshot_id = ingest(conn, store, make_result(html.encode("utf-8"), url=FARZA_URL))
    row = conn.execute("SELECT * FROM source_snapshot WHERE id = ?", (snapshot_id,)).fetchone()
    expected_text = extract_text(html)
    assert row["text_hash"] == text_hash(expected_text)
    raw = store.root / row["raw_path"]
    text_file = store.root / row["text_path"]
    assert raw.exists()
    assert text_file.exists()
    assert is_read_only(raw)
    assert is_read_only(text_file)
    assert text_file.read_text(encoding="utf-8") == expected_text


def test_store_is_content_addressed(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """Two ingests of the same HTML give two rows but one unwritten raw file."""
    body = load_fixture("farza_home.html").encode("utf-8")
    store = SnapshotStore(tmp_path)
    first_id = ingest(conn, store, make_result(body, url=FARZA_URL))
    first = conn.execute("SELECT raw_path FROM source_snapshot WHERE id = ?", (first_id,)).fetchone()
    raw = store.root / first["raw_path"]
    mtime = raw.stat().st_mtime_ns
    second_id = ingest(conn, store, make_result(body, url=FARZA_URL))
    second = conn.execute(
        "SELECT raw_path FROM source_snapshot WHERE id = ?", (second_id,)
    ).fetchone()
    assert second_id != first_id
    assert second["raw_path"] == first["raw_path"]
    assert raw.stat().st_mtime_ns == mtime
    assert len(list((tmp_path / "raw").iterdir())) == 1


def test_store_refuses_corruption(tmp_path: Path) -> None:
    """A content path holding different bytes is reported as corruption, not overwritten."""
    store = SnapshotStore(tmp_path)
    data = b"the original bytes"
    path = store.save("raw", data, "html")
    os.chmod(path, 0o644)
    path.write_bytes(b"tampered bytes")
    with pytest.raises(RuntimeError, match="snapshot store corruption"):
        store.save("raw", data, "html")


def test_refresh_unchanged_on_markup_churn(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """Two raw HTMLs with the same visible text keep two snapshots but count as unchanged."""
    watched = add_watched_source(conn)
    store = SnapshotStore(tmp_path)
    a = load_fixture("yc_heyclicky_a.html").encode("utf-8")
    b = load_fixture("yc_heyclicky_b.html").encode("utf-8")
    fetch = make_fetch(make_result(a), make_result(b))
    first = refresh(conn, store, watched, fetch=fetch, now=NOW)
    second = refresh(conn, store, watched, fetch=fetch, now=LATER)
    assert first.status == "changed"
    assert second.status == "unchanged"
    rows = conn.execute("SELECT raw_path FROM source_snapshot").fetchall()
    assert len(rows) == 2
    assert rows[0]["raw_path"] != rows[1]["raw_path"]
    assert len(list((tmp_path / "raw").iterdir())) == 2


def test_refresh_changed(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """A page whose visible text changes reads as changed and keeps both snapshots."""
    watched = add_watched_source(conn, url=FARZA_URL)
    store = SnapshotStore(tmp_path)
    html = load_fixture("farza_home.html")
    altered = html + "<p>One extra sentence added in memory for the test.</p>"
    fetch = make_fetch(
        make_result(html.encode("utf-8"), url=FARZA_URL),
        make_result(altered.encode("utf-8"), url=FARZA_URL),
    )
    first = refresh(conn, store, watched, fetch=fetch, now=NOW)
    second = refresh(conn, store, watched, fetch=fetch, now=LATER)
    assert second.status == "changed"
    assert first.snapshot_id != second.snapshot_id
    count = conn.execute("SELECT COUNT(*) FROM source_snapshot").fetchone()[0]
    assert count == 2


def test_refresh_failure_keeps_evidence(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """A failed fetch marks the run failed but keeps the first snapshot and last success."""
    watched = add_watched_source(conn, url=FARZA_URL)
    store = SnapshotStore(tmp_path)
    body = load_fixture("farza_home.html").encode("utf-8")
    fetch = make_fetch(make_result(body, url=FARZA_URL), FetchError("timeout"))
    first = refresh(conn, store, watched, fetch=fetch, now=NOW)
    second = refresh(conn, store, watched, fetch=fetch, now=LATER)
    assert isinstance(first, RefreshOutcome)
    assert second.status == "failed"
    assert second.error == "timeout"
    assert second.snapshot_id is None
    count = conn.execute("SELECT COUNT(*) FROM source_snapshot").fetchone()[0]
    assert count == 1
    watcher = conn.execute(
        "SELECT last_success_at FROM watched_source WHERE id = ?", (watched,)
    ).fetchone()
    assert watcher["last_success_at"] == NOW


def test_next_due(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """A success sets next_due_at one cadence after the run's clock."""
    watched = add_watched_source(conn, cadence_days=7)
    store = SnapshotStore(tmp_path)
    body = load_fixture("farza_home.html").encode("utf-8")
    fetch = make_fetch(make_result(body))
    refresh(conn, store, watched, fetch=fetch, now=NOW)
    watcher = conn.execute(
        "SELECT last_success_at, next_due_at FROM watched_source WHERE id = ?", (watched,)
    ).fetchone()
    assert watcher["last_success_at"] == NOW
    assert watcher["next_due_at"].startswith("2026-10-23")


def test_ingest_leaves_the_transaction_to_the_caller(tmp_path) -> None:
    """ingest never commits, so a caller can roll back a whole operation."""
    from academy.db import apply_schema, connect
    from academy.research.fetcher import FetchResult
    from academy.research.store import SnapshotStore, ingest

    conn = connect(":memory:")
    apply_schema(conn)
    html = (FIXTURES / "farza_home.html").read_bytes()
    result = FetchResult(url="https://farza.com/", final_url="https://farza.com/", status=200,
                         content_type="text/html", body=html, fetched_at="2026-10-16T00:00:00Z", redirects=())
    ingest(conn, SnapshotStore(tmp_path / "store"), result)
    conn.rollback()
    assert conn.execute("SELECT COUNT(*) FROM source_snapshot").fetchone()[0] == 0
