"""Content checks for every mission: the manifest, its markdown and the concept catalog must agree.

A typo in a mission's content should fail here, not break the mission screen.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

MISSIONS = Path(__file__).resolve().parents[2] / "missions"
CATALOG = json.loads((MISSIONS / "concepts.json").read_text(encoding="utf-8"))
CONCEPTS = {c["id"]: c for c in CATALOG["concepts"]}
MISSION_DIRS = sorted(p.parent for p in MISSIONS.glob("*/manifest.json"))


def headings(markdown: str) -> list[str]:
    """Every level-two heading in a mission's markdown, exactly as written."""
    return [m.group(1).strip() for m in re.finditer(r"^## (.+)$", markdown, flags=re.MULTILINE)]


@pytest.mark.parametrize("folder", MISSION_DIRS, ids=lambda p: p.name)
def test_manifest_and_markdown_agree(folder: Path) -> None:
    """The id, title line, steps and hint ladders all point at things that exist."""
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    markdown = (folder / "mission.md").read_text(encoding="utf-8")
    assert manifest["id"] == folder.name
    assert markdown.startswith(f"# Mission {manifest['number']} · {manifest['title']}")
    assert manifest["summary"].strip()
    sections = headings(markdown)
    steps = manifest["steps"]
    assert steps, "a mission needs at least one step"
    for step in steps:
        assert step["section"] in sections, f"step {step['section']!r} has no matching ## heading"
    check_ids = {c["id"] for c in manifest["checks"]}
    for name, ladder in manifest.get("hints", {}).items():
        assert name in check_ids, f"hints for unknown check {name!r}"
        assert ladder and all(rung.strip() for rung in ladder)
    for step in steps:
        if "hints" in step:
            assert step["hints"] in manifest.get("hints", {}), f"step hints {step['hints']!r} have no ladder"
    assert any(step.get("check") for step in steps), "some step must show the check panel"


@pytest.mark.parametrize("folder", MISSION_DIRS, ids=lambda p: p.name)
def test_concepts_and_evidence_resolve(folder: Path) -> None:
    """Every concept a mission teaches is in the catalog, and every check evidence comes from a real check."""
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    for concept in manifest["concepts"]:
        assert concept in CONCEPTS, f"{concept!r} is missing from missions/concepts.json"
    check_ids = {c["id"] for c in manifest["checks"]}
    for entry in manifest.get("evidence", []):
        assert entry["concept"] in manifest["concepts"]
        if entry["kind"] == "check":
            assert entry["from"] in check_ids


def test_catalog_is_consistent() -> None:
    """Concept ids and chart ids are unique, and every prerequisite is itself a concept."""
    ids = [c["id"] for c in CATALOG["concepts"]]
    chart_ids = [c["chart_id"] for c in CATALOG["concepts"]]
    assert len(ids) == len(set(ids)) and len(chart_ids) == len(set(chart_ids))
    for concept in CATALOG["concepts"]:
        assert concept["course"] in CATALOG["courses"]
        for required in concept["requires"]:
            assert required in CONCEPTS
