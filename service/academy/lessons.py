"""Parse authored lessons and validate their local resources before serving them."""
from __future__ import annotations

import json
import re
import shlex
from dataclasses import dataclass
from pathlib import Path
from typing import Any

LESSON_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
FENCE = re.compile(r"^(`{3,})(.*)$")


def valid_id(value: str) -> bool:
    """Accept only bounded, lowercase lesson identifiers."""
    return len(value) <= 40 and LESSON_ID.fullmatch(value) is not None


def relative_name(name: str) -> Path:
    """Reject absolute paths, traversal, and command-like target names."""
    if not isinstance(name, str):
        raise TypeError("relative path must be text")
    path = Path(name)
    if not name or path.is_absolute() or any(p in ("..", ".", "") for p in name.split("/")):
        raise ValueError(f"invalid relative path: {name}")
    if "\\" in name or "\x00" in name or name.startswith(("-", "~")):
        raise ValueError(f"invalid relative path: {name}")
    return path


def contained_file(root: Path, name: str) -> Path:
    """Resolve a regular file without permitting symlinks or an escape from root."""
    rel = relative_name(name)
    path = root / rel
    for part in (path, *path.parents):
        if part == root:
            break
        if part.is_symlink():
            raise ValueError(f"symlinks are not allowed: {name}")
    if not path.resolve().is_relative_to(root.resolve()) or not path.is_file():
        raise ValueError(f"missing or unsafe file: {name}")
    return path


def _args(header: str) -> tuple[str, list[str], dict[str, str]]:
    """Split a fence header, preserving quoted argument values."""
    words = shlex.split(header)
    if not words:
        raise ValueError("a fence needs a block kind")
    positional: list[str] = []
    named: dict[str, str] = {}
    for word in words[1:]:
        if "=" in word:
            key, value = word.split("=", 1)
            if not key or key in named:
                raise ValueError("duplicate or empty block argument")
            named[key] = value
        else:
            positional.append(word)
    return words[0], positional, named


def _fixture(folder: Path, src: str) -> Any:
    """Load a fixture from the lesson's own fixtures directory."""
    path = contained_file(folder, src)
    if not path.resolve().is_relative_to((folder / "fixtures").resolve()):
        raise ValueError("fixture path must be inside fixtures/")
    return json.loads(path.read_text(encoding="utf-8"))


def _commands(code: str, manifest: dict[str, Any]) -> list[str]:
    """Allow declared Python target commands and discard only the project's cd line."""
    commands = []
    for line in code.splitlines():
        command = line.strip()
        if not command:
            continue
        words = shlex.split(command)
        if len(words) == 2 and words[0] == "cd":
            if Path(words[1]).expanduser() != Path(manifest["learner_repo"]).expanduser():
                raise ValueError("shell block changes to an unexpected directory")
            continue
        if len(words) != 2 or words[0] != "python3" or words[1] not in manifest["targets"]:
            raise ValueError(f"unsupported lesson command: {command}")
        commands.append(command)
    return commands


