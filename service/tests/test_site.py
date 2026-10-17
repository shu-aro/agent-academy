"""The built site loads without the token; /api stays locked; nothing escapes the site folder."""
from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from academy.api import create_app

MISSIONS = Path(__file__).resolve().parents[2] / "missions"
TOKEN = "test-token"


@pytest.fixture
def site(tmp_path: Path) -> Iterator[TestClient]:
    web = tmp_path / "dist"
    (web / "assets").mkdir(parents=True)
    (web / "index.html").write_text("<!doctype html><title>Academy</title>")
    (web / "assets" / "app.js").write_text("console.log('hi')")
    (tmp_path / "secret.txt").write_text("not for the browser")
    app = create_app(db_path=tmp_path / "a.sqlite", data_dir=tmp_path, missions_dir=MISSIONS, token=TOKEN, web_dir=web)
    with TestClient(app, base_url="http://127.0.0.1:8765") as client:
        yield client


def test_pages_load_without_the_token(site: TestClient) -> None:
    home = site.get("/")
    assert home.status_code == 200 and "<title>Academy</title>" in home.text
    assert home.headers["x-frame-options"] == "DENY" and home.headers["cache-control"] == "no-store"
    asset = site.get("/assets/app.js")
    assert asset.status_code == 200 and "immutable" in asset.headers["cache-control"]


def test_unknown_page_paths_get_the_app_shell(site: TestClient) -> None:
    assert "<title>Academy</title>" in site.get("/chart").text


def test_api_still_needs_the_token(site: TestClient) -> None:
    assert site.get("/api/resume").status_code == 401
    assert site.get("/api/nothing-here", headers={"X-Academy-Token": TOKEN}).json() == {"error": "not found"}


def test_foreign_hosts_are_refused_on_pages_too(site: TestClient) -> None:
    assert site.get("/", headers={"Host": "evil.example"}).status_code == 403


def test_nothing_outside_the_site_folder_is_served(site: TestClient) -> None:
    for path in ("/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"):
        response = site.get(path)
        assert "not for the browser" not in response.text, path


def test_writes_to_pages_still_need_the_token(site: TestClient) -> None:
    assert site.post("/").status_code == 401
