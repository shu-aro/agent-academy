"""Text extraction and normalization utilities for traceable research evidence."""
from __future__ import annotations

import hashlib
import html.entities
import html.parser
import re
import unicodedata
from typing import Any

_BLOCK_TAGS = {
    "p",
    "div",
    "li",
    "ul",
    "ol",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "br",
    "section",
    "article",
    "header",
    "footer",
    "main",
    "nav",
    "aside",
    "tr",
    "td",
    "th",
    "table",
    "blockquote",
    "pre",
    "time",
}


_SKIP_TAGS = {
    "script",
    "style",
    "noscript",
    "svg",
    "template",
    "head",
}


# Pattern to replace multiple whitespace characters with a single space within a line
_WHITESPACE_RE = re.compile(r"[ \t\u00A0\u2000-\u200B\u202F\u205F\u3000]+")
_LINE_SPLIT_RE = re.compile(r"\r\n|\r")


def _decode_html_entities(text: str) -> str:
    """Decode HTML entities in text."""
    return html.unescape(text)


class _HTMLTextExtractor(html.parser.HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self._lines: list[str] = []
        self._current_line_parts: list[str] = []
        self._skip_depth = 0
        self._last_was_block = False

    def handle_starttag(self, tag: str, attrs: Any) -> None:
        tag_lower = tag.lower()
        if tag_lower in _SKIP_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth > 0:
            return
        if tag_lower in _BLOCK_TAGS:
            self._flush_current_line()
            if tag_lower == "br":
                # br should add an empty line effect; flush gives us a new line
                self._flush_current_line()
            self._last_was_block = True

    def handle_endtag(self, tag: str) -> None:
        tag_lower = tag.lower()
        if tag_lower in _SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
            return
        if self._skip_depth > 0:
            return
        if tag_lower in _BLOCK_TAGS:
            self._flush_current_line()
            self._last_was_block = True

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        if data:
            # Decode entities
            decoded = html.unescape(data)
            if decoded:
                self._current_line_parts.append(decoded)

    def handle_entityref(self, name: str) -> None:
        if self._skip_depth > 0:
            return
        self._current_line_parts.append(html.entities.html5.get(f"&{name};", f"&{name};"))

    def handle_charref(self, name: str) -> None:
        if self._skip_depth > 0:
            return
        try:
            if name.startswith(("x", "X")):
                char = chr(int(name[1:], 16))
            else:
                char = chr(int(name))
            self._current_line_parts.append(char)
        except (ValueError, OverflowError):
            self._current_line_parts.append(f"&#{name};")

    def _flush_current_line(self) -> None:
        if self._current_line_parts:
            # Join accumulated parts, then collapse whitespace within line
            combined = "".join(self._current_line_parts)
            # Collapse runs of whitespace
            combined = _WHITESPACE_RE.sub(" ", combined)
            combined = combined.strip()
            if combined:
                self._lines.append(combined)
        else:
            # Even if empty, block elements create separation; but we drop empty lines at end
            pass
        self._current_line_parts = []

    def get_text(self) -> str:
        self._flush_current_line()
        return "\n".join(self._lines)


def extract_text(html: str) -> str:
    """Return the visible text of an HTML page, using html.parser.

    Skip everything inside script, style, noscript, svg, template and head.
    Block-level tags start a new line: p, div, li, ul, ol, h1–h6, br, section, article,
    header, footer, main, nav, aside, tr, td, th, table, blockquote, pre, time.
    Decode HTML entities. Collapse runs of whitespace inside a line to one space,
    strip each line, drop empty lines, and join with \\n.
    """
    extractor = _HTMLTextExtractor()
    extractor.feed(html)
    return extractor.get_text()


def normalize_for_hash(text: str) -> str:
    """Normalize text for hashing.

    Unicode NFKC, \\r\\n and \\r become \\n. Collapse spaces and tabs inside each line
    to one space, strip each line, drop empty lines, join with \\n.
    """
    text = unicodedata.normalize("NFKC", text)
    text = _LINE_SPLIT_RE.sub("\n", text)
    lines: list[str] = []
    for line in text.split("\n"):
        # collapse spaces and tabs
        line = re.sub(r"[ \t]+", " ", line)
        line = line.strip()
        if line:
            lines.append(line)
    return "\n".join(lines)


def text_hash(text: str) -> str:
    """Return the SHA-256 hex digest of normalize_for_hash(text) encoded as UTF-8."""
    normalized = normalize_for_hash(text)
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def normalize_for_match(text: str) -> str:
    """Normalize text for matching/quoting.

    Unicode NFKC. ’ ‘ ‛ ′ become ', “ ” „ ″ become ", – — − ‐ ‑ become -, … becomes ...
    All whitespace, including newlines and non-breaking spaces, collapses to a single space.
    Strip, then casefold().
    """
    text = unicodedata.normalize("NFKC", text)
    # Handle curly quotes and dashes
    text = text.replace("\u2019", "'")  # right single quotation mark
    text = text.replace("\u2018", "'")  # left single quotation mark
    text = text.replace("\u201B", "'")  # single high-reversed-9 quotation mark
    text = text.replace("\u2032", "'")  # prime
    text = text.replace("\u201C", '"')  # left double quotation mark
    text = text.replace("\u201D", '"')  # right double quotation mark
    text = text.replace("\u201E", '"')  # double low-9 quotation mark
    text = text.replace("\u2033", '"')  # double prime
    text = text.replace("\u2013", "-")  # en dash
    text = text.replace("\u2014", "-")  # em dash
    text = text.replace("\u2212", "-")  # minus sign
    text = text.replace("\u2010", "-")  # hyphen
    text = text.replace("\u2011", "-")  # non-breaking hyphen
    text = text.replace("\u2012", "-")  # figure dash
    text = text.replace("\u2015", "-")  # horizontal bar
    text = text.replace("\u2026", "...")  # ellipsis
    # Collapse all whitespace (including newlines, non-breaking spaces)
    text = re.sub(r"\s+", " ", text)
    text = text.strip()
    return text.casefold()


def contains_quote(source_text: str, excerpt: str, min_len: int = 12) -> bool:
    """True only if the normalised excerpt is at least min_len characters long
    and is a substring of the normalised source text.
    """
    normalized_source = normalize_for_match(source_text)
    normalized_excerpt = normalize_for_match(excerpt)
    if len(normalized_excerpt) < min_len:
        return False
    return normalized_excerpt in normalized_source
