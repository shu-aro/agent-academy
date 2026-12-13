# Agent Academy

A learning platform I built to teach myself software engineering from scratch, by building real tools instead of watching tutorials.

Each lesson puts a code editor, a real terminal and an AI tutor on one screen. You write the code, run it, and ask for help without leaving the lesson.

I built it by directing AI coding agents (Codex, Claude Code and OpenCode): I wrote the product spec and the task for each build, and the agents wrote and reviewed the code against it.

## What is in it

- **Lessons.** Three Python lessons so far (`course/cs101`): reading a program, rules that compete (`if`/`elif`, `and`/`or`/`not`), and why an update is a record. Each lesson ships with a starter file and automatic checks.
- **An AI tutor beside the editor.** It answers questions about the lesson, remembers the conversation and falls back to a second model if the first one fails. Set `ACADEMY_TUTOR=off` to turn it off.
- **A playground.** A code editor, a file explorer and a real terminal in the browser.
- **A world to walk through.** Lessons sit inside a painted forest, with a first 3D area you can walk a character through.
- **A Mac app.** `apps/mac` wraps the academy in a native app that starts the server and opens the lesson.

## Run it

Needs Python 3.12 with [uv](https://docs.astral.sh/uv/) and Node.js.

```sh
# tests (188 at the time of writing)
cd service && uv run pytest -q

# the web app
cd apps/web && npm install && npm run build

# start the academy and open it in Chrome
./scripts/academy-up
```

## How it is organised

| Folder | What it holds |
|---|---|
| `service/` | Python backend: lessons, checks, tutor, terminal server |
| `apps/web/` | React + TypeScript front end |
| `apps/mac/` | Native Mac app shell |
| `course/` | Lesson content and checks |
| `docs/` | Product spec and build plans |
| `ops/tasks/` | The task brief given to the coding agent for each build |

3D models are CC0; see `apps/web/public/world/CREDITS.md`.
