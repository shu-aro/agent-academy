# W6: Farza / HeyClicky brief v0 seed

## Why
Mission 0 opens a real brief. This task builds it from the three saved pages through the real pipeline, so every
note can be traced from the brief to an observation, to a snapshot, to the exact words.

## Writes (nothing else)
- `service/academy/research/seed_farza.py`
- `service/tests/test_seed_farza.py`

## Uses (read-only)
`academy.db`, `academy.research.text` (`extract_text`, `contains_quote`), `academy.research.changelog`
(`parse_changelog`), `academy.research.store` (`SnapshotStore`, `ingest`), `academy.research.fetcher`
(`FetchResult`), and the fixtures.

## Build: `def seed_farza(conn, store, fixtures_dir: Path, *, now: str) -> dict[str, int]`
This returns the ids it created, keyed by the names below. It runs in one transaction and is idempotent: if
company `HeyClicky` exists, it returns the existing ids without inserting anything.

1. **Company and people**
   - `company`: name `HeyClicky`, website `https://www.heyclicky.com`, yc_batch `Spring 2026`
   - `founder`: `Farza`, homepage `https://farza.com`, linked to the company
2. **Sources.** `watched_source` rows for `https://farza.com/`, `https://www.ycombinator.com/companies/heyclicky` and
   `https://www.heyclicky.com/changelog`, all linked to the company with cadence 7.
3. **Snapshots.** Ingest `farza_home.html`, `yc_heyclicky_a.html` and `heyclicky_changelog.html` as `FetchResult`
   (status 200, `final_url` = `url`, content type `text/html`, `fetched_at` = `2026-10-15T21:16:00Z`).
4. **Pipeline observations.** All have `created_by = 'pipeline'`, and `provenance = 'source_verified'` only if
   `contains_quote(snapshot_text, excerpt)` is True; otherwise raise. Statements are exactly:

   | key | subject | statement | excerpt (verbatim from the page) | date |
   |---|---|---|---|---|
   | `obs_founder` | founder | `Farza is the founder of HeyClicky.` | `im currently the founder of heyclicky` | unknown |
   | `obs_email` | founder | `Farza generally answers emails under 300 characters that have a clear ask.` | `i generally respond to most emails under 300 characters with a clear ask` | unknown |
   | `obs_batch` | company | `HeyClicky is in Y Combinator's Spring 2026 batch.` | `Batch: Spring 2026` | unknown |
   | `obs_creators` | company | `Content creators use HeyClicky to learn programs like After Effects and DaVinci Resolve.` | `content creators using it to learn complex programs After Effects and DaVinci Resolve` | unknown |
   | `obs_latest` | company | `HeyClicky v1.0.53 (2 Oct 2026): several accounts per app.` | the v1.0.53 entry title | stated 2026-10-02 |
   | `obs_agents` | company | `HeyClicky v1.0.10 (27 Apr 2026): HeyClicky agents.` | the v1.0.10 entry title | stated 2026-04-27 |
   | `obs_launch` | company | `HeyClicky v1.0 (6 Apr 2026): introduced.` | the v1.0 entry title | stated 2026-04-06 |

   Changelog observations take their date and `locator` from `parse_changelog`. Others have `date_basis = 'unknown'`,
   `stated_date = NULL`, and a locator such as `farza.com, contact paragraph`.
   - If `Batch: Spring 2026` isn't verbatim in the extracted YC text, use the shortest verbatim excerpt that holds
     `Spring 2026`, and name the one you used in the handoff.
5. **His interests**, which are user-provided and never derived:
   - `profile_fact`: `Photography club` = `Shoots and colour-grades; part of the photography club` (selected 1)
   - `profile_fact`: `Admires` = `Farza's colour-graded, well-shot reels` (selected 1)
   - `obs_interest`: a `user_provided` observation: `Shubhra admires the colour grading in Farza's reels.`
     Use subject founder, no snapshot, `created_by = 'user'`, `date_basis = 'unknown'`.
6. **One proposal**, `proposed_by = 'model'`, status `proposed`:
   - statement: `A specific, honest opener: HeyClicky is used to learn DaVinci Resolve, and you colour-grade.`
   - interpretation: `Your photography interest overlaps with a real use of his product. That's a reason to write, not proof he wants to hear it.`
   - unknowns: `Whether Farza cares about colour-grading workflows; whether HeyClicky wants creator feedback now.`
   - `connection_evidence`: `obs_creators` supports, `obs_interest` supports.

## Tests
1. `test_counts`: 1 company, 1 founder, 3 watched sources, 3 snapshots, 8 observations (7 pipeline + 1 user),
   2 profile facts, 1 proposal, 2 evidence links.
2. `test_every_verified_quote_is_real`: each `source_verified` observation's excerpt passes `contains_quote` against
   its snapshot's stored text file, re-read from disk.
3. `test_dates_per_entry`: `obs_latest` has `stated_date = 2026-10-02`, `date_basis = stated` and locator
   `v1.0.53 (2026-10-02)`. `obs_launch` has `2026-04-06`.
4. `test_interest_is_user_provided`: `obs_interest` is `user_provided`, with no snapshot, and `created_by` is `user`.
5. `test_idempotent`: a second call inserts nothing and returns the same ids.
6. `test_proposal_is_only_a_proposal`: the status is `proposed`, and there are no `user_decision` rows.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q tests/test_seed_farza.py` shows all tests passing, and
`uv run ruff check academy/research/seed_farza.py tests/test_seed_farza.py` is clean.

## Reject if
- Any excerpt isn't verbatim on its page, or any statement differs from the table.
- An interest is presented as a fact about Farza, or a proposal gets accepted on his behalf.
- Anything outside "Writes" changes.
