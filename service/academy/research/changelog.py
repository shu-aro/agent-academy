"""Parse the HeyClicky changelog HTML into structured entries."""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from html.parser import HTMLParser


@dataclass(frozen=True)
class ChangelogEntry:
    """A single changelog entry with version, date, and content."""

    version: str
    date: str | None
    date_text: str
    title: str
    intro: str
    items: tuple[str, ...]

    @property
    def locator(self) -> str:
        """Return a locator in the form "{version} ({date or 'undated'})"."""
        return f"{self.version} ({self.date or 'undated'})"


def _clean_text(text: str) -> str:
    """Collapse whitespace in text."""
    return " ".join(text.split())


class _BetterChangelogParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.entries: list[ChangelogEntry] = []

        self.in_entry = False
        self.in_aside = False
        self.in_body = False
        self.in_group = False

        self.span_type: str | None = None  # "version" or "date" or None

        self.title_parts: list[str] = []
        self.intro_parts: list[str] = []
        self.item_parts: list[str] = []

        self.cur_items: list[str] = []
        self.version_parts: list[str] = []
        self.date_parts: list[str] = []

        self.in_title = False
        self.in_intro = False
        self.in_group_head = False
        self.in_items_list = False
        self.in_item = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "article" and self._has_class(attrs, "cl-entry"):
            self.in_entry = True
            self.in_aside = False
            self.in_body = False
            self.in_group = False
            self.span_type = None
            self.title_parts = []
            self.intro_parts = []
            self.item_parts = []
            self.cur_items = []
            self.version_parts = []
            self.date_parts = []
            self.in_title = False
            self.in_intro = False
            self.in_group_head = False
            self.in_items_list = False
            self.in_item = False
            return

        if not self.in_entry:
            return

        if tag == "div":
            if self._has_class(attrs, "cl-aside"):
                self.in_aside = True
                self.span_type = None
                return
            if self._has_class(attrs, "cl-body"):
                self.in_body = True
                return
            if self._has_class(attrs, "cl-group"):
                self.in_group = True
                return

        if tag == "span" and self.in_aside:
            if self._has_class(attrs, "cl-version"):
                self.span_type = "version"
                return
            if self._has_class(attrs, "cl-date"):
                self.span_type = "date"
                return

        if tag == "h2" and self._has_class(attrs, "cl-title"):
            self.in_title = True
            return

        if tag == "p" and self._has_class(attrs, "cl-intro"):
            self.in_intro = True
            return

        if tag == "h3" and self._has_class(attrs, "cl-group-head"):
            self.in_group_head = True
            return

        if tag == "ul" and self._has_class(attrs, "cl-items"):
            self.in_items_list = True
            return

        if tag == "li" and self.in_items_list:
            self.in_item = True
            self.item_parts = []
            return

    def handle_endtag(self, tag: str) -> None:
        if tag == "article" and self.in_entry:
            version = "".join(self.version_parts)
            version = re.sub(r"<!--.*?-->", "", version)
            version = _clean_text(version)
            if not version.startswith("v") and version and any(c.isdigit() for c in version) and version[0].isdigit():
                version = "v" + version
            version = re.sub(r"<!--.*?-->", "", version)
            version = _clean_text(version)

            date_text = _clean_text("".join(self.date_parts))
            parsed_date = self._parse_date(date_text)

            title = _clean_text("".join(self.title_parts))
            intro = _clean_text("".join(self.intro_parts))
            items = tuple(_clean_text("".join(p)) for p in self.cur_items)

            self.entries.append(
                ChangelogEntry(
                    version=version,
                    date=parsed_date,
                    date_text=date_text,
                    title=title,
                    intro=intro,
                    items=items,
                )
            )
            self.in_entry = False
            return

        if not self.in_entry:
            return

        if tag == "div":
            if self.in_aside:
                self.in_aside = False
                self.span_type = None
                return
            if self.in_body:
                self.in_body = False
                return
            if self.in_group:
                self.in_group = False
                return

        if tag == "span" and self.in_aside:
            self.span_type = None
            return

        if tag == "h2" and self.in_title:
            self.in_title = False
            return

        if tag == "p" and self.in_intro:
            self.in_intro = False
            return

        if tag == "h3" and self.in_group_head:
            self.in_group_head = False
            return

        if tag == "ul" and self.in_items_list:
            self.in_items_list = False
            return

        if tag == "li" and self.in_item:
            self.cur_items.append("".join(self.item_parts))
            self.in_item = False
            return

    def handle_data(self, data: str) -> None:
        if not self.in_entry:
            return

        if self.in_aside:
            if self.span_type == "version":
                self.version_parts.append(data)
                return
            if self.span_type == "date":
                self.date_parts.append(data)
                return
            return

        if self.in_title:
            self.title_parts.append(data)
            return

        if self.in_intro:
            self.intro_parts.append(data)
            return

        if self.in_item:
            self.item_parts.append(data)
            return

    @staticmethod
    def _has_class(attrs: list[tuple[str, str | None]], class_name: str) -> bool:
        for attr, value in attrs:
            if attr == "class" and value:
                classes = value.split()
                if class_name in classes:
                    return True
        return False

    @staticmethod
    def _parse_date(date_text: str) -> str | None:
        try:
            dt = datetime.strptime(date_text, "%b %d, %Y")
            return dt.strftime("%Y-%m-%d")
        except ValueError:
            return None


def parse_changelog(html: str) -> list[ChangelogEntry]:
    """Parse changelog HTML and return entries in page order."""
    parser = _BetterChangelogParser()
    parser.feed(html)
    return parser.entries
