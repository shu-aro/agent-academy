# W10: The trusted check runner

## Why
A mission's checks run on a snapshot of the learner's files, in a locked-down subprocess the learner's code can't
escape. Results go into the append-only ledger. No agent ever supplies the command: check IDs come only from
the mission manifest.

## Writes (nothing else)
- `service/academy/runner.py`
- `service/tests/test_runner.py`
- `service/tests/fixtures/runner/` (new files only: a tiny fake learner repo and a fake mission, as described below)

## Read-only inputs
- `missions/m1a/manifest.json`, `missions/m1a/checks/test_first_light.py`, `missions/m1a/starter/first_light.py`
- `academy.db` (`connect`, `apply_schema`), from W1

## Build, in `academy/runner.py` (standard library only)
- `@dataclass(frozen=True) class CheckResult` with fields `check_id: str`, `passed: bool`, `message: str`.
- `@dataclass(frozen=True) class RunReport` with fields `mission_id: str`, `attempt_id: int`, `code_hash: str`,
  `results: tuple[CheckResult, ...]`, plus properties `passed_count` and `total`.
- `def load_manifest(missions_dir: Path, mission_id: str) -> dict`: reads `missions/<id>/manifest.json`. An unknown
  mission raises `KeyError`. A path-like ID (anything other than `[a-z0-9]+`) raises `ValueError`.
- `def code_hash(repo: Path, targets: list[str]) -> str`: the SHA-256 over each target's relative path and bytes,
  in sorted order.
- `def run_checks(conn, missions_dir: Path, mission_id: str, learner_repo: Path, *, now: str, sandbox: bool = True) -> RunReport`:
  1. Load the manifest. Refuse with `ValueError` if `learner_repo` resolves inside `$TMPDIR` or `/tmp` and
     `sandbox` is True. This follows the spike's finding.
  2. Copy only the manifest's `targets` from the learner repo, plus the mission's `checks/` files, into a fresh
     temporary run folder.
  3. For each `pytest` check, run `sys.executable -m pytest -q -p no:cacheprovider <file>::<test>` in that folder,
     with a 20 s timeout and an environment holding only `PATH`, `HOME`, `LANG` and `PYTHONDONTWRITEBYTECODE=1`.
     When `sandbox=True` on macOS, wrap the command in `sandbox-exec -p <profile>`. The profile allows reads,
     denies network, and denies writes everywhere except the run folder. A non-zero exit means fail. The message
     is the manifest's `on_fail`, followed by the last assertion line from pytest's output, if there is one.
  4. For each `git_head_contains` check, run `git -C <learner_repo> show HEAD:<path>` read-only and pass if the
     output contains the `contains` string. A missing commit or file fails with `on_fail`.
  5. Ledger: reuse the newest `open` attempt for this mission and manifest version, or insert one with status
     `open`. Insert one `check_run` row per check (passed/total is 1/1 or 0/1, with the `code_hash`). If every
     check passed, set the attempt status to `passed` and set `ended_at`.
  6. Upsert `resume_state` (id 1) with the mission, code hash and `now`.

## Tests (use `sandbox=False` in tests unless running on macOS; skip only the sandbox test when `sys.platform != "darwin"`)
1. `test_rejects_bad_mission_id`: `"../etc"` raises `ValueError`, and `"nope"` raises `KeyError`.
2. `test_starter_fails_company_check`: copy `missions/m1a/starter/` into a temp folder under the test's home-like
   folder (not `$TMPDIR`; use `tmp_path` together with `sandbox=False`). Initialise git, then run the checks:
   - `runs` passes, `company` fails, `committed` fails
   - 3 `check_run` rows, and the attempt is still `open`
3. `test_fixed_and_committed_passes`: same setup, but the line is fixed to `COMPANY = "HeyClicky"` and committed
   (use `git -c user.name=t -c user.email=t@t commit`). All 3 checks pass, and the attempt becomes `passed`.
4. `test_check_runs_are_append_only_records`: two runs give 6 `check_run` rows, and the second run reuses the
   first open attempt.
5. `test_code_hash_changes_with_content`: changing the target file changes `code_hash`, while changing a
   non-target file doesn't.
6. `test_refuses_tmp_learner_repo_when_sandboxed`: a learner repo inside `$TMPDIR` with `sandbox=True` raises
   `ValueError`.
7. `test_sandbox_blocks_network_and_outside_writes` (macOS only): a fake mission in
   `tests/fixtures/runner/missions/mx/` has a check that tries to (a) write `~/academy_sandbox_probe.txt` and
   (b) open a socket to `1.1.1.1:53`. Both attempts must fail inside the sandbox, so the check fails. Afterwards
   `~/academy_sandbox_probe.txt` must not exist.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q tests/test_runner.py` shows all tests passing (test 7 may skip only on
non-macOS), and `uv run ruff check academy/runner.py tests/test_runner.py` is clean.

## Reject if
- Any command text comes from anywhere but the manifest, or `shell=True` is used.
- The learner's file is executed outside the temporary run folder, or checks see more than the target files.
- Ledger rows are updated in place, except for the attempt status and `resume_state`.
- Anything outside "Writes" changes.
