"""Tests for the trusted local Academy API."""
from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from academy.api import create_app, serve
from academy.db import apply_schema, connect
from academy.research.seed_farza import seed_farza
from academy.research.store import SnapshotStore

FIXTURES = Path(__file__).parent / "fixtures"
MISSIONS = Path(__file__).resolve().parents[2] / "missions"
TOKEN = "test-token"
NOW = "2026-10-16T00:00:00Z"


def auth() -> dict[str, str]:
    """Return the header that carries the session token."""
    return {"X-Academy-Token": TOKEN}


@pytest.fixture
def ids(tmp_path: Path) -> dict[str, int]:
    """Seed the Farza brief into a temp database and snapshot store, returning the ids."""
    conn = connect(tmp_path / "academy.sqlite")
    apply_schema(conn)
    seeded = seed_farza(conn, SnapshotStore(tmp_path), FIXTURES, now=NOW)
    conn.close()
    return seeded


@pytest.fixture
def client(tmp_path: Path, ids: dict[str, int]) -> Iterator[TestClient]:
    """A TestClient for the API backed by the seeded temp database."""
    app = create_app(
        db_path=tmp_path / "academy.sqlite", data_dir=tmp_path, missions_dir=MISSIONS, token=TOKEN
    )
    with TestClient(app) as test_client:
        yield test_client


def test_health_is_open(client: TestClient) -> None:
    """GET /api/health answers without a token."""
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"ok": True}


def test_everything_else_needs_token(client: TestClient) -> None:
    """A protected route refuses a missing or wrong token, and accepts the right one."""
    missing = client.get("/api/brief/HeyClicky")
    assert missing.status_code == 401
    assert missing.json() == {"error": "unauthorized"}
    wrong = client.get("/api/brief/HeyClicky", headers={"X-Academy-Token": "not-it"})
    assert wrong.status_code == 401
    assert wrong.json() == {"error": "unauthorized"}
    good = client.get("/api/brief/HeyClicky", headers=auth())
    assert good.status_code == 200


def test_brief_shape(client: TestClient) -> None:
    """The brief returns the seeded rows, and an unknown company is a 404."""
    body = client.get("/api/brief/HeyClicky", headers=auth()).json()
    assert body["company"]["name"] == "HeyClicky"
    assert len(body["founders"]) == 1
    assert len(body["observations"]) == 8
    assert len(body["proposals"]) == 1
    assert len(body["proposals"][0]["evidence"]) == 2
    assert len(body["interests"]) == 2
    assert len(body["sources"]) == 3
    latest = next(o for o in body["observations"] if o["locator"] == "v1.0.53 (2026-10-02)")
    assert latest["stated_date"] == "2026-10-02"
    assert client.get("/api/brief/Nope", headers=auth()).status_code == 404


def test_chain_highlights_exact_words(client: TestClient, ids: dict[str, int]) -> None:
    """The founder's chain quotes the exact words and verifies; the interest has no snapshot."""
    founder = client.get(
        f"/api/observations/{ids['obs_founder']}/chain", headers=auth()
    ).json()
    assert founder["context"]["match"] == "im currently the founder of heyclicky"
    assert founder["verified"] is True
    assert founder["snapshot"]["url"] == "https://farza.com/"
    assert len(founder["context"]["before"]) <= 160
    assert len(founder["context"]["after"]) <= 160
    interest = client.get(
        f"/api/observations/{ids['obs_interest']}/chain", headers=auth()
    ).json()
    assert interest["snapshot"] is None
    assert interest["context"] is None


def test_decision_is_recorded_append_only(
    client: TestClient, tmp_path: Path, ids: dict[str, int]
) -> None:
    """Decisions append rows and change status, but never rewrite the proposal's own text."""
    proposal_id = ids["proposal"]
    url = f"/api/proposals/{proposal_id}/decision"
    accepted = client.post(url, headers=auth(), json={"decision": "accept", "note": "yes"})
    assert accepted.status_code == 200
    assert accepted.json()["status"] == "accepted"
    original_statement = accepted.json()["statement"]

    empty_edit = client.post(url, headers=auth(), json={"decision": "edit", "statement": "  "})
    assert empty_edit.status_code == 422

    edited = client.post(
        url, headers=auth(), json={"decision": "edit", "statement": "a shorter, warmer opener"}
    )
    assert edited.status_code == 200
    assert edited.json()["status"] == "edited"
    assert edited.json()["statement"] == original_statement

    rejected = client.post(url, headers=auth(), json={"decision": "reject"})
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"

    conn = connect(tmp_path / "academy.sqlite")
    rows = conn.execute(
        "SELECT decision, note FROM user_decision WHERE subject_type = 'proposal' "
        "AND subject_id = ? ORDER BY id",
        (proposal_id,),
    ).fetchall()
    proposal = conn.execute(
        "SELECT statement FROM connection_proposal WHERE id = ?", (proposal_id,)
    ).fetchone()
    conn.close()
    assert [row["decision"] for row in rows] == ["accept", "edit", "reject"]
    assert len(rows) == 3
    assert json.loads(rows[1]["note"]) == {"statement": "a shorter, warmer opener"}
    assert proposal["statement"] == original_statement


def test_mission_endpoint(client: TestClient) -> None:
    """m1a serves its manifest and markdown, a path id is 400, and an unknown id is 404."""
    response = client.get("/api/missions/m1a", headers=auth())
    assert response.status_code == 200
    body = response.json()
    assert body["manifest"]["targets"] == ["first_light.py"]
    assert body["markdown"].startswith("# Mission 1a")
    assert client.get("/api/missions/..%2Fx", headers=auth()).status_code == 400
    assert client.get("/api/missions/nope", headers=auth()).status_code == 404


def test_resume_roundtrip(client: TestClient) -> None:
    """The resume starts null, saves and reads back, and a second save replaces it."""
    assert client.get("/api/resume", headers=auth()).json() is None
    saved = {
        "mission_id": "m1a",
        "worked": "ran the file",
        "open_issue": "a traceback on line 4",
        "next_step": "read the last line of the error",
    }
    put = client.put("/api/resume", headers=auth(), json=saved)
    assert put.status_code == 200
    assert put.json()["mission_id"] == "m1a"
    assert put.json()["saved_at"]
    read_back = client.get("/api/resume", headers=auth()).json()
    assert read_back["worked"] == "ran the file"
    assert read_back["open_issue"] == "a traceback on line 4"
    assert read_back["next_step"] == "read the last line of the error"
    again = client.put("/api/resume", headers=auth(), json={**saved, "next_step": "commit it"})
    assert again.json()["next_step"] == "commit it"
    assert client.get("/api/resume", headers=auth()).json()["next_step"] == "commit it"


def test_serve_refuses_public_host(tmp_path: Path) -> None:
    """serve() refuses to bind beyond the loopback interface, before writing anything."""
    with pytest.raises(ValueError):
        serve(host="0.0.0.0", port=8765, data_dir=tmp_path)
    assert not (tmp_path / "session-token").exists()
