# W1: SQLite schema for the ledger and the research store

## Why
The trusted service is the only writer of learning progress and research evidence. This task creates the
database schema, a small connection helper, and tests that prove the schema enforces its rules.

## Writes (nothing else)
- `service/academy/db/__init__.py`
- `service/academy/db/schema.sql`
- `service/tests/test_schema.py`

## Build
1. `schema.sql` creates exactly the tables below, using `CREATE TABLE IF NOT EXISTS` and
   `CREATE TRIGGER IF NOT EXISTS`, so that applying it twice is harmless. Timestamps are ISO-8601 `TEXT`.
   Use the column names, types and constraints exactly as written.
2. In `academy/db/__init__.py`:
   - `SCHEMA_VERSION = 1`
   - `TABLES: tuple[str, ...]`: all 23 table names below, in order.
   - `APPEND_ONLY: tuple[str, ...] = ("check_run", "assistance_event", "evidence", "source_snapshot", "user_decision")`
   - `connect(path: str | Path = ":memory:") -> sqlite3.Connection`: opens the database, turns on
     `PRAGMA foreign_keys = ON`, sets `row_factory = sqlite3.Row`, and uses `PRAGMA journal_mode = WAL`
     when `path` is a file.
   - `apply_schema(conn: sqlite3.Connection) -> None`: runs `schema.sql` and, if `schema_version` is
     empty, inserts `SCHEMA_VERSION`.

### Learning tables
- `concept(id TEXT PRIMARY KEY, name TEXT NOT NULL, course_code TEXT NOT NULL CHECK (course_code IN ('CS101','CS102','CS201','CS202','AI301','AI401')), plain TEXT NOT NULL DEFAULT '')`
- `concept_prereq(concept_id TEXT NOT NULL REFERENCES concept(id), requires_id TEXT NOT NULL REFERENCES concept(id), PRIMARY KEY (concept_id, requires_id), CHECK (concept_id <> requires_id))`
- `mission(id TEXT PRIMARY KEY, course_code TEXT NOT NULL CHECK (same six codes), number TEXT NOT NULL, title TEXT NOT NULL, manifest_version INTEGER NOT NULL CHECK (manifest_version >= 1), manifest_json TEXT NOT NULL)`
- `mission_concept(mission_id TEXT NOT NULL REFERENCES mission(id), concept_id TEXT NOT NULL REFERENCES concept(id), PRIMARY KEY (mission_id, concept_id))`
- `attempt(id INTEGER PRIMARY KEY AUTOINCREMENT, mission_id TEXT NOT NULL REFERENCES mission(id), manifest_version INTEGER NOT NULL, code_hash TEXT, started_at TEXT NOT NULL, ended_at TEXT, status TEXT NOT NULL CHECK (status IN ('open','passed','failed','abandoned')))`
- `check_run(id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id INTEGER NOT NULL REFERENCES attempt(id), check_id TEXT NOT NULL, passed INTEGER NOT NULL CHECK (passed >= 0), total INTEGER NOT NULL CHECK (total >= passed), code_hash TEXT NOT NULL, ran_at TEXT NOT NULL)`
- `assistance_event(id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id INTEGER REFERENCES attempt(id), kind TEXT NOT NULL CHECK (kind IN ('hint','reveal','coach_tool_call','user_tag')), level INTEGER, source TEXT NOT NULL CHECK (source IN ('service','user')), detail TEXT NOT NULL DEFAULT '', at TEXT NOT NULL)`
- `evidence(id INTEGER PRIMARY KEY AUTOINCREMENT, concept_id TEXT NOT NULL REFERENCES concept(id), attempt_id INTEGER REFERENCES attempt(id), kind TEXT NOT NULL CHECK (kind IN ('explanation','prediction','change','debugging','review','transfer','check')), track TEXT NOT NULL CHECK (track IN ('solo','with_agents')), model_assessed INTEGER NOT NULL DEFAULT 0 CHECK (model_assessed IN (0,1)), summary TEXT NOT NULL, mission_version INTEGER, code_hash TEXT, at TEXT NOT NULL)`
- `capability_state(concept_id TEXT PRIMARY KEY REFERENCES concept(id), state TEXT NOT NULL CHECK (state IN ('fog','seen','practised','demonstrated')), updated_at TEXT NOT NULL)`
- `review_item(id INTEGER PRIMARY KEY AUTOINCREMENT, concept_id TEXT NOT NULL REFERENCES concept(id), due_at TEXT NOT NULL, interval_days INTEGER NOT NULL CHECK (interval_days IN (1,3,7,21)), last_result TEXT CHECK (last_result IN ('recalled','refresher')))`
- `resume_state(id INTEGER PRIMARY KEY CHECK (id = 1), mission_id TEXT REFERENCES mission(id), code_hash TEXT, worked TEXT NOT NULL DEFAULT '', open_issue TEXT NOT NULL DEFAULT '', next_step TEXT NOT NULL DEFAULT '', saved_at TEXT NOT NULL)`
- `term(id INTEGER PRIMARY KEY AUTOINCREMENT, term TEXT NOT NULL, context TEXT NOT NULL, concept_id TEXT REFERENCES concept(id), captured_at TEXT NOT NULL)`

