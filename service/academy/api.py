"""Trusted local HTTP API for the Academy brief, decisions, missions and resume, plus the built site.

The service is the only writer of the ledger and the research store. Every /api route except
GET /api/health needs the session token in the X-Academy-Token header, compared in constant
time. The site's own pages and assets (GET outside /api) carry no data and load without it. Every request must also name 127.0.0.1 or localhost as its Host, which stops DNS
rebinding. serve() refuses to bind anything but 127.0.0.1 or localhost, and no CORS middleware
is installed, so a page open in another tab cannot read or change anything.
"""
from __future__ import annotations

import hmac
import json
import os
import re
import secrets
import sqlite3
import stat
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import asynccontextmanager, contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from academy.db import apply_schema, connect
from academy.lesson_api import install_lesson_routes
from academy.research.store import SnapshotStore
from academy.research.text import contains_quote
from academy.runner import MISSION_ID, load_manifest, register_mission
from academy.terminal import Terminals, install_terminal_route

_LOCAL_HOSTS = ("127.0.0.1", "localhost")
_HOST_NAMES = frozenset({"127.0.0.1", "localhost", "::1"})
_PAGE_HEADERS = {"X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"}
_CONTEXT_CHARS = 160
# Observations that belong to one company's brief: about the company, or about its founders.
_ABOUT_COMPANY = (
    "(subject_type = 'company' AND subject_id = ?) "
    "OR (subject_type = 'founder' AND subject_id IN (SELECT id FROM founder WHERE company_id = ?))"
)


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


def _host_name(header: str) -> str:
    """Return the host named in a Host header, lower-cased and without its port."""
    host = header.strip().lower()
    if host.startswith("["):
        return host[1 : host.find("]")] if "]" in host else ""
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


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


def _quote_problem(verified: bool, context: dict[str, str] | None) -> str | None:
    """Say in plain words why a quote did not verify, or None when it did."""
    if verified:
        return None
    if context is None:
        return "These words weren't found in the saved copy of this page."
    return "This quote is too short to check on its own."


