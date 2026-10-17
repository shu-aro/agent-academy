"""Lesson 2 checks. The runner copies the learner's scout.py, this checks folder and the lesson's fixtures into one
run folder, plus state.json with his policy table and his gut picks from lesson 1:
{"policy": {"TT": "...", "TF": "...", "FT": "...", "FF": "...", "max_days": 7}, "cs101-01:gut_picks": [2, 3]}.
Cell keys are has_source then is_repost, T or F. max_days null means no age limit.

As in lesson 1, Scout swaps an update's values in above the marker line and runs everything below it, keeping his
line numbers so errors point at his lines.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MARKER = "# Your rule goes below this line."
VERDICTS = ("Worth a look", "Needs a source", "Skip for now")
FIELDS = ("company", "headline", "has_source", "is_repost", "days_ago")
UPDATES = json.loads((ROOT / "fixtures" / "updates.json").read_text(encoding="utf-8"))
STATE = json.loads((ROOT / "state.json").read_text(encoding="utf-8")) if (ROOT / "state.json").is_file() else {}
CELLS = {"TT": (True, True), "TF": (True, False), "FT": (False, True), "FF": (False, False)}


def describe(has_source: bool, is_repost: bool, days: int) -> str:
    """'an update with a source that's a repost, 8 days old'"""
    source = "with a source" if has_source else "with no source"
    repost = "that's a repost" if is_repost else "that isn't a repost"
    return f"an update {source} {repost}, {days} day{'s' if days != 1 else ''} old"



def whole_file_runs(text: str) -> None:
    """His saved file must run as he wrote it. Scout only trusts a rule that lives in code that runs."""
    done = subprocess.run([sys.executable, "-c", text], capture_output=True, text=True, timeout=10, cwd=ROOT)
    if done.returncode != 0:
        error = done.stderr.strip().splitlines()
        where = re.findall(r'File "<string>", line (\d+)', done.stderr)
        at = f" (line {where[-1]})" if where else ""
        raise AssertionError(f"scout.py doesn't run as you saved it{at}: {error[-1] if error else 'no error message'}. "
                             "Fix that first; Scout only trusts code that runs.")


def his_rule() -> tuple[int, str]:
    text = (ROOT / "scout.py").read_text(encoding="utf-8")
    assert MARKER in text, f"Scout looks for the line '{MARKER}' in scout.py. Put it back, above your rule."
    whole_file_runs(text)
    above, rule = text.split(MARKER, 1)
    assert rule.strip(), "There's nothing below the line yet. Your if/elif/else goes under it."
    return above.count("\n"), rule


def verdict(update: dict, rule: tuple[int, str], what: str) -> str:
    """Run his rule on one update and return the one verdict it printed."""
    lines_above, below = rule
    values = "".join(f"{name} = {update[name]!r}\n" for name in FIELDS)
    program = values + "\n" * max(0, lines_above - len(FIELDS)) + "#" + below
    done = subprocess.run([sys.executable, "-c", program], capture_output=True, text=True, timeout=10, cwd=ROOT)
    if done.returncode != 0:
        error = done.stderr.strip().splitlines()
        where = re.findall(r'File "<string>", line (\d+)', done.stderr)
        at = f", line {where[-1]}" if where else ""
        raise AssertionError(f"Your rule crashed on {what}{at}: {error[-1] if error else 'no error message'}")
    printed = [line.strip() for line in done.stdout.splitlines() if line.strip()]
    calls = [line for line in printed if line in VERDICTS]
    assert printed, f"On {what}, your rule didn't print anything. Every update needs a verdict, so check your else."
    assert calls, f"On {what}, your rule printed '{printed[-1]}'. It should print exactly 'Worth a look', 'Needs a source' or 'Skip for now'."
    assert len(calls) == 1, f"On {what}, your rule printed {len(calls)} verdicts. Each update gets exactly one."
    return calls[0]


def test_rule_follows_your_policy() -> None:
    """Every box of his table, fresh and right past his age limit, comes out the way his table says."""
    policy = STATE.get("policy") or {}
    missing = [c for c in CELLS if c not in policy]
    assert not missing, "Fill in all four boxes of your policy table first."
    limit = policy.get("max_days")
    rule = his_rule()
    cases = []
    for cell, (has_source, is_repost) in CELLS.items():
        fresh = 1 if limit is None else min(1, limit)
        cases.append((has_source, is_repost, fresh, policy[cell]))
        if limit is None:  # no age limit: old news still follows the table
            cases += [(has_source, is_repost, days, policy[cell]) for days in (8, 30, 365)]
        else:
            cases.append((has_source, is_repost, limit, policy[cell]))  # exactly at the limit is still fresh
            cases.append((has_source, is_repost, limit + 1, "Skip for now"))
    for has_source, is_repost, days, expected in cases:
        what = describe(has_source, is_repost, days)
        update = {"company": "Testco", "headline": "A test update", "has_source": has_source, "is_repost": is_repost, "days_ago": days}
        got = verdict(update, rule, what)
        assert got == expected, f"For {what}, your policy says '{expected}', but your code printed '{got}'."


def test_rule_decides_every_update() -> None:
    """The six real updates each get exactly one of the three verdicts."""
    rule = his_rule()
    for u in UPDATES:
        verdict(u, rule, f"update {u['n']}")


def test_scout_agrees_with_gut() -> None:
    """His code's 'Worth a look' calls against his gut picks from lesson 1. A meter, never graded."""
    gut_picks = STATE.get("cs101-01:gut_picks")
    assert gut_picks is not None, "Scout compares with your gut picks from lesson 1. Mark them there first."
    gut = set(gut_picks)
    rule = his_rule()
    code = {u["n"] for u in UPDATES if verdict(u, rule, f"update {u['n']}") == "Worth a look"}
    split = [u["n"] for u in UPDATES if (u["n"] in gut) != (u["n"] in code)]
    names = ", ".join(map(str, split[:-1])) + (f" and {split[-1]}" if len(split) > 1 else str(split[-1])) if split else ""
    assert not split, f"Scout agrees with your gut on {len(UPDATES) - len(split)} of {len(UPDATES)}. You split on {'updates' if len(split) > 1 else 'update'} {names}."
