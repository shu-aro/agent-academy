# W9d: Progress. What's lit, what's next, computed from the ledger

## Why
The Lantern says "6 of 25 lanterns lit" and the Chart colours every place by how well Shubhra knows it. Both are
mock data today. This task computes them from the ledger, so a passing check is what lights a lantern. It reads
only. It never writes capability rows, so it can't go stale.

## Writes (nothing else)
- `service/academy/progress.py` (new)
- `service/academy/api.py`: add `GET /api/progress` only
- `service/tests/test_progress.py` (new)

## Uses (read-only)
`missions/concepts.json` (13 CS101 concepts, each with `mission` and `requires`), the mission manifests, and the
tables `evidence`, `attempt`, `mission_concept`, `resume_state`.

## The rules (Claude's; implement exactly these)
- **A concept's state:**
  - `demonstrated`: it has at least one `check` evidence row **and** at least one `solo` evidence row of another
    kind (`explanation`, `prediction`, `change`, `debugging`, `review`, `transfer`).
  - `practised`: it has at least one `check` evidence row, but isn't demonstrated.
  - `seen`: neither of those, but the mission that teaches it (the catalog's `mission`) has an attempt, or is the
    current mission.
  - `fog`: anything else.
- `current: true` for every concept the current mission teaches.
- `reachable: true` when every concept in its `requires` is `practised` or `demonstrated`. A concept with no
  requirements is always reachable.
- **A mission is passed** when it has an attempt with status `passed`.
- **The current mission** is `resume_state.mission_id` when it's set. Otherwise it's the first mission, in this
  order, that isn't passed: the catalog's missions in the order their concepts first appear (`m0`, `m1a`, `m1`, …),
  keeping only missions whose folder exists. When every existing mission is passed, it's `null`.
- **The next line:** `resume_state.next_step` when that's non-empty, otherwise the current mission's `summary`.

## Build
1. `academy/progress.py`: `compute(conn, missions_dir: Path) -> dict` returns
   `{course: {code, name, region}, concepts: [{id, chart_id, name, plain, mission, requires, state, current,
   reachable}], lit, demonstrated, total, current: {mission_id, number, title, summary} | null, next}`.
   - `lit` counts `practised` plus `demonstrated`. `total` is the course's concept count (13).
   - Concepts come in catalog order.
2. `GET /api/progress` returns `compute(...)`. It needs the token, like every route except health.

## Tests (offline; build the ledger state directly with inserts on a temp database)
1. `test_fresh_ledger`: every concept is `fog` except `how-programs-run`, which is `seen` and `current`. `lit` is 0,
   `total` is 13, the current mission is `m0`, and `next` is m0's summary.
2. `test_a_check_lights_a_lantern`: a passed m0 attempt plus one `check` evidence row for `how-programs-run` makes
   it `practised` and `lit == 1`. The current mission moves to `m1a`, and its four concepts are `seen` and `current`.
3. `test_demonstrated_needs_two_kinds`: check evidence plus a `solo` `explanation` row is `demonstrated`. Check
   evidence plus a `with_agents` `explanation` row is still only `practised`.
4. `test_reachable_follows_requires`: `terminal` becomes reachable only once `running-a-file` is practised.
5. `test_resume_wins`: `resume_state` naming m1a with `next_step` "Run it again" makes m1a current, with
   `next == "Run it again"`.
6. `test_progress_needs_token`: no token gives 401.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q` (the whole suite) and `uv run ruff check .`.

## Reject if
- Progress writes anything, or a rule above is bent: for example, a with-agents explanation counting toward
  demonstrated.
- Anything outside "Writes" changes.
