"""Tests for changelog parsing."""

from __future__ import annotations

from academy.research.changelog import parse_changelog


def test_entry_count() -> None:
    """There are 39 changelog entries in the fixture."""
    from pathlib import Path

    html = Path(__file__).parent / "fixtures" / "heyclicky_changelog.html"
    content = html.read_text()
    entries = parse_changelog(content)
    assert len(entries) == 39


def test_newest_entry() -> None:
    """The newest entry (first in order) has the expected values."""
    from pathlib import Path

    html = Path(__file__).parent / "fixtures" / "heyclicky_changelog.html"
    content = html.read_text()
    entries = parse_changelog(content)
    assert len(entries) > 0
    entry = entries[0]
    assert entry.version == "v1.0.53"
    assert entry.date == "2026-10-02"
    assert entry.title == "Several accounts per app, and a pile of fixes"
    assert entry.locator == "v1.0.53 (2026-10-02)"
    assert len(entry.items) >= 5
    assert entry.items[0].startswith("Connect several accounts of one app")


def test_oldest_entry() -> None:
    """The oldest entry (last in order) has the expected values."""
    from pathlib import Path

    html = Path(__file__).parent / "fixtures" / "heyclicky_changelog.html"
    content = html.read_text()
    entries = parse_changelog(content)
    assert len(entries) == 39
    entry = entries[-1]
    assert entry.version == "v1.0"
    assert entry.date == "2026-04-06"
    assert entry.title == "Introducing HeyClicky"


def test_order_and_uniqueness() -> None:
    """Dates are non-null and never increase, and versions are unique."""
    from pathlib import Path

    html = Path(__file__).parent / "fixtures" / "heyclicky_changelog.html"
    content = html.read_text()
    entries = parse_changelog(content)
    assert len(entries) == 39
    versions = set()
    last_date = None
    for i, entry in enumerate(entries):
        versions.add(entry.version)
        assert entry.date is not None, f"Entry {i} has null date"
        if last_date is not None:
            assert entry.date <= last_date, f"Date increased at entry {i}: {entry.date} > {last_date}"
        last_date = entry.date
    assert len(versions) == 39


def test_intro_present() -> None:
    """Entry 0's intro starts with the expected text."""
    from pathlib import Path

    html = Path(__file__).parent / "fixtures" / "heyclicky_changelog.html"
    content = html.read_text()
    entries = parse_changelog(content)
    assert len(entries) > 0
    entry = entries[0]
    assert entry.intro.startswith("You can now connect more than one account")


def test_no_entries() -> None:
    """Parse returns empty list when no entries found."""
    result = parse_changelog("<html><body><p>nothing</p></body></html>")
    assert result == []


def test_unparseable_date() -> None:
    """Unparseable date gives None date and undated locator."""
    snippet = (
        '<article class="cl-entry">'
        '<div class="cl-aside"><span class="cl-version">v1.0.1</span>'
        '<span class="cl-date">Sometime soon</span></div>'
        '<div class="cl-body"><h2 class="cl-title">Test</h2>'
        '<p class="cl-intro">Intro</p>'
        '<div class="cl-group"><h3 class="cl-group-head">group</h3>'
        '<ul class="cl-items"><li>item1</li></ul></div></div></article>'
    )
    entries = parse_changelog(snippet)
    assert len(entries) == 1
    entry = entries[0]
    assert entry.date is None
    assert entry.date_text == "Sometime soon"
    assert entry.locator.endswith("(undated)")
