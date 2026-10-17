"""Lesson 1 checks. The runner copies the learner's scout.py, this checks folder and the lesson's fixtures into one
run folder, plus state.json with what he chose in the lesson: his gut calls, and the signal he added if Scout didn't
have it yet ({"gut_picks": [2, 3], "my_signal": {"name": "raised_money", "has": [2]}}).

Scout runs his rule once per update: it swaps that update's values in above the marker line, keeps everything he
wrote below it (on the same line numbers, so errors point at his lines), and reads the verdict it printed.
"""
import builtins
import json
import keyword
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MARKER = "# Your rule goes below this line."
VERDICTS = ("Worth a look", "Skip for now")
FIELDS = ("company", "headline", "has_source", "is_repost")
UPDATES = json.loads((ROOT / "fixtures" / "updates.json").read_text(encoding="utf-8"))
STATE = json.loads((ROOT / "state.json").read_text(encoding="utf-8")) if (ROOT / "state.json").is_file() else {}


def values_for(update: dict) -> str:
    """The update's values as Python lines, plus his own signal if he added one."""
    lines = [f"{name} = {update[name]!r}" for name in FIELDS]
    signal = STATE.get("my_signal")
    if signal:
        name = signal["name"]
        assert name.isidentifier() and not keyword.iskeyword(name) and name not in FIELDS and not hasattr(builtins, name), (
            f"'{name}' can't be a signal name. Use lowercase words joined by underscores, like raised_money.")
        lines.append(f"{name} = {update['n'] in signal['has']}")
    return "".join(line + "\n" for line in lines)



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
    """The number of lines above the marker, and everything he wrote below it."""
    text = (ROOT / "scout.py").read_text(encoding="utf-8")
    assert MARKER in text, f"Scout looks for the line '{MARKER}' in scout.py. Put it back, above your rule."
    whole_file_runs(text)
    above, rule = text.split(MARKER, 1)
    assert rule.strip(), "There's nothing below the line yet. Your if/else goes under it."
    return above.count("\n"), rule


def verdict(update: dict, rule: tuple[int, str]) -> str:
    """Run his rule on one update and return the one verdict it printed."""
    lines_above, below = rule
    values = values_for(update)
    program = values + "\n" * max(0, lines_above - values.count("\n")) + "#" + below
    done = subprocess.run([sys.executable, "-c", program], capture_output=True, text=True, timeout=10, cwd=ROOT)
    n = update["n"]
    if done.returncode != 0:
        error = done.stderr.strip().splitlines()
        where = re.findall(r'File "<string>", line (\d+)', done.stderr)
        at = f", line {where[-1]}" if where else ""
        raise AssertionError(f"Your rule crashed on update {n}{at}: {error[-1] if error else 'no error message'}")
    printed = [line.strip() for line in done.stdout.splitlines() if line.strip()]
    calls = [line for line in printed if line in VERDICTS]
    assert printed, f"On update {n} your rule didn't print anything. Every update needs a verdict, so check your else."
    assert calls, f"On update {n} your rule printed '{printed[-1]}'. It should print exactly 'Worth a look' or 'Skip for now'."
    assert len(calls) == 1, (f"On update {n} your rule printed {len(calls)} verdicts. Each update gets exactly one, "
                             "so check which prints sit under if and which under else.")
    return calls[0]


def test_rule_decides_every_update() -> None:
    """Every update gets exactly one clear verdict, and the verdict depends on the data."""
    rule = his_rule()
    verdicts = {verdict(u, rule) for u in UPDATES}
    assert len(verdicts) == 2, "Your rule gives all six updates the same verdict, so it isn't looking at the data yet."


def test_scout_agrees_with_gut() -> None:
    """How many of the six updates his code and his gut call the same way. Shown as a meter, never graded."""
    assert "gut_picks" in STATE, "Mark the six updates in the lesson first, so Scout has something to compare with."
    gut = set(STATE["gut_picks"])
    rule = his_rule()
    code = {u["n"] for u in UPDATES if verdict(u, rule) == "Worth a look"}
    split = [u["n"] for u in UPDATES if (u["n"] in gut) != (u["n"] in code)]
    names = ", ".join(map(str, split[:-1])) + (f" and {split[-1]}" if len(split) > 1 else str(split[-1])) if split else ""
    assert not split, f"Scout agrees with your gut on {len(UPDATES) - len(split)} of {len(UPDATES)}. You split on {'updates' if len(split) > 1 else 'update'} {names}."
