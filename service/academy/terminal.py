"""Authenticated, reconnectable local shells over controlling pseudo-terminals."""
from __future__ import annotations

import asyncio
import codecs
import contextlib
import fcntl
import hmac
import os
import re
import signal
import struct
import subprocess
import sys
import termios
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from academy.lesson_engine import LessonEngine, LessonError

AUTH_TIMEOUT = 3.0
IDLE_TIMEOUT = 60.0
REPLAY_LIMIT = 64 * 1024
TAIL_LIMIT = 16 * 1024
# Run terminal setup in a fresh interpreter, never a preexec_fn in the threaded server.
CHILD = "import os,fcntl,termios,sys; fcntl.ioctl(0,termios.TIOCSCTTY,0); os.execv(sys.argv[1],[sys.argv[1],'-l'])"


def byte_tail(text: str, limit: int) -> str:
    """Keep a UTF-8 suffix without splitting a character."""
    return text.encode("utf-8")[-limit:].decode("utf-8", errors="ignore")


class PlainOutput:
    """Strip ANSI sequences even when an escape arrives across several reads."""

    def __init__(self) -> None:
        self.state = "text"
        self.tail = ""

    def feed(self, text: str) -> None:
        """Append printable output while consuming CSI, OSC and other escape sequences."""
        out = []
        for char in text:
            if self.state == "text":
                if char == "\x1b":
                    self.state = "escape"
                elif char in "\n\r\t" or ord(char) >= 32:
                    out.append(char)
            elif self.state == "escape":
                self.state = {"[": "csi", "]": "string", "P": "string", "^": "string", "_": "string"}.get(char, "text")
                if char in "()*+":
                    self.state = "charset"
            elif self.state == "csi":
                if "@" <= char <= "~":
                    self.state = "text"
            elif self.state == "string":
                if char == "\x07":
                    self.state = "text"
                elif char == "\x1b":
                    self.state = "string_end"
            elif self.state == "string_end":
                self.state = "text" if char == "\\" else "string"
            else:
                self.state = "text"
        self.tail = byte_tail(self.tail + "".join(out), TAIL_LIMIT)


