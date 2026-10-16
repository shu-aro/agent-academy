# W9c: The check endpoint, the project folder, and one command to start it all

## Why
After W9b the runner can grade missions 0 and 1a and record evidence, but nothing calls it. Mission 1a also
tells Shubhra to `cd ~/company-research-lab`, and that folder doesn't exist yet. This task wires the API to the
runner, creates the project folder safely, and adds `python -m academy serve`.

## Writes (nothing else)
- `service/academy/lab.py` (new)
- `service/academy/__main__.py` (new)
- `service/academy/api.py`
- `service/academy/runner.py`: only to add the public helper `inside_temp(path: Path) -> bool`, then use it where
  `run_checks` refuses temp folders. The behaviour stays the same.
- `service/tests/test_lab.py` (new), `service/tests/test_loop.py` (new). Don't edit existing test files.

## Uses (read-only)
`academy.runner.run_checks` and `load_manifest`, `academy.research.seed_farza.seed_farza`,
`academy.research.store.SnapshotStore`, `missions/m1a/starter/`, and `service/tests/fixtures/` (the captured pages
the v0 brief is seeded from).

## Build
1. **`academy/lab.py`**: `ensure_lab(path: Path, missions_dir: Path) -> Path` makes Mission 1a's project folder.
   - Expand `~` and resolve the path. Refuse (`ValueError`) a path inside a temp folder, using
     `runner.inside_temp`.
   - **New, or empty:** create the folder and copy in every file from `missions/m1a/starter/`. Run `git init`, write
     the marker `.git/academy-lab.json` (`{"created_by": "academy", "missions": ["m1a"]}`), `git add` the starter
     files, and commit "Academy: Mission 1a starter". The commit uses
     `git -c user.name=Academy -c user.email=academy@localhost`, hooks are off, and `GIT_CONFIG_NOSYSTEM=1` is set,
     as in the runner's git calls. Never write global git config.
   - **Already has the marker:** change nothing, and return the path. His work is never reset.
   - **Exists, isn't empty, and has no marker:** raise `ValueError` saying the folder already exists, wasn't made by
     the Academy, and should be moved or another folder chosen.
   - Never delete or overwrite a file.
2. **`academy/api.py`**
   - `create_app` gains `learner_repo: Path | None = None`. `serve` gains `learner_repo: Path | None = None` and
     passes it through.
   - `POST /api/missions/{mission_id}/check`, with an optional body `{"answers": {"<check id>": ["observation", ...]}}`:
     - An invalid id gets 400 and an unknown one 404, from `load_manifest`.
     - A mission with `targets` while `learner_repo` is `None` gets 503 `{"error": "the project folder isn't set up"}`.
     - One check runs at a time. Hold a lock kept at `app.state.check_lock`. A request that finds it held gets
       409 `{"error": "a check is already running"}` at once, without waiting.
     - Call `run_checks(..., now=_now(), sandbox=True, answers=...)`. Always sandboxed, with no option to turn it off.
     - Response: `{mission_id, attempt_id, code_hash, passed_count, total, results: [{check_id, passed, message}]}`.
       When every check passed and the mission has `answer_key` checks, add `reveal`:
       `[{check_id, items: [{text, answer, why?, source?}]}]`, so the screen can explain each answer after a pass.
   - `GET /api/missions/{mission_id}` keeps its shape, but every `answer_key` item is reduced to `{text}`. The
     grader stays on the server, so the page can't show or leak the key before he answers.
3. **`academy/__main__.py`**: `python -m academy serve [--port 8765] [--lab ~/company-research-lab]`.
   - The data folder is `$ACADEMY_DATA_DIR` when that's set, otherwise `<repo>/data` (git-ignored). Apply the schema.
   - If the `company` table is empty, seed the v0 brief with
     `seed_farza(conn, SnapshotStore(data_dir), <service>/tests/fixtures, now=<UTC now>)`. Never seed twice.
   - Call `ensure_lab`. Print one line: `Academy on http://127.0.0.1:<port> · your project folder: <path>`.
     Never print the token.
   - Run `serve(host="127.0.0.1", port=..., data_dir=..., learner_repo=...)`.
   - Expose `main(argv: list[str] | None = None) -> int` so tests can drive it.

## Tests (offline; any project folder used for a sandboxed run lives under `~/.academy-test/<uuid>` and is removed
after, as in `test_runner.py`)
1. `test_lab_is_created_once`:
   - A new folder gets the starter files and one commit by "Academy" with the starter message.
   - A second call changes nothing. An edit he made and a commit he added both survive.
2. `test_lab_refuses_foreign_and_temp_folders`: a non-empty folder without the marker raises `ValueError`, and so
   does a path under `tempfile.gettempdir()`.
3. `test_lab_never_writes_global_git_config`: with `HOME` pointed at an empty temp folder for the test, no
   `.gitconfig` appears there.
4. `test_check_endpoint_grades_m0`:
   - Right answers give 200, `passed_count == total == 1`, and a `reveal` whose items carry `answer` and `why`.
   - Wrong answers give the runner's message and no `reveal`.
5. `test_mission_endpoint_hides_the_key`: `GET /api/missions/m0` items are exactly `{text}`. The markdown is unchanged.
6. `test_check_endpoint_runs_m1a_in_the_lab`: with a lab under `~/.academy-test`, the starter fails `company`.
   After the fix is written and committed, all three checks pass.
7. `test_check_endpoint_guards`:
   - m1a with no `learner_repo` gives 503.
   - With `app.state.check_lock` held by the test, a request gives 409.
   - `../x` gives 400 and `nope` gives 404.
   - No token gives 401.
8. `test_main_seeds_once_and_binds_loopback`: with `academy.api.uvicorn.run` monkeypatched and the data folder and
   `--lab` pointed into `~/.academy-test`, two `main(["serve", ...])` calls leave exactly one `company` row. The
   lab exists, and the server binds `127.0.0.1`. Point the data folder there with `ACADEMY_DATA_DIR`.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q` (the whole suite) and `uv run ruff check .`.

## Reject if
- A check can run unsandboxed, two checks can run at once, or the answer key reaches the page before a pass.
- `ensure_lab` can overwrite, delete or reset anything, or writes global git config.
- The token is printed or logged, or anything binds beyond 127.0.0.1.
- Anything outside "Writes" changes.