### Research tables
- `company(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, website TEXT, yc_batch TEXT, notes TEXT NOT NULL DEFAULT '')`
- `founder(id INTEGER PRIMARY KEY AUTOINCREMENT, company_id INTEGER NOT NULL REFERENCES company(id), name TEXT NOT NULL, homepage TEXT)`
- `profile_fact(id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL, value TEXT NOT NULL, selected INTEGER NOT NULL DEFAULT 0 CHECK (selected IN (0,1)))`
- `watched_source(id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT NOT NULL UNIQUE, company_id INTEGER REFERENCES company(id), cadence_days INTEGER NOT NULL DEFAULT 7 CHECK (cadence_days >= 1), last_success_at TEXT, next_due_at TEXT)`
- `source_snapshot(id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT NOT NULL, final_url TEXT NOT NULL, fetched_at TEXT NOT NULL, http_status INTEGER NOT NULL, content_type TEXT, publisher TEXT, author TEXT, text_hash TEXT NOT NULL, raw_path TEXT NOT NULL, text_path TEXT NOT NULL)`
- `observation(id INTEGER PRIMARY KEY AUTOINCREMENT, snapshot_id INTEGER REFERENCES source_snapshot(id), subject_type TEXT NOT NULL CHECK (subject_type IN ('company','founder')), subject_id INTEGER NOT NULL, statement TEXT NOT NULL, excerpt TEXT, locator TEXT, stated_date TEXT, date_basis TEXT NOT NULL CHECK (date_basis IN ('stated','inferred','unknown')), provenance TEXT NOT NULL CHECK (provenance IN ('source_verified','unverified_model_claim','user_provided')), origin_key TEXT, created_by TEXT NOT NULL CHECK (created_by IN ('pipeline','model','user')), created_at TEXT NOT NULL, CHECK (provenance = 'user_provided' OR snapshot_id IS NOT NULL), CHECK (provenance <> 'source_verified' OR excerpt IS NOT NULL))`
- `connection_proposal(id INTEGER PRIMARY KEY AUTOINCREMENT, statement TEXT NOT NULL, interpretation TEXT NOT NULL, unknowns TEXT NOT NULL DEFAULT '', proposed_by TEXT NOT NULL CHECK (proposed_by IN ('model','user')), status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','accepted','rejected','edited')), created_at TEXT NOT NULL)`
- `connection_evidence(proposal_id INTEGER NOT NULL REFERENCES connection_proposal(id), observation_id INTEGER NOT NULL REFERENCES observation(id), stance TEXT NOT NULL CHECK (stance IN ('supports','opposes')), PRIMARY KEY (proposal_id, observation_id))`
- `user_decision(id INTEGER PRIMARY KEY AUTOINCREMENT, subject_type TEXT NOT NULL CHECK (subject_type IN ('proposal','observation','action')), subject_id INTEGER, decision TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', decided_at TEXT NOT NULL)`
- `refresh_run(id INTEGER PRIMARY KEY AUTOINCREMENT, watched_source_id INTEGER NOT NULL REFERENCES watched_source(id), started_at TEXT NOT NULL, finished_at TEXT, status TEXT NOT NULL CHECK (status IN ('running','unchanged','changed','failed')), error TEXT, snapshot_id INTEGER REFERENCES source_snapshot(id))`
- `schema_version(version INTEGER NOT NULL)`

### Append-only rule
For each table in `APPEND_ONLY`, add two triggers, `<table>_no_update` (BEFORE UPDATE) and
`<table>_no_delete` (BEFORE DELETE). Each does `SELECT RAISE(ABORT, '<table> is append-only');`

## Tests (write all of these in `service/tests/test_schema.py`)
Use a fresh `connect(":memory:")` plus `apply_schema` per test (a fixture is fine).
1. `test_tables_exist`: the set of tables in `sqlite_master` (excluding `sqlite_%`) equals `set(TABLES)`, and `len(TABLES) == 23`.
2. `test_apply_twice_is_harmless`: calling `apply_schema` twice raises nothing, and `schema_version` has exactly one row, with value 1.
3. `test_foreign_keys_enforced`: inserting an `observation` with `snapshot_id = 999` (and `provenance = 'source_verified'`) raises `sqlite3.IntegrityError`.
4. `test_enum_checks`: each of these bad inserts raises `sqlite3.IntegrityError`:
   - `observation.provenance = 'rumour'`
   - `observation.date_basis = 'guess'`
   - `evidence.track = 'cheat'`
   - `evidence.kind = 'vibes'`
   - `capability_state.state = 'master'`
   - `assistance_event.kind = 'answer'`
   - `connection_proposal.status = 'maybe'`
   - `refresh_run.status = 'done'`
   - `concept.course_code = 'CS999'`
   - `review_item.interval_days = 2`
   
   Use one parametrized test. Make sure every other column in each insert is valid, so the named column is the only reason it fails.
5. `test_observation_rules`:
   - A `source_verified` observation with `excerpt = NULL` fails.
   - An `unverified_model_claim` with `snapshot_id = NULL` fails.
   - A `user_provided` observation with `snapshot_id = NULL` succeeds.
6. `test_append_only`: for every table in `APPEND_ONLY`, insert one valid row (create any parent rows it needs). Then both an `UPDATE` and a `DELETE` raise `sqlite3.DatabaseError`, and the error message contains `"append-only"`.
7. `test_check_run_totals`: `passed = 3, total = 2` raises `sqlite3.IntegrityError`.
8. `test_resume_state_singleton`: inserting `resume_state` with `id = 2` raises `sqlite3.IntegrityError`.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q tests/test_schema.py` shows all tests passing and no skips. Also run
`uv run ruff check academy/db tests/test_schema.py`, which must be clean.

## Reject if
- Any table, column, constraint or trigger differs from this contract, or extra tables appear.
- A test is missing, weakened, or passes without exercising the rule it names.
- Anything outside "Writes" changes, or a new dependency appears.
