# W3: HeyClicky changelog → dated entries

## Why
One changelog page holds dozens of releases, each with its own date. A page-level date can't tell anyone
when a feature shipped. Each entry needs its own version, date and locator, so the evidence for a claim like
"this shipped in March" points at the exact entry.

## Writes (nothing else)
- `service/academy/research/changelog.py`
- `service/tests/test_changelog.py`

## Read-only fixture
`service/tests/fixtures/heyclicky_changelog.html` (fetched 16 Oct 2026). Its structure:
```
<article class="cl-entry">
  <div class="cl-aside"><span class="cl-version">v<!-- -->1.0.53</span><span class="cl-date">Oct 2, 2026</span></div>
  <div class="cl-body"><h2 class="cl-title">…</h2><p class="cl-intro">…</p>
    <div class="cl-group"><h3 class="cl-group-head">connectors</h3><ul class="cl-items"><li>…</li>…</ul></div> …
```
The page has 39 entries, newest first. Some entry bodies mention other version numbers in passing; those are
not entries.

## Build, in `academy/research/changelog.py` (standard library only; `html.parser` and `datetime`)
- `@dataclass(frozen=True) class ChangelogEntry` with these fields:
  - `version: str`, e.g. `"v1.0.53"`, with HTML comments removed
  - `date: str | None`: ISO `YYYY-MM-DD`, or `None` if the date text doesn't parse as `%b %d, %Y`
  - `date_text: str`: the raw date text
  - `title: str`
  - `intro: str`: empty if the entry has none
  - `items: tuple[str, ...]`: the visible text of each `li` inside the entry's `ul.cl-items`, whitespace collapsed
- property `locator -> str`: `f"{version} ({date or 'undated'})"`, e.g. `"v1.0.53 (2026-10-02)"`
- `parse_changelog(html: str) -> list[ChangelogEntry]`: a structural parse driven by the class names above
  (a class attribute may hold several classes). Entries come back in page order. Never raise on a page with no
  entries; return `[]`.

## Tests (write all of these in `service/tests/test_changelog.py`)
1. `test_entry_count`: 39 entries.
2. `test_newest_entry`: entry 0 has:
   - `version == "v1.0.53"`, `date == "2026-10-02"`
   - `title == "Several accounts per app, and a pile of fixes"`
   - `locator == "v1.0.53 (2026-10-02)"`
   - at least 5 items, one starting with `"Connect several accounts of one app"`
3. `test_oldest_entry`: the last entry has `version == "v1.0"`, `date == "2026-04-06"`, `title == "Introducing HeyClicky"`.
4. `test_order_and_uniqueness`: dates are all non-null and never increase from one entry to the next, and versions are unique.
5. `test_intro_present`: entry 0's `intro` starts with `"You can now connect more than one account"`.
6. `test_no_entries`: `parse_changelog("<html><body><p>nothing</p></body></html>") == []`.
7. `test_unparseable_date`: a hand-written single-entry snippet with `<span class="cl-date">Sometime soon</span>` gives
   `date is None`, `date_text == "Sometime soon"` and `locator` ending in `"(undated)"`.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q tests/test_changelog.py` shows all tests passing and no skips, and
`uv run ruff check academy/research/changelog.py tests/test_changelog.py` is clean.

## Reject if
- Regex over raw HTML replaces the structural parse, or the count of 39 is hard-coded into the parser.
- The fixture is edited, or expected values are changed to fit the output.
- Anything outside "Writes" changes, or any dependency is added.
