-- Academy ledger and research store schema.
-- Applying this file more than once is harmless: every object is IF NOT EXISTS.

-- Learning tables

CREATE TABLE IF NOT EXISTS lesson_event (
    id INTEGER PRIMARY KEY,
    lesson_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('step','answer','setup','file','run','check','tutor')),
    key TEXT,
    value_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lesson_event_lesson ON lesson_event(lesson_id, id);
CREATE TRIGGER IF NOT EXISTS lesson_event_no_update BEFORE UPDATE ON lesson_event
BEGIN SELECT RAISE(ABORT, 'lesson_event is append-only'); END;
CREATE TRIGGER IF NOT EXISTS lesson_event_no_delete BEFORE DELETE ON lesson_event
BEGIN SELECT RAISE(ABORT, 'lesson_event is append-only'); END;

-- His reactions while learning: one tap per step, and two questions at the end of a lesson. Append-only.
CREATE TABLE IF NOT EXISTS lesson_feedback (
    id INTEGER PRIMARY KEY,
    lesson_id TEXT NOT NULL,
    step INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('reaction','useful','can_change')),
    value TEXT NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lesson_feedback_lesson ON lesson_feedback(lesson_id, id);
CREATE TRIGGER IF NOT EXISTS lesson_feedback_no_update BEFORE UPDATE ON lesson_feedback
BEGIN SELECT RAISE(ABORT, 'lesson_feedback is append-only'); END;
CREATE TRIGGER IF NOT EXISTS lesson_feedback_no_delete BEFORE DELETE ON lesson_feedback
BEGIN SELECT RAISE(ABORT, 'lesson_feedback is append-only'); END;

