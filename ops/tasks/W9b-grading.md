# W9b: Grade Mission 0, and turn passing checks into evidence

## Why
Stage A ends with one guarded loop through missions 0 and 1a: check → result → ledger → dashboard. Two links are
missing. Mission 0's only check is an `answer_key` (sort six statements into observation or interpretation), and
the runner has no grader for it. And a passing check leaves `check_run` rows but no `evidence`, so nothing can
ever light a lantern. This task adds both, in the runner, without touching its sandbox.

## Writes (nothing else)
- `service/academy/catalog.py` (new)
- `service/academy/runner.py`
- `service/tests/test_catalog.py` (new)
- `service/tests/test_runner_grading.py` (new). Don't edit `service/tests/test_runner.py`; all 10 of its tests must
  still pass unchanged.

## Uses (read-only)
`missions/concepts.json` (the concept catalog), `missions/m0/manifest.json`, `missions/m1a/manifest.json`, the
schema in `service/academy/db/schema.sql` (tables `concept`, `mission_concept`, `evidence`, `attempt`, `check_run`).

## Build
1. **`academy/catalog.py`**
   - `load_concepts(missions_dir: Path) -> dict[str, dict]` reads `missions/concepts.json` and returns the
     concepts keyed by id.
   - `register_concepts(conn, missions_dir: Path, manifest: dict, mission_id: str) -> None`:
     - Upsert one `concept` row (`id`, `name`, `course_code` from the catalog's `course`, `plain`) for **every**
       concept in the catalog, so progress can count the whole course, most of it still in fog.
     - Then insert one `mission_concept` row for each id in the manifest's `concepts`.
     - A manifest concept that's missing from the catalog raises `KeyError` naming it. That's a content bug, so it's
       never skipped silently.
     - Ignore catalog fields this task doesn't store (`chart_id`, `mission`, `requires`).
     - It doesn't commit; the caller owns the transaction.
2. **`run_checks`** becomes
   `run_checks(conn, missions_dir, mission_id, learner_repo: Path | None, *, now, sandbox=True, answers=None)`.
   - `answers` is `dict[str, list[str]] | None`: for each `answer_key` check id, one answer per item, in item order.
   - A mission with `targets` and `learner_repo=None` raises `ValueError` ("this mission needs the project
     folder"). A mission without targets (Mission 0) runs with `learner_repo=None`. Its code hash is `code_hash`
     over no files, and the temp-folder refusal only applies when there is a repo.
   - When the mission's `checks/` folder doesn't exist, skip copying it.
3. **The `answer_key` kind**, `pass_when: "all_correct"`:
   - Missing answers, the wrong number of answers, or a value that isn't one of the check's own item answers fail
     the check with exactly "Answer every item first."
   - Otherwise it passes only when every answer matches. On a pass the message is "passed".
   - On a fail, the message is the check's `on_fail`, a newline, then "{right} of {total} are right. Look again at
     item 4." for one wrong item, or "... Look again at items 4 and 6." / "items 2, 4 and 6." for several (1-based).
   - A message never contains an item's expected answer or its `why` text.
4. **Evidence on pass**, inside `_record`'s existing transaction:
   - Call `register_concepts` first.
   - For every manifest `evidence` entry with `kind == "check"` whose `from` check passed in this run, insert one
     `evidence` row: `concept_id`, `attempt_id`, `kind 'check'`, `track 'solo'`, `model_assessed 0`, `summary`
     "{mission_id}: {from} passed", `mission_version`, `code_hash` and `at = now`.
   - Skip the insert when a row with the same `concept_id`, `attempt_id`, `kind` and `summary` already exists.
     Partial runs within one open attempt must never duplicate evidence.
   - Entries of other kinds (`explanation`, `debugging`) are not the runner's to record. Leave them.
   - `evidence` is append-only: insert only, never update or delete.
5. **Leave alone:** `_sandbox_profile`, `_run_pytest`, `_git_head_contains`, the temp-folder rule, and the
   pytest and git check behaviour. `register_mission` stays public and keeps its signature.

## Tests (offline; a learner repo for sandboxed runs lives under `~/.academy-test/<uuid>` and is removed after,
as in `test_runner.py`)
1. `test_load_and_register_concepts`: registering m1a creates all 13 catalog concept rows, with names from the
   catalog, and exactly 4 `mission_concept` rows. Registering again changes nothing.
2. `test_unknown_concept_is_a_content_bug`: a manifest (in a temp copy of the missions folder) naming
   `not-a-concept` raises `KeyError` mentioning it.
3. `test_m0_all_correct_passes_and_records_evidence`: the right answers pass, the attempt is `passed`, and there's
   exactly one `evidence` row, for `how-programs-run`, with kind `check` and track `solo`.
4. `test_m0_wrong_answers_name_the_items`: answering items 4 and 6 wrongly gives "4 of 6 are right. Look again at
   items 4 and 6.", no evidence, an open attempt, and a message containing no `why` text.
5. `test_m0_needs_every_answer`: `answers=None`, five answers, or a value like "guess" each give "Answer every item
   first."
6. `test_m1a_partial_runs_never_duplicate_evidence`: with the starter fixed but not committed, two runs give the
   evidence for `running-a-file` and `terminal` exactly once each. After committing the fix (with
   `git -c user.name=Test -c user.email=test@localhost commit`), a third run passes and adds `git-commits` once. Its
   summary is "m1a: committed passed".
7. `test_writes_code_mission_needs_a_repo`: m1a with `learner_repo=None` raises `ValueError`.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q` (the whole suite, so `test_runner.py`'s 10 tests prove they're untouched) and
`uv run ruff check .`.

## Reject if
- A message leaks an expected answer or a `why`, or evidence is duplicated, updated or deleted.
- The sandbox profile, the pytest or git check paths, or any existing test changes.
- Anything outside "Writes" changes.
