# W14: the lesson engine (contract for Codex)

The server side of the lesson screen: read lessons, keep his answers, set up his project, let the page edit and run
his file, run checks, and stream answers from the Claude Code tutor. Claude builds the page against this contract in
parallel, so names and shapes here are binding. Ask in the work chat before changing any of them.

Branch `w14-lessons` in the worktree `~/agent-academy-wt/w14-lessons`, from `main` at or after `6d5bce1`. Commit
there. Never push, never merge, never touch `main` or another worktree.

## Lessons on disk
- A lesson is a folder `course/<course>/<nn-slug>/` holding `manifest.json`, `lesson.md`, and optionally
  `starter/`, `fixtures/`, `checks/`. Lesson 1 is `course/cs101/01-worth-a-look/`; read it before anything else.
- Lesson ids match `[a-z0-9]+(-[a-z0-9]+)*`, at most 40 characters. Build the id → folder index by scanning
  `course/*/*/manifest.json`; an id found twice is a startup error.
- **Parsing `lesson.md`.** Front matter sits between a leading `---` line and the next `---` line. The body splits
  into steps on lines that are exactly `---`, but never inside a fenced block. Each step opens with `## Title`.
  Inside a step, keep order: prose becomes `{"kind": "md", "text": ...}` (raw markdown, trimmed, empty pieces
  dropped). Each fence ```` ```kind args ```` becomes a block. Args are positional words plus `key=value` pairs, where
  a value may be double-quoted. An unknown kind or a missing required arg is an error.

| kind | args | JSON |
|---|---|---|
| `cards` | fixture path | `{kind, src, items}` (`items` is the parsed fixture JSON) |
| `choose` | fixture path, `save=`, optional `min_each=` | `{kind, src, items, save, min_each}` (`min_each` defaults to 0) |
| `write` | `save=`, optional `placeholder=` | `{kind, save, placeholder}` |
| `python` / `text` | none | `{kind, code}` |
| `shell` | none | `{kind, code, commands}` (`commands` = runnable lines, see Run) |
| `predict` | none | `{kind, id, prompt}`, `id` = `"s<step index>-p<n>"`, n counting from 1 within the step |
| `deeper` | none | `{kind, text}` |
| `setup` | target file | `{kind, file}` |
| `signal` | fixture path, `save=` | `{kind, src, items, save}` |
| `task` | zone word (`hands`), `file=` | `{kind, zone, file, text}` |
| `check` | check ids | `{kind, checks: [{id, role}]}` (`role` from the manifest, default `"graded"`) |
| `map` | `practised=a,b,c` | `{kind, practised: [...]}` |

- Fixture paths must resolve inside the lesson's `fixtures/` folder.
- Step indexes start at 0. A content test parses every lesson on disk; lesson 1 has 11 steps.

## The ledger
Add an append-only table `lesson_event(id INTEGER PRIMARY KEY, lesson_id TEXT NOT NULL, kind TEXT NOT NULL,
key TEXT, value_json TEXT NOT NULL, created_at TEXT NOT NULL)`. The kinds are `step`, `answer`, `setup`, `file`,
`run`, `check` and `tutor`. Block UPDATE and DELETE with triggers, the way the existing append-only tables do. State is
the fold of the events: the latest step, the latest value per answer key, the latest check results.

## Endpoints (all need the token)

**`GET /api/lessons`**
- Returns `[{id, course, title, build, step_count, step, done}]`, sorted by id.

**`GET /api/lessons/{id}`**
- Returns `{id, course, title, build, learner_repo, targets, concepts, steps: [{index, title, blocks}]}`.

**`GET /api/lessons/{id}/state`**
- Returns `{step, answers, last_check, done}`.
- `last_check` is null before the first check.
- `done` means the last step was reached and every graded check has passed at least once.

**`PUT /api/lessons/{id}/state`**
- The body is `{step?, answers?}`. It appends events and returns the new state.
- Answer keys must be declared by a block (`save=` or a predict `id`), and each value is at most 8 KB of JSON.
- Validate `choose` values: a list of fixture `n`s with at least `min_each` picked and at least `min_each` not picked.
- Validate `signal` values: `{"name": str, "has": [n...]}`. The name must be an identifier that isn't a keyword, a
  builtin, or one of the fixture's fields.
- Validation failures return 422 in the usual `{"error": ...}` shape.

**`POST /api/lessons/{id}/setup`**
- Copies `starter/` into `learner_repo`, expanding `~`. It creates the folder (0755) and never overwrites a file.
- Returns `{repo, created, existing}`.
- It refuses a repo that resolves inside a temp root, inside this repository, or outside the home folder.

**`GET /api/lessons/{id}/files/{name}`**
- Returns `{name, text, mtime}`.
- `name` must be one of the manifest's `targets`, exactly.

**`PUT /api/lessons/{id}/files/{name}`**
- The body is `{text, base_mtime?}`. The write is atomic (temp file plus rename in the same folder), at most 100 KB.
- Returns 409 when `base_mtime` is given and the file changed on disk since then, because he edited elsewhere.
- Returns `{mtime}` and records a `file` event without the text.

**`POST /api/lessons/{id}/run`**
- The body is `{command}`. It must equal one of the lesson's runnable commands. To get those from the `shell` blocks,
  take every line, drop `cd` lines that name the learner repo, and keep the rest. Today the only shape allowed is
  `python3 <target>`.
- It runs with `shutil.which("python3")`, his own Python, not the service's, using `cwd` = the repo.
- It runs under `sandbox-exec` on macOS: no network, with writes allowed only inside the repo and its own temp folder.
  Reuse the runner's profile builder.
- Limits: a 10 s timeout, and stdout and stderr are each capped at 64 KB.
- Returns `{command, exit_code, stdout, stderr, duration_ms, timed_out}` and records a `run` event.

**`POST /api/lessons/{id}/check`**
- The body is `{ids?}`. It runs the manifest's checks, or only the ids given.
- Extend `runner.run_checks` for lesson folders:
  - accept hyphenated ids
  - copy `fixtures/` next to `checks/`
  - write `state.json` with the answer keys each check declares in `state`
- The old missions must keep working.
- Returns `{attempt_id, results: [{id, role, passed, message}]}` and records a `check` event.
- A `compare` check's message is shown as a meter, never as a failure.

**`POST /api/tutor`**
- The body is `{lesson_id, step, question, session_id?}`. It streams `text/event-stream` with these events:
  - `delta` `{text}`
  - `done` `{session_id}`
  - `error` `{message}`
- Only one tutor runs at a time; a second request gets 409.
- The launch matches what we proved: `claude -p <prompt> --model sonnet --tools "" --strict-mcp-config --mcp-config
  '{"mcpServers":{}}' --setting-sources local --disable-slash-commands --output-format stream-json --verbose
  --include-partial-messages [--resume <session_id>] --append-system-prompt <rules>`.
- Process settings:
  - `cwd` is `<data_dir>/tutor`.
  - `stdin` is closed.
  - `ANTHROPIC_API_KEY` and `ANTHROPIC_AUTH_TOKEN` are removed from the environment.
  - The `claude` binary comes from `shutil.which`, falling back to `~/.local/bin/claude`.
  - The whole call times out at 120 s.
  - Never `--bare` and never an API key.
- The prompt carries:
  - the lesson title
  - the step's title and its blocks rendered as plain text
  - whether the step holds a `hands` task
  - the current text of the target file
  - the last run's output and the last check messages
  - his question
- The rules (system prompt append):
  - Shubhra's tutor: he's near-beginner at code but an experienced AI-assisted builder.
  - Answers are 2 to 4 sentences unless he asks for depth.
  - Plain words: explain any jargon, no headers, no em dashes.
  - Tone: a sharp senior friend, never kiddish.
  - On a `hands` step, never write code that solves the task. Explain concepts, give a hint, or ask a question.
  - Never claim a check passed.
- Text comes from the partial `content_block_delta` text events. If there are none, send the final `result` text as
  one delta. The `session_id` comes from the `result` event.
- Records a `tutor` event with the step, the zone, the question, the full answer and the session id.

## Tests (`uv run pytest -q` in `service/`, all green)
- Lesson 1 parses into 11 steps with the expected block kinds.
- Every lesson on disk parses.
- State round-trips. Undeclared keys and bad values get 422.
- Setup copies into a temporary HOME and never overwrites.
- Files:
  - only targets are served
  - writes are atomic
  - a stale `base_mtime` gets 409
- Run accepts only declared commands, returns output, and times out.
- Check on lesson 1 returns `decides` and `gut_agreement` with their roles, using the real checks and a written state.
- Tutor uses a fake `claude` on `PATH` that prints canned stream-json. **No real model call in tests.** It covers
  streaming, the 409 lock, and the recorded event.
- `lesson_event` refuses UPDATE and DELETE.
- The existing 99 tests stay green.

## Not in this task
The page (Claude's), the academy MCP server, grading, and the map's place data.
