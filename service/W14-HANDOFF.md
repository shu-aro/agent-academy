# W14 handoff

Branch: `w14-lessons`, based on `2554ab8fe7cf67a68e4a1636850fd363bee431c2`.
Changes are confined to `service/`. No merge or push.

Changed files:

- `academy/lessons.py`, `lesson_engine.py`, `lesson_api.py`: content parsing, event state, workspace operations and routes.
- `academy/tutor.py`, `processes.py`: native CLI streaming and bounded process cleanup.
- `academy/api.py`, `runner.py`, `db/__init__.py`, `db/schema.sql`: route registration, lesson checks and schema migration.
- `tests/conftest.py`, `test_lesson_api.py`, `test_lessons_content.py`, `test_tutor.py`, `test_schema.py`: isolated regression coverage.

Acceptance:

- All authored lessons parse; lesson 1 has 11 steps and the contracted block shapes.
- Token-guarded routes use the contracted JSON names and SSE events.
- State appends events, validates answers, and folds completion from historical graded passes.
- Setup preserves existing work. File saves are atomic, target-only, size-limited and mtime-guarded.
- Declared commands use `shutil.which("python3")`, a 10-second timeout and two 64-KB output limits. Real macOS tests verify network and outside-write denial.
- Real lesson checks consume declared answer keys and fixtures. Comparison disagreement does not block completion. Each check gets fresh copied files.
- Fake-Claude tests verify partial streaming, fallback, native CLI flags, credential removal, session resume, 409 exclusion, timeout, iterator close and HTTP cancellation. No real Claude call was made.
- Schema version 2 preserves existing records and rejects lesson-event UPDATE/DELETE. All original 99 tests still pass.

Launcher requirement: live tutoring defaults off. After confirming Claude extra usage is disabled, set
`ACADEMY_TUTOR_BILLING_CONFIRMED=1` in the service environment. This flag is an operator acknowledgment, not a
programmatic billing check. Until then `/api/tutor` returns 503; the other lesson operations remain available.
The launcher must not enable this automatically without that confirmation.

Native Claude behavior is covered through the fake executable, not a live subscription call. The sandbox remains
the contract's macOS-only, read-permissive profile. Comparison results retain `passed: false` on disagreement;
the page must render `role: "compare"` as a meter, not as a graded failure.

Final validation, run from `service/`:

```text
$ uv run pytest -q
........................................................................ [ 47%]
........................................................................ [ 94%]
........                                                                 [100%]
=============================== warnings summary ===============================
.venv/lib/python3.12/site-packages/starlette/testclient.py:40
  /Users/shubhra/agent-academy-wt/w14-lessons/service/.venv/lib/python3.12/site-packages/starlette/testclient.py:40: DeprecationWarning: The anyio.abc.BlockingPortal alias is deprecated, use anyio.from_thread.BlockingPortal instead.
    _PortalFactoryType = typing.Callable[[], typing.ContextManager[anyio.abc.BlockingPortal]]

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
152 passed, 1 warning in 13.39s

$ uv run ruff check academy/lessons.py academy/lesson_engine.py academy/lesson_api.py academy/processes.py academy/tutor.py academy/runner.py academy/api.py academy/db tests/test_lessons_content.py tests/test_lesson_api.py tests/test_tutor.py tests/conftest.py tests/test_schema.py
All checks passed!
```

`git diff --check` also exited 0 with no output. The warning above comes from the existing Starlette dependency.
