"""Trusted local HTTP API for the Academy brief, decisions, missions and resume.

The service is the only writer of the ledger and the research store. Every route except
GET /api/health needs the session token in the X-Academy-Token header, compared in constant
time. serve() refuses to bind anything but 127.0.0.1 or localhost, and no CORS middleware is
installed, so a page open in another tab cannot read or change anything.
"""
from __future__ import annotations

import hmac
import json
import os
import re
import secrets
import sqlite3
from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from academy.db import apply_schema, connect
from academy.research.store import SnapshotStore
from academy.research.text import contains_quote

_MISSION_ID_RE = re.compile(r"[a-z0-9]+")
_LOCAL_HOSTS = ("127.0.0.1", "localhost")
_CONTEXT_CHARS = 160


def _now() -> str:
    """Return the current UTC time as an ISO-8601 string ending in Z."""
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _row(row: sqlite3.Row | None) -> dict[str, Any] | None:
    """Turn one database row into a plain dict, or None when there is no row."""
    if row is None:
        return None
    return dict(row)


def _rows(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    """Turn a list of database rows into a list of plain dicts."""
    return [dict(row) for row in rows]


def _error(status: int, message: str) -> JSONResponse:
    """Return a JSON body of the form {"error": message} with the given status code."""
    return JSONResponse(status_code=status, content={"error": message})


@contextmanager
def _db(path: Path) -> Iterator[sqlite3.Connection]:
    """Open the ledger and research database, and close it when the request is done."""
    conn = connect(path)
    try:
        yield conn
    finally:
        conn.close()


class DecisionBody(BaseModel):
    """The body of a proposal decision: accept, reject, or edit with a new statement."""

    decision: str
    note: str = ""
    statement: str | None = None


class ResumeBody(BaseModel):
    """The body of a resume save: where the learner is and what comes next."""

    mission_id: str | None = None
    worked: str = ""
    open_issue: str = ""
    next_step: str = ""


def _proposal(conn: sqlite3.Connection, proposal_id: int) -> dict[str, Any] | None:
    """Return one proposal with its evidence links, or None when it does not exist."""
    row = conn.execute(
        "SELECT id, statement, interpretation, unknowns, proposed_by, status "
        "FROM connection_proposal WHERE id = ?",
        (proposal_id,),
    ).fetchone()
    if row is None:
        return None
    evidence = conn.execute(
        "SELECT observation_id, stance FROM connection_evidence WHERE proposal_id = ? "
        "ORDER BY observation_id",
        (proposal_id,),
    ).fetchall()
    proposal = _row(row)
    assert proposal is not None
    proposal["evidence"] = _rows(evidence)
    return proposal


def _context(text: str, excerpt: str) -> dict[str, str] | None:
    """Return up to 160 characters before and after the first exact match of the excerpt."""
    start = text.find(excerpt)
    if start < 0:
        return None
    end = start + len(excerpt)
    return {
        "before": text[max(0, start - _CONTEXT_CHARS) : start],
        "match": excerpt,
        "after": text[end : end + _CONTEXT_CHARS],
    }


def _ensure_mission(conn: sqlite3.Connection, missions_dir: Path, mission_id: str) -> bool:
    """Make sure a mission row exists for the id, reading its manifest. Return whether it does.

    resume_state.mission_id is a foreign key into mission, but the mission table is only filled
    when a mission is run. Saving a resume against a mission that is on disk registers it first,
    so the save is honest about which mission it belongs to.
    """
    found = conn.execute("SELECT 1 FROM mission WHERE id = ?", (mission_id,)).fetchone()
    if found is not None:
        return True
    manifest_path = missions_dir / mission_id / "manifest.json"
    if not manifest_path.is_file():
        return False
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    conn.execute(
        "INSERT INTO mission(id, course_code, number, title, manifest_version, manifest_json) "
        "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING",
        (
            mission_id,
            manifest.get("course", "CS101"),
            str(manifest.get("number", mission_id)),
            manifest.get("title", mission_id),
            int(manifest.get("version", 1)),
            json.dumps(manifest, sort_keys=True),
        ),
    )
    return True


def create_app(*, db_path: Path, data_dir: Path, missions_dir: Path, token: str) -> FastAPI:
    """Build the local API app for one data directory, mission folder and session token."""
    db_path = Path(db_path)
    data_dir = Path(data_dir)
    missions_dir = Path(missions_dir)
    snapshots = SnapshotStore(data_dir)

    app = FastAPI(title="Academy API")

    @app.middleware("http")
    async def require_token(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        """Let GET /api/health through, and require the session token for every other request."""
        if request.method == "GET" and request.url.path == "/api/health":
            return await call_next(request)
        provided = request.headers.get("X-Academy-Token", "")
        if not hmac.compare_digest(provided.encode("utf-8"), token.encode("utf-8")):
            return _error(401, "unauthorized")
        return await call_next(request)

    @app.get("/api/health")
    def health() -> dict[str, bool]:
        """Say the service is up. This is the only route that needs no token."""
        return {"ok": True}

    @app.get("/api/brief/{company_name}")
    def brief(company_name: str) -> Response:
        """Return a company's brief: its founders, observations, proposals, interests and sources."""
        with _db(db_path) as conn:
            company = conn.execute(
                "SELECT * FROM company WHERE name = ?", (company_name,)
            ).fetchone()
            if company is None:
                return _error(404, "unknown company")
            company_id = company["id"]
            founders = conn.execute(
                "SELECT * FROM founder WHERE company_id = ? ORDER BY id", (company_id,)
            ).fetchall()
            observations = conn.execute(
                "SELECT id, statement, provenance, excerpt, locator, stated_date, date_basis, "
                "created_by, snapshot_id FROM observation "
                "WHERE (subject_type = 'company' AND subject_id = ?) "
                "OR (subject_type = 'founder' AND subject_id IN "
                "(SELECT id FROM founder WHERE company_id = ?)) ORDER BY id",
                (company_id, company_id),
            ).fetchall()
            proposal_rows = conn.execute(
                "SELECT id FROM connection_proposal ORDER BY id"
            ).fetchall()
            proposals = [_proposal(conn, row["id"]) for row in proposal_rows]
            interests = conn.execute(
                "SELECT * FROM profile_fact WHERE selected = 1 ORDER BY id"
            ).fetchall()
            sources = conn.execute(
                "SELECT * FROM watched_source WHERE company_id = ? ORDER BY id", (company_id,)
            ).fetchall()
        return JSONResponse(
            content={
                "company": _row(company),
                "founders": _rows(founders),
                "observations": _rows(observations),
                "proposals": proposals,
                "interests": _rows(interests),
                "sources": _rows(sources),
            }
        )

    @app.get("/api/observations/{observation_id}/chain")
    def chain(observation_id: int) -> Response:
        """Return an observation, the snapshot behind it, and the words around its quote."""
        with _db(db_path) as conn:
            observation = conn.execute(
                "SELECT * FROM observation WHERE id = ?", (observation_id,)
            ).fetchone()
            if observation is None:
                return _error(404, "unknown observation")
            snapshot: dict[str, Any] | None = None
            context: dict[str, str] | None = None
            verified = False
            if observation["snapshot_id"] is not None:
                snapshot_row = conn.execute(
                    "SELECT url, final_url, fetched_at, text_hash, text_path FROM source_snapshot "
                    "WHERE id = ?",
                    (observation["snapshot_id"],),
                ).fetchone()
                if snapshot_row is not None:
                    snapshot = {
                        "url": snapshot_row["url"],
                        "final_url": snapshot_row["final_url"],
                        "fetched_at": snapshot_row["fetched_at"],
                        "text_hash": snapshot_row["text_hash"],
                    }
                    text = (snapshots.root / snapshot_row["text_path"]).read_text(encoding="utf-8")
                    excerpt = observation["excerpt"] or ""
                    if excerpt:
                        verified = contains_quote(text, excerpt)
                        context = _context(text, excerpt)
        return JSONResponse(
            content={
                "observation": _row(observation),
                "snapshot": snapshot,
                "context": context,
                "verified": verified,
            }
        )

    @app.post("/api/proposals/{proposal_id}/decision")
    def decide(proposal_id: int, body: DecisionBody) -> Response:
        """Record a decision on one proposal, appending a row and changing only its status."""
        statuses = {"accept": "accepted", "reject": "rejected", "edit": "edited"}
        if body.decision not in statuses:
            return _error(422, "invalid decision")
        if body.decision == "edit" and not (body.statement and body.statement.strip()):
            return _error(422, "edit needs a statement")
        with _db(db_path) as conn:
            existing = conn.execute(
                "SELECT id FROM connection_proposal WHERE id = ?", (proposal_id,)
            ).fetchone()
            if existing is None:
                return _error(404, "unknown proposal")
            note = json.dumps({"statement": body.statement}) if body.decision == "edit" else body.note
            conn.execute(
                "INSERT INTO user_decision(subject_type, subject_id, decision, note, decided_at) "
                "VALUES ('proposal', ?, ?, ?, ?)",
                (proposal_id, body.decision, note, _now()),
            )
            conn.execute(
                "UPDATE connection_proposal SET status = ? WHERE id = ?",
                (statuses[body.decision], proposal_id),
            )
            conn.commit()
            updated = _proposal(conn, proposal_id)
        return JSONResponse(content=updated)

    @app.get("/api/missions/{mission_id:path}")
    def mission(mission_id: str) -> Response:
        """Return a mission's manifest and markdown, refusing any id outside [a-z0-9]+."""
        if _MISSION_ID_RE.fullmatch(mission_id) is None:
            return _error(400, "invalid mission id")
        directory = missions_dir / mission_id
        manifest_path = directory / "manifest.json"
        markdown_path = directory / "mission.md"
        if not manifest_path.is_file() or not markdown_path.is_file():
            return _error(404, "unknown mission")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        markdown = markdown_path.read_text(encoding="utf-8")
        return JSONResponse(content={"manifest": manifest, "markdown": markdown})

    @app.get("/api/resume")
    def get_resume() -> Response:
        """Return the saved resume row, or null when nothing has been saved."""
        with _db(db_path) as conn:
            row = conn.execute("SELECT * FROM resume_state WHERE id = 1").fetchone()
        return JSONResponse(content=_row(row))

    @app.put("/api/resume")
    def put_resume(body: ResumeBody) -> Response:
        """Upsert the single resume row and stamp it with the current time."""
        mission_id = body.mission_id or None
        with _db(db_path) as conn:
            if mission_id is not None and not _ensure_mission(conn, missions_dir, mission_id):
                return _error(422, "unknown mission")
            conn.execute(
                "INSERT INTO resume_state(id, mission_id, worked, open_issue, next_step, saved_at) "
                "VALUES (1, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET "
                "mission_id = excluded.mission_id, worked = excluded.worked, "
                "open_issue = excluded.open_issue, next_step = excluded.next_step, "
                "saved_at = excluded.saved_at",
                (mission_id, body.worked, body.open_issue, body.next_step, _now()),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM resume_state WHERE id = 1").fetchone()
        return JSONResponse(content=_row(row))

    return app


def serve(*, host: str = "127.0.0.1", port: int = 8765, data_dir: Path) -> None:
    """Run the API on the loopback interface with a fresh session token in the data directory."""
    if host not in _LOCAL_HOSTS:
        raise ValueError(f"refusing to bind {host!r}; use 127.0.0.1 or localhost")
    data_dir = Path(data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)
    token = secrets.token_urlsafe(32)
    token_path = data_dir / "session-token"
    descriptor = os.open(token_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
        handle.write(token)
    os.chmod(token_path, 0o600)
    db_path = data_dir / "academy.sqlite"
    with _db(db_path) as conn:
        apply_schema(conn)
    missions_dir = Path(__file__).resolve().parents[2] / "missions"
    app = create_app(db_path=db_path, data_dir=data_dir, missions_dir=missions_dir, token=token)
    uvicorn.run(app, host=host, port=port)
