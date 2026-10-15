# W2: Page text extraction, normalisation, hashing and the quote check

## Why
Research evidence must be traceable and honest:
- Change detection hashes a page's visible text, not its raw HTML. YC's raw HTML changes on every fetch even
  when nothing a reader sees has changed.
- A model's quote counts as source-verified only if it really appears in the saved page.

## Writes (nothing else)
- `service/academy/research/__init__.py` (it may be empty)
- `service/academy/research/text.py`
- `service/tests/test_text.py`

## Read-only fixtures (never edit them)
In `service/tests/fixtures/`: `farza_home.html`, `yc_heyclicky_a.html`, `yc_heyclicky_b.html`,
`heyclicky_changelog.html`. The two YC files were fetched minutes apart. Their raw bytes differ, but their
visible text is identical.

## Build, in `academy/research/text.py`, standard library only
1. `extract_text(html: str) -> str`: returns the visible text of an HTML page, using `html.parser`.
   - Skip everything inside `script`, `style`, `noscript`, `svg`, `template` and `head`.
   - Block-level tags start a new line: `p, div, li, ul, ol, h1–h6, br, section, article, header, footer,
     main, nav, aside, tr, td, th, table, blockquote, pre, time`.
   - Decode HTML entities. Join neighbouring inline text exactly as a browser shows it. Never add a space between
     two text pieces: `v<!-- -->1.0.53` gives `v1.0.53`, and `<b>Hello</b><i>World</i>` gives `HelloWorld`.
     Whitespace that's really in the source still counts, so `<p>Hello <b>World</b></p>` gives `Hello World`.
   - Collapse runs of whitespace inside a line to one space, strip each line, drop empty lines, and join with `\n`.
2. `normalize_for_hash(text: str) -> str`: Unicode NFKC, `\r\n` and `\r` become `\n`. Collapse spaces and
   tabs inside each line to one space, strip each line, drop empty lines, join with `\n`.
3. `text_hash(text: str) -> str`: the SHA-256 hex digest of `normalize_for_hash(text)` encoded as UTF-8.
4. `normalize_for_match(text: str) -> str`:
   - Unicode NFKC.
   - `’ ‘ ‛ ′` become `'`. `“ ” „ ″` become `"`. `– — − ‐ ‑` become `-`. `…` becomes `...`.
   - All whitespace, including newlines and non-breaking spaces, collapses to a single space.
   - Strip, then `casefold()`.
5. `contains_quote(source_text: str, excerpt: str, min_len: int = 12) -> bool`: True only if the
   normalised excerpt is at least `min_len` characters long and is a substring of the normalised source text.

## Tests (write all of these in `service/tests/test_text.py`; read fixtures with UTF-8)
1. `test_strips_scripts_and_styles`: for
   `"<html><head><title>T</title><style>.a{}</style></head><body><script>var x=1</script><p>Hello</p><div>World</div></body></html>"`,
   `extract_text` returns exactly `"Hello\nWorld"`.
2. `test_farza_facts`: `normalize_for_match(extract_text(farza_home))` contains:
   - `"im currently the founder of heyclicky"`
   - `"i generally respond to most emails under 300 characters with a clear ask"`
3. `test_yc_facts`: the YC page (file `a`) normalised contains:
   - `"spring 2026"`
   - `"learn complex programs after effects and davinci resolve"`
4. `test_changelog_has_latest_entry`: the changelog normalised contains `"v1.0.53"` and `"oct 2, 2026"`.
4b. `test_inline_joining`: `extract_text("<p>v<!-- -->1.0.53</p>") == "v1.0.53"`,
    `extract_text("<p><b>Hello</b><i>World</i></p>") == "HelloWorld"` and
    `extract_text("<p>Hello <b>World</b></p>") == "Hello World"`.
5. `test_hash_ignores_markup_churn`: the raw bytes of `yc_heyclicky_a.html` and `yc_heyclicky_b.html` differ,
   but `text_hash(extract_text(a)) == text_hash(extract_text(b))`.
6. `test_hash_sensitivity`:
   - `text_hash("a b") != text_hash("a c")`
   - `text_hash("a  b\n\n") == text_hash("a b")`
   - `text_hash("café") == text_hash("café")`
7. `test_quote_check`:
   - `contains_quote(farza_text, "i generally respond to most emails under 300 characters with a clear ask")` is True.
   - The same quote with a curly apostrophe swapped in and doubled spaces is still True. Use
     `"I generally respond to most emails  under 300 characters with a clear ask"` plus a variant with `’`
     inside a contraction from the page, if the page has one. Otherwise use the doubled-spaces variant only.
   - The paraphrase `"Farza answers short emails quickly"` is False.
   - `"the founder"` (shorter than 12 characters once normalised) is False.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q tests/test_text.py` shows all tests passing and no skips. Also
`uv run ruff check academy/research tests/test_text.py`, which must be clean.

## Reject if
- Any network access, or any dependency beyond the standard library.
- Fixtures are edited, or expected strings are changed to fit the output.
- A test passes without exercising the rule it names.
- Anything outside "Writes" changes.