class Shell:
    """Own a shell, its output buffers and every attached page."""

    def __init__(self, folder: Path) -> None:
        self.loop = asyncio.get_running_loop()
        self.master, slave = os.openpty()
        self.tty = os.ttyname(slave)
        env = {key: value for key, value in os.environ.items() if not key.startswith("ACADEMY_")}
        env.update(TERM="xterm-256color", COLORTERM="truecolor")
        try:
            self.process = subprocess.Popen(
                [sys.executable, "-c", CHILD, env.get("SHELL") or "/bin/zsh"], cwd=folder, env=env,
                stdin=slave, stdout=slave, stderr=slave, start_new_session=True, close_fds=True,
            )
        except BaseException:
            os.close(self.master)
            raise
        finally:
            os.close(slave)
        os.set_blocking(self.master, False)
        self.decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
        self.replay = ""
        self.plain = PlainOutput()
        self.pages: set[asyncio.Queue] = set()
        self.exit_code: int | None = None
        self.stopping: asyncio.Task | None = None
        self.idle: asyncio.Task | None = None
        self.write_lock = asyncio.Lock()
        self.groups = {self.process.pid}
        self.loop.add_reader(self.master, self.read)
        self.watcher = asyncio.create_task(self.watch())

    def publish(self, frame: dict) -> None:
        """Queue a frame, disconnecting a page that stops consuming output."""
        for queue in tuple(self.pages):
            if queue.full():
                self.pages.remove(queue)
                while not queue.empty():
                    queue.get_nowait()
                queue.put_nowait({"type": "disconnect"})
            else:
                queue.put_nowait(frame)

    def record(self, text: str) -> None:
        """Retain bounded replay and plain text, and deliver new output."""
        if text:
            self.replay = byte_tail(self.replay + text, REPLAY_LIMIT)
            self.plain.feed(text)
            self.publish({"type": "output", "data": text})

    def read(self) -> None:
        """Drain one ready PTY chunk without blocking the event loop."""
        try:
            data = os.read(self.master, 16384)
        except BlockingIOError:
            return
        except OSError:
            data = b""
        if data:
            self.record(self.decoder.decode(data))
        else:
            self.loop.remove_reader(self.master)

    def job_groups(self) -> set[int]:
        """Find job-control groups still attached to this controlling terminal."""
        result = subprocess.run(["/bin/ps", "-t", self.tty.removeprefix("/dev/"), "-o", "pgid="],
                                capture_output=True, text=True, check=False)
        return {int(value) for value in result.stdout.split() if value.isdigit() and int(value) > 1}

    async def watch(self) -> None:
        """Remember job groups and clean up remaining jobs when the shell exits."""
        while self.process.poll() is None:
            self.groups = {self.process.pid} | await asyncio.to_thread(self.job_groups)
            await asyncio.sleep(0.2)
        await self.stop()

    def resize(self, cols: int, rows: int) -> None:
        """Set the PTY size within the supported bounds."""
        fcntl.ioctl(self.master, termios.TIOCSWINSZ,
                    struct.pack("HHHH", max(2, min(rows, 500)), max(2, min(cols, 500)), 0, 0))

    async def input(self, data: str) -> None:
        """Write all input, yielding when the PTY's input buffer is full."""
        async with self.write_lock:
            pending = data.encode("utf-8")
            while pending and not self.stopping:
                try:
                    pending = pending[os.write(self.master, pending):]
                except BlockingIOError:
                    await asyncio.sleep(0.01)

    async def stop(self) -> None:
        """Finish cleanup even if the socket or its caller is cancelled."""
        if self.stopping is None:
            self.stopping = asyncio.create_task(self._stop())
        await asyncio.shield(self.stopping)

    async def _stop(self) -> None:
        """Hang up every shell job, kill survivors after one second and reap the shell."""
        self.groups.update(await asyncio.to_thread(self.job_groups))
        for group in self.groups:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(group, signal.SIGHUP)
        await asyncio.sleep(1)
        for group in self.groups:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(group, signal.SIGKILL)
        code = await asyncio.to_thread(self.process.wait)
        # Drain the final output before closing the descriptor and announcing exit.
        self.read()
        self.record(self.decoder.decode(b"", final=True))
        self.loop.remove_reader(self.master)
        os.close(self.master)
        self.exit_code = code
        self.publish({"type": "exit", "code": code})


class Terminals:
    """Keep one shell per lesson and release it after the reconnect window."""

    def __init__(self, engine: LessonEngine) -> None:
        self.engine = engine
        self.shells: dict[str, Shell] = {}
        self.lock = asyncio.Lock()
        self.closed = False

    def tail(self, lid: str) -> str:
        """Return the last four KB of plain terminal context for the tutor."""
        shell = self.shells.get(lid)
        return byte_tail(shell.plain.tail, 4096) if shell else ""

    async def attach(self, lid: str) -> tuple[Shell, asyncio.Queue]:
        """Attach with replay queued before any live output can arrive."""
        async with self.lock:
            if self.closed:
                raise LessonError(409, "the server is shutting down")
            folder = self.engine.repo(lid)
            if not folder.is_dir():
                raise LessonError(409, "set up the project first")
            shell = self.shells.get(lid)
            if shell is None:
                shell = self.shells[lid] = Shell(folder)
            if shell.idle:
                shell.idle.cancel()
                shell.idle = None
            queue: asyncio.Queue = asyncio.Queue(maxsize=128)
            queue.put_nowait({"type": "output", "data": shell.replay})
            if shell.exit_code is not None:
                queue.put_nowait({"type": "exit", "code": shell.exit_code})
            shell.pages.add(queue)
            return shell, queue

    def detach(self, lid: str, shell: Shell, queue: asyncio.Queue) -> None:
        """Begin the grace period once the final page disconnects."""
        shell.pages.discard(queue)
        if not shell.pages and not self.closed and shell.idle is None:
            shell.idle = asyncio.create_task(self.expire(lid, shell))

    async def expire(self, lid: str, shell: Shell) -> None:
        """Stop an idle shell and remove it only after cleanup completes."""
        await asyncio.sleep(IDLE_TIMEOUT)
        async with self.lock:
            await shell.stop()
            if self.shells.get(lid) is shell:
                del self.shells[lid]

    async def shutdown(self) -> None:
        """Wait for all shell cleanup when the server shuts down."""
        self.closed = True
        for shell in self.shells.values():
            if shell.idle:
                shell.idle.cancel()
        await asyncio.gather(*(shell.stop() for shell in self.shells.values()))
        await asyncio.gather(*(shell.watcher for shell in self.shells.values()))


