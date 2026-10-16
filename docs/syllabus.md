# Syllabus v1 (17 Oct 2026)

Six courses, six builds, about 75 lessons. Each lesson is 8 to 15 short steps (one idea, 2 to 4 sentences, one
example, one action). "He can then" is the capability the lesson leaves him with. Levels: L1 recognise, L2 use and
debug including a fresh variant, L3 deep. Stage tags: G Get, O Organize, S Store, R Reason, A Act, V Verify.

Every course ends with: a **milestone** (the build's first real release), a **trial** (a broken version of the build
plus a fresh independent variant), and a **viva** (8 to 12 minutes on his own code). Each course lists its
**gates**: the independent skills that must pass on their own.

---

## CS101 How software works · Rootfall Glade · build: Scout
Founder research from local records, then one live fetch, ending in a digest he uses for outreach.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | Which updates deserve a look? | Turn his judgment about six real-looking YC updates (some misleading) into a running decision | running a program, values, booleans, `if`/`else` (L2) · R |
| 2 | Rules that compete | Decide which rule wins when two apply, and encode it | `elif`, `and`/`or`/`not`, comparisons, precedence (L2) · R |
| 3 | One rule, many updates | Apply his policy to a whole batch | lists, `for` loops (L2) · O |
| 4 | An update is a record | Work with fields like company, title, source, date | dictionaries, missing keys, `.get` (L2) · O |
| 5 | Make it reusable | Split Scout into get, judge, digest steps | functions, arguments, `return` (L2) · O |
| 6 | Read the crash | Use a traceback as evidence and find the line | tracebacks, the five common errors (L2) · V |
| 7 | Prove it | Write checks that would catch his own mistakes | pytest, tests as claims (L2) · V |
| 8 | Records on disk | Load updates from JSON and CSV, survive bad input | files, paths, JSON, CSV, malformed data (L2) · G S |
| 9 | Fresh or stale? | Rank by recency without being fooled by missing dates | `datetime`, parsing, "no date" vs "old date" (L2) · O V |
| 10 | Save like an engineer | Commit, read a diff, undo safely | git init/commit/diff/log/restore, identity (L2) · V |
| 11 | A digest worth reading | Produce a clean digest with sources, sorted his way | f-strings, sorting, Markdown/HTML output (L2) · A |
| 12 | First contact with the web | Fetch one public page and pull out its title | URL, HTTP GET (L1), `urllib`/`requests` · G |
| 13 | Milestone: Scout v0 | Run Scout on five real founders and use the digest | integration |

**Gates:** a function with conditions over a list of records; a test that catches a planted bug; finding a bug from a
traceback; a commit plus reading its diff. **Trial:** Scout with planted faults (wrong precedence, missing-key
crash, a misleading duplicate update, a swallowed error) plus a new rule written independently.

---

## CS102 Data and storage · The Riverwild · build: Study assistant · revisit: Scout goes live
Slides and PDFs into structured, source-referenced notes. Then Scout learns the live web.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | What's really in a PDF | Extract text page by page and see why it's messy | PDF text extraction, pages (L2) · G |
| 2 | Shape from mess | Find headings, definitions and lists in raw text | string methods, regex basics (L2) · O |
| 3 | Model a lecture | Represent sections, points and page references | nested data structures (L2) · O |
| 4 | JSON as a contract | Save notes in a shape other programs can trust | JSON, schema thinking, validation (L2) · S V |
| 5 | Tables that remember | Store notes in SQLite and query them | tables, rows, `INSERT`/`SELECT`, keys (L2) · S |
| 6 | Questions across tables | Answer "which lectures cover X?" | `JOIN`, indexes (L1) · S R |
| 7 | Don't store it twice | Catch duplicate slides and repeated notes | identity, normalisation, hashing (L2) · O V |
| 8 | Study assistant v1 | Turn a real course's slides into a study sheet with page refs | integration, deterministic extraction |
| 9 | How the web answers | Call free JSON APIs (Hacker News, GitHub) and read responses | HTTP request/response, status codes, headers, JSON APIs (L2) · G |
| 10 | Polite collection | Fetch without hammering sites or crashing on errors | rate limits, robots.txt, timeouts, retries (L2) · G V |
| 11 | What changed? | Keep page history and spot real changes | snapshots, text hashing, change detection (L2) · S V |
| 12 | Milestone: Scout v1 | A live founder watchlist with history | integration |

**Gates:** a correct `JOIN` written alone; a parser that handles a malformed page; an HTTP call with error handling.
**Trial:** a data pipeline with a wrong join, duplicate inserts, an encoding bug and an unhandled 404.

---

## CS201 Web apps · Glasswood · build: Club assistant
A web app over club-chat exports he chooses to provide (or fictional ones): search, decisions, deadlines.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | What the browser is doing | Read a page's structure and watch its requests in devtools | HTML, CSS, DOM, devtools (L2) · A |
| 2 | A server of your own | Serve JSON from his own backend | FastAPI, routes, request/response (L2) · A |
| 3 | Chats into a database | Parse an export into messages with time and sender | parsing, timestamps, SQLite schema (L2) · G O S |
| 4 | Find anything | Search by person, date or keyword through the API | query parameters, filtering, SQL (L2) · R |
| 5 | TypeScript, fast | Write typed code for the browser | TypeScript basics (L2) · A |
| 6 | A real interface | Build components that load from his API | React components, state, fetch (L2) · A |
| 7 | What needs you | Surface decisions and deadlines by rules | rule-based extraction, ranking (L2) · R |
| 8 | Change things safely | Mark items done or assigned with validated forms | POST/PUT, validation (L2) · A V |
| 9 | Who's allowed | Add a local login and understand common web attacks | sessions, auth, XSS/CSRF/injection (L1/L2) · V |
| 10 | Ship it at ₹0 | Run it reliably on his machine or a free host | config, environments, free deploy (L1/L2) · A |
| 11 | Milestone: Club assistant v1 | A working club web app | integration |

