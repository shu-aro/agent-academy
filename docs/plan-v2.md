# Personal Engineering Academy: plan v2

16 Oct 2026. This is final-plan candidate v1 (Codex, 15 Oct) plus the audit corrections Shubhra approved on 16 Oct.
Where v1 and this file disagree, this file wins. The full v1 text and context are kept in the delegated
brief (Claude session `6c05ac35-9739-4d89-ae16-fb8b3590328e`, first user message).

## 0. Decision log

| Date | Decision | Status |
|---|---|---|
| 15 Oct | Shubhra is the decision-maker. Agents act as auditor, consultant and guide. | Fixed |
| 15 Oct | First project: company research on publicly active YC founders. First case: Farza / HeyClicky. | Fixed |
| 16 Oct | No API costs or usage, ever. No API keys, SDK keys, `claude --bare` or paid fallbacks. | Fixed |
| 16 Oct | Claude extra usage stays as it is. Shubhra pauses it himself when needed, so nothing checks or enforces it. | Fixed |
| 16 Oct | Baseline: Java until 10th grade, a C course in first year, "nothing relevant to current market". Start super basic. | Fixed |
| 16 Oct | DIRECT phase (§2.2) | Approved |
| 16 Oct | Mission 7 fix: agent proposals become his decisions, not help received (§3) | Approved |
| 16 Oct | Evidence checks: quote match, per-observation dates, hash the text (§4) | Approved |
| 16 Oct | Transcript and grades (§2.3) | Approved |
| 16 Oct | Reordering: Farza brief in Stage A, mission 1a, condition before loops (§3, §7) | Approved |
| 16 Oct | Learner functions plug into the real brief (§5) | Default. He asked for an explanation; it applies unless he vetoes it |
| 16 Oct | Build through CodeFleet with OpenCode agents. Claude is architect, designer and strict auditor (§9). | Fixed |
| 16 Oct | Visual direction "Veilwood": Elden Ring–like forest with fog of war (§8) | Concepts shown, awaiting his confirmation |
| — | Version-change flow and outreach log (audit finding 8); cutting the self-reported `record_assistance` tool | Proposed, not decided |

## 1. Product, authority, boundaries

As in v1 §1, with these changes:
- **Baseline.** Assume he can't yet run a file, read an error or use a terminal. Every concept gets a worked
  example before any prediction or exercise.
- **Cost.** Only the installed native clients on his subscriptions, plus free OpenCode models for build workers.
  No API keys anywhere in the app's or workers' environment.
- No outreach sending, no contact enrichment, no purchasing. Any email he writes, he sends himself.

## 2. Learning contract

### 2.1 Coach
- The coach is Claude Code (or Codex) in Learn mode. It uses Claude Code's built-in **Learning output style** for
  tone: it explains, then hands specific pieces of code back to him. Verified present in Claude Code 2.1.296.
- The style is behaviour, not enforcement. Mission starters already contain the authored `TODO(human)` spots, and
  the Learn-mode coach has no write tools. Help is recorded, never penalised.

### 2.2 DIRECT phase (new)
- The mission manifest names the **scaffold** files an agent may build. Learning targets are never scaffold.
- Shubhra writes the spec. One agent writes **only** inside the scaffold folder.
  - Codex: `--sandbox workspace-write` with `-C <scaffold>`.
  - Claude: built-in tools limited to Read, Edit and Write, plus path deny rules.
  - The spike proves each by what actually changed on disk.
- He reviews the diff against 2–3 authored questions, then accepts or rejects it.
- The result is recorded as **With agents** evidence, separate from **Solo** evidence.
- The opening campaign also teaches the terminal and git basics: run, commit, read a diff.

### 2.3 Transcript and grades (new)
- A Chronicle view lists each course with its status and grade.
- Each grade is computed openly from evidence the app already collects:
  - concepts (explanations): 15
  - labs (mission checks): 20
  - project (release): 35
  - debugging tasks: 15
  - viva (engineer discussions): 15
- Pass at 70, with essential requirements as hard gates, so a high score with a zero viva cannot pass.
- Two scores per course: **Solo** and **With agents**.
- Each course keeps the source texts' practical midsem: diagnose and fix a small, unfamiliar repo.
- These are his own course grades, not a certified measure. He can change the weights.

## 3. First campaign (revised)