CREATE TABLE IF NOT EXISTS concept (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    course_code TEXT NOT NULL CHECK (course_code IN ('CS101','CS102','CS201','CS202','AI301','AI401')),
    plain TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS concept_prereq (
    concept_id TEXT NOT NULL REFERENCES concept(id),
    requires_id TEXT NOT NULL REFERENCES concept(id),
    PRIMARY KEY (concept_id, requires_id),
    CHECK (concept_id <> requires_id)
);

CREATE TABLE IF NOT EXISTS mission (
    id TEXT PRIMARY KEY,
    course_code TEXT NOT NULL CHECK (course_code IN ('CS101','CS102','CS201','CS202','AI301','AI401')),
    number TEXT NOT NULL,
    title TEXT NOT NULL,
    manifest_version INTEGER NOT NULL CHECK (manifest_version >= 1),
    manifest_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mission_concept (
    mission_id TEXT NOT NULL REFERENCES mission(id),
    concept_id TEXT NOT NULL REFERENCES concept(id),
    PRIMARY KEY (mission_id, concept_id)
);

CREATE TABLE IF NOT EXISTS attempt (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mission_id TEXT NOT NULL REFERENCES mission(id),
    manifest_version INTEGER NOT NULL,
    code_hash TEXT,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    status TEXT NOT NULL CHECK (status IN ('open','passed','failed','abandoned'))
);

CREATE TABLE IF NOT EXISTS check_run (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    attempt_id INTEGER NOT NULL REFERENCES attempt(id),
    check_id TEXT NOT NULL,
    passed INTEGER NOT NULL CHECK (passed >= 0),
    total INTEGER NOT NULL CHECK (total >= passed),
    code_hash TEXT NOT NULL,
    ran_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS assistance_event (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    attempt_id INTEGER REFERENCES attempt(id),
    kind TEXT NOT NULL CHECK (kind IN ('hint','reveal','coach_tool_call','user_tag')),
    level INTEGER,
    source TEXT NOT NULL CHECK (source IN ('service','user')),
    detail TEXT NOT NULL DEFAULT '',
    at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    concept_id TEXT NOT NULL REFERENCES concept(id),
    attempt_id INTEGER REFERENCES attempt(id),
    kind TEXT NOT NULL CHECK (kind IN ('explanation','prediction','change','debugging','review','transfer','check')),
    track TEXT NOT NULL CHECK (track IN ('solo','with_agents')),
    model_assessed INTEGER NOT NULL DEFAULT 0 CHECK (model_assessed IN (0,1)),
    summary TEXT NOT NULL,
    mission_version INTEGER,
    code_hash TEXT,
    at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS capability_state (
    concept_id TEXT PRIMARY KEY REFERENCES concept(id),
    state TEXT NOT NULL CHECK (state IN ('fog','seen','practised','demonstrated')),
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS review_item (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    concept_id TEXT NOT NULL REFERENCES concept(id),
    due_at TEXT NOT NULL,
    interval_days INTEGER NOT NULL CHECK (interval_days IN (1,3,7,21)),
    last_result TEXT CHECK (last_result IN ('recalled','refresher'))
);

CREATE TABLE IF NOT EXISTS resume_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    mission_id TEXT REFERENCES mission(id),
    code_hash TEXT,
    worked TEXT NOT NULL DEFAULT '',
    open_issue TEXT NOT NULL DEFAULT '',
    next_step TEXT NOT NULL DEFAULT '',
    saved_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS term (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    term TEXT NOT NULL,
    context TEXT NOT NULL,
    concept_id TEXT REFERENCES concept(id),
    captured_at TEXT NOT NULL
);

-- Research tables

CREATE TABLE IF NOT EXISTS company (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    website TEXT,
    yc_batch TEXT,
    notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS founder (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL REFERENCES company(id),
    name TEXT NOT NULL,
    homepage TEXT
);

CREATE TABLE IF NOT EXISTS profile_fact (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    label TEXT NOT NULL,
    value TEXT NOT NULL,
    selected INTEGER NOT NULL DEFAULT 0 CHECK (selected IN (0,1))
);

CREATE TABLE IF NOT EXISTS watched_source (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL UNIQUE,
    company_id INTEGER REFERENCES company(id),
    cadence_days INTEGER NOT NULL DEFAULT 7 CHECK (cadence_days >= 1),
    last_success_at TEXT,
    next_due_at TEXT
);

CREATE TABLE IF NOT EXISTS source_snapshot (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url TEXT NOT NULL,
    final_url TEXT NOT NULL,
    fetched_at TEXT NOT NULL,
    http_status INTEGER NOT NULL,
    content_type TEXT,
    publisher TEXT,
    author TEXT,
    text_hash TEXT NOT NULL,
    raw_path TEXT NOT NULL,
    text_path TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS observation (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    snapshot_id INTEGER REFERENCES source_snapshot(id),
    subject_type TEXT NOT NULL CHECK (subject_type IN ('company','founder')),
    subject_id INTEGER NOT NULL,
    statement TEXT NOT NULL,
    excerpt TEXT,
    locator TEXT,
    stated_date TEXT,
    date_basis TEXT NOT NULL CHECK (date_basis IN ('stated','inferred','unknown')),
    provenance TEXT NOT NULL CHECK (provenance IN ('source_verified','unverified_model_claim','user_provided')),
    origin_key TEXT,
    created_by TEXT NOT NULL CHECK (created_by IN ('pipeline','model','user')),
    created_at TEXT NOT NULL,
    CHECK (provenance = 'user_provided' OR snapshot_id IS NOT NULL),
    CHECK (provenance <> 'source_verified' OR excerpt IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS connection_proposal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    statement TEXT NOT NULL,
    interpretation TEXT NOT NULL,
    unknowns TEXT NOT NULL DEFAULT '',
    proposed_by TEXT NOT NULL CHECK (proposed_by IN ('model','user')),
    status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','accepted','rejected','edited')),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS connection_evidence (
    proposal_id INTEGER NOT NULL REFERENCES connection_proposal(id),
    observation_id INTEGER NOT NULL REFERENCES observation(id),
    stance TEXT NOT NULL CHECK (stance IN ('supports','opposes')),
    PRIMARY KEY (proposal_id, observation_id)
);

CREATE TABLE IF NOT EXISTS user_decision (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_type TEXT NOT NULL CHECK (subject_type IN ('proposal','observation','action')),
    subject_id INTEGER,
    decision TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    decided_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS refresh_run (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    watched_source_id INTEGER NOT NULL REFERENCES watched_source(id),
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL CHECK (status IN ('running','unchanged','changed','failed')),
    error TEXT,
    snapshot_id INTEGER REFERENCES source_snapshot(id)
);

CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER NOT NULL
);

-- Append-only triggers

CREATE TRIGGER IF NOT EXISTS check_run_no_update
BEFORE UPDATE ON check_run
BEGIN
    SELECT RAISE(ABORT, 'check_run is append-only');
END;

CREATE TRIGGER IF NOT EXISTS check_run_no_delete
BEFORE DELETE ON check_run
BEGIN
    SELECT RAISE(ABORT, 'check_run is append-only');
END;

CREATE TRIGGER IF NOT EXISTS assistance_event_no_update
BEFORE UPDATE ON assistance_event
BEGIN
    SELECT RAISE(ABORT, 'assistance_event is append-only');
END;

CREATE TRIGGER IF NOT EXISTS assistance_event_no_delete
BEFORE DELETE ON assistance_event
BEGIN
    SELECT RAISE(ABORT, 'assistance_event is append-only');
END;

CREATE TRIGGER IF NOT EXISTS evidence_no_update
BEFORE UPDATE ON evidence
BEGIN
    SELECT RAISE(ABORT, 'evidence is append-only');
END;

CREATE TRIGGER IF NOT EXISTS evidence_no_delete
BEFORE DELETE ON evidence
BEGIN
    SELECT RAISE(ABORT, 'evidence is append-only');
END;

CREATE TRIGGER IF NOT EXISTS source_snapshot_no_update
BEFORE UPDATE ON source_snapshot
BEGIN
    SELECT RAISE(ABORT, 'source_snapshot is append-only');
END;

CREATE TRIGGER IF NOT EXISTS source_snapshot_no_delete
BEFORE DELETE ON source_snapshot
BEGIN
    SELECT RAISE(ABORT, 'source_snapshot is append-only');
END;

CREATE TRIGGER IF NOT EXISTS user_decision_no_update
BEFORE UPDATE ON user_decision
BEGIN
    SELECT RAISE(ABORT, 'user_decision is append-only');
END;

CREATE TRIGGER IF NOT EXISTS user_decision_no_delete
BEFORE DELETE ON user_decision
BEGIN
    SELECT RAISE(ABORT, 'user_decision is append-only');
END;
