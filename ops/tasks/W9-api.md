# W9: Local API (FastAPI) for the brief, decisions, missions and resume

## Why
The web app reads everything through one trusted local service. It's the only writer of the ledger and the
research store. It listens only on `127.0.0.1`, and every request needs a session token, so a website open in
another tab can't read or change anything.

## Writes (nothing else)
- `service/academy/api.py`
- `service/tests/test_api.py`
- `service/pyproject.toml`: add only `fastapi==0.115.0` and `uvicorn==0.30.6` to dependencies, and `httpx==0.27.2`
  to the dev group. Then `uv lock`, which also changes `service/uv.lock`, and that's allowed.

## Uses (read-only)
`academy.db`, `academy.research.text.contains_quote`, `academy.research.seed_farza.seed_farza` (W6),
`academy.research.store.SnapshotStore` (W5), and the `missions/` folder.

## Build, in `academy/api.py`
- `def create_app(*, db_path: Path, data_dir: Path, missions_dir: Path, token: str) -> FastAPI`.
  - Every route except `GET /api/health` needs the header `X-Academy-Token`, compared with
    `hmac.compare_digest`. A missing or wrong token gets 401 with `{"error": "unauthorized"}`.
  - No CORS middleware: same-origin only.
- Routes (JSON; timestamps ISO-8601 UTC):
  1. `GET /api/health` → `{"ok": true}`
  2. `GET /api/brief/{company_name}` → `{company, founders[], observations[], proposals[], interests[], sources[]}`:
     - each observation: `id, statement, provenance, excerpt, locator, stated_date, date_basis, created_by, snapshot_id`
     - each proposal: `id, statement, interpretation, unknowns, proposed_by, status, evidence[{observation_id, stance}]`
     - `interests` are only `profile_fact` rows with `selected = 1`
     - `sources` are `watched_source` rows with `last_success_at` and `next_due_at`
     - an unknown company gets 404
  3. `GET /api/observations/{id}/chain` → the observation, its snapshot (`url, final_url, fetched_at, text_hash`),
     and `context`: up to 160 characters before and after the excerpt in the stored text file, with the excerpt
     marked as `{before, match, after}` and the match exactly as stored. It also returns `verified`, re-checked
     now with `contains_quote`. A `user_provided` observation returns `snapshot: null` and `context: null`.
  4. `POST /api/proposals/{id}/decision` with body `{decision: "accept"|"reject"|"edit", note?: str, statement?: str}`:
     - insert a `user_decision` row (`subject_type = 'proposal'`)
     - set the proposal status to `accepted`, `rejected` or `edited`
     - `edit` requires a non-empty `statement`, stored in the decision's `note` as JSON `{"statement": ...}`;
       the proposal's own text is never overwritten
     - return the updated proposal
     - an invalid decision gets 422
  5. `GET /api/missions/{mission_id}` → `{manifest, markdown}` from `missions/<id>/manifest.json` and `mission.md`.
     An ID outside `[a-z0-9]+` gets 400, and an unknown one gets 404.
  6. `GET /api/resume` → the `resume_state` row or `null`. `PUT /api/resume` with
     `{mission_id, worked, open_issue, next_step}` upserts it, with `saved_at` set to now.
- `def serve(*, host: str = "127.0.0.1", port: int = 8765, data_dir: Path) -> None`:
  - generate a token with `secrets.token_urlsafe(32)` and write it to `data_dir / "session-token"` with mode `0o600`
  - open the DB at `data_dir / "academy.sqlite"` and apply the schema
  - run uvicorn bound to `host`
  - refuse any host other than `127.0.0.1` or `localhost`

## Tests (FastAPI `TestClient`; a temp DB seeded with `seed_farza` and a `SnapshotStore` in `tmp_path`)
1. `test_health_is_open`, plus `test_everything_else_needs_token`: `GET /api/brief/HeyClicky` without a token
   gives 401, with a wrong token gives 401, and with the right one gives 200.
2. `test_brief_shape`: 8 observations, 1 proposal with 2 evidence links, 2 interests, 3 sources. The observation
   with locator `v1.0.53 (2026-10-02)` has `stated_date == "2026-10-02"`.
3. `test_chain_highlights_exact_words`: for the founder observation, `context.match == "im currently the founder of heyclicky"`
   and `verified` is true. The interest observation returns a null snapshot and a null context.
4. `test_decision_is_recorded_append_only`: accepting the proposal gives status `accepted` and one `user_decision`
   row. An `edit` without a statement gives 422. A second decision adds a second row.
5. `test_mission_endpoint`: `m1a` returns a manifest whose `targets` is `["first_light.py"]`, plus markdown starting
   with `# Mission 1a`. `../x` gives 400, and `nope` gives 404.
6. `test_resume_roundtrip`.
7. `test_serve_refuses_public_host`: `serve(host="0.0.0.0", ...)` raises `ValueError` before binding.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q tests/test_api.py` shows all tests passing, and
`uv run ruff check academy/api.py tests/test_api.py` is clean.

## Reject if
- A route works without the token, CORS is enabled, or anything binds beyond localhost.
- A decision overwrites the agent's proposal text or edits ledger rows in place.
- The API writes anywhere except `data_dir`, or anything outside "Writes" changes.