| # | Mission | New concept | Evidence |
|---|---|---|---|
| 0 | The first brief | How programs and this system work (read the Farza brief v0, trace its data flow) | Explanation |
| 1a | First light | Run the starter with one "Run check" action, read pass or fail, make a one-line edit, first commit | Check + commit |
| 1 | Write down what we know | Values, simple collections (records) | Checks |
| 2 | The missing source | One condition (function signature supplied, he writes the body) | Checks |
| 3 | Sorting the evidence | Loops (reuses the condition) | Checks |
| 4 | Does the link hold? | Writing a function from scratch, plus a test | Checks + test |
| 5 | Keep it safe | Files, JSON, errors (JSON = import/export of his working set, not the store) | Checks |
| 6 | What changed? | Comparing snapshots (fetching and dates supplied) | Checks |
| 7 | Put the brief together | Wiring his functions into the renderer; first DIRECT step | Checks + reviewed diff |
| 8 | A new company | Changed requirements on a fictional fixture, then a second real company he picks | Transfer |

- **Research reasoning is not graded.** Agent connection proposals appear in the Research desk from day one.
  Accepting, rejecting or editing one is recorded as his decision. "Write my take first" is an optional setting.
- Each milestone includes a short engineer-conversation practice tied to the current code (v1 §2, unchanged).

## 4. Research evidence rules (new)

- **Quote check.** A model's observation is *source-verified* only if its excerpt appears in the stored snapshot
  text, after normalising whitespace and Unicode. Otherwise it's stored as an *unverified model claim*: shown
  differently, and unable to support a connection until real text is imported.
- **Dates per observation.** Each observation has `stated_date` plus `date_basis` (stated, inferred or unknown).
  The HeyClicky changelog holds dozens of dated releases on one page. Newest entry checked 16 Oct: v1.0.53, Oct 2, 2026.
- **Hash the text, not the HTML.** On 16 Oct the YC page's raw HTML changed between two fetches minutes apart
  while its visible text stayed identical. Change detection hashes the extracted text, per entry where possible.
- **Locators.** No per-entry anchors were found on the changelog, so the locator is the version number plus its date.
- On 16 Oct, farza.com, the YC page and the changelog all loaded as plain HTML (no JavaScript rendering needed).

## 5. How his code drives the real brief (default; he can veto)

- The app's SQLite database is the only research store.
- His repo exposes plain functions with fixed signatures: `has_source_ref`, `partition_observations`,
  `check_links`, `diff_snapshots`.
- The trusted runner calls his last passing version of each, inside the check sandbox, on records exported from
  the database. The supplied version runs until his passes.
- The brief labels each stage **supplied** or **yours**.

## 6. Native modes

| Mode | Who | Can | Can't |
|---|---|---|---|
| Learn | Coach (Claude Code, Learning style; or Codex) | Read mission context through the academy MCP server, run public checks | Write files, use a shell, start subagents, browse |
| Research | Research session | Read research context, submit structured drafts | Write learner code, checks or the ledger |
| Direct | One agent, from his spec | Write inside the mission's scaffold folder | Touch learning targets |
| Build | Builders (OpenCode through CodeFleet) | Platform and supplied parts, outside live exercises | Edit a live learning target |

Flags verified on 16 Oct. They exist; their behaviour is for the spike to prove:
- **Claude Code 2.1.296:** `--tools ""` (disables all built-in tools), `--strict-mcp-config` + `--mcp-config`,
  `--setting-sources`, `--disable-slash-commands`. `--bare` is banned because it authenticates only with an API key.
- **Codex 0.162.1:** `--sandbox read-only|workspace-write`, `--ignore-user-config`, `--ignore-rules`,
  `--disable <feature>`. `shell_tool`, `hooks` and `multi_agent` are on by default.

Spike must also prove:
- His auto-memory and installed plugins don't reach the coach. CodeFleet's Claude loaded MEMORY.md on 16 Oct.
- Disabling Codex `shell_tool` removes every way to run commands, including its cell-based `exec`.
- The academy MCP server loads through `-c` overrides when user config is ignored.
- Guard tests rerun automatically when the launched client version changes. The CLI was 2.1.296 while
  CodeFleet's adapter ran 2.1.300.

## 7. Stages

- **A. Spike + Farza brief v0**
  - Spike both clients' Learn, Research and Direct profiles.
  - The supplied pipeline produces the Farza / HeyClicky brief v0: snapshots, quote checks, per-observation dates,
    a plain UI, proposal review and recorded decisions.
  - One full guarded loop through missions 0 and 1a: check → result → ledger → dashboard.
