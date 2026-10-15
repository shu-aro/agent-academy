"""Tests for the Farza / HeyClicky brief v0 seed."""
from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from pathlib import Path

import pytest

from academy.db import apply_schema, connect
from academy.research.seed_farza import seed_farza
from academy.research.store import SnapshotStore
from academy.research.text import contains_quote

FIXTURES = Path(__file__).parent / "fixtures"
NOW = "2026-10-16T00:00:00Z"


@pytest.fixture
def conn() -> Iterator[sqlite3.Connection]:
    """A fresh in-memory database with the schema applied."""
    connection = connect(":memory:")
    apply_schema(connection)
    yield connection
    connection.close()


def seed(conn: sqlite3.Connection, tmp_path: Path) -> tuple[SnapshotStore, dict[str, int]]:
    """Seed the brief into a fresh store and return the store and the created ids."""
    store = SnapshotStore(tmp_path / "snapshots")
    return store, seed_farza(conn, store, FIXTURES, now=NOW)


def count(conn: sqlite3.Connection, table: str) -> int:
    """Return the number of rows in one table."""
    return conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]


def observation(conn: sqlite3.Connection, key: str) -> sqlite3.Row:
    """Return the observation row stored under one origin key."""
    return conn.execute(
        "SELECT * FROM observation WHERE origin_key = ?", (key,)
    ).fetchone()


def test_counts(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """The seed creates exactly the brief's rows and nothing else."""
    seed(conn, tmp_path)
    assert count(conn, "company") == 1
    assert count(conn, "founder") == 1
    assert count(conn, "watched_source") == 3
    assert count(conn, "source_snapshot") == 3
    assert count(conn, "observation") == 8
    assert count(conn, "profile_fact") == 2
    assert count(conn, "connection_proposal") == 1
    assert count(conn, "connection_evidence") == 2
    pipeline = conn.execute(
        "SELECT COUNT(*) FROM observation WHERE created_by = 'pipeline'"
    ).fetchone()[0]
    user = conn.execute("SELECT COUNT(*) FROM observation WHERE created_by = 'user'").fetchone()[0]
    assert pipeline == 7
    assert user == 1


def test_every_verified_quote_is_real(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """Each source_verified excerpt is a real substring of the snapshot text re-read from disk."""
    store, _ids = seed(conn, tmp_path)
    rows = conn.execute(
        "SELECT o.excerpt, s.text_path FROM observation o "
        "JOIN source_snapshot s ON o.snapshot_id = s.id "
        "WHERE o.provenance = 'source_verified'"
    ).fetchall()
    assert len(rows) == 7
    for row in rows:
        text = (store.root / row["text_path"]).read_text(encoding="utf-8")
        assert contains_quote(text, row["excerpt"]), row["excerpt"]


def test_dates_per_entry(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """Changelog observations carry the stated date and the parse_changelog locator."""
    seed(conn, tmp_path)
    latest = observation(conn, "obs_latest")
    assert latest["stated_date"] == "2026-10-02"
    assert latest["date_basis"] == "stated"
    assert latest["locator"] == "v1.0.53 (2026-10-02)"
    launch = observation(conn, "obs_launch")
    assert launch["stated_date"] == "2026-04-06"
    assert launch["date_basis"] == "stated"


def test_interest_is_user_provided(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """The interest observation is the user's, with no snapshot behind it."""
    seed(conn, tmp_path)
    interest = observation(conn, "obs_interest")
    assert interest["provenance"] == "user_provided"
    assert interest["snapshot_id"] is None
    assert interest["created_by"] == "user"
    assert interest["date_basis"] == "unknown"


def test_idempotent(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """A second call inserts nothing and returns the same ids."""
    store, first = seed(conn, tmp_path)
    before = {table: count(conn, table) for table in ("company", "founder", "observation")}
    second = seed_farza(conn, store, FIXTURES, now=NOW)
    assert second == first
    after = {table: count(conn, table) for table in ("company", "founder", "observation")}
    assert after == before
    assert count(conn, "source_snapshot") == 3
    assert count(conn, "watched_source") == 3
    assert count(conn, "profile_fact") == 2
    assert count(conn, "connection_proposal") == 1
    assert count(conn, "connection_evidence") == 2


def test_proposal_is_only_a_proposal(conn: sqlite3.Connection, tmp_path: Path) -> None:
    """The proposal stays proposed and no decision has been recorded on anyone's behalf."""
    seed(conn, tmp_path)
    proposal = conn.execute("SELECT status FROM connection_proposal").fetchone()
    assert proposal["status"] == "proposed"
    assert count(conn, "user_decision") == 0
