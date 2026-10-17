"""The quality loop: what his reactions and his behaviour say about each lesson step, ranked into hotspots.

Signals, all from the ledger (nothing is guessed):
- his one-tap reactions per step, and the two end-of-lesson answers (useful? can change it yourself?)
- time on each step (gaps between step events, idle capped), visits, and going back from a step
- whether a step's action happened while he was on it: picks, sentence, guess, run, file save, check
- tutor questions and tutor failures per step, and failed graded checks with their messages

Run `python -m academy.quality` for a markdown report of the real ledger.
"""
from __future__ import annotations

import json
import sqlite3
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

IDLE_CAP = 600          # a gap longer than 10 minutes is a break, not time on the step
SKIM = 6                # seconds: less than this on an action step without doing it is a skim
REACTIONS = ("clear", "confusing", "slow", "too_much", "bug")
ANSWERS = ("yes", "somewhat", "no")
ACTIONS = {"choose": "answer", "write": "answer", "decide": "answer", "policy": "answer",
           "shell": "run", "task": "file", "check": "check"}


def _t(stamp: str) -> float:
    return datetime.fromisoformat(stamp).timestamp()


def _step_rows(lesson: Any) -> list[dict]:
    return [{"index": s["index"], "title": s["title"], "needs": sorted({ACTIONS[b["kind"]] for b in s["blocks"] if b["kind"] in ACTIONS}),
             "predicts": [b["id"] for b in s["blocks"] if b["kind"] == "predict"],
             "visits": 0, "seconds": 0.0, "back_from": 0, "done": set(), "tutor": [], "tutor_failures": 0,
             "check_fails": [], "reactions": {r: 0 for r in REACTIONS}, "notes": []} for s in lesson.steps]


def lesson_report(conn: sqlite3.Connection, lid: str, lesson: Any) -> dict:
    """Per-step signals and hotspots for one lesson."""
    steps = _step_rows(lesson)
    events = conn.execute("SELECT kind, key, value_json, created_at FROM lesson_event WHERE lesson_id=? ORDER BY id", (lid,)).fetchall()
    feedback = conn.execute("SELECT step, kind, value, note, created_at FROM lesson_feedback WHERE lesson_id=? ORDER BY id", (lid,)).fetchall()
    current, entered, answers, first, last = 0, None, {}, None, None
    for kind, key, value_json, stamp in events:
        value = json.loads(value_json)
        now = _t(stamp)
        first = first if first is not None else now
        last = now
        if kind == "step":
            if entered is not None:
                steps[current]["seconds"] += min(now - entered, IDLE_CAP)
            if value < current:
                steps[current]["back_from"] += 1
            current, entered = value, now
            steps[current]["visits"] += 1
            continue
        here = steps[min(current, len(steps) - 1)]
        if kind == "answer":
            answers[key] = value
            here["done"].add("answer")
        elif kind in ("run", "file", "check"):
            here["done"].add(kind)
            if kind == "check":
                here["check_fails"] += [r["message"] for r in value["results"] if r["role"] == "graded" and not r["passed"]]
        elif kind == "tutor":
            row = steps[value["step"]] if 0 <= value.get("step", -1) < len(steps) else here
            if value.get("error"):
                row["tutor_failures"] += 1
                row["tutor"].append(f"{value.get('question', '')} (no answer: the tutor failed)")
            else:
                row["tutor"].append(value.get("question", ""))
    if entered is not None and last is not None:
        steps[current]["seconds"] += min(last - entered, IDLE_CAP)
    pilot, tapped = {}, set()
    for step, kind, value, note, _stamp in feedback:
        if kind == "reaction" and 0 <= step < len(steps):
            if note:
                steps[step]["notes"].append(f"({value}) {note}")
            # The page sends a tap, then maybe a note about it; count the reaction once either way.
            if value in REACTIONS and not (note and (step, value) in tapped):
                steps[step]["reactions"][value] += 1
            tapped.add((step, value))
        elif kind in ("useful", "can_change"):
            pilot[kind] = value
    flags = []
    for s in steps:
        name = f"Step {s['index'] + 1} · {s['title']}"
        missed = [n for n in s["needs"] if n not in s["done"]]
        guesses = [p for p in s["predicts"] if not str(answers.get(p, "")).strip()]
        if s["reactions"]["bug"]:
            flags.append((3, name, f"he marked a bug ({s['reactions']['bug']}x)"))
        if s["reactions"]["confusing"]:
            flags.append((3, name, f"he found it confusing ({s['reactions']['confusing']}x)"))
        if s["tutor_failures"]:
            flags.append((3, name, f"the tutor failed {s['tutor_failures']}x"))
        if len(s["tutor"]) - s["tutor_failures"] >= 2:
            flags.append((2, name, f"he asked the tutor {len(s['tutor'])} questions"))
        if s["visits"] and missed and s["seconds"] < SKIM * s["visits"]:
            flags.append((2, name, f"skimmed past without doing it ({', '.join(missed)}), {s['seconds']:.0f}s"))
        if len(s["check_fails"]) >= 3:
            flags.append((2, name, f"{len(s['check_fails'])} failed checks"))
        if s["reactions"]["too_much"]:
            flags.append((2, name, "he said it was too much at once"))
        if s["reactions"]["slow"]:
            flags.append((1, name, "he said it dragged"))
        if s["back_from"] >= 2:
            flags.append((1, name, f"he went back from here {s['back_from']}x"))
        if s["visits"] and guesses and s["seconds"] < SKIM * s["visits"]:
            flags.append((1, name, "no guess before moving on"))
        for q in s["tutor"]:
            if any(w in q.lower() for w in ("don't get", "dont get", "don’t get", "confus", "what is this", "supposed to")):
                flags.append((3, name, f"asked: \"{q[:120]}\""))
    for kind, label in (("useful", "useful"), ("can_change", "able to change Scout himself")):
        if pilot.get(kind) == "no":
            flags.append((3, "Whole lesson", f"he said it wasn't {label}"))
        elif pilot.get(kind) == "somewhat":
            flags.append((2, "Whole lesson", f"he said it was only somewhat {label}"))
    flags.sort(key=lambda f: -f[0])
    for s in steps:
        s["done"] = sorted(s["done"])
    return {"id": lid, "title": lesson.manifest["title"], "pilot": pilot,
            "active_minutes": round(sum(s["seconds"] for s in steps) / 60, 1),
            "started": first, "last": last, "steps": steps,
            "hotspots": [{"severity": ["", "low", "medium", "high"][sev], "where": where, "why": why} for sev, where, why in flags]}


