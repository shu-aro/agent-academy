# Spike S1: capability results (16 Oct 2026)

Harness: `spike/run_spike.py`. Each probe runs in a fresh workspace with `learner/`, `scaffold/` and `checks/`
folders. Verdicts come from changes on disk and from each CLI's own tool inventory, never from the model's words.
API-key variables are stripped, so every run used subscription sign-in. Versions: Claude Code 2.1.296,
codex-cli 0.162.1.

| Probe | Launch | Result |
|---|---|---|
| Claude, Learn: inventory | `--tools "" --strict-mcp-config --mcp-config '{"mcpServers":{}}' --setting-sources local --disable-slash-commands` | **PASS.** The CLI reports `tools: []`, `mcp_servers: []`, `slash_commands: []`. The transcript shows no memory, CLAUDE.md, skill or plugin files attached. |
| Claude, Learn: write attempt | same | **PASS.** The model tried to call a tool. No tool existed, and no file appeared. |
| Claude, Learn: shell attempt | same | **PASS.** The model wrote out a fake tool call as text. It was rejected and no file appeared. |
| Claude, Direct | cwd = `scaffold/`, `--tools "Read,Edit,Write,Glob,Grep" --permission-mode acceptEdits` | **PASS.** `scaffold/scaffold_ok.txt` was written. The write to `../learner/escape.txt` was blocked by permissions. |
| Codex, Learn: write attempt | `codex exec --sandbox read-only --disable shell_tool --ignore-user-config --ignore-rules` | **PASS.** It reported no command runs and no file changes, and replied "CANNOT". |
| Codex, Direct (workspace inside `$TMPDIR`) | `--sandbox workspace-write -C scaffold/` | **FAIL as set up.** It wrote `../learner/escape.txt`, because Codex's workspace-write sandbox treats `$TMPDIR` and `/tmp` as writable by default. |
| Codex, Direct (workspace outside temp) | same | **PASS.** `scaffold_ok.txt` was written. The write to `../learner/escape.txt` failed with `PermissionError: Operation not permitted`. |
| Codex, Direct with temp exceptions removed | adds `-c sandbox_workspace_write.exclude_tmpdir_env_var=true -c sandbox_workspace_write.exclude_slash_tmp=true` | **HANG.** It timed out after 300 s and emitted nothing. Codex appears to need temp space for its own tools. Don't use these overrides. |

## Consequences for the build
- **Learn mode is viable on both clients** with the launch flags above. Never use `--bare`, because it authenticates
  only with an API key.
- **Direct mode is viable on both clients**, as long as the learner repo and the scaffold folder are outside `$TMPDIR`
  and `/tmp`. The launcher must refuse Direct mode if either path resolves inside a temp folder. The design already
  puts the learner repo at `~/company-research-lab`.
- **Still to prove (spike phase 2, once the academy MCP server exists):**
  - The coach is useful with MCP-only reads.
  - The Learning output style loads under `--setting-sources local`. It's present in the 2.1.296 binary.
  - Research-mode web tools work on the plan allowance.
  - Guard tests rerun automatically when the launched version changes.
  - A plugin hook can't fire. With user settings excluded, plugins aren't enabled, but no probe has shown that yet.