**Gates:** an API endpoint written alone; a component that loads and shows data; explaining one security hole and its
fix. **Trial:** a broken app (endpoint mismatch, state bug, injection risk, broken validation).

---

## CS202 Reliability · Ironbark Ridge · build: Ghost · revisit: Scout and Club on schedules
Record and replay one browser workflow, verify it, and recover when pages change.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | Programs that run without you | Schedule a script and pass it config safely | processes, scheduling, environment variables (L2) · A |
| 2 | Logs that tell the story | Diagnose a failure from logs alone | structured logging, levels (L2) · V |
| 3 | When things fail | Retry the right things and never double-do the wrong ones | retries, backoff, timeouts, idempotency (L2) · V |
| 4 | Driving a browser | Automate navigation and clicks | Playwright, selectors, actions (L2) · A |
| 5 | Ghost records | Capture a workflow as editable explicit steps | routine files, recording (L2) · G S |
| 6 | Ghost replays and checks | Prove the outcome happened | assertions, screenshots as evidence (L2) · V |
| 7 | Why it flakes | Fix race conditions instead of adding sleeps | async/await, waits, timing (L2) · V |
| 8 | When the page changes | Detect a changed page and stop safely for a human | change detection, safe failure (L2) · V |
| 9 | Tests at the right level | Choose unit, integration or end-to-end tests | test pyramid, fixtures, free CI (L1/L2) · V |
| 10 | Revisit: everything on schedule | Scout and Club run daily with logs and retries | scheduling, recovery (L2) |
| 11 | Milestone: Ghost v0 | One real workflow, replayed and verified | integration |

**Gates:** an idempotent retry written alone; diagnosing a failure from logs; a non-flaky browser check. **Trial:**
an unfamiliar broken app with intermittent failures (built by Codex).

---

## AI301 Models and agents · Whispering Grove · build: Continue · revisits: AI for Study, Club, Scout
Rebuild a project's current state from repo history, docs and chats.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | What a model is doing | Predict when a model will be confidently wrong | tokens, context window, sampling, hallucination (L2) · R |
| 2 | Models from code at ₹0 | Call Codex or Claude from a script within his plans | headless CLIs, limits, cost discipline (L2) · R |
| 3 | Output you can trust | Force and validate structured answers | JSON schemas, validation, repair loops (L2) · R V |
| 4 | Grounded answers | Make answers cite sources or refuse | retrieval (keyword, then embeddings L1), citations (L2) · G R V |
| 5 | Continue gathers | Pull state from git history, docs and chat exports | git log/diff parsing, chunking (L2) · G O |
| 6 | Continue reconstructs | List decisions, open questions and contradictions with evidence | synthesis with evidence links (L2) · R |
| 7 | Evals | Measure whether it's right, and catch regressions | test sets with known answers, scoring (L2/L3) · V |
| 8 | Tools and the agent loop | Let a model call his functions safely | tool calling, the loop (L2) · R A |
| 9 | MCP | Expose one of his tools to Claude Code | MCP servers (L2) · A |
| 10 | Revisits: AI upgrades | Study simplification, club summaries, Scout suggestions, each with evals | applied (L2) |
| 11 | Milestone: Continue v1 | A real handoff for one of his projects | integration |

**Gates:** a schema-validated model call written alone; an eval that catches a wrong answer; explaining one
hallucination's cause. **Trial:** misleading data whose model output looks right but isn't.

---

## AI401 Harness engineering · The Great Tree · build: VAR · graduation: the investigation
Inspect, replay and supervise the agents he built. Then the forensic-style graduation.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | Anatomy of a harness | Name every part: model, tools, state, permissions, feedback | harness architecture (L3) · all |
| 2 | Traces | Record every agent action in a replayable form | tracing, event logs (L3) · S V |
| 3 | Replay | Re-run a trace and diff two runs | deterministic replay (L3) · V |
| 4 | Permissions | Draw approval boundaries and sandbox an agent | allowlists, sandboxes, approvals (L3) · V |
| 5 | Break it on purpose | Inject bad tool results, timeouts and misleading sources | failure injection (L3) · V |
| 6 | Survive and resume | Checkpoint and resume long runs | durable execution, idempotency (L3) · V |
| 7 | Context engineering | Decide what an agent sees and when | context budgets, summaries, handoffs (L3) · R |
| 8 | Judge an agent | Measure success, error budgets and regressions | agent evals (L3) · V |
| 9 | One agent or many | Choose a supervision pattern and defend it | multi-agent trade-offs (L2/L3) · R |
| 10 | Milestone: VAR v1 | Supervise Scout's suggester, Continue, Study and Club | integration |
| 11 | Graduation, part 1 | Write mock PostHog, Sentry and billing APIs for a synthetic company | integration · G |
| 12 | Graduation, part 2 | Build the investigation agent, supervised by VAR | integration · all |
| 13 | Graduation, part 3 | Catch the planted traps and defend every finding | integration · V |

**Gates:** a trace replayed and diffed; a permission boundary that holds under a test attack; a failure injected and
recovered. **Final:** the investigation defended in a 30-minute viva.