def allowed_headers(socket: WebSocket) -> bool:
    """Allow only explicit loopback hosts and app or development origins."""
    host = socket.headers.get("host", "")
    match = re.fullmatch(r"(127\.0\.0\.1|localhost):([0-9]{1,5})", host)
    if match is None or not 1 <= int(match[2]) <= 65535:
        return False
    port = match[2]
    return socket.headers.get("origin") in {
        f"http://127.0.0.1:{port}", f"http://localhost:{port}",
        "http://127.0.0.1:5173", "http://127.0.0.1:5174",
    }


async def receive_input(socket: WebSocket, shell: Shell) -> None:
    """Validate client frames before forwarding input or resizing."""
    while True:
        frame = await socket.receive_json()
        if not isinstance(frame, dict):
            raise TypeError("expected an object")
        if frame.get("type") == "input" and isinstance(frame.get("data"), str):
            if len(frame["data"]) > 65536:
                raise ValueError("input too large")
            await shell.input(frame["data"])
        elif frame.get("type") == "resize" and all(type(frame.get(k)) is int for k in ("cols", "rows")):
            shell.resize(frame["cols"], frame["rows"])
        else:
            raise ValueError("unknown terminal frame")


async def send_output(socket: WebSocket, queue: asyncio.Queue) -> None:
    """Send replay and live output in order, then finish on exit."""
    while True:
        frame = await queue.get()
        if frame["type"] == "disconnect":
            await socket.close(code=1013, reason="terminal output is arriving too quickly; reconnect")
            return
        await socket.send_json(frame)
        if frame["type"] == "exit":
            await socket.close(code=1000)
            return


def install_terminal_route(app: FastAPI, token: str, manager: Terminals) -> None:
    """Authenticate the WebSocket itself before allowing a shell to spawn."""
    @app.websocket("/api/lessons/{lid}/terminal")
    async def terminal(socket: WebSocket, lid: str) -> None:
        """Reject foreign pages and require an auth frame within three seconds."""
        if not allowed_headers(socket):
            await socket.close(code=4403)
            return
        await socket.accept()
        try:
            frame = await asyncio.wait_for(socket.receive_json(), timeout=AUTH_TIMEOUT)
            valid = (not socket.query_params and isinstance(frame, dict) and frame.get("type") == "auth"
                     and isinstance(frame.get("token"), str)
                     and hmac.compare_digest(frame["token"].encode(), token.encode()))
        except (TimeoutError, ValueError, WebSocketDisconnect, KeyError):
            valid = False
        if not valid:
            with contextlib.suppress(RuntimeError):
                await socket.close(code=4401)
            return
        try:
            shell, queue = await manager.attach(lid)
        except (LessonError, OSError) as exc:
            await socket.close(code=4409, reason=str(exc)[:120])
            return
        tasks = [asyncio.create_task(receive_input(socket, shell)), asyncio.create_task(send_output(socket, queue))]
        try:
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()
        except (WebSocketDisconnect, OSError):
            pass
        except (ValueError, TypeError, KeyError):
            await socket.close(code=4400, reason="invalid terminal frame")
        finally:
            manager.detach(lid, shell, queue)
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
