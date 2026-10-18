"""Isolated learner homes shared by the lesson API and fake-CLI tutor tests."""
from __future__ import annotations

import shutil
import uuid
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from academy.api import create_app

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def workspace(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    """Use a disposable HOME outside OS temp roots, as the production sandbox requires. Tests never reach a real
    model: the Codex fallback is off unless a test installs a fake Codex."""
    from academy.tutor import Tutor

    monkeypatch.setattr(Tutor, "codex_binary", staticmethod(lambda: None))
    home = Path.home() / "Library/Caches" / ("academy-test-" + uuid.uuid4().hex)
    home.mkdir()
    monkeypatch.setenv("HOME", str(home))
    course = tmp_path / "course"
    shutil.copytree(ROOT / "course", course)
    app = create_app(db_path=tmp_path / "db.sqlite", data_dir=tmp_path / "data",
                     missions_dir=ROOT / "missions", course_dir=course, token="local-test-session",
                     tutor_enabled=False)
    try:
        with TestClient(app, base_url="http://127.0.0.1",
                        headers={"X-Academy-Token": "local-test-session"}) as client:
            yield SimpleNamespace(home=home, repo=home / "builds/scout", course=course, client=client,
                                  app=app, engine=app.state.lesson_engine, db=tmp_path / "db.sqlite")
    finally:
        shutil.rmtree(home)
