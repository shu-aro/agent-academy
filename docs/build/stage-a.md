# Stage A board: spike + Farza brief v0 + the first lesson loop

Source of truth: `docs/plan-v2.md` §7. Each task has a contract in `ops/tasks/`. Lanes:
- **Worker:** OpenCode, Big Pickle, through CodeFleet. One git worktree per task, in `~/agent-academy-wt/`.
- **Claude:** architecture, contracts, pedagogy, design taste, and the audit of every result.
- **Codex:** independent review at the end of the stage.

| ID | Task | Lane | Needs | Status |
|---|---|---|---|---|
| W1 | SQLite schema: ledger and research store | Worker | none | dispatched |
| W2 | Page text extraction, hashing, quote check | Worker | none | dispatched |
| W3 | HeyClicky changelog → dated entries (version + date locator) | Worker | W2 | next |
| W4 | Bounded fetcher: host allowlist, private-address and redirect guards, timeout, size cap | Worker | none | next |
| W5 | Snapshot store + refresh run (immutable raw and text files plus rows) | Worker | W1, W2, W4 | queued |
| W6 | Farza / HeyClicky seed: company, founder, sources, verified observations, his selected interests | Worker | W3, W5 | queued |
| W7 | Web app scaffold (Vite, React, TS) + port the Lantern home screen | Worker | none | queued |
| W8 | Port the 3D Chart into the app | Worker | W7 | queued |
| W9 | Local API: brief, proposals, decisions, resume state (FastAPI, localhost, session token) | Worker | W1, W6 | queued |
| S1 | Capability spike: Learn, Research and Direct profiles for Claude Code and Codex, proved by disk effects | Claude designs, Worker builds the harness, Claude runs and judges | none | design |
| M0 | Missions 0 and 1a: content, starter repo, checks, trusted runner | Claude writes content, Worker builds the runner | W1 | design |
| R1 | Stage A review | Codex (adversary) | all | — |

## Audit order for every worker result
1. Mechanical: rerun the contract's check myself.
2. Referential: every name, path and table it uses exists.
3. Spot check: read the hardest 3–5 parts by hand.
4. Scope: only the listed paths changed, and the task wasn't quietly narrowed.

One revision round, with the failure named. A second failure comes back to Claude.