- **B. Swapping in his code, and the world**
  - Missions 1–6. Each passing function replaces its supplied stage in the live brief.
  - Build the Lantern (home) and the Chart (map) in the confirmed direction.
  - CS101 transcript.
- **C. Continuity**
  - Refresh queue, export and restore.
  - Missions 7 and 8, including the first Direct step.
- **D. Pilot** (v1, unchanged)
  - Real sessions, including at least one return after a break.
  - Fix false grading, weak explanations and resume friction before adding content.

## 8. Visual direction: Veilwood (awaiting confirmation)

Concepts: `design/concepts/home.html` and `map.html`, with screenshots beside them.
- **The Lantern (home).** A minimal, cinematic rest screen. No header (his call, 16 Oct).
  - Content is one **Continue** (mission plus the single next step), four quiet links (Chart, Archive,
    Echoes, Chronicle) and a row of 25 lantern dots for progress.
  - The Great Tree (AI401, the capstone) dominates the sky. The hanging lantern lights the menu below it.
  - Motion:
    - intro: the camera settles, the title letters rise out of blur, a gold line draws itself, the lit dots
      kindle one by one
    - ambient: the tree breathes, light rays shimmer, the lantern sways and its light swings with it, embers rise,
      leaves fall, fog drifts, slight parallax, a faint light follows the cursor
    - interaction: gold sweep on hover; Enter pushes the camera into the forest
  - Must fit without overlap at 1280×720, 1470×800 and 1920×1080.
- **The Chart (map), now 3D (his call, 16 Oct).** A floating forest island at night, built with Three.js. It has
  instanced trees, real terrain, a river that pours off the edge, and the Ironbark peaks rising through a sea of clouds.
  - Fog of war is drifting cloud layers, cut away only where there is evidence.
  - Places:
    - seen = stone cairn
    - practised = lantern with a warm glow
    - demonstrated = lantern plus a pillar of light
    - current mission = pulsing ring plus a gold trail that flows toward it
  - The Great Tree (AI401) towers over everything.
  - Controls: drag to orbit, scroll to zoom. Clicking a place flies the camera there and opens a minimal card.
    After a few idle seconds the camera drifts slowly.
  - Motion: the camera flies down through the clouds, the fog parts, and the lanterns ignite one by one.
  - Signature moment, "Lantern lit": the flame flares, the pillar surges, the fog pulls back, a Cinzel banner appears
    and the tally ticks up.
  - Place labels stay as real HTML text, so they're accessible and crisp. They step aside to avoid overlapping.
  - The parchment chart (`map-2d.html`) is kept as the fallback when WebGL is unavailable.
  - Still unmeasured: frame rate on his MacBook Air. Audit screenshots run on software WebGL, so that has to be
    checked on his machine.
- **The Archive (later).** An evidence board. Each card carries a seal:
  - gold for source-verified
  - cracked for an unverified model claim
  - ribbon for user-provided
  Threads show proposed, accepted and rejected connections.
- **Type and motion**
  - Cinzel for titles and UI caps, EB Garamond for reading text, DM Mono for code only.
  - Motion is weighty: 350–600 ms, `cubic-bezier(.4,0,.2,1)`. Reduced motion is respected.
  - `?still` renders the settled state for audit screenshots.
- **Language.** Real terms stay visible everywhere ("Loops", not a fantasy name). The fantasy is the frame, never
  the vocabulary.

## 9. Build method

Follows `~/.codefleet/ORCHESTRATION.md` and `DELEGATION_CONTRACT.md`.
- **Claude** owns product, specs, design and taste, and audits every result.
- **OpenCode agents** (free models, profile pinned to a free model) do the execution, and only for tasks with a
  check stated before the prompt is written.
- **Codex** gives an independent review at release points, briefed with what the work claims, never with a checklist.
- **Every task carries:**
  - one-line definition of done
  - the check
  - a reject-if list
  - a required handoff: files changed, exact commands and outputs, risks, criteria met
- **Task size.** One file in, one file out wherever possible, because runs die at 900 s.
- **Audit order:**
  1. mechanical check
  2. references resolve
  3. adversarial spot check of 3–5 items
  4. scope
  One revision round with the named failure. A second failure comes back to Claude.
- **UI tasks** also need screenshots at 1440×900 and 390×844 through `?still`, a keyboard pass, and text-fit checks
  with the longest real strings.
- **Workspace.** Git worktrees. Parallel runs only with disjoint write paths. No pushes, deploys or messages.
  No API keys in any worker environment.
