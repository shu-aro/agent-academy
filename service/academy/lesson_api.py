"""HTTP and SSE shapes for the lesson workspace; the parent app supplies token guards."""
from __future__ import annotations

import asyncio
import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, StrictFloat, StrictInt, StrictStr
from starlette.background import BackgroundTask

from academy.lesson_engine import LessonEngine, LessonError, now
from academy.quality import ANSWERS, REACTIONS, build_report, render_markdown
from academy.tutor import Tutor


class Body(BaseModel):
    """Reject unknown request keys rather than silently ignoring a misspelling."""

    model_config = ConfigDict(extra="forbid")


class StateBody(Body):
    """Navigation and declared answers, each independently optional."""

    step: StrictInt | None = None
    answers: dict[str, Any] | None = None


class FileBody(Body):
    """UTF-8 text and an optional optimistic concurrency guard."""

    text: StrictStr
    base_mtime: StrictFloat | None = Field(default=None, allow_inf_nan=False)


class WorkspaceFileBody(FileBody):
    """A relative project path and the text to save there."""

    path: StrictStr


class RunBody(Body):
    """One exact command from the authored lesson."""

    command: StrictStr


class CheckBody(Body):
    """An optional subset of manifest check ids."""

    ids: list[StrictStr] | None = None


class FeedbackBody(Body):
    """One tap on a step, or one end-of-lesson answer, with an optional note."""

    step: StrictInt
    kind: StrictStr = Field(pattern=r"^(reaction|useful|can_change)$")
    value: StrictStr
    note: StrictStr | None = Field(default=None, max_length=1000)


class TutorBody(Body):
    """A lesson-scoped tutor turn."""

    lesson_id: StrictStr
    step: StrictInt
    question: StrictStr = Field(min_length=1, max_length=8192)
    session_id: StrictStr | None = Field(default=None, min_length=1, max_length=200, pattern=r"^[a-zA-Z0-9-]+$")


def install_lesson_routes(app: FastAPI, *, db_path: Path, data_dir: Path, course_dir: Path,
                          repository: Path, tutor_enabled: bool | None = None) -> None:
    """Register routes before the SPA catch-all and expose the engine for local integration tests."""
    engine = LessonEngine(db_path=db_path, course_dir=course_dir, repository=repository)
    # On by default: Shubhra decided (16 Oct) that he pauses Claude extra usage himself, so the academy builds no billing
    # gate. ACADEMY_TUTOR=off turns the tutor off.
    enabled = tutor_enabled if tutor_enabled is not None else os.environ.get("ACADEMY_TUTOR", "on").lower() != "off"
    tutor = Tutor(engine, data_dir, enabled=enabled)
    app.state.lesson_engine, app.state.tutor = engine, tutor

    @app.exception_handler(LessonError)
    async def lesson_error(request: Request, exc: LessonError) -> JSONResponse:
        """Use the same error envelope as the rest of the local API."""
        return JSONResponse({"error": str(exc)}, status_code=exc.status)

    @app.get("/api/lessons")
    def lessons() -> list[dict]:
        """List current lesson progress in stable id order."""
        output = []
        for lid, lesson in sorted(engine.lessons.items()):
            state = engine.state(lid)
            output.append({**{key: lesson.manifest[key] for key in ("id", "course", "title", "build")},
                           "step_count": len(lesson.steps), "step": state["step"], "done": state["done"]})
        return output

    @app.get("/api/lessons/{lid}")
    def lesson(lid: str) -> dict:
        """Return authored content without exposing checks, solutions or hints."""
        item = engine.lesson(lid)
        return {**{key: item.manifest[key] for key in
                   ("id", "course", "title", "build", "learner_repo", "targets", "concepts")},
                "steps": item.steps}

    @app.get("/api/lessons/{lid}/state")
    def state(lid: str) -> dict:
        """Read the current fold of saved progress."""
        return engine.state(lid)

    @app.put("/api/lessons/{lid}/state")
    def update_state(lid: str, body: StateBody) -> dict:
        """Append validated answers and navigation."""
        return engine.update_state(lid, step=body.step, answers=body.answers)

    @app.post("/api/lessons/{lid}/setup")
    def setup(lid: str) -> dict:
        """Create missing starter files without replacing learner work."""
        return engine.setup(lid)

    @app.get("/api/lessons/{lid}/files/{name:path}")
    def read_file(lid: str, name: str) -> dict:
        """Read an exact target and its edit version."""
        return engine.read_file(lid, name)

    @app.put("/api/lessons/{lid}/files/{name:path}")
    def write_file(lid: str, name: str, body: FileBody) -> dict:
        """Atomically save a target unless its edit version is stale."""
        return engine.write_file(lid, name, body.text, body.base_mtime)

    @app.get("/api/lessons/{lid}/workspace")
    def workspace(lid: str) -> dict:
        """List the learner's project files."""
        return engine.tree(lid)

    @app.get("/api/lessons/{lid}/workspace/file")
    def workspace_file(lid: str, path: str) -> dict:
        """Read a project text file and its current edit version."""
        return engine.read_any(lid, path)

    @app.put("/api/lessons/{lid}/workspace/file")
    def save_workspace_file(lid: str, body: WorkspaceFileBody) -> dict:
        """Save project text with the existing optimistic concurrency guard."""
        return engine.write_any(lid, body.path, body.text, body.base_mtime)

    @app.post("/api/lessons/{lid}/run")
    def run(lid: str, body: RunBody) -> dict:
        """Run one declared command under the local sandbox."""
        return engine.run(lid, body.command)

    @app.post("/api/lessons/{lid}/check")
    def check(lid: str, body: CheckBody) -> dict:
        """Return graded checks and comparison meters with their distinct roles."""
        return engine.check(lid, body.ids)

    @app.post("/api/lessons/{lid}/feedback")
    def feedback(lid: str, body: FeedbackBody) -> dict:
        """Record his reaction to a step, or his answer to an end-of-lesson question."""
        engine.validate_step(lid, body.step)
        allowed = REACTIONS if body.kind == "reaction" else ANSWERS
        if body.value not in allowed:
            raise LessonError(422, f"{body.kind} must be one of: {', '.join(allowed)}")
        with engine.db() as conn, conn:
            conn.execute("INSERT INTO lesson_feedback(lesson_id, step, kind, value, note, created_at) VALUES (?,?,?,?,?,?)",
                         (lid, body.step, body.kind, body.value, (body.note or "").strip() or None, now()))
        return {"ok": True}

    @app.get("/api/quality")
    def quality() -> dict:
        """Hotspots and per-step signals for every started lesson."""
        report = build_report(engine)
        report["markdown"] = render_markdown(report)
        return report

    @app.get("/api/lessons/{lid}/tutor")
    def tutor_history(lid: str) -> list[dict]:
        """His recent tutor conversation in this lesson, so the chat survives a reload."""
        engine.lesson(lid)
        return tutor.history(lid)

    @app.post("/api/tutor")
    async def tutor_turn(body: TutorBody) -> StreamingResponse:
        """Reserve the tutor slot before starting a streaming response."""
        engine.validate_step(body.lesson_id, body.step)
        lease = tutor.acquire()
        try:
            prompt, zone = await asyncio.to_thread(tutor.prompt, body.lesson_id, body.step,
                                                  body.question, body.session_id)
            return StreamingResponse(
                tutor.stream(lease=lease, lid=body.lesson_id, step=body.step, question=body.question,
                             session_id=body.session_id, prompt=prompt, zone=zone),
                media_type="text/event-stream", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
                background=BackgroundTask(lease.release),
            )
        except BaseException:
            lease.release()
            raise
