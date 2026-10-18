# W15: the playground (contract for Codex)

The lesson screen becomes how he actually studies: slides and the tutor on the left, his playground on the right
(a VS Code-style editor over his real project folder, a file explorer, and a real terminal on his Mac). "The entire
teaching happens there." Read `docs/vision.md` first, then `AGENTS.md`.

Branch `w15-playground` in the worktree `~/agent-academy-wt/w15-playground`, from `main` at `c1e992b` or later.
Commit there after each phase. Never push, never merge, never touch `main` or another worktree. ₹0: no paid
services, no API keys; npm packages are fine, pinned to exact versions.

## Phase 1: the server

Writes: `service/academy/lesson_api.py`, `service/academy/terminal.py` (new), `service/academy/tutor.py`,
`service/academy/api.py` (to hand the session token and a shutdown hook to the terminal route),
`service/tests/test_workspace_api.py`, `service/tests/test_terminal.py`, and `service/tests/conftest.py` if a
fixture is needed. Add a Python dependency only if FastAPI's WebSockets truly need one; say so in the handoff.

### Workspace routes (`service/academy/lesson_api.py`)
The engine already has the helpers (`LessonEngine.workspace_path`, `tree`, `read_any`, `write_any`); wire them up.
- `GET /api/lessons/{lid}/workspace` returns `engine.tree(lid)`.
- `GET /api/lessons/{lid}/workspace/file?path=<rel>` returns `engine.read_any(lid, rel)`.
- `PUT /api/lessons/{lid}/workspace/file` with `{path, text, base_mtime}` returns `engine.write_any(...)`.
- `LessonError` maps to its status with the same error shape the existing lesson routes use (`{"error": message}`).

### The terminal (`service/academy/terminal.py`, a WebSocket at `/api/lessons/{lid}/terminal`)
HTTP middleware does not run for WebSockets, so this route checks everything itself, before spawning anything:
- **Host** must be `127.0.0.1:<port>` or `localhost:<port>`.
- **Origin** must be the app's own origin (`http://127.0.0.1:<port>`, `http://localhost:<port>`), or the dev
  server's (`http://127.0.0.1:5173`, `http://127.0.0.1:5174`). Anything else: close with 4403.
- **Token:** the first message, within 3 seconds, is `{"type": "auth", "token": "..."}`, compared in constant
  time. Never accept the token in the URL. A wrong or late token: close with 4401.
- The project folder must exist (set up first), else close with 4409 and a reason.

The shell:
- His login shell (`$SHELL -l`, default `/bin/zsh`) in his project folder, on a pty that is its **controlling
  terminal** (so Ctrl+C, job control and `read` work), in its own process group.
- Environment: his own, plus `TERM=xterm-256color` and `COLORTERM=truecolor`, minus any `ACADEMY_*` variable.

The protocol, JSON text frames:
- Client to server: `{"type":"input","data"}`, `{"type":"resize","cols","rows"}`. Resize uses `TIOCSWINSZ`,
  clamped to 2..500.
- Server to client: `{"type":"output","data"}`, using an incremental UTF-8 decoder with `errors="replace"`, and
  `{"type":"exit","code"}`.

Lifetime:
- One shell per lesson. If the page reconnects within 60 s, reattach to the same shell and replay the last
  64 KB of output first. After 60 s with nobody attached, end it.
- Ending a shell: SIGHUP to its process group, then SIGKILL after 1 s if anything is left, then reap. Same at
  server shutdown. No orphans, no zombies, ever.
- Keep a tail of the last 16 KB of output with ANSI escapes stripped. The tutor's context gets the last 4 KB as
  `"terminal_tail"`: add it in `Tutor.prompt` (`service/academy/tutor.py`).
- Grading stays exactly as it is: checks run sandboxed, never in his terminal.

### Tests (`service/tests/test_workspace_api.py`, `service/tests/test_terminal.py`)
Never touch the network or his real home; use the existing fixtures and `tmp_path`.
- **Workspace:**
  - traversal, symlinks, `.git` and cache folders, size and UTF-8 limits
  - the mtime conflict (409)
  - writing a new file in a new folder
- **Terminal:**
  - no token, a wrong token, a late token, a foreign Origin and a foreign Host are all refused before spawn
  - output arrives, input works, resize works
  - Ctrl+C interrupts `sleep 30`
  - reattaching replays the tail
  - closing kills the whole process group (assert the pgid is gone)
  - the tutor prompt includes `terminal_tail`

## Phase 2: the screen

Writes: `apps/web/src/lesson/` (new `Playground.tsx`, `FileTree.tsx`, `Editor.tsx`, `Terminal.tsx`),
`apps/web/src/pages/LessonPage.tsx`, `apps/web/src/pages/lesson.css`, `apps/web/vite.config.ts` (add `ws: true`
to the `/api` proxy), `apps/web/package.json` and `pnpm-lock.yaml`. Use **pnpm**, never npm.

- **Layout, at 1200 px wide and up:**
  - Left column: the slides (today's step panel and stage), with the tutor chat at its bottom.
  - Right column: the playground. The explorer is collapsible (about 200 px). Editor tabs sit on top and the
    terminal below, with a draggable split defaulting to 60/40.
  - Narrower than 1200 px, stack the playground under the slides.
  - Keep the look: dark panels, Mona Sans for text, Monaspace Neon for code, gold for actions.
- **Editor:** `monaco-editor`, bundled locally (no CDN loader), with its workers via Vite `?worker` imports.
  - Python highlighting and a dark theme matching the app.
  - It replaces today's CodeMirror `CodeEditor` on task steps: a `task file=scout.py` step opens `scout.py`.
  - Keep every save rule `CodeEditor.tsx` has today: serialized autosave with the mtime guard, the keep-mine or
    load-theirs choice on a conflict, a save on unmount, and `goTo` waiting for `flushEdits`.
  - No-AI steps behave exactly as now.
- **Explorer:** his project tree from the workspace route. Click a file to open it in a tab. A new-file button
  is fine.
- **Terminal:** `@xterm/xterm` plus `@xterm/addon-fit`, in Monaspace Neon with a dark theme.
  - It authenticates with the first message, using the same token `api.ts` already holds.
  - It reconnects on its own after a dropped socket, showing "Reconnecting…".
- **"Run it":** shell blocks get a Run button that types each command into his terminal, ending with `\r`.
- **Grading:** checks stay exactly as they are.

### End-to-end
- `qa/e2e/e2e_lesson1.py`, `e2e_lesson2.py` and `e2e_lesson3.py` must keep passing. Update selectors if you must;
  never weaken an assertion.
- Add `qa/e2e/e2e_playground.py`, which walks this path:
  1. Lesson 1 setup.
  2. The explorer lists `scout.py`.
  3. Open it, edit it, and confirm it saved.
  4. Run `python3 scout.py` in the terminal and see the output.
  5. Interrupt a `sleep`.
  6. Reload the page; the terminal reattaches with its history.
- `scripts/quality-check` already runs every `qa/e2e/e2e_*.py`, in Chrome and in WebKit.

## Done means
- `cd service && uv run pytest -q` passes and `uv run ruff check academy` is clean.
- `cd apps/web && pnpm exec tsc --noEmit && pnpm run build` passes.
- `scripts/quality-check` prints `All green.`
- These hold, matching your own audit's bar:
  - save, run, interrupt and recover all work
  - the terminal reconnects
  - child processes are always cleaned up
  - grading stays separate from his terminal
- Handoff as `AGENTS.md` says: files changed, each exact command with its output, and the open risks.
