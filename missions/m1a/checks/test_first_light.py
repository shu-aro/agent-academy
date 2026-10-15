"""Checks for Mission 1a. The runner copies the learner's first_light.py into the run folder, one level above
this checks folder, and runs these tests there."""
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
TARGET = HERE.parent / "first_light.py"


def run_target() -> subprocess.CompletedProcess[str]:
    """Run the learner's file the way they would, and capture what it prints."""
    return subprocess.run([sys.executable, str(TARGET)], capture_output=True, text=True, timeout=10, cwd=HERE.parent)


def test_runs_without_error() -> None:
    result = run_target()
    last = result.stderr.strip().splitlines()[-1] if result.stderr.strip() else "no error message"
    assert result.returncode == 0, f"first_light.py stopped with an error: {last}"


def test_company_is_heyclicky() -> None:
    result = run_target()
    printed = result.stdout.strip()
    assert printed == "The first brief is about: HeyClicky", f"expected 'The first brief is about: HeyClicky', got {printed!r}"
