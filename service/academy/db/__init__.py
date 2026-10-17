"""Database schema and connection helpers for the Academy ledger and research store."""

from __future__ import annotations

import sqlite3
from pathlib import Path

SCHEMA_VERSION = 2

TABLES: tuple[str, ...] = (
    "concept",
    "concept_prereq",
    "mission",
    "mission_concept",
    "attempt",
    "check_run",
    "assistance_event",
    "evidence",
    "capability_state",
    "review_item",
    "resume_state",
    "term",
    "company",
    "founder",
    "profile_fact",
    "watched_source",
    "source_snapshot",
    "observation",
    "connection_proposal",
    "connection_evidence",
    "user_decision",
    "refresh_run",
    "schema_version",
    "lesson_event", "lesson_feedback",
)

APPEND_ONLY: tuple[str, ...] = (
    "check_run",
    "assistance_event",
    "evidence",
    "source_snapshot",
    "user_decision",
    "lesson_event", "lesson_feedback",
)

_SCHEMA_PATH = Path(__file__).with_name("schema.sql")


def connect(path: str | Path = ":memory:") -> sqlite3.Connection:
    """Open a database with foreign keys on, named rows, and WAL for file databases."""
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.row_factory = sqlite3.Row
    if str(path) != ":memory:":
        conn.execute("PRAGMA journal_mode = WAL")
    return conn


def apply_schema(conn: sqlite3.Connection) -> None:
    """Create every table and trigger, then record the schema version once."""
    sql = _SCHEMA_PATH.read_text(encoding="utf-8")
    conn.executescript(sql)
    row = conn.execute("SELECT COUNT(*) FROM schema_version WHERE version = ?", (SCHEMA_VERSION,)).fetchone()
    if row[0] == 0:
        conn.execute("INSERT INTO schema_version(version) VALUES (?)", (SCHEMA_VERSION,))
    conn.commit()
