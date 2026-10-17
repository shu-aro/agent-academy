"""Tests that the SQLite schema enforces the rules its contract states."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator

import pytest

from academy.db import APPEND_ONLY, SCHEMA_VERSION, TABLES, apply_schema, connect

NOW = "2026-01-01T00:00:00"

UPDATES: dict[str, str] = {
    "check_run": "UPDATE check_run SET check_id = 'other' WHERE id = ?",
    "assistance_event": "UPDATE assistance_event SET detail = 'other' WHERE id = ?",
    "evidence": "UPDATE evidence SET summary = 'other' WHERE id = ?",
    "source_snapshot": "UPDATE source_snapshot SET http_status = 201 WHERE id = ?",
    "user_decision": "UPDATE user_decision SET note = 'other' WHERE id = ?",
    "lesson_event": "UPDATE lesson_event SET value_json = 'null' WHERE id = ?",
    "lesson_feedback": "UPDATE lesson_feedback SET value = 'bug' WHERE id = ?",
}


@pytest.fixture
def conn() -> Iterator[sqlite3.Connection]:
    """A fresh in-memory database with the schema applied."""
    connection = connect(":memory:")
    apply_schema(connection)
    yield connection
    connection.close()


def insert(conn: sqlite3.Connection, sql: str, params: tuple[object, ...]) -> int:
    """Run one INSERT and return the new row id."""
    return conn.execute(sql, params).lastrowid


def seed_parents(conn: sqlite3.Connection) -> dict[str, int | str]:
    """Insert one valid concept, mission, attempt, watched source and snapshot; return their ids."""
    conn.execute(
        "INSERT INTO concept(id, name, course_code) VALUES (?, ?, ?)",
        ("c1", "Loops", "CS101"),
    )
    conn.execute(
        "INSERT INTO mission(id, course_code, number, title, manifest_version, manifest_json) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        ("m1", "CS101", "1", "Build a loop", 1, "{}"),
    )
    attempt_id = insert(
        conn,
        "INSERT INTO attempt(mission_id, manifest_version, started_at, status) VALUES (?, ?, ?, ?)",
        ("m1", 1, NOW, "open"),
    )
    watched_id = insert(
        conn,
        "INSERT INTO watched_source(url) VALUES (?)",
        ("https://watch.example",),
    )
    snapshot_id = insert(
        conn,
        "INSERT INTO source_snapshot(url, final_url, fetched_at, http_status, text_hash, raw_path, "
        "text_path) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ("https://a.example", "https://a.example", NOW, 200, "h", "raw", "text"),
    )
    return {
        "concept": "c1",
        "mission": "m1",
        "attempt": attempt_id,
        "watched": watched_id,
        "snapshot": snapshot_id,
    }


def test_tables_exist(conn: sqlite3.Connection) -> None:
    """The database holds exactly the contract's tables and no extras."""
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    names = {row["name"] for row in rows}
    assert names == set(TABLES)
    assert len(TABLES) == 25


def test_apply_twice_is_harmless(conn: sqlite3.Connection) -> None:
    """Applying the schema twice raises nothing and records one version row."""
    apply_schema(conn)
    rows = conn.execute("SELECT version FROM schema_version").fetchall()
    assert len(rows) == 1
    assert rows[0]["version"] == SCHEMA_VERSION


def test_foreign_keys_enforced(conn: sqlite3.Connection) -> None:
    """An observation pointing at a missing snapshot is rejected."""
    seed_parents(conn)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO observation(snapshot_id, subject_type, subject_id, statement, excerpt, "
            "date_basis, provenance, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (999, "company", 1, "A claim", "quoted text", "stated", "source_verified", "pipeline", NOW),
        )


@pytest.mark.parametrize(
    ("sql", "params"),
    [
        (
            (
                "INSERT INTO observation(snapshot_id, subject_type, subject_id, statement, date_basis, "
                "provenance, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
            ),
            (1, "company", 1, "A claim", "stated", "rumour", "pipeline", NOW),
        ),
        (
            (
                "INSERT INTO observation(subject_type, subject_id, statement, date_basis, provenance, "
                "created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
            ),
            ("company", 1, "A claim", "guess", "user_provided", "user", NOW),
        ),
        (
            "INSERT INTO evidence(concept_id, kind, track, summary, at) VALUES (?, ?, ?, ?, ?)",
            ("c1", "explanation", "cheat", "why", NOW),
        ),
        (
            "INSERT INTO evidence(concept_id, kind, track, summary, at) VALUES (?, ?, ?, ?, ?)",
            ("c1", "vibes", "solo", "why", NOW),
        ),
        (
            "INSERT INTO capability_state(concept_id, state, updated_at) VALUES (?, ?, ?)",
            ("c1", "master", NOW),
        ),
        (
            "INSERT INTO assistance_event(kind, source, at) VALUES (?, ?, ?)",
            ("answer", "service", NOW),
        ),
        (
            (
                "INSERT INTO connection_proposal(statement, interpretation, proposed_by, status, "
                "created_at) VALUES (?, ?, ?, ?, ?)"
            ),
            ("stmt", "interp", "model", "maybe", NOW),
        ),
        (
            "INSERT INTO refresh_run(watched_source_id, started_at, status) VALUES (?, ?, ?)",
            (1, NOW, "done"),
        ),
        (
            "INSERT INTO concept(id, name, course_code) VALUES (?, ?, ?)",
            ("cx", "Loops", "CS999"),
        ),
        (
            "INSERT INTO review_item(concept_id, due_at, interval_days) VALUES (?, ?, ?)",
            ("c1", NOW, 2),
        ),
    ],
)
def test_enum_checks(conn: sqlite3.Connection, sql: str, params: tuple[object, ...]) -> None:
    """Each bad enum or range value is rejected while every other column stays valid."""
    seed_parents(conn)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(sql, params)


