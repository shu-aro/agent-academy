"""Native tutor integration using only an executable fake Claude on PATH."""
from __future__ import annotations

import asyncio
import json
import os
import shutil
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient

from academy import tutor as tutor_module

SESSION = "11111111-2222-4333-8444-555555555555"
TURN = {"lesson_id": "cs101-01", "step": 7, "question": "What is a boolean?"}
FAKE = r'''
import json, os, sys, time
from pathlib import Path
log = Path(os.environ["FAKE_CLAUDE_LOG"])
log.write_text(json.dumps({"args": sys.argv[1:], "cwd": os.getcwd(), "pid": os.getpid(),
    "stdin": sys.stdin.read(), "api_key": "ANTHROPIC_API_KEY" in os.environ,
    "auth_token": "ANTHROPIC_AUTH_TOKEN" in os.environ,
    "provider": "CLAUDE_CODE_USE_BEDROCK" in os.environ}))
mode = os.environ.get("FAKE_CLAUDE_MODE", "partial")
def emit(value): print(json.dumps(value), flush=True)
if mode == "invalid":
    print("broken JSON", flush=True)
    sys.exit(0)
if mode == "fail":
    print("private diagnostic", file=sys.stderr)
    sys.exit(1)
if mode != "fallback":
    emit({"type": "stream_event", "event": {"type": "content_block_delta", "delta": {
        "type": "text_delta", "text": "A boolean is "}}})
    log.with_suffix(".streaming").touch()
if mode == "hang": time.sleep(30)
if mode == "wait":
    while not Path(os.environ["FAKE_CLAUDE_RELEASE"]).exists(): time.sleep(0.01)
if mode != "fallback":
    emit({"type": "stream_event", "event": {"type": "content_block_delta", "delta": {
        "type": "text_delta", "text": "a yes-or-no value.\nTry predicting it."}}})
emit({"type": "result", "is_error": False, "session_id": "11111111-2222-4333-8444-555555555555",
    "result": "Fallback answer."})
'''


