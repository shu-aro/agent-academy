"""Lesson 3 checks. The runner copies the learner's scout.py, this checks folder and the lesson's fixtures into one
run folder, plus state.json with his policy from lesson 2 and his no-date decision from this lesson:
{"cs101-02:policy": {"TT": "...", ..., "max_days": 7}, "no_date": "...", "cs101-01:gut_picks": [2, 3]}.

Scout now hands his rule one record. Above the marker line it swaps in `update = {...}` for each case (keeping his
line numbers), runs everything below it, then reads the verdict he stored in the record.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MARKER = "# Your rule goes below this line."
VERDICTS = ("Worth a look", "Needs a source", "Skip for now")
LOOSE = ("company", "headline", "has_source", "is_repost", "days_ago")
PROBE = "<<scout-verdict>>"
UPDATES = json.loads((ROOT / "fixtures" / "updates.json").read_text(encoding="utf-8"))
STATE = json.loads((ROOT / "state.json").read_text(encoding="utf-8")) if (ROOT / "state.json").is_file() else {}
CELLS = {"TT": (True, True), "TF": (True, False), "FT": (False, True), "FF": (False, False)}
NO_DATE = {"Too old to bother: skip it": "skip", "Judge it by my table anyway": "table", "Mark it Needs a source": "needs"}


def describe(record: dict) -> str:
    source = "with a source" if record["has_source"] else "with no source"
    repost = "that's a repost" if record["is_repost"] else "that isn't a repost"
    age = f"{record['days_ago']} day{'s' if record['days_ago'] != 1 else ''} old" if "days_ago" in record else "with no date"
    return f"an update {source} {repost}, {age}"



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
    assert rule.strip(), "There's nothing below the line yet. Your rule goes under it."
    return above.count("\n"), rule


def run(record: dict, rule: tuple[int, str], what: str) -> tuple[str, object]:
    """Run his rule on one record. Returns (the verdict he printed, the verdict stored in update)."""
    lines_above, below = rule
    program = f"update = {record!r}\n" + "\n" * max(0, lines_above - 1) + "#" + below
    program += f"\nprint({PROBE!r}, repr(update.get('verdict')) if isinstance(update, dict) else 'not a record')\n"
    done = subprocess.run([sys.executable, "-c", program], capture_output=True, text=True, timeout=10, cwd=ROOT)
    if done.returncode != 0:
        error = done.stderr.strip().splitlines()
        last = error[-1] if error else "no error message"
        where = re.findall(r'File "<string>", line (\d+)', done.stderr)
        at = f", line {where[-1]}" if where else ""
        name = re.search(r"NameError: name '(\w+)' is not defined", last)
        if name and name.group(1) in LOOSE:
            raise AssertionError(f"Your rule uses {name.group(1)}, but Scout now hands it one record called update. Read it as update[\"{name.group(1)}\"].")
        raise AssertionError(f"Your rule crashed on {what}{at}: {last}")
    lines = [line.strip() for line in done.stdout.splitlines() if line.strip()]
    probe = next((line for line in lines if line.startswith(PROBE)), None)
    printed = [line for line in lines if line in VERDICTS]
    shown = [line for line in lines if not line.startswith(PROBE)]
    assert shown, f"On {what}, your rule didn't print anything. Print the verdict once you've stored it."
    assert printed, f"On {what}, your rule printed '{shown[-1]}'. It should print exactly 'Worth a look', 'Needs a source' or 'Skip for now'."
    assert len(printed) == 1, f"On {what}, your rule printed {len(printed)} verdicts. Each update gets exactly one."
    stored = probe.split(PROBE, 1)[1].strip() if probe else "None"
    return printed[0], stored


def expected(record: dict, policy: dict, no_date: str) -> str:
    cell = ("T" if record["has_source"] else "F") + ("T" if record["is_repost"] else "F")
    if "days_ago" not in record:
        return {"skip": "Skip for now", "needs": "Needs a source"}.get(no_date, policy[cell])
    limit = policy.get("max_days")
    if limit is not None and record["days_ago"] > limit:
        return "Skip for now"
    return policy[cell]


def cases(policy: dict) -> list[dict]:
    limit = policy.get("max_days")
    out = []
    for has_source, is_repost in CELLS.values():
        base = {"company": "Testco", "headline": "A test update", "has_source": has_source, "is_repost": is_repost}
        out.append(base)  # no date
        for days in ([1, 8, 30, 365] if limit is None else sorted({min(1, limit), limit, limit + 1})):
            out.append({**base, "days_ago": days})
    return out


def need_policy() -> tuple[dict, str]:
    policy = STATE.get("cs101-02:policy") or {}
    assert all(c in policy for c in CELLS), "Scout follows your policy table from lesson 2. Fill it in there first."
    no_date = NO_DATE.get(STATE.get("no_date", ""))
    assert no_date, "Make your call on undated updates (the 'Your call: no date' step) first."
    return policy, no_date


def test_rule_follows_your_policy() -> None:
    """Every kind of update, dated and undated, comes out the way his policy and his no-date call say."""
    policy, no_date = need_policy()
    rule = his_rule()
    for record in cases(policy):
        what = describe(record)
        got, _ = run(record, rule, what)
        want = expected(record, policy, no_date)
        assert got == want, f"For {what}, your policy says '{want}', but your code printed '{got}'."


def test_verdict_is_in_the_record() -> None:
    """The call he prints is the call he stored: update['verdict'] holds it for every case."""
    policy, _ = need_policy()
    rule = his_rule()
    for record in cases(policy):
        what = describe(record)
        got, stored = run(record, rule, what)
        assert stored == repr(got), (f"For {what}, your rule printed '{got}', but update['verdict'] holds {stored}. "
                                     "Store the call with update[\"verdict\"] = ... before you print it.")


def test_rule_decides_every_update() -> None:
    """The six real updates, one of them undated, each get exactly one verdict."""
    rule = his_rule()
    for u in UPDATES:
        run({k: v for k, v in u.items() if k in LOOSE}, rule, f"update {u['n']}")


def test_scout_agrees_with_gut() -> None:
    """His code's 'Worth a look' calls against his gut picks from lesson 1. A meter, never graded."""
    gut_picks = STATE.get("cs101-01:gut_picks")
    assert gut_picks is not None, "Scout compares with your gut picks from lesson 1. Mark them there first."
    gut = set(gut_picks)
    rule = his_rule()
    code = {u["n"] for u in UPDATES if run({k: v for k, v in u.items() if k in LOOSE}, rule, f"update {u['n']}")[0] == "Worth a look"}
    split = [u["n"] for u in UPDATES if (u["n"] in gut) != (u["n"] in code)]
    names = ", ".join(map(str, split[:-1])) + (f" and {split[-1]}" if len(split) > 1 else str(split[-1])) if split else ""
    assert not split, f"Scout agrees with your gut on {len(UPDATES) - len(split)} of {len(UPDATES)}. You split on {'updates' if len(split) > 1 else 'update'} {names}."
