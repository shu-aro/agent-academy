# W5: Snapshot store and refresh runs

## Why
Every page enters the evidence record exactly once per fetch, as an unchangeable snapshot. A refresh compares
visible text, not raw HTML, so page churn doesn't count as news. A failed refresh never erases earlier evidence.

## Writes (nothing else)
- `service/academy/research/store.py`
- `service/tests/test_store.py`

## Uses (read-only)
- `academy.db`: `connect`, `apply_schema` (W1)
- `academy.research.text`: `extract_text`, `text_hash` (W2)
- `academy.research.fetcher`: `FetchResult`, `FetchError` (W4)
- the fixtures in `service/tests/fixtures/`

## Build, in `academy/research/store.py`
- `class SnapshotStore` with `__init__(self, root: Path)`:
  - `save(self, kind: str, data: bytes, suffix: str) -> Path`: content-addressed. The path is
    `root/<kind>/<sha256(data)>.<suffix>`. If the file exists with identical bytes, return it. If it exists with
    different bytes, raise `RuntimeError("snapshot store corruption")`. Write through a temp file plus `os.replace`,
    and make the file read-only afterwards (`chmod 0o444`).
- `def ingest(conn, store, result: FetchResult, *, publisher: str | None = None, author: str | None = None) -> int`:
  decode the body as UTF-8 (replacing errors), `extract_text`, then save the raw bytes (`raw/…html`) and the text
  (`text/…txt`). Insert a `source_snapshot` row with `text_hash`, `raw_path` and `text_path` (store-relative), and
  return its id.
- `@dataclass(frozen=True) class RefreshOutcome` with fields `run_id: int`, `status: str`, `snapshot_id: int | None`,
  `error: str | None`.
- `def refresh(conn, store, watched_source_id: int, *, fetch: Callable[[str], FetchResult], now: str) -> RefreshOutcome`:
  1. Insert a `refresh_run` with status `running` and `started_at = now`.
  2. Call `fetch(url)`. On `FetchError`, set the run to `failed` with `error = reason` and `finished_at = now`,
     leave `watched_source` untouched, and return.
  3. Otherwise `ingest`, then compare `text_hash` with the latest earlier snapshot for the same `url`. The status is
     `changed` if there's no earlier snapshot or the hash differs, and `unchanged` otherwise. Record the `snapshot_id`
     either way, because every fetch is evidence of what the page said at that time.
  4. On success, set `watched_source.last_success_at = now` and `next_due_at = now + cadence_days`, as ISO date-time.

## Tests (no network; the fake `fetch` returns a `FetchResult` built from the fixtures)
1. `test_ingest_writes_files_and_row`: the row's `text_hash == text_hash(extract_text(html))`. Both files exist,
   are read-only, and the text file's content equals `extract_text(html)`.
2. `test_store_is_content_addressed`: ingesting the same HTML twice gives 2 rows but the same `raw_path`, and no
   file is rewritten (its mtime doesn't change).
3. `test_store_refuses_corruption`: write different bytes at an existing content path by hand (chmod it writable
   first), then call `save` with the original data. It raises `RuntimeError`.
4. `test_refresh_unchanged_on_markup_churn`: `yc_heyclicky_a.html` then `yc_heyclicky_b.html` gives a second
   status of `unchanged`, 2 snapshots, and 2 different raw files.
5. `test_refresh_changed`: `farza_home.html` then the same page with one sentence altered in memory gives
   `changed`, and both snapshots remain.
6. `test_refresh_failure_keeps_evidence`: the first refresh succeeds. The second fetch raises
   `FetchError("timeout")`, giving status `failed` and `error == "timeout"`. The first snapshot is still there,
   and `last_success_at` still equals the first `now`.
7. `test_next_due`: after success at `2026-10-16T00:00:00Z` with `cadence_days = 7`, `next_due_at` starts with
   `2026-10-23`.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q tests/test_store.py` shows all tests passing, and
`uv run ruff check academy/research/store.py tests/test_store.py` is clean. Tests use `tmp_path` for the store root.

## Reject if
- A snapshot file is overwritten or deleted, or a `source_snapshot` row is updated.
- Change detection compares raw bytes.
- Anything outside "Writes" changes, or any dependency is added.
