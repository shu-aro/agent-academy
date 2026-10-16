# Stage A board: spike + Farza brief v0 + the first lesson loop

Source of truth: `docs/plan-v2.md` §7. Each task has a contract in `ops/tasks/`. Lanes:
- **Worker:** OpenCode, Big Pickle, through CodeFleet. One git worktree per task, in `~/agent-academy-wt/`.
- **Claude:** architecture, contracts, pedagogy, design taste, and the audit of every result.
- **Codex:** independent review at the end of the stage.

| ID | Task | Lane | Needs | Status |
|---|---|---|---|---|
| W1 | SQLite schema: ledger and research store | Worker | none | **merged**: audited, including control experiments on every enum check |
| W2 | Page text extraction, hashing, quote check | Worker | none | **merged**: revision 1 fixed named-entity decoding (caught in audit) |
| W3 | HeyClicky changelog → dated entries | Worker | none | **merged**: audited, 39 entries independently confirmed |
| W4 | Bounded fetcher | Worker | none | **merged**: audit hardened it (non-global ranges blocked, connections closed) |
| W5 | Snapshot store + refresh runs | Worker | W1, W2, W4 | **merged**: audit fix (ingest leaves the transaction to the caller) |
| W6 | Farza / HeyClicky brief v0 seed | Worker | W3, W5 | **merged**: quotes, dates and links audited; atomicity proven by injected failure |
| W7a | Web scaffold: Vite, React, TS, offline fonts, tokens | Worker | none | **merged**: clean install, typecheck and build all verified |
| W7b | Port the Lantern home screen | Worker | W7a | revision 1: the first port wasn't faithful (blown-out tree, uniform forest), and the worker forgot to commit |
| W8 | Port the 3D Chart | Worker | W7a | contract ready |
| W9 | Local API: brief, decisions, missions, resume | Worker | W1, W5, W6 | dispatched |
| W10 | Trusted check runner (sandboxed, ledger-backed) | Worker → Claude | W1 | **merged**: worker timed out with security bugs, so Claude took it over; sandbox proven both ways |
| W11 | Mission rail + Archive screens in the app | Worker | W7a, W9 | contract ready |
| S1 | Capability spike, phase 1 | Claude | none | **done**: see `spike-s1.md` |
| M0 | Missions 0 and 1a: content, starter, checks | Claude | none | **done**: authoring gate passes (the starter fails, the fix passes) |
| R1 | Stage A review | Codex (adversary) | all | — |

## Audit order for every worker result
1. Mechanical: rerun the contract's check myself.
2. Referential: every name, path and table it uses exists.
3. Spot check: read the hardest 3–5 parts by hand, plus independent checks of each rule.
4. Scope: only the listed paths changed, and the task wasn't quietly narrowed.

One revision round, with the failure named. A second failure comes back to Claude.