@pytest.fixture
def fake_claude(workspace: SimpleNamespace, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    """Explicitly enable only the fake, after verifying its PATH resolution."""
    bin_dir = tmp_path / "fake-bin"
    bin_dir.mkdir()
    binary = bin_dir / "claude"
    binary.write_text(f"#!{sys.executable}\n" + FAKE)
    binary.chmod(0o755)
    log, release = tmp_path / "fake-call.json", tmp_path / "release"
    monkeypatch.setenv("PATH", str(bin_dir) + os.pathsep + os.environ["PATH"])
    monkeypatch.setenv("FAKE_CLAUDE_LOG", str(log))
    monkeypatch.setenv("FAKE_CLAUDE_RELEASE", str(release))
    assert shutil.which("claude") == str(binary)
    workspace.app.state.tutor.enabled = True
    return SimpleNamespace(log=log, release=release, binary=binary)


def events(text: str) -> list[tuple[str, dict]]:
    """Read event/data pairs without conflating embedded newlines with SSE framing."""
    result = []
    for frame in text.strip().split("\n\n"):
        kind, data = frame.split("\n", 1)
        result.append((kind.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return result


def test_tutor_switch_and_auth(workspace: SimpleNamespace) -> None:
    """A switched-off tutor answers 503 without launching anything, and the route still needs the token."""
    response = workspace.client.post("/api/tutor", json=TURN)
    assert response.status_code == 503 and "switched off" in response.json()["error"]
    assert workspace.client.post("/api/tutor", json=TURN, headers={"X-Academy-Token": ""}).status_code == 401


def test_tutor_is_on_by_default_and_off_by_switch(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """No billing gate (his 16 Oct decision): on unless ACADEMY_TUTOR=off. Nothing is launched here."""
    from academy.api import create_app

    def tutor_enabled() -> bool:
        app = create_app(db_path=tmp_path / "t.sqlite", data_dir=tmp_path, missions_dir=tmp_path, token="t")
        return app.state.tutor.enabled

    monkeypatch.delenv("ACADEMY_TUTOR", raising=False)
    assert tutor_enabled() is True
    monkeypatch.setenv("ACADEMY_TUTOR", "off")
    assert tutor_enabled() is False


def test_tutor_partial_stream_context_flags_and_ledger(workspace: SimpleNamespace, fake_claude: SimpleNamespace,
                                                       monkeypatch: pytest.MonkeyPatch) -> None:
    """Real process transport uses strict flags, current work and safe credentials."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-placeholder-never-a-key")
    monkeypatch.setenv("ANTHROPIC_AUTH_TOKEN", "test-placeholder-never-a-token")
    monkeypatch.setenv("CLAUDE_CODE_USE_BEDROCK", "1")
    workspace.client.post("/api/lessons/cs101-01/setup")
    (workspace.repo / "scout.py").write_text("print('my current work')")
    workspace.engine.append("cs101-01", "run", {"stdout": "earlier output", "stderr": "", "exit_code": 0})
    workspace.engine.append("cs101-01", "check", {"attempt_id": 1, "results": [
        {"id": "decides", "role": "graded", "passed": False, "message": "Add a rule"}]})
    response = workspace.client.post("/api/tutor", json=TURN)
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/event-stream")
    stream = events(response.text)
    assert stream == [("delta", {"text": "A boolean is "}),
                      ("delta", {"text": "a yes-or-no value.\nTry predicting it."}),
                      ("done", {"session_id": SESSION})]
    call = json.loads(fake_claude.log.read_text())
    assert not call["api_key"] and not call["auth_token"] and not call["provider"] and call["stdin"] == ""
    assert Path(call["cwd"]) == workspace.app.state.tutor.directory
    args = call["args"]
    assert args[0] == "-p" and "--bare" not in args
    for flag, value in (("--model", "sonnet"), ("--tools", ""), ("--setting-sources", "local"),
                        ("--mcp-config", '{"mcpServers":{}}'), ("--output-format", "stream-json")):
        assert args[args.index(flag) + 1] == value
    assert {"--strict-mcp-config", "--disable-slash-commands", "--verbose", "--include-partial-messages"} <= set(args)
    prompt = json.loads(args[1])
    assert prompt["holds_hands_task"] and prompt["zone"] == "hands"
    assert prompt["current_files"]["scout.py"] == "print('my current work')"
    assert "Write this one yourself" in prompt["step_text"]
    assert prompt["last_run"]["stdout"] == "earlier output"
    assert prompt["last_check"]["results"][0]["message"] == "Add a rule"
    rules = args[args.index("--append-system-prompt") + 1]
    assert "never write code" in rules and "Never claim" in rules and "2 to 4 sentences" in rules
    record = workspace.engine.latest("cs101-01", "tutor")
    assert record == {"step": 7, "zone": "hands", "question": TURN["question"],
                      "answer": "A boolean is a yes-or-no value.\nTry predicting it.", "session_id": SESSION}


def test_tutor_fallback_and_scoped_resume(workspace: SimpleNamespace, fake_claude: SimpleNamespace,
                                         monkeypatch: pytest.MonkeyPatch) -> None:
    """Use the final result only when no partial text arrived, and resume known sessions."""
    assert workspace.client.post("/api/tutor", json={**TURN, "session_id": SESSION}).status_code == 422
    monkeypatch.setenv("FAKE_CLAUDE_MODE", "fallback")
    first = events(workspace.client.post("/api/tutor", json=TURN).text)
    assert first == [("delta", {"text": "Fallback answer."}), ("done", {"session_id": SESSION})]
    assert workspace.client.post("/api/tutor", json={**TURN, "session_id": SESSION}).status_code == 200
    args = json.loads(fake_claude.log.read_text())["args"]
    assert args[args.index("--resume") + 1] == SESSION


def test_tutor_conflict_while_child_is_running(workspace: SimpleNamespace, fake_claude: SimpleNamespace,
                                              monkeypatch: pytest.MonkeyPatch) -> None:
    """A second HTTP request gets 409 while the first real fake process is still active."""
    monkeypatch.setenv("FAKE_CLAUDE_MODE", "wait")
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(workspace.client.post, "/api/tutor", json=TURN)
        try:
            deadline = time.monotonic() + 5
            while not fake_claude.log.exists() and time.monotonic() < deadline:
                time.sleep(0.01)
            assert fake_claude.log.exists()
            assert workspace.client.post("/api/tutor", json=TURN).status_code == 409
        finally:
            fake_claude.release.touch()
        assert events(pending.result(timeout=5).text)[-1][0] == "done"
    assert workspace.client.post("/api/tutor", json=TURN).status_code == 200


@pytest.mark.parametrize("mode", ["invalid", "fail", "hang"])
def test_tutor_error_timeout_releases_lock(workspace: SimpleNamespace, fake_claude: SimpleNamespace,
                                           monkeypatch: pytest.MonkeyPatch, mode: str) -> None:
    """Errors and timeout produce an SSE error, stop the child, and permit the next turn."""
    monkeypatch.setenv("FAKE_CLAUDE_MODE", mode)
    # Exercise the streaming timeout after interpreter startup, not a launch race.
    if mode == "hang":
        monkeypatch.setattr(tutor_module, "TUTOR_TIMEOUT", 1)
    reply = workspace.client.post("/api/tutor", json=TURN)
    assert events(reply.text)[-1][0] == "error" and "private diagnostic" not in reply.text
    expected = {"invalid": "invalid stream-json", "fail": "could not finish", "hang": "longer than 1 seconds"}
    assert expected[mode] in events(reply.text)[-1][1]["message"]
    assert workspace.engine.latest("cs101-01", "tutor")["error"]
    assert fake_claude.log.exists(), reply.text
    pid = json.loads(fake_claude.log.read_text())["pid"]
    with pytest.raises(ProcessLookupError):
        os.kill(pid, 0)
    monkeypatch.setenv("FAKE_CLAUDE_MODE", "fallback")
    monkeypatch.setattr(tutor_module, "TUTOR_TIMEOUT", 120)
    assert events(workspace.client.post("/api/tutor", json=TURN).text)[-1][0] == "done"


def test_tutor_disconnect_stops_process(workspace: SimpleNamespace, fake_claude: SimpleNamespace,
                                        monkeypatch: pytest.MonkeyPatch) -> None:
    """Closing the streaming iterator mid-answer stops the process and returns its slot."""
    monkeypatch.setenv("FAKE_CLAUDE_MODE", "hang")
    tutor = workspace.app.state.tutor

    async def disconnect() -> None:
        prompt, zone = tutor.prompt("cs101-01", 7, TURN["question"], None)
        stream = tutor.stream(lease=tutor.acquire(), lid="cs101-01", step=7, question=TURN["question"],
                              session_id=None, prompt=prompt, zone=zone)
        assert "event: delta" in await anext(stream)
        await stream.aclose()

    asyncio.run(disconnect())
    assert not tutor.lock.locked()
    assert workspace.engine.latest("cs101-01", "tutor")["error"] == "client disconnected"
    with pytest.raises(ProcessLookupError):
        os.kill(json.loads(fake_claude.log.read_text())["pid"], 0)


def test_tutor_http_cancellation_cleans_up(workspace: SimpleNamespace, fake_claude: SimpleNamespace,
                                          monkeypatch: pytest.MonkeyPatch) -> None:
    """Exercise Starlette's cancellation path while its child is still streaming."""
    monkeypatch.setenv("FAKE_CLAUDE_MODE", "hang")
    tutor = workspace.app.state.tutor

    async def disconnect() -> None:
        async with AsyncClient(transport=ASGITransport(app=workspace.app), base_url="http://127.0.0.1",
                               headers={"X-Academy-Token": "local-test-session"}) as client:
            pending = asyncio.create_task(client.post("/api/tutor", json=TURN))
            deadline = time.monotonic() + 5
            while not fake_claude.log.with_suffix(".streaming").exists() and time.monotonic() < deadline:
                await asyncio.sleep(0.01)
            assert fake_claude.log.with_suffix(".streaming").exists()
            pending.cancel()
            with pytest.raises(asyncio.CancelledError):
                await pending
            deadline = time.monotonic() + 5
            while tutor.lock.locked() and time.monotonic() < deadline:
                await asyncio.sleep(0.01)
            assert not tutor.lock.locked()

    asyncio.run(disconnect())
    assert workspace.engine.latest("cs101-01", "tutor")["error"] == "client disconnected"
    with pytest.raises(ProcessLookupError):
        os.kill(json.loads(fake_claude.log.read_text())["pid"], 0)


def test_a_usage_limit_is_named_plainly() -> None:
    """When Claude Code reports a limit, he's told the tutor is resting; raw diagnostics are never quoted."""
    from academy.tutor import explain_failure

    limit = explain_failure("Claude AI usage limit reached. Resets at 11pm.", "")
    assert "usage limit is reached" in limit and "Resets at 11pm" in limit
    quiet = explain_failure("", "secret path /Users/x/.claude 429 Too Many Requests")
    assert "usage limit is reached" in quiet and "secret path" not in quiet
    assert "could not finish" in explain_failure("", "private diagnostic")
    assert "private diagnostic" not in explain_failure("", "private diagnostic")



FAKE_CODEX = r"""
import json, os, sys
args = sys.argv[1:]
out = args[args.index("-o") + 1]
open(os.environ["FAKE_CODEX_LOG"], "w").write(json.dumps({"args": args, "openai_key": "OPENAI_API_KEY" in os.environ}))
open(out, "w").write("Codex here: `=` stores a value; `==` compares two values.")
"""


def test_codex_answers_when_claude_cannot(workspace: SimpleNamespace, fake_claude: SimpleNamespace, tmp_path: Path,
                                          monkeypatch: pytest.MonkeyPatch) -> None:
    """Claude fails before answering, so Codex takes the same question, locked read-only, with API keys stripped."""
    from academy.tutor import Tutor

    codex = tmp_path / "fake-codex"
    codex.write_text(f"#!{sys.executable}\n" + FAKE_CODEX)
    codex.chmod(0o755)
    log = tmp_path / "codex-call.txt"
    monkeypatch.setenv("FAKE_CODEX_LOG", str(log))
    monkeypatch.setenv("OPENAI_API_KEY", "test-placeholder-never-a-key")
    monkeypatch.setattr(Tutor, "codex_binary", staticmethod(lambda: str(codex)))
    monkeypatch.setenv("FAKE_CLAUDE_MODE", "fail")
    reply = workspace.client.post("/api/tutor", json=TURN)
    seen = events(reply.text)
    assert seen[0] == ("who", {"tutor": "Codex", "why": seen[0][1]["why"]})
    assert ("delta", {"text": "Codex here: `=` stores a value; `==` compares two values."}) in seen
    assert seen[-1][0] == "done"
    call = json.loads(log.read_text())
    args = call["args"]
    assert args[:5] == ["exec", "--sandbox", "read-only", "--disable", "shell_tool"]
    assert call["openai_key"] is False, "an API key would let Codex bill; it must be stripped"
    assert "What is a boolean?" in args[-1] and "never write code that solves the task" in args[-1]
    history = workspace.client.get("/api/lessons/cs101-01/tutor").json()
    assert history[-1]["tutor"] == "codex" and history[-1]["question"] == "What is a boolean?"