def _block(header: str, code: str, folder: Path, manifest: dict[str, Any],
           index: int, prediction: int) -> dict[str, Any]:
    """Turn one fenced block into the JSON shape consumed by the lesson page."""
    kind, pos, args = _args(header)
    shapes = {
        "cards": (1, set(), set()), "choose": (1, {"save"}, {"save", "min_each"}),
        "write": (0, {"save"}, {"save", "placeholder"}),
        "python": (0, set(), set()), "text": (0, set(), set()), "shell": (0, set(), set()),
        "predict": (0, set(), set()), "deeper": (0, set(), set()), "setup": (1, set(), set()),
        "signal": (1, {"save"}, {"save"}), "task": (1, {"file"}, {"file"}),
        "map": (0, {"practised"}, {"practised"}),
        "policy": (1, {"save", "rows", "cols", "verdicts"}, {"save", "rows", "cols", "verdicts", "fresh"}),
        "decide": (0, {"save", "options"}, {"save", "options"}),
    }
    if kind == "check":
        checks = {c["id"]: c for c in manifest["checks"]}
        if not pos or args or any(cid not in checks for cid in pos):
            raise ValueError("check block needs known check ids")
        return {"kind": kind, "checks": [{"id": c, "role": checks[c].get("role", "graded")} for c in pos]}
    if kind not in shapes:
        raise ValueError(f"unknown block kind: {kind}")
    count, required, allowed = shapes[kind]
    if len(pos) != count or not required <= args.keys() or not args.keys() <= allowed:
        raise ValueError(f"invalid arguments for {kind}")
    if any(not args[k] for k in required):
        raise ValueError(f"empty required argument for {kind}")
    block: dict[str, Any] = {"kind": kind}
    if kind in {"cards", "choose", "signal", "policy"}:
        block.update(src=pos[0], items=_fixture(folder, pos[0]))
        if kind in {"choose", "signal", "policy"}:
            if not isinstance(block["items"], list) or any(not isinstance(item, dict) for item in block["items"]):
                raise ValueError("answer fixture must contain a list of records")
            numbers = [item.get("n") for item in block["items"]]
            if any(type(n) is not int for n in numbers) or len(set(numbers)) != len(numbers):
                raise ValueError("answer fixtures need distinct integer n fields")
    if kind in {"choose", "write", "signal", "policy", "decide"}:
        block["save"] = args["save"]
    if kind == "decide":
        options = args["options"].split("|")
        if len(options) < 2 or len(set(options)) != len(options) or any(not o.strip() for o in options):
            raise ValueError("decide needs two or more distinct options")
        block.update(options=options, prompt=code)
    if kind == "policy":
        verdicts = args["verdicts"].split("|")
        names = [args["rows"], args["cols"]] + ([args["fresh"]] if args.get("fresh") else [])
        if len(verdicts) < 2 or len(set(verdicts)) != len(verdicts) or any(not v.strip() for v in verdicts):
            raise ValueError("policy needs two or more distinct verdicts")
        if any(not n.isidentifier() for n in names) or len(set(names)) != len(names):
            raise ValueError("policy rows, cols and fresh must be distinct field names")
        block.update(rows=args["rows"], cols=args["cols"], verdicts=verdicts, fresh=args.get("fresh"))
    if kind == "choose":
        minimum = int(args.get("min_each", "0"))
        if minimum < 0 or 2 * minimum > len(block["items"]):
            raise ValueError("invalid min_each")
        block["min_each"] = minimum
    if kind == "write":
        block["placeholder"] = args.get("placeholder", "")
    if kind in {"python", "text", "shell"}:
        block["code"] = code
        if kind == "shell":
            block["commands"] = _commands(code, manifest)
    if kind == "predict":
        block.update(id=f"s{index}-p{prediction}", prompt=code)
    if kind == "deeper":
        block["text"] = code
    if kind in {"setup", "task"}:
        target = pos[0] if kind == "setup" else args["file"]
        if target not in manifest["targets"]:
            raise ValueError("block refers to an undeclared target")
        block["file"] = target
        if kind == "task":
            if pos[0] != "hands":
                raise ValueError("unsupported task zone")
            block.update(zone=pos[0], text=code)
    if kind == "map":
        concepts = args["practised"].split(",")
        if any(c not in manifest["concepts"] for c in concepts):
            raise ValueError("map block refers to an unknown concept")
        block["practised"] = concepts
    return block


def _step(lines: list[str], index: int, folder: Path, manifest: dict[str, Any]) -> dict[str, Any]:
    """Parse a titled step while preserving the order of prose and fences."""
    while lines and not lines[0].strip():
        lines.pop(0)
    if not lines or not lines[0].startswith("## "):
        raise ValueError("each lesson step must open with ## Title")
    title = lines[0][3:].strip()
    if not title:
        raise ValueError("step title is empty")
    blocks: list[dict[str, Any]] = []
    prose: list[str] = []
    i, prediction = 1, 0
    while i < len(lines):
        match = FENCE.fullmatch(lines[i])
        if not match:
            prose.append(lines[i])
            i += 1
            continue
        if text := "\n".join(prose).strip():
            blocks.append({"kind": "md", "text": text})
        prose = []
        fence, header = match.groups()
        i += 1
        content = []
        while i < len(lines) and lines[i].strip() != fence:
            content.append(lines[i])
            i += 1
        if i == len(lines):
            raise ValueError("unclosed lesson fence")
        if header.split(maxsplit=1)[0:1] == ["predict"]:
            prediction += 1
        blocks.append(_block(header, "\n".join(content).strip(), folder, manifest, index, prediction))
        i += 1
    if text := "\n".join(prose).strip():
        blocks.append({"kind": "md", "text": text})
    return {"index": index, "title": title, "blocks": blocks}


