# The Academy: final vision (17 Oct 2026)

What Shubhra asked for, in his words where it matters, and what "done" means. `plan-v3.md` and `syllabus.md` hold the
course detail; this is the whole picture the build is judged against.

## Who it's for and the goal
Shubhra: chemical engineering at BITS Pilani. School Java and a first-year C course, "basic and rudimentary
knowledge". An experienced AI-assisted builder who can't yet read, write or debug the code his agents produce.

**Goal (Shubhra.v23, 30 May 2028):** given an unfamiliar but bounded software problem, he can understand the system,
make a defensible plan, implement and debug its essential logic, direct agents on larger changes, verify their work,
and operate the result without depending on an agent's claim that it works. "While learning I also build
everything that I need to agentify my life."

## The framework (from his original planning chat; he called it "an amazing framework")
- **Six stages of any agent system.** Each lesson is tagged with the stages it teaches:
  - **Get:** APIs, HTTP, files.
  - **Organize:** data structures, functions.
  - **Store:** files, SQL.
  - **Reason:** rules, models, tools.
  - **Act:** interfaces, automation.
  - **Verify:** tests, evals, logs.
- **Three levels:**
  - **L1, recognition:** he can spot it in a real system and say why it exists.
  - **L2, working understanding:** he can use it, change it and debug it, including a fresh variant with no
    supplied solution.
  - **L3, deep expertise:** design and recovery in unfamiliar cases. Kept for a few specialties, chiefly harness
    engineering.
- **How understanding gets built, in every lesson:**
  - **Read:** predict what code does before running it.
  - **Write:** his own code, often with AI switched off. He states the rule or decision himself, then codes it.
  - **Debug:** break things on purpose and read the error, then planted bugs, then traces.
  - **Verify:** checks hold his code to his own stated policy.

  Writing code is how understanding is built, not an afterthought.
- **Six builds, one per course:** CS101 Scout (founder research), CS102 Study assistant (and Scout goes live),
  CS201 Club assistant, CS202 Ghost, AI301 Continue, AI401 VAR, then a forensic-style investigation as graduation.

## How he studies, and the screen that copies it
His real habit: "90% of my time with my slides open and the chat open beside it", asking questions as he goes. The
lesson screen mirrors that. "The entire teaching happens there."
- **Slides:** the authored lesson, in short steps (one idea, a few sentences, one action). No walls of text. The
  tone is conversational, fun, never kiddish. Every step says what his move is.
- **Chat:** a tutor that knows the step, his files and his terminal.
  - Claude Code answers first, in a locked tutor mode: no tools, never writes his code on no-AI steps.
  - When Claude Code isn't available (usage limit, signed out), Codex answers automatically.
  - In the Mac app, his real ChatGPT can sit in a side panel too, with a button that sends it the current step.
- **Playground:** a VS Code-style editor (Monaco) over his real project folder, with a file explorer and a real
  terminal (xterm.js on a shell on his Mac). Lesson actions drive it: "Run it" types the command into his terminal.
  Checks run separately, in a sandbox.

## The world
- A game-like map ("like Elden Ring, exploring a forest"). The Lantern home, and the Chart of Veilwood with six
  regions.
- **Next:** a character he controls walks the forest from lantern to lantern. Paths lock and open with progress, and
  resting at a lantern opens its lesson.
- No streaks, no guilt. Fog means unexplored, never forbidden.

## The quality loop
- **His reactions:** one tap per step (clear, confusing, dragging, too much, bug), plus two questions at the end of
  each lesson: useful? could you change it yourself now?
- **His behaviour:**
  - time on each step
  - skimming past steps he was meant to act on
  - tutor questions and tutor failures
  - failed checks, and going back
- **The report:** both feed a quality report that ranks the hotspots, and the worst get fixed first.
- **Every change runs `scripts/quality-check`:**
  - the engine tests and lint
  - the type-check and build
  - every lesson walked end to end in Chrome and in WebKit

## Non-negotiables
- **₹0.** Only his existing Claude and ChatGPT plans, through their official CLIs. No API keys, no paid services.
- Everything runs locally, as a native Mac app (`~/Applications/Academy.app`).
- He decides. Agents teach, check and audit; they never claim a check passed.
- His private context (the ChatGPT export, the dossier) stays in `~/.academy-context/`, never in a repo.
