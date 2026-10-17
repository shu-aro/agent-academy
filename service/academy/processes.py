"""Bounded child processes, including their descendants and output pipes."""
from __future__ import annotations

import os
import selectors
import signal
import subprocess
import time
from pathlib import Path

OUTPUT_LIMIT = 64 * 1024


def stop_group(pid: int) -> None:
    """Stop a process session, including children that outlive their parent."""
    try:
        os.killpg(pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


def run_bounded(argv: list[str], *, cwd: Path, env: dict[str, str], timeout: float,
                limit: int = OUTPUT_LIMIT) -> dict:
    """Drain both pipes without unbounded buffering; kill the whole session on expiry."""
    started = time.monotonic()
    output = {"stdout": bytearray(), "stderr": bytearray()}
    timed_out = False
    with subprocess.Popen(argv, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                          start_new_session=True) as process:
        try:
            with selectors.DefaultSelector() as selector:
                for name in output:
                    pipe = getattr(process, name)
                    os.set_blocking(pipe.fileno(), False)
                    selector.register(pipe, selectors.EVENT_READ, name)
                while selector.get_map() or process.poll() is None:
                    if time.monotonic() - started >= timeout:
                        timed_out = True
                        stop_group(process.pid)
                    elif process.poll() is not None:
                        stop_group(process.pid)
                    for key, _ in selector.select(0.02):
                        chunk = os.read(key.fileobj.fileno(), 65536)
                        if not chunk:
                            selector.unregister(key.fileobj)
                        else:
                            buffer = output[key.data]
                            buffer.extend(chunk[:max(0, limit - len(buffer))])
                process.wait()
        finally:
            stop_group(process.pid)
            process.wait()
    return {
        "exit_code": process.returncode,
        "stdout": output["stdout"].decode("utf-8", errors="ignore"),
        "stderr": output["stderr"].decode("utf-8", errors="ignore"),
        "duration_ms": round((time.monotonic() - started) * 1000),
        "timed_out": timed_out,
    }