def parse_lesson(folder: Path, manifest: dict[str, Any]) -> list[dict[str, Any]]:
    """Split front matter and unfenced separators into ordered lesson steps."""
    lines = contained_file(folder, "lesson.md").read_text(encoding="utf-8").splitlines()
    if lines and lines[0] == "---":
        try:
            end = lines.index("---", 1)
        except ValueError as exc:
            raise ValueError("unclosed front matter") from exc
        lines = lines[end + 1:]
    groups: list[list[str]] = []
    current: list[str] = []
    fence: str | None = None
    for line in lines:
        match = FENCE.fullmatch(line)
        if fence is not None:
            if line.strip() == fence:
                fence = None
        elif match:
            fence = match.group(1)
        elif line == "---":
            if any(s.strip() for s in current):
                groups.append(current)
            current = []
            continue
        current.append(line)
    if fence:
        raise ValueError("unclosed lesson fence")
    if any(s.strip() for s in current):
        groups.append(current)
    if not groups:
        raise ValueError("lesson has no steps")
    return [_step(group, i, folder, manifest) for i, group in enumerate(groups)]


@dataclass(frozen=True)
class Lesson:
    """An indexed, validated lesson and its page representation."""

    folder: Path
    manifest: dict[str, Any]
    steps: list[dict[str, Any]]

    def blocks(self) -> list[dict[str, Any]]:
        """Return blocks in page order."""
        return [block for step in self.steps for block in step["blocks"]]

    def commands(self) -> list[str]:
        """Return only commands that appeared in validated shell blocks."""
        return [command for block in self.blocks() if block["kind"] == "shell" for command in block["commands"]]

    def answer_blocks(self) -> dict[str, dict[str, Any]]:
        """Index answer declarations, rejecting ambiguous duplicate names."""
        answers = {}
        for block in self.blocks():
            key = block.get("save", block.get("id") if block["kind"] == "predict" else None)
            if key is not None:
                if key in answers:
                    raise ValueError(f"duplicate answer key: {key}")
                answers[key] = block
        return answers


def index_lessons(course_dir: Path) -> dict[str, Lesson]:
    """Build the lesson index and fail immediately on malformed or duplicate content."""
    lessons = {}
    for path in sorted(course_dir.glob("*/*/manifest.json")):
        if not path.resolve().is_relative_to(course_dir.resolve()):
            raise ValueError("lesson escaped course directory")
        manifest = json.loads(path.read_text(encoding="utf-8"))
        lid = manifest.get("id", "")
        if not isinstance(lid, str) or not valid_id(lid) or lid in lessons:
            raise ValueError(f"invalid or duplicate lesson id: {lid}")
        for key in ("course", "title", "build", "learner_repo"):
            if not isinstance(manifest.get(key), str) or not manifest[key]:
                raise ValueError(f"lesson {lid} needs {key}")
        targets = manifest.get("targets")
        if (not isinstance(targets, list) or not targets or any(not isinstance(t, str) for t in targets)
                or len(set(targets)) != len(targets)):
            raise ValueError("lesson needs unique targets")
        for target in targets:
            relative_name(target)
        checks = manifest.get("checks", [])
        if not isinstance(checks, list) or any(not isinstance(c, dict) or not isinstance(c.get("id"), str)
                                             or not c["id"] for c in checks):
            raise ValueError("invalid lesson checks")
        if not isinstance(manifest.get("concepts"), dict):
            raise TypeError("lesson needs a concepts map")
        ids = [check["id"] for check in checks]
        if len(set(ids)) != len(ids) or any(c.get("role", "graded") not in {"graded", "compare"} for c in checks):
            raise ValueError("invalid lesson checks")
        lesson = Lesson(path.parent, manifest, parse_lesson(path.parent, manifest))
        answers = lesson.answer_blocks()
        for check in checks:
            if any(":" not in key and key not in answers for key in check.get("state", [])):
                raise ValueError("check refers to an undeclared answer")
        lessons[lid] = lesson
    # A check may read an answer from an earlier lesson, named "<lesson id>:<answer key>".
    for lid, lesson in lessons.items():
        for check in lesson.manifest.get("checks", []):
            for key in check.get("state", []):
                if ":" in key:
                    other, answer = key.split(":", 1)
                    if other == lid or other not in lessons or answer not in lessons[other].answer_blocks():
                        raise ValueError(f"lesson {lid} reads an unknown answer: {key}")
    return lessons