def create_app(*, db_path: Path, data_dir: Path, missions_dir: Path, token: str,
               web_dir: Path | None = None, course_dir: Path | None = None,
               tutor_enabled: bool | None = None) -> FastAPI:
    """Build the local API app for one data directory, mission folder and session token, serving the
    built site from web_dir when it holds an index.html."""
    if not token:
        raise ValueError("create_app needs a non-empty session token")
    db_path = Path(db_path)
    data_dir = Path(data_dir)
    missions_dir = Path(missions_dir)
    snapshots = SnapshotStore(data_dir)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        """Close and reap the playground shells before server shutdown completes."""
        try:
            yield
        finally:
            await app.state.terminals.shutdown()

    app = FastAPI(lifespan=lifespan, title="Academy API", docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def guard(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        """Refuse foreign Host headers, let GET /api/health and the site's pages through, and require
        the token for everything else under /api."""
        if _host_name(request.headers.get("host", "")) not in _HOST_NAMES:
            return _error(403, "unexpected host")
        if request.method == "GET" and request.url.path == "/api/health":
            return await call_next(request)
        if request.method in ("GET", "HEAD") and not request.url.path.startswith("/api/"):
            return await call_next(request)
        provided = request.headers.get("X-Academy-Token", "")
        if not hmac.compare_digest(provided.encode("utf-8"), token.encode("utf-8")):
            return _error(401, "unauthorized")
        return await call_next(request)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, exc: RequestValidationError) -> JSONResponse:
        """Answer a malformed path or body in the same {"error": ...} shape as every other error."""
        problems = exc.errors()
        first = problems[0] if problems else {}
        where = ".".join(str(part) for part in first.get("loc", ())[1:]) or "request"
        return _error(422, f"{where}: {first.get('msg', 'invalid value')}")

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        """Answer an unknown route or method in the same {"error": ...} shape."""
        return _error(exc.status_code, str(exc.detail).lower())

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
            # Each note carries the page it came from (null when he told us), so a card can name its source.
            observations = conn.execute(
                "SELECT o.id, o.statement, o.provenance, o.excerpt, o.locator, o.stated_date, o.date_basis, "
                "o.created_by, o.snapshot_id, o.created_at, COALESCE(s.final_url, s.url) AS source_url "
                "FROM observation o LEFT JOIN source_snapshot s ON s.id = o.snapshot_id "
                "WHERE " + _ABOUT_COMPANY + " ORDER BY o.id",
                (company_id, company_id),
            ).fetchall()
            proposal_rows = conn.execute(
                "SELECT DISTINCT proposal_id FROM connection_evidence WHERE observation_id IN "
                "(SELECT id FROM observation WHERE " + _ABOUT_COMPANY + ") ORDER BY proposal_id",
                (company_id, company_id),
            ).fetchall()
            proposals = [_proposal(conn, row["proposal_id"]) for row in proposal_rows]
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
            problem: str | None = None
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
                    excerpt = observation["excerpt"] or ""
                    try:
                        text = (snapshots.root / snapshot_row["text_path"]).read_text(encoding="utf-8")
                    except OSError:
                        problem = "The saved copy of this page is missing, so its words can't be re-checked."
                    else:
                        if excerpt:
                            verified = contains_quote(text, excerpt)
                            context = _context(text, excerpt)
                            problem = _quote_problem(verified, context)
        return JSONResponse(
            content={
                "observation": _row(observation),
                "snapshot": snapshot,
                "context": context,
                "verified": verified,
                "problem": problem,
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
        if MISSION_ID.fullmatch(mission_id) is None:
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
        """Upsert the single resume row and stamp it with the current time.

        resume_state.mission_id is a foreign key into mission, so a mission on disk is registered
        first. The stored code hash only survives while the mission stays the same: a hash of
        another mission's files would say nothing about this one.
        """
        mission_id = body.mission_id or None
        with _db(db_path) as conn:
            if mission_id is not None:
                if MISSION_ID.fullmatch(mission_id) is None:
                    return _error(400, "invalid mission id")
                try:
                    manifest = load_manifest(missions_dir, mission_id)
                except KeyError:
                    return _error(422, "unknown mission")
                register_mission(conn, manifest, mission_id)
            conn.execute(
                "INSERT INTO resume_state(id, mission_id, worked, open_issue, next_step, saved_at) "
                "VALUES (1, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET "
                "mission_id = excluded.mission_id, worked = excluded.worked, "
                "open_issue = excluded.open_issue, next_step = excluded.next_step, "
                "saved_at = excluded.saved_at, "
                "code_hash = CASE WHEN resume_state.mission_id IS excluded.mission_id "
                "THEN resume_state.code_hash END",
                (mission_id, body.worked, body.open_issue, body.next_step, _now()),
            )
            conn.commit()
            row = conn.execute("SELECT * FROM resume_state WHERE id = 1").fetchone()
        return JSONResponse(content=_row(row))

    repository = Path(__file__).resolve().parents[2]
    install_lesson_routes(app, db_path=db_path, data_dir=data_dir, course_dir=course_dir or repository / "course",
                          repository=repository, tutor_enabled=tutor_enabled)
    terminals = app.state.terminals = Terminals(app.state.lesson_engine)
    app.state.tutor.terminal_tail = terminals.tail
    install_terminal_route(app, token, terminals)

    if web_dir is not None and (Path(web_dir) / "index.html").is_file():
        site = Path(web_dir).resolve()

        @app.get("/{path:path}", include_in_schema=False)
        def page(path: str) -> Response:
            """Serve a file from the built site, or the app shell for any other page path."""
            if path == "api" or path.startswith("api/"):
                return _error(404, "not found")
            target = (site / path).resolve()
            if path and target.is_file() and target.is_relative_to(site):
                cache = "public, max-age=31536000, immutable" if target.parent.name == "assets" else "no-store"
                return FileResponse(target, headers={**_PAGE_HEADERS, "Cache-Control": cache})
            return FileResponse(site / "index.html", headers={**_PAGE_HEADERS, "Cache-Control": "no-store"})

    return app


def _existing_token(path: Path) -> str | None:
    """Keep the token across restarts, so an open Academy window survives an update. Only a private (0600),
    regular, well-formed token file is reused; anything else gets a fresh token."""
    try:
        descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    except OSError:
        return None
    with os.fdopen(descriptor, "r", encoding="utf-8") as handle:
        info = os.fstat(handle.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_mode & 0o077 or info.st_uid != os.getuid():
            return None
        token = handle.read(100).strip()
    return token if re.fullmatch(r"[A-Za-z0-9_-]{43}", token) else None


def serve(*, host: str = "127.0.0.1", port: int = 8765, data_dir: Path, web_dir: Path | None = None) -> None:
    """Run the API and the built site on the loopback interface with a fresh session token in the
    data directory, which only its owner can open."""
    if host not in _LOCAL_HOSTS:
        raise ValueError(f"refusing to bind {host!r}; use 127.0.0.1 or localhost")
    data_dir = Path(data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)
    os.chmod(data_dir, 0o700)
    token_path = data_dir / "session-token"
    token = _existing_token(token_path)
    if token is None:
        token = secrets.token_urlsafe(32)
        descriptor = os.open(token_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
        os.fchmod(descriptor, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            handle.write(token)
    db_path = data_dir / "academy.sqlite"
    with _db(db_path) as conn:
        apply_schema(conn)
    repo = Path(__file__).resolve().parents[2]
    missions_dir = repo / "missions"
    if web_dir is None:
        web_dir = repo / "apps" / "web" / "dist"
    app = create_app(db_path=db_path, data_dir=data_dir, missions_dir=missions_dir, token=token, web_dir=web_dir)
    uvicorn.run(app, host=host, port=port)