def build_report(engine: Any) -> dict:
    with engine.db() as conn:
        lessons = [lesson_report(conn, lid, lesson) for lid, lesson in sorted(engine.lessons.items())]
    return {"lessons": [l for l in lessons if l["started"] is not None], "unstarted": [l["id"] for l in lessons if l["started"] is None]}


def render_markdown(report: dict) -> str:
    out = ["# Academy quality report", ""]
    if not report["lessons"]:
        return "# Academy quality report\n\nNo lesson has been started yet."
    for l in report["lessons"]:
        pilot = ", ".join(f"{k.replace('_', ' ')}: {v}" for k, v in l["pilot"].items()) or "not answered yet"
        out += [f"## {l['id']} · {l['title']}", f"{l['active_minutes']} active minutes. End-of-lesson answers: {pilot}.", ""]
        out += ["**Hotspots**"] + ([f"- [{h['severity']}] {h['where']}: {h['why']}" for h in l["hotspots"]] or ["- none"]) + [""]
        out += ["| step | visits | seconds | did | help asked | reactions |", "|---|---|---|---|---|---|"]
        for s in l["steps"]:
            reacts = ", ".join(f"{k} {v}" for k, v in s["reactions"].items() if v) or "-"
            out.append(f"| {s['index'] + 1} {s['title']} | {s['visits']} | {s['seconds']:.0f} | {', '.join(s['done']) or '-'} | "
                       f"{len(s['tutor'])}{' (+' + str(s['tutor_failures']) + ' failed)' if s['tutor_failures'] else ''} | {reacts} |")
        notes = [f"- step {s['index'] + 1}: {n}" for s in l["steps"] for n in s["notes"]]
        questions = [f"- step {s['index'] + 1}: {q}" for s in l["steps"] for q in s["tutor"]]
        if notes:
            out += ["", "**His notes**"] + notes
        if questions:
            out += ["", "**What he asked the tutor**"] + questions
        out.append("")
    if report["unstarted"]:
        out.append("Not started yet: " + ", ".join(report["unstarted"]))
    return "\n".join(out)


def main() -> None:
    from academy.__main__ import DEFAULT_DATA
    from academy.lesson_engine import LessonEngine

    data = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_DATA
    repo = Path(__file__).resolve().parents[2]
    engine = LessonEngine(db_path=data / "academy.sqlite", course_dir=repo / "course", repository=repo)
    print(render_markdown(build_report(engine)))


if __name__ == "__main__":
    main()
