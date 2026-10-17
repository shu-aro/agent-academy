"""Authored lesson parsing, including malformed content and fixture boundaries."""
from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from academy.lessons import index_lessons, parse_lesson, valid_id

COURSE = Path(__file__).resolve().parents[2] / "course"
SOURCE = COURSE / "cs101/01-worth-a-look"


def test_every_lesson_parses_and_lesson_one_shapes() -> None:
    """Parse the real course corpus and freeze the frontend's first-lesson contract."""
    lessons = index_lessons(COURSE)
    assert len(lessons) == len(list(COURSE.glob("*/*/manifest.json")))
    lesson = lessons["cs101-01"]
    assert len(lesson.steps) == 11
    assert [s["index"] for s in lesson.steps] == list(range(11))
    assert [[b["kind"] for b in s["blocks"]] for s in lesson.steps] == [
        ["md", "cards", "md"], ["md", "choose"], ["md", "write"],
        ["md", "python", "md", "deeper"], ["setup", "md", "predict", "md", "shell", "deeper"],
        ["md", "python", "md", "predict", "md", "deeper"], ["md", "predict", "md", "deeper"],
        ["md", "signal", "md", "task"], ["md", "check", "md", "deeper"], ["md", "text", "md"],
        ["md", "map"],
    ]
    assert lesson.commands() == ["python3 scout.py"]
    assert set(lesson.answer_blocks()) == {"gut_picks", "gut_rule", "s4-p1", "s5-p1", "s6-p1", "my_signal"}
    assert lesson.steps[2]["blocks"][1]["placeholder"] == "They're worth a look because..."
    check = lesson.steps[8]["blocks"][1]
    assert check["checks"] == [{"id": "decides", "role": "graded"}, {"id": "gut_agreement", "role": "compare"}]


def test_separator_inside_fence_and_prediction_numbers(tmp_path: Path) -> None:
    """Only unfenced separators create steps, and prediction ids restart per step."""
    (tmp_path / "lesson.md").write_text(
        '---\nid: ignored\n---\n## First\nBefore\n```text\na\n---\nb\n```\nAfter\n'
        '```predict\nOne?\n```\n```predict\nTwo?\n```\n---\n## Second\n```predict\nThree?\n```\n'
    )
    steps = parse_lesson(tmp_path, {})
    assert len(steps) == 2
    assert steps[0]["blocks"][1] == {"kind": "text", "code": "a\n---\nb"}
    assert steps[0]["blocks"][-1]["id"] == "s0-p2"
    assert steps[1]["blocks"][0]["id"] == "s1-p1"


@pytest.mark.parametrize("body", [
    '## Title\n```unknown\n```', '## Title\n```write\n```',
    '## Title\n```write save=x wrong=y\n```', '## Title\n```python\nopen',
    'No title', '---\nunclosed', '## Title\n```shell\npython3 scout.py; whoami\n```',
    '## Title\n```cards ../updates.json\n```',
])
def test_invalid_content_rejected(tmp_path: Path, body: str) -> None:
    """Unknown kinds, unsafe commands, and escaping fixtures are authoring errors."""
    (tmp_path / "lesson.md").write_text(body)
    with pytest.raises(ValueError):
        parse_lesson(tmp_path, {"targets": ["scout.py"], "learner_repo": "~/builds/scout"})


def test_duplicate_ids_and_symlink_fixtures_rejected(tmp_path: Path) -> None:
    """Ambiguous ids and fixture aliases fail before any lesson is served."""
    first = tmp_path / "cs101/one"
    shutil.copytree(SOURCE, first)
    shutil.copytree(SOURCE, tmp_path / "cs101/two")
    with pytest.raises(ValueError, match="duplicate"):
        index_lessons(tmp_path)
    shutil.rmtree(tmp_path / "cs101/two")
    fixture = first / "fixtures/updates.json"
    fixture.unlink()
    fixture.symlink_to(SOURCE / "fixtures/updates.json")
    with pytest.raises(ValueError, match="symlink"):
        index_lessons(tmp_path)


def test_id_bounds() -> None:
    """Reject traversal, uppercase, empty parts and oversized ids."""
    assert valid_id("cs101-01") and valid_id("a" * 40)
    assert all(not valid_id(s) for s in ("../a", "a--b", "A", "", "a\n", "a" * 41))


def test_duplicate_fixture_numbers_rejected(tmp_path: Path) -> None:
    """Answer controls require an unambiguous update-number set."""
    folder = tmp_path / "cs101/one"
    shutil.copytree(SOURCE, folder)
    (folder / "fixtures/updates.json").write_text(json.dumps([{"n": 1}, {"n": 1}]))
    with pytest.raises(ValueError, match="distinct"):
        index_lessons(tmp_path)


def test_lesson_two_policy_block() -> None:
    """Lesson 2's policy table parses with its verdicts and age field."""
    lesson = index_lessons(COURSE)["cs101-02"]
    assert len(lesson.steps) == 9
    policy = next(b for b in lesson.blocks() if b["kind"] == "policy")
    assert {k: policy[k] for k in ("kind", "save", "rows", "cols", "verdicts", "fresh", "src")} == {
        "kind": "policy", "save": "policy", "rows": "has_source", "cols": "is_repost",
        "verdicts": ["Worth a look", "Needs a source", "Skip for now"], "fresh": "days_ago", "src": "fixtures/updates.json"}
    assert [u["n"] for u in policy["items"]] == [1, 2, 3, 4, 5, 6]


def test_cross_lesson_answers_must_exist(tmp_path: Path) -> None:
    """A check may read an earlier lesson's answer, but only one that lesson actually declares."""
    course = tmp_path / "course"
    shutil.copytree(COURSE, course)
    manifest = course / "cs101/02-rules-that-compete/manifest.json"
    data = json.loads(manifest.read_text())
    data["checks"][2]["state"] = ["cs101-01:no_such_answer"]
    manifest.write_text(json.dumps(data))
    with pytest.raises(ValueError, match="unknown answer"):
        index_lessons(course)


def test_lesson_three_decide_block() -> None:
    """Lesson 3's no-date decision parses with its prompt-free options, and its update 4 has no date."""
    lesson = index_lessons(COURSE)["cs101-03"]
    assert len(lesson.steps) == 10
    decide = next(b for b in lesson.blocks() if b["kind"] == "decide")
    assert decide["save"] == "no_date" and decide["options"] == [
        "Too old to bother: skip it", "Judge it by my table anyway", "Mark it Needs a source"]
    cards = next(b for b in lesson.blocks() if b["kind"] == "cards")
    assert "days_ago" not in next(u for u in cards["items"] if u["n"] == 4)
