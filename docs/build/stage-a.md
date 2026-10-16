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
| W7b | Port the Lantern home screen | Worker → Claude | W7a | **merged**: the worker failed twice (unfaithful art, then a timeout), so Claude ported the scene verbatim. Pixel diff against the concept: 0.03% (text rendering only) |
| W8 | Port the 3D Chart | Worker (60 min) | W7a | dispatched |
| W9 | Local API: brief, decisions, missions, resume | Worker | W1, W5, W6 | **merged**: audit found a path traversal, a cross-company proposal leak, an empty-token bypass and no DNS-rebinding guard. Claude fixed them; the 7 new tests fail on the worker's version |
| W9b | Grade Mission 0; passing checks become evidence | Worker | W9, W10 | contract ready, waiting for a slot |
| W9c | Check endpoint, project folder, `python -m academy serve` | Worker | W9b | contract ready |
| W9d | Progress from the ledger: lit lanterns, the current mission, the next line | Worker | W9b's tables | contract ready (can run alongside W9b) |
| W10 | Trusted check runner (sandboxed, ledger-backed) | Worker → Claude | W1 | **merged**: worker timed out with security bugs, so Claude took it over; sandbox proven both ways |
| W11 | Mission rail + Archive screens in the app | Worker (60 min) | W7a, W9 | dispatched (contract amended after W9) |
| W12 | Mission 0 sorting screen; live checks in the rail; the Lantern and Chart read `/api/progress` | Worker | W9c, W9d, W11, W8 | to write: closes "→ dashboard" |
| W13 | The coach: read-only academy MCP server + the proven launch | Worker | W9c | contract ready |
| S1 | Capability spike, phases 1 and 2 | Claude | none | **done**: both coaches proven in their locked-down modes over MCP; see `spike-s1.md` |
| M0 | Missions 0 and 1a: content, starter, checks | Claude | none | **done**: authoring gate passes (the starter fails, the fix passes) |
| R1 | Stage A review | Codex (adversary) | all | — |

## Audit order for every worker result
1. Mechanical: rerun the contract's check myself.
2. Referential: every name, path and table it uses exists.
3. Spot check: read the hardest 3–5 parts by hand, plus independent checks of each rule.
4. Scope: only the listed paths changed, and the task wasn't quietly narrowed.

One revision round, with the failure named. A second failure comes back to Claude.

## Security notes
- **Dev server (16 Oct).** Vite 5.4.10 sent `Access-Control-Allow-Origin: *` to any site and answered
  DNS-rebinding Host headers. The page will carry the API token, so this was a token leak. It's now on 5.4.21 with
  loopback only and CORS off, and was probed both ways (200/ACAO * before; 403/none after). React Router went to
  6.30.6.
- **Remaining advisories, accepted.** Vite: two are Windows-only, and the `.map` traversal needs a cross-origin read
  that the config blocks. esbuild's advisory covers its own serve mode, which Vite doesn't use. React Router: one is
  SSR-only, and one needs untrusted input in `<Link>`/`navigate`, which the app never passes.
- **API.** The token is required on every route but health. The Host must be loopback. No CORS. Errors share one
  shape. The docs routes are off.
