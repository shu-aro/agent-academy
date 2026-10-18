"""Workspace routes enforce the engine's file boundaries and edit versions."""
from pathlib import Path
from types import SimpleNamespace

import pytest

PREFIX = "/api/lessons/cs101-01/workspace"


def test_create_read_conflict(workspace: SimpleNamespace) -> None:
    """A new nested file saves, reads back and refuses a stale writer."""
    client = workspace.client
    assert client.get(PREFIX).json()["exists"] is False
    assert client.put(PREFIX + "/file", json={"path": "new/a.py", "text": "x"}).status_code == 409
    client.post("/api/lessons/cs101-01/setup")
    assert client.put(PREFIX + "/file", json={"path": "new/a.py", "text": "print('hello')"}).status_code == 200
    body = client.get(PREFIX + "/file", params={"path": "new/a.py"}).json()
    assert body["text"] == "print('hello')"
    saved = client.put(PREFIX + "/file", json={"path": "new/a.py", "text": "new", "base_mtime": body["mtime"]})
    assert saved.status_code == 200
    conflict = client.put(PREFIX + "/file", json={"path": "new/a.py", "text": "lost", "base_mtime": body["mtime"]})
    assert conflict.status_code == 409 and set(conflict.json()) == {"error"}
    assert (workspace.repo / "new/a.py").read_text() == "new"
    assert "new/a.py" in {item["path"] for item in client.get(PREFIX).json()["entries"]}


@pytest.mark.parametrize("path", ["../outside", "/etc/passwd", ".git/config", "__pycache__/x", ".venv/x",
                                  "node_modules/x", ".pytest_cache/x", ".mypy_cache/x", ".ruff_cache/x"])
def test_forbidden_paths(workspace: SimpleNamespace, path: str) -> None:
    """Both read and write reject traversal and excluded folders with the existing error shape."""
    workspace.client.post("/api/lessons/cs101-01/setup")
    for response in (workspace.client.get(PREFIX + "/file", params={"path": path}),
                     workspace.client.put(PREFIX + "/file", json={"path": path, "text": "bad"})):
        assert response.status_code == 422 and set(response.json()) == {"error"}


def test_symlinks_and_tree(workspace: SimpleNamespace, tmp_path: Path) -> None:
    """The explorer omits symlinks and caches and file routes never follow them."""
    workspace.client.post("/api/lessons/cs101-01/setup")
    outside = tmp_path / "outside"
    outside.write_text("keep")
    (workspace.repo / "link").symlink_to(outside)
    (workspace.repo / "folder").symlink_to(tmp_path, target_is_directory=True)
    for name in workspace.engine.SKIP:
        (workspace.repo / name).mkdir()
        (workspace.repo / name / "hidden").write_text("hidden")
    paths = {item["path"] for item in workspace.client.get(PREFIX).json()["entries"]}
    assert paths == {"scout.py"}
    for path in ("link", "folder/outside"):
        assert workspace.client.get(PREFIX + "/file", params={"path": path}).status_code == 422
        assert workspace.client.put(PREFIX + "/file", json={"path": path, "text": "lost"}).status_code == 422
    assert outside.read_text() == "keep"


def test_text_limits(workspace: SimpleNamespace) -> None:
    """Reads and writes reject oversized and non-UTF-8 files."""
    workspace.client.post("/api/lessons/cs101-01/setup")
    for content in (b"x" * (102400 + 1), b"\xff"):
        (workspace.repo / "bad").write_bytes(content)
        assert workspace.client.get(PREFIX + "/file", params={"path": "bad"}).status_code == 422
    for text in ("é" * 51201, "\ud800"):
        assert workspace.client.put(PREFIX + "/file", json={"path": "bad", "text": text}).status_code == 422
