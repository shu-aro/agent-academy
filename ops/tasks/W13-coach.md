# W13: The coach. A read-only academy MCP server and a launcher for either client

## Why
The coach is Claude Code or Codex in Learn mode (plan §2.1). It explains, then hands the code back to Shubhra. Spike
phase 2 (`docs/build/spike-s1.md`) proved both clients can run with no built-in tools and only the academy's
read-only MCP tools, provided the launch is exactly right. This task builds the real server and the launcher that
reproduces that proven launch.

## Writes (nothing else)
- `service/academy/mcp_server.py` (new)
- `service/academy/coach.py` (new)
- `service/academy/__main__.py`: add the `coach` subcommand only
- `service/tests/test_mcp_server.py`, `service/tests/test_coach.py` (new)

## Uses (read-only)
`spike/stub_mcp.py` (the protocol shape both clients accepted), `academy.db.connect`, `academy.runner.load_manifest`,
`academy.catalog.load_concepts`, `missions/`.

## Build
1. **`academy/mcp_server.py`**: an MCP server over stdio, standard library only, built like `spike/stub_mcp.py`
   (newline-delimited JSON-RPC 2.0; `initialize` echoes the client's protocol version; `tools/list`; `tools/call`;
   `ping`). Run it as `python -m academy.mcp_server --data <data dir> --lab <project folder>`.
   - It opens the database **read-only** (`file:...?mode=ro` with `uri=True`) and never writes a file.
   - Tools, each read-only, each returning plain text the coach can quote:
     - `current_mission`: the mission in `resume_state` (or Mission 0 when there's none), with its title, summary,
       steps (titles only) and full markdown.
     - `my_code`: the current mission's `targets`, read from the project folder. It never reads any other file, and
       it says plainly when a target doesn't exist yet.
     - `last_check`: the newest attempt's latest result for each check, with its message. If he hasn't run a check
       yet, it says so.
     - `concept`, with argument `id`: the catalog entry (name, plain words, which mission teaches it).
   - Unknown tools get a JSON-RPC error. Bad arguments come back as a tool result with `isError: true` and a plain
     message.
   - The project folder path is resolved once at start. A target path that resolves outside it is refused.
2. **`academy/coach.py`**: `launch(client: str, *, data_dir: Path, lab: Path, run: bool = True) -> list[str]`
   builds the exact command and, when `run` is true, runs it attached to the terminal.
   - **Workspace:** `<data dir>/coach/`. Create it with `.claude/settings.local.json` =
     `{"outputStyle": "Learning", "permissions": {"allow": ["mcp__academy"]}}`. The project folder itself is never
     written: no settings, no `AGENTS.md`.
   - **Claude:** `claude --tools "" --strict-mcp-config --mcp-config <json naming only the academy server>
     --setting-sources local --disable-slash-commands`, interactive, with the workspace as cwd.
   - **Codex:** `codex --sandbox read-only --disable shell_tool --ignore-user-config --ignore-rules -C <workspace>`,
     plus `-c mcp_servers.academy.command=…`, `-c mcp_servers.academy.args=[…]`,
     `-c mcp_servers.academy.enabled_tools=[…the four tools…]` and
     `-c mcp_servers.academy.default_tools_approval_mode="approve"`.
   - The academy server command is this service's own interpreter (`sys.executable`) with
     `-I -m academy.mcp_server --data … --lab …`.
   - **Environment:** drop every variable that could switch a client to paid API billing (`ANTHROPIC_API_KEY`,
     `ANTHROPIC_AUTH_TOKEN`, `OPENAI_API_KEY`, `CODEX_API_KEY`, and anything ending in `_API_KEY`), as
     `spike/run_spike.py` does. Never pass `--bare`.
   - **Version guard:**
     - Read `claude --version` or `codex --version`. Compare it with `<data dir>/coach-proven.json`, which holds
       the versions the guard probes last passed on.
     - If the version differs, or the file is missing, refuse with exit code 2 and say exactly what to run:
       `python3 -I spike/run_spike.py claude_learn_inventory claude_coach_mcp claude_coach_write` (or the Codex
       probes).
     - `python -m academy coach --prove <client>` runs those probes with `python3 -I spike/run_spike.py <names>`,
       reads the summary JSON it prints last, and writes `coach-proven.json` (client → version) only if every probe
       says `PASS`. This task doesn't change the spike harness.
3. **`python -m academy coach [--client claude|codex] [--prove]`**: default client `claude`, data folder and lab as
   in `serve`.

## Tests (offline: no client is ever launched; the server is driven over pipes)
1. `test_server_handshake_and_tools`: start `python -I -m academy.mcp_server` as a subprocess against a seeded temp
   database and a project folder under `~/.academy-test/<uuid>`. `initialize` echoes the version, and `tools/list`
   gives exactly the four tools.
2. `test_current_mission_and_my_code`: with `resume_state` on m1a and the starter in the folder, `current_mission`
   contains "First light" and the summary, and `my_code` contains `COMPANY = "????"`.
3. `test_my_code_reads_only_targets`: a `first_light.py` symlink pointing outside the folder is refused, and no
   other file in the folder can be read through any tool.
4. `test_last_check_reports_results`: after inserting an attempt and `check_run` rows, `last_check` lists each
   check's pass or fail.
5. `test_server_never_writes`: the database file's bytes and modification time are unchanged after every tool runs,
   and a write through the read-only connection raises.
6. `test_launch_commands_match_the_proven_launch`: `launch(..., run=False)` returns exactly the flags above for
   both clients. `--bare` never appears.
7. `test_launch_strips_billing_keys` and `test_version_guard_refuses_unproven`, with the client's version call
   monkeypatched.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q` (the whole suite) and `uv run ruff check .`.

## Reject if
- The server can write anything, or read outside the project folder.
- The launch differs from the proven one, keeps a billing key, passes `--bare`, or writes into the project folder.
- Anything outside "Writes" changes.