def test_observation_rules(conn: sqlite3.Connection) -> None:
    """Provenance gates require the right evidence and a snapshot or user source."""
    parents = seed_parents(conn)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO observation(snapshot_id, subject_type, subject_id, statement, excerpt, "
            "date_basis, provenance, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (parents["snapshot"], "company", 1, "A claim", None, "stated", "source_verified", "pipeline", NOW),
        )
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO observation(subject_type, subject_id, statement, date_basis, provenance, "
            "created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("company", 1, "A guess", "unknown", "unverified_model_claim", "model", NOW),
        )
    conn.execute(
        "INSERT INTO observation(subject_type, subject_id, statement, date_basis, provenance, "
        "created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ("company", 1, "What I saw", "unknown", "user_provided", "user", NOW),
    )


def seed_append_only_row(conn: sqlite3.Connection, table: str, parents: dict[str, int | str]) -> int:
    """Insert one valid row into an append-only table and return its id."""
    if table == "lesson_feedback":
        return insert(conn, "INSERT INTO lesson_feedback(lesson_id,step,kind,value,created_at) VALUES(?,?,?,?,?)",
                      ("cs101-01", 0, "reaction", "clear", NOW))
    if table == "lesson_event":
        return insert(conn, "INSERT INTO lesson_event(lesson_id,kind,key,value_json,created_at) VALUES(?,?,?,?,?)",
                      ("cs101-01", "answer", "gut_rule", '"source matters"', NOW))
    if table == "check_run":
        return insert(
            conn,
            "INSERT INTO check_run(attempt_id, check_id, passed, total, code_hash, ran_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (parents["attempt"], "check-1", 1, 1, "hash", NOW),
        )
    if table == "assistance_event":
        return insert(
            conn,
            "INSERT INTO assistance_event(kind, source, at) VALUES (?, ?, ?)",
            ("hint", "service", NOW),
        )
    if table == "evidence":
        return insert(
            conn,
            "INSERT INTO evidence(concept_id, kind, track, summary, at) VALUES (?, ?, ?, ?, ?)",
            (parents["concept"], "explanation", "solo", "why", NOW),
        )
    if table == "source_snapshot":
        return insert(
            conn,
            "INSERT INTO source_snapshot(url, final_url, fetched_at, http_status, text_hash, raw_path, "
            "text_path) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ("https://b.example", "https://b.example", NOW, 200, "h", "raw", "text"),
        )
    if table == "user_decision":
        return insert(
            conn,
            "INSERT INTO user_decision(subject_type, decision, decided_at) VALUES (?, ?, ?)",
            ("proposal", "accept", NOW),
        )
    raise AssertionError(f"no seed defined for {table}")


def test_append_only(conn: sqlite3.Connection) -> None:
    """Every append-only table rejects both UPDATE and DELETE."""
    parents = seed_parents(conn)
    ids = {table: seed_append_only_row(conn, table, parents) for table in APPEND_ONLY}
    for table, row_id in ids.items():
        with pytest.raises(sqlite3.DatabaseError) as update_error:
            conn.execute(UPDATES[table], (row_id,))
        assert "append-only" in str(update_error.value)
        with pytest.raises(sqlite3.DatabaseError) as delete_error:
            conn.execute(f"DELETE FROM {table} WHERE id = ?", (row_id,))
        assert "append-only" in str(delete_error.value)


def test_check_run_totals(conn: sqlite3.Connection) -> None:
    """A check run cannot report more passed checks than the total."""
    parents = seed_parents(conn)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO check_run(attempt_id, check_id, passed, total, code_hash, ran_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (parents["attempt"], "check-1", 3, 2, "hash", NOW),
        )


def test_resume_state_singleton(conn: sqlite3.Connection) -> None:
    """Only the single resume_state row with id 1 is allowed."""
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO resume_state(id, saved_at) VALUES (?, ?)",
            (2, NOW),
        )
