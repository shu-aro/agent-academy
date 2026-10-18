"""Real PTYs behind in-process WebSockets, without network or the learner's files."""
from __future__ import annotations

import json
import os
import time
from types import SimpleNamespace

import pytest
from starlette.websockets import WebSocketDisconnect

from academy import terminal

URL = "/api/lessons/cs101-01/terminal"
HEADERS = {"host": "127.0.0.1:8765", "origin": "http://127.0.0.1:8765"}
AUTH = {"type": "auth", "token": "local-test-session"}


@pytest.fixture
def terminal_workspace(workspace: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    """Use a clean login shell with no personal startup files or inherited academy settings."""
    monkeypatch.setenv("SHELL", "/bin/bash")
    monkeypatch.setenv("ACADEMY_PRIVATE", "must-not-inherit")
    workspace.client.post("/api/lessons/cs101-01/setup")
    return workspace


def receive_until(socket: object, marker: str) -> str:
    """Collect output until a complete marker arrives; a server exit is a failure."""
    output = ""
    while marker not in output:
        frame = socket.receive_json()
        assert frame["type"] == "output", frame
        output += frame["data"]
    return output


def command(socket: object, text: str) -> None:
    """Send a line exactly as a terminal keyboard would."""
    socket.send_json({"type": "input", "data": text + "\r"})


@pytest.mark.parametrize("headers,auth,code", [
    ({**HEADERS, "host": "evil.example:8765"}, AUTH, 4403),
    ({**HEADERS, "host": "127.0.0.1"}, AUTH, 4403),
    ({**HEADERS, "origin": "https://evil.example"}, AUTH, 4403),
    ({"host": HEADERS["host"]}, AUTH, 4403),
    (HEADERS, {"type": "auth", "token": "wrong"}, 4401),
    (HEADERS, {"type": "input", "data": "echo bad"}, 4401),
    (HEADERS, {"type": "auth"}, 4401),
])
def test_refused_before_spawn(workspace: SimpleNamespace, monkeypatch: pytest.MonkeyPatch,
                              headers: dict, auth: dict, code: int) -> None:
    """Host, origin and authentication must pass before any subprocess is created."""
    def forbidden(*args: object, **kwargs: object) -> None:
        raise AssertionError("spawned before authentication")
    monkeypatch.setattr(terminal.subprocess, "Popen", forbidden)
    with pytest.raises(WebSocketDisconnect) as failure:
        with workspace.client.websocket_connect(URL, headers=headers) as socket:
            socket.send_json(auth)
            socket.receive_json()
    assert failure.value.code == code
    assert not workspace.app.state.terminals.shells


@pytest.mark.parametrize("late", [False, True])
def test_missing_or_late_auth(workspace: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, late: bool) -> None:
    """No token and a token after the deadline both fail without spawning."""
    monkeypatch.setattr(terminal, "AUTH_TIMEOUT", 0.05)
    with workspace.client.websocket_connect(URL, headers=HEADERS) as socket:
        time.sleep(0.1)
        if late:
            socket.send_json(AUTH)
        with pytest.raises(WebSocketDisconnect) as failure:
            socket.receive_json()
        assert failure.value.code == 4401
    assert not workspace.app.state.terminals.shells


def test_auth_deadline_is_three_seconds() -> None:
    """Production uses the contracted three-second authentication deadline."""
    assert terminal.AUTH_TIMEOUT == 3


def test_setup_and_url_token(workspace: SimpleNamespace) -> None:
    """A URL token never authenticates, and a missing folder gets a useful reason."""
    for url, code in ((URL + "?token=local-test-session", 4401), (URL, 4409)):
        with workspace.client.websocket_connect(url, headers=HEADERS) as socket:
            socket.send_json(AUTH)
            with pytest.raises(WebSocketDisconnect) as failure:
                socket.receive_json()
            assert failure.value.code == code
            if code == 4409:
                assert "set up" in failure.value.reason
    assert not workspace.app.state.terminals.shells


def test_io_resize_interrupt_replay_and_tutor(terminal_workspace: SimpleNamespace) -> None:
    """A controlling terminal supports read, resize, Ctrl+C, replay and plain tutor context."""
    w = terminal_workspace
    with w.client.websocket_connect(URL, headers=HEADERS) as socket:
        socket.send_json(AUTH)
        command(socket, "stty -echo; printf 'READY\\n'")
        receive_until(socket, "READY\r\n")
        command(socket, "read value; printf 'READ:%s\\n' \"$value\"")
        command(socket, "hello")
        assert "READ:hello" in receive_until(socket, "READ:hello")
        socket.send_json({"type": "resize", "cols": 93, "rows": 27})
        command(socket, "stty size")
        receive_until(socket, "27 93")
        socket.send_json({"type": "resize", "cols": 9999, "rows": -1})
        command(socket, "stty size")
        receive_until(socket, "2 500")
        command(socket, "printf 'ENV:%s:%s:%s\\n' \"$TERM\" \"$COLORTERM\" \"${ACADEMY_PRIVATE-unset}\"")
        receive_until(socket, "ENV:xterm-256color:truecolor:unset")
        command(socket, "printf 'SLEEPING\\n'; sleep 30; printf 'STATUS:%s\\n' \"$?\"")
        receive_until(socket, "SLEEPING\r\n")
        time.sleep(0.1)
        socket.send_json({"type": "input", "data": "\x03"})
        command(socket, "printf 'INTERRUPTED\\n'")
        receive_until(socket, "INTERRUPTED\r\n")
        command(socket, "printf '\\033[31mTAIL_MARKER\\033[0m\\n'")
        receive_until(socket, "TAIL_MARKER\x1b[0m")
        shell = w.app.state.terminals.shells["cs101-01"]
        pid = shell.process.pid
        prompt, _ = w.app.state.tutor.prompt("cs101-01", 0, "why?", None)
        tail = json.loads(prompt)["terminal_tail"]
        assert "TAIL_MARKER" in tail and "\x1b" not in tail
    with w.client.websocket_connect(URL, headers=HEADERS) as socket:
        socket.send_json(AUTH)
        first = socket.receive_json()
        assert "TAIL_MARKER" in first["data"]
        assert w.app.state.terminals.shells["cs101-01"].process.pid == pid


def test_idle_cleanup_kills_job_groups(terminal_workspace: SimpleNamespace, monkeypatch: pytest.MonkeyPatch) -> None:
    """Expiry kills even HUP-resistant children and reaps the shell."""
    monkeypatch.setattr(terminal, "IDLE_TIMEOUT", 0.1)
    w = terminal_workspace
    with w.client.websocket_connect(URL, headers=HEADERS) as socket:
        socket.send_json(AUTH)
        command(socket, "stty -echo; printf 'READY\\n'")
        receive_until(socket, "READY\r\n")
        command(socket, "bash -c 'trap \"\" HUP; echo CHILD:$$; exec sleep 30' &")
        receive_until(socket, "CHILD:")
        shell = w.app.state.terminals.shells["cs101-01"]
        time.sleep(0.3)
        groups = shell.job_groups() | {shell.process.pid}
        assert len(groups) >= 2
    deadline = time.monotonic() + 5
    while w.app.state.terminals.shells and time.monotonic() < deadline:
        time.sleep(0.05)
    assert not w.app.state.terminals.shells
    assert shell.process.returncode is not None
    for group in groups:
        with pytest.raises(ProcessLookupError):
            os.killpg(group, 0)


def test_shutdown_and_exit(terminal_workspace: SimpleNamespace) -> None:
    """Explicit server shutdown also cleans an attached shell and announces its exit."""
    w = terminal_workspace
    with w.client.websocket_connect(URL, headers=HEADERS) as socket:
        socket.send_json(AUTH)
        command(socket, "printf 'READY\\n'")
        receive_until(socket, "READY\r\n")
        shell = w.app.state.terminals.shells["cs101-01"]
        w.client.portal.call(w.app.state.terminals.shutdown)
        while True:
            frame = socket.receive_json()
            if frame["type"] == "exit":
                assert isinstance(frame["code"], int)
                break
        with pytest.raises(ProcessLookupError):
            os.killpg(shell.process.pid, 0)


def test_utf8_and_ansi_bounds() -> None:
    """Split UTF-8 and escape sequences never leak or break bounded buffers."""
    decoder = terminal.codecs.getincrementaldecoder("utf-8")(errors="replace")
    assert decoder.decode(b"\xe2") == ""
    assert decoder.decode(b"\x82\xac") == "€"
    assert decoder.decode(b"\xff") == "�"
    plain = terminal.PlainOutput()
    for part in ("a\x1b[3", "1mred\x1b[0m", "\x1b]0;secret", "\x07z"):
        plain.feed(part)
    assert plain.tail == "aredz"
    plain.feed("é" * 20000)
    assert len(plain.tail.encode()) <= terminal.TAIL_LIMIT
    assert len(terminal.byte_tail("€" * 40000, terminal.REPLAY_LIMIT).encode()) <= terminal.REPLAY_LIMIT
