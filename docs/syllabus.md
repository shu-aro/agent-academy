# Syllabus v2 (17 Oct 2026)

Six courses, six builds, about 85 lessons. A lesson is a run of short steps: one idea, 2 to 4 sentences, one
example, one action. It takes as many steps as the capability needs, and a hard one can span several sittings.
"He can then" is what the lesson leaves him able to do.

Levels: **L1** recognise it in a real system and say why it exists; **L2** use, change and debug it, including a
fresh variant done without a supplied solution; **L3** design with it and recover from its failures in unfamiliar
cases. Levels in these tables are targets. A level is awarded only when the evidence shows it.
Stage tags: G Get, O Organize, S Store, R Reason, A Act, V Verify.

Every course opens with a demo worth seeing and ends with something he can use. It closes with a **milestone** (the
build's first real release), a **trial** (a broken version of the build plus a fresh independent variant) and a
**viva** (8 to 12 minutes on his own code). **Gates** are the independent skills that must pass on their own.

---

## CS101 How software works · Rootfall Glade · build: Scout
Founder research from local records, then one live fetch, ending in a digest he uses for outreach.
**Opens with:** six startup updates, some misleading, and his call on which deserve a look.
**Ends with:** a digest on five real founders he can act on.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | Which updates deserve a look? | Turn his judgment about six updates into a running decision, and read an error's last line | running a program, values and names, text and True/False, `if`/`else` (L2), reading errors (L1) · R |
| 2 | Rules that compete | Decide which rule wins when two apply, and encode his priority | `elif`, `and`/`or`/`not`, numbers and comparisons, precedence (L2) · R |
| 3 | An update is a record | Keep every field of an update together and add his verdict to it | dictionaries, keys, missing keys and `.get`, changing a record in place (L2) · O |
| 4 | The whole inbox | Triage a dozen updates in one run and count the results | lists, indexing, `for` loops, counting, two names for one list (L2) · O |
| 5 | What the headline says | Pick out funding, hiring and launch news from the text without falling for a trap headline | strings, `in`, `.lower()`, indexing and slicing, f-strings (L2) · O R |
| 6 | Save your work | Commit, read a diff and get back to any earlier version, before he starts reshaping Scout | git init/commit/diff/log/restore, identity, `.gitignore` (L2) · V |
| 7 | Make it reusable | Refactor his own Scout into get, judge and report steps, and trace what runs when | functions, arguments, `return`, execution order (L2) · O |
| 8 | Read the crash | Find a bug from a traceback, and handle errors without hiding them | tracebacks, the five common errors, `try`/`except`, `raise`, swallowed errors (L2) · V |
| 9 | Scout in pieces | Split Scout into modules and give it its own environment with pinned tools | modules, `import`, `uv` environments, installing and pinning a package (L2) · O |
| 10 | Prove it | Write checks that would catch his own mistakes | pytest, tests as claims (L2) · V |
| 11 | Records on disk | Load updates from JSON and CSV, and survive bad rows without losing them | files, paths, JSON, CSV, malformed data (L2) · G S |
| 12 | Fresh or stale? | Rank by recency without being fooled by missing dates | `datetime`, parsing, "no date" vs "old date" (L2) · O V |
| 13 | A digest worth reading | Produce a clean digest with sources, sorted his way | sorting with a key, f-strings, Markdown/HTML output (L2) · A |
| 14 | First contact with the web | Fetch one public page and pull out its title | URLs, HTTP GET (L1), `urllib` · G |
| 15 | Milestone: Scout v0 | Run Scout on five real founders and use the digest | integration |
| side | Watch an agent work (optional, after 10) | Follow a real agent's trace as it fixes a Scout bug | agent traces (L1 preview of AI401) |

**Gates:** a function with conditions over a list of records; a test that catches a planted bug; finding a bug from a
traceback; a commit plus reading its diff. **Trial:** Scout with planted faults (wrong precedence, missing-key
crash, a misleading duplicate update, a swallowed error) plus a new rule written independently.

---

## CS102 Data and storage · The Riverwild · build: Study assistant · revisit: Scout goes live
Text PDFs into structured, page-referenced notes that say plainly what they couldn't read. Then Scout learns the
live web.
**Opens with:** one of his real lecture PDFs pulled apart page by page, including what gets lost.
**Ends with:** a searchable study sheet for a real course, and a live founder watchlist.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | What's really in a PDF | Extract text page by page, and flag pages with no readable text | PDF text extraction, scanned pages, PDF page vs printed page number (L2) · G |
| 2 | Text has an encoding | Read bytes as text correctly and spot when it has gone wrong | bytes, UTF-8, broken characters, ligatures (L2) · G V |
| 3 | Shape from mess | Find headings, definitions and lists, and flag what the rules can't place | string methods, regex basics, what rules can't know (L2) · O |
| 4 | Model a lecture | Represent sections and points with their file and page references, and mark the figures and equations it didn't capture | nested data structures, file identity (L2) · O |
| 5 | JSON as a contract | Save notes in a shape other programs can trust | JSON, schema thinking, validation (L2) · S V |
| 6 | Tables that remember | Store notes in SQLite and query them safely | tables, rows, keys, uniqueness constraints, parameterised queries (L2) · S |
| 7 | Questions across tables | Answer "which lectures cover X?" | `JOIN` (L2), indexes (L1) · S R |
| 8 | Find it fast | Search every lecture at once and land on the right page | SQLite full-text search (L2), ranking (L1) · R |
| 9 | Don't store it twice | Catch repeated slides and make an import all-or-nothing | hashing (identical content, not identity), normalisation, transactions (L2) · O V |
| 10 | Milestone: Study assistant v1 | Turn a real course's text slides into a study sheet with page refs and a "couldn't read" list | integration |
| 11 | Two versions at once | Build Scout v1 on a branch while v0 keeps running, then resolve a conflict | git branches, merging, conflicts (L2) · V |
| 12 | How the web answers | Call free JSON APIs (Hacker News, GitHub) and read their responses | HTTP request/response, status codes, headers, JSON APIs (L2) · G |
| 13 | Polite collection | Fetch without hammering sites or crashing on errors | rate limits, robots.txt, timeouts, retries (L2) · G V |
| 14 | What changed? | Keep page history and spot real changes | snapshots, text hashing, change detection (L2) · S V |
| 15 | Milestone: Scout v1 | A live founder watchlist with history | integration |

**Gates:** a correct `JOIN` written alone; a parser that flags an unreadable page and keeps page refs; a
duplicate-safe import; an HTTP call with error handling. **Trial:** a data pipeline with a wrong join, duplicate
inserts, an encoding bug, a silently dropped page and an unhandled 404.

---

## CS201 Web apps · Glasswood · build: Club assistant
A web app over club-chat exports that are fictional or that he's allowed to use: search, decisions, deadlines. He
designs the interface.
**Opens with:** rewriting a live website in devtools and watching every request it makes.
**Ends with:** a club assistant he designed, started with one command.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | What the browser is doing | Read a page's structure and watch its requests in devtools | HTML, CSS, DOM, devtools (L2) · A |
| 2 | JavaScript, the browser's language | Render club messages into a page with his own functions | JS values, objects, arrays, functions (L2) · A |
| 3 | Pages that react | Filter messages live as he types | events, DOM updates, JS modules (L2) · A |
| 4 | A server of your own | Serve JSON from his own backend and reject bad requests | FastAPI, routes, request/response, request validation (L2) · A V |
| 5 | Chats into a database | Parse an export into messages with time and sender | parsing, timestamps, SQLite schema (L2) · G O S |
| 6 | Find anything | Search by person, date or keyword through the API | query parameters, filtering, parameterised SQL (L2) · R |
| 7 | Waiting without freezing | Load data from his API with loading and error states | `fetch`, promises, `async`/`await` (L2) · A |
| 8 | Types that catch mistakes | Convert his JavaScript to TypeScript and let the compiler find bugs | TypeScript basics (L2) · V |
| 9 | His interface | Build the screens he designed from components that load from his API | React components, state, effects (L2) · A |
| 10 | What needs you | Surface decisions and deadlines by rules | rule-based extraction, ranking (L2) · R |
| 11 | Change things safely | Mark items done or assigned, validated on both sides | POST/PUT, validation, transactions (L2) · A V |
| 12 | Who's allowed | Add a local login and check permission on the server for every change | password hashing, sessions, server-side authorisation, secrets in `.env` (L2) · V |
| 13 | Three classic attacks | Break his own app with injection and XSS, fix both, and recognise CSRF | injection, XSS (L2), CSRF (L1) · V |
| 14 | Ship it at ₹0 | Start the whole app from a clean checkout with one command | configuration from the environment, start scripts (L2), free hosting (L1) · A |
| 15 | Milestone: Club assistant v1 | A working club web app | integration |

**Gates:** an API endpoint with validation written alone; a component that loads and shows data with loading and
error states; a server-side permission check proven by a test; explaining one attack and its fix. **Trial:** a
broken app (endpoint mismatch, state bug, injection risk, a missing server-side check, broken validation).

---

## CS202 Reliability · Ironbark Ridge · build: Ghost · revisit: Scout and Club on schedules
Record and replay one browser workflow, prove it worked, and stop safely when pages change.
**Opens with:** a browser automation on his own club app falling apart mid-run.
**Ends with:** Ghost replaying one real workflow with proof, and Scout and Club running daily on their own.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | Watch it break | Diagnose why a working automation failed three different ways | automation fragility, screenshots as evidence (L1) · V |
| 2 | Driving a browser | Automate navigation, typing and clicks | Playwright, selectors, actions (L2) · A |
| 3 | Ghost records | Capture a workflow as editable, explicit steps | routine files, recording (L2) · G S |
| 4 | Ghost replays and proves it | Show the outcome actually happened | assertions, screenshots as evidence (L2) · V |
| 5 | Why it flakes | Wait for the right thing instead of adding sleeps | waits, timing, race conditions (L2) · V |
| 6 | Logs that tell the story | Diagnose a failure from logs alone | structured logging, levels (L2) · V |
| 7 | When things fail | Retry what's safe to retry and never do the same thing twice | retries, backoff, timeouts, duplicate-safe operations (L2) · V |
| 8 | When the page changes | Detect a changed page and stop safely for a human | change detection, safe failure (L2) · V |
| 9 | Programs that run without you | Schedule a script and give it config safely | processes, scheduling, environment variables (L2) · A |
| 10 | Tests at the right level | Choose unit, integration or end-to-end tests | test pyramid, fixtures, free CI (L1/L2) · V |
| 11 | Revisit: everything on schedule | Scout and Club run daily with logs, retries and a backup he has restored | scheduling, recovery, backup and restore (L2) |
| 12 | Milestone: Ghost v0 | One real workflow, replayed and verified | integration |

**Gates:** a retry that never double-submits under a planted failure; diagnosing a failure from logs; a browser check
that either finishes with proof or stops safely on every declared case (slow load, late element, renamed
button), ten runs in a row. That proves those cases only. **Trial:** an
unfamiliar broken app with intermittent failures (built by Codex).

---

## AI301 Models and agents · Whispering Grove · build: Continue · revisits: AI for Study, Club and Scout
Rebuild a project's current state from repo history, docs and chats, with every claim checked against its source.
**Before it starts (our job, not his):** confirm that scripted `claude -p` and `codex exec` calls on his plans are
allowed and can't bill, and that hitting a limit stops the work. Every lesson also runs offline against a mock model.
**Opens with:** Continue's first, flawed handoff of one of his own projects, and him finding what's wrong.
**Ends with:** a handoff for a real project that passes his own eval.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | Continue, first draft | Spot the unsupported claims in a confident model handoff | tokens, context window, sampling (L1), unsupported claims (L2) · R V |
| 2 | Models from code at ₹0 | Call Codex or Claude from a script with their own tools and file writes switched off, plus a mock for offline runs, bounded retries and a clean stop at the limit | headless CLIs in locked-down modes, mocks, quota stops (L2) · R |
| 3 | Output in the right shape | Force structured answers and repair the ones that don't fit | JSON schemas, validation, repair loops (L2) · R V |
| 4 | Is it actually true? | Check every claim against the source it cites | claim-source checks, valid vs true (L2) · V |
| 5 | Grounded answers | Make answers cite sources or refuse | retrieval (keyword L2, embeddings L1), citations (L2) · G R V |
| 6 | Continue gathers | Pull state from git history, docs and chat exports | git log/diff parsing, chunking (L2) · G O |
| 7 | Continue reconstructs | List decisions, open questions and contradictions with evidence | synthesis with evidence links (L2) · R |
| 8 | Evals | Measure whether it's right, and catch regressions | test sets with known answers, scoring (L2) · V |
| 9 | Untrusted input | Stop instructions hidden in a chat or a page from steering his agent | prompt injection, untrusted content, tool permissions (L2) · V |
| 10 | Tools and the agent loop | Let a model call his functions within limits | tool calling, the loop, step limits (L2) · R A |
| 11 | MCP | Expose one of his tools to Claude Code, read-only first | MCP servers (L2) · A |
| 12 | Revisit: the pages Study couldn't read | Explain flagged figures and equations, checked against the page | multimodal input, evals (L2) |
| 13 | Revisit: Club summaries | Summarise a week of chat without obeying what's written in it | summarisation, injection defence, evals (L2) |
| 14 | Revisit: Scout suggestions | Suggest outreach with evidence links and stated uncertainty | evidence-linked suggestions, evals (L2) |
| 15 | Milestone: Continue v1 | A real handoff for one of his projects | integration |

**Gates:** a schema-validated model call written alone and tested against a mock; a claim-source check that catches
an unsupported claim; an eval that catches a regression; a planted injection his agent doesn't follow. **Trial:**
misleading data whose model output looks right but isn't, plus one planted injection.

---

## AI401 Harness engineering · The Great Tree · build: VAR · graduation: the investigation
Inspect, replay and supervise the agents he built. Then the forensic-style graduation.
**Opens with:** stepping through a recorded agent run, one action at a time.
**Ends with:** an investigation he defends finding by finding.

| # | Lesson | He can then | Concepts |
|---|---|---|---|
| 1 | Anatomy of a harness | Name every part of a harness he already uses: model, tools, state, permissions, feedback | harness architecture (L1) · all |
| 2 | Traces | Record every agent action in a form he can replay | tracing, event logs (L2) · S V |
| 3 | Playback vs re-run | Play a recorded run back exactly, and explain why a fresh run can differ and repeat side effects | deterministic playback, fresh execution, side effects (L3) · V |
| 4 | Permissions | Draw approval boundaries and sandbox an agent | allowlists, sandboxes, approvals (L3) · V |
| 5 | Break it on purpose | Inject bad tool results, timeouts and misleading sources | failure injection (L3) · V |
| 6 | Survive and resume | Checkpoint a long run and resume without redoing side effects | checkpoints, duplicate-safe resumption (L3) · V |
| 7 | Context engineering | Decide what an agent sees and when | context budgets, summaries, handoffs (L3) · R |
| 8 | Judge an agent | Measure success, error budgets and regressions | agent evals (L3) · V |
| 9 | One agent or many | Choose a supervision pattern and defend it | multi-agent trade-offs (L2) · R |
| 10 | Milestone: VAR v1 | Supervise Scout's suggester, Continue, Study and Club | integration |
| 11 | Graduation, part 1 | Build a synthetic company of five customers with mock PostHog, Sentry and billing APIs | integration · G |
| 12 | Graduation, part 2 | Run the investigation agent end to end under VAR, then scale the company up | integration · all |
| 13 | Graduation, part 3 | Catch the planted traps and defend every finding | integration · V |

**Gates:** a recorded run played back and diffed against a fresh run; a permission boundary that holds under a test
attack; a failure injected and recovered without repeating a side effect. **Final:** the investigation defended in a
30-minute viva.
