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
BASE_URL = "http://127.0.0.1:8765"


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
    with TestClient(app, base_url=BASE_URL) as test_client:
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


def test_foreign_host_is_refused(client: TestClient) -> None:
    """A request naming another host is refused even with the token, which stops DNS rebinding."""
    for path in ("/api/health", "/api/brief/HeyClicky"):
        response = client.get(path, headers={**auth(), "Host": "evil.example:8765"})
        assert response.status_code == 403
        assert response.json() == {"error": "unexpected host"}
    assert client.get("/api/health", headers={"Host": "localhost:8765"}).status_code == 200


def test_empty_token_is_refused(tmp_path: Path) -> None:
    """An app built with an empty token would accept tokenless requests, so it can't be built."""
    with pytest.raises(ValueError):
        create_app(db_path=tmp_path / "a.sqlite", data_dir=tmp_path, missions_dir=MISSIONS, token="")


def test_brief_holds_only_its_company(client: TestClient, tmp_path: Path, ids: dict[str, int]) -> None:
    """Another company's proposal never appears in this company's brief, and the reverse."""
    conn = connect(tmp_path / "academy.sqlite")
    company_id = conn.execute("INSERT INTO company(name) VALUES ('OtherCo')").lastrowid
    observation_id = conn.execute(
        "INSERT INTO observation(snapshot_id, subject_type, subject_id, statement, date_basis, "
        "provenance, created_by, created_at) VALUES (NULL, 'company', ?, 'other', 'unknown', "
        "'user_provided', 'user', ?)",
        (company_id, NOW),
    ).lastrowid
    proposal_id = conn.execute(
        "INSERT INTO connection_proposal(statement, interpretation, proposed_by, created_at) "
        "VALUES ('other proposal', 'x', 'user', ?)",
        (NOW,),
    ).lastrowid
    conn.execute("INSERT INTO connection_evidence VALUES (?, ?, 'supports')", (proposal_id, observation_id))
    conn.commit()
    conn.close()
    ours = client.get("/api/brief/HeyClicky", headers=auth()).json()
    theirs = client.get("/api/brief/OtherCo", headers=auth()).json()
    assert [p["id"] for p in ours["proposals"]] == [ids["proposal"]]
    assert [p["id"] for p in theirs["proposals"]] == [proposal_id]
    assert [o["id"] for o in theirs["observations"]] == [observation_id]


def test_chain_reports_broken_snapshots(client: TestClient, tmp_path: Path, ids: dict[str, int]) -> None:
    """A changed or missing saved copy un-verifies the quote and says why, instead of crashing."""
    url = f"/api/observations/{ids['obs_founder']}/chain"
    assert client.get(url, headers=auth()).json()["problem"] is None
    conn = connect(tmp_path / "academy.sqlite")
    row = conn.execute(
        "SELECT s.text_path, o.excerpt FROM observation o JOIN source_snapshot s ON s.id = o.snapshot_id "
        "WHERE o.id = ?",
        (ids["obs_founder"],),
    ).fetchone()
    conn.close()
    text_file = tmp_path / row["text_path"]
    text_file.chmod(0o644)
    text_file.write_text(text_file.read_text(encoding="utf-8").replace(row["excerpt"], "someone else"), encoding="utf-8")
    changed = client.get(url, headers=auth()).json()
    assert changed["verified"] is False
    assert changed["context"] is None
    assert changed["problem"] == "These words weren't found in the saved copy of this page."
    text_file.unlink()
    missing = client.get(url, headers=auth())
    assert missing.status_code == 200
    assert missing.json()["verified"] is False
    assert missing.json()["snapshot"]["url"] == "https://farza.com/"
    assert "missing" in missing.json()["problem"]


def test_resume_refuses_path_ids(client: TestClient, tmp_path: Path) -> None:
    """A mission id that is really a path is refused before any file outside missions/ is read."""
    outside = "../service/tests/fixtures/runner/missions/mx"
    assert (MISSIONS / outside / "manifest.json").is_file()
    response = client.put("/api/resume", headers=auth(), json={"mission_id": outside})
    assert response.status_code == 400
    conn = connect(tmp_path / "academy.sqlite")
    assert conn.execute("SELECT COUNT(*) FROM mission").fetchone()[0] == 0
    conn.close()


def test_resume_code_hash_follows_its_mission(client: TestClient, tmp_path: Path) -> None:
    """The saved code hash survives a save on the same mission and is cleared when the mission changes."""
    client.put("/api/resume", headers=auth(), json={"mission_id": "m1a"})
    conn = connect(tmp_path / "academy.sqlite")
    conn.execute("UPDATE resume_state SET code_hash = 'abc' WHERE id = 1")
    conn.commit()
    conn.close()
    same = client.put("/api/resume", headers=auth(), json={"mission_id": "m1a", "worked": "more"})
    assert same.json()["code_hash"] == "abc"
    moved = client.put("/api/resume", headers=auth(), json={"mission_id": "m0"})
    assert moved.json()["code_hash"] is None


def test_errors_share_one_shape(client: TestClient) -> None:
    """Framework errors use the same {"error": ...} body as the API's own, and the docs pages are off."""
    missing_field = client.post("/api/proposals/1/decision", headers=auth(), json={})
    assert missing_field.status_code == 422
    assert missing_field.json() == {"error": "decision: Field required"}
    for path in ("/docs", "/openapi.json", "/nope"):
        response = client.get(path, headers=auth())
        assert response.status_code == 404
        assert response.json() == {"error": "not found"}


def test_serve_writes_a_private_token(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """serve() writes a fresh 0600 token that the app it starts accepts, and binds only loopback."""
    started: dict[str, object] = {}
    monkeypatch.setattr(
        "academy.api.uvicorn.run", lambda app, host, port: started.update(app=app, host=host, port=port)
    )
    serve(host="127.0.0.1", port=8765, data_dir=tmp_path)
    token_file = tmp_path / "session-token"
    assert token_file.stat().st_mode & 0o777 == 0o600
    assert (started["host"], started["port"]) == ("127.0.0.1", 8765)
    with TestClient(started["app"], base_url=BASE_URL) as served:
        assert served.get("/api/resume", headers={"X-Academy-Token": token_file.read_text()}).status_code == 200
        assert served.get("/api/resume").status_code == 401


def test_serve_keeps_a_private_token_across_restarts(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """A restart reuses the private token, so an open window keeps working; a token anyone else can read is replaced."""
    monkeypatch.setattr("academy.api.uvicorn.run", lambda app, host, port: None)
    serve(host="127.0.0.1", port=8765, data_dir=tmp_path)
    token_file = tmp_path / "session-token"
    first = token_file.read_text()
    serve(host="127.0.0.1", port=8765, data_dir=tmp_path)
    assert token_file.read_text() == first
    token_file.chmod(0o644)
    serve(host="127.0.0.1", port=8765, data_dir=tmp_path)
    assert token_file.read_text() != first and token_file.stat().st_mode & 0o777 == 0o600
    token_file.write_text("short")
    token_file.chmod(0o600)
    serve(host="127.0.0.1", port=8765, data_dir=tmp_path)
    assert len(token_file.read_text()) == 43


def test_brief_notes_carry_their_source(client: TestClient, ids: dict[str, int]) -> None:
    """Each note names the saved page it came from, and a note he told us has no page behind it."""
    notes = {o["id"]: o for o in client.get("/api/brief/HeyClicky", headers=auth()).json()["observations"]}
    assert notes[ids["obs_founder"]]["source_url"] == "https://farza.com/"
    assert notes[ids["obs_interest"]]["source_url"] is None
    assert all(o["created_at"] for o in notes.values())
