"""Seed the Farza / HeyClicky brief v0 from the three saved pages.

Everything the brief shows is written through the real research pipeline, so each note can be
traced from the brief to an observation, to a snapshot, and to the exact words on the page.
The seed runs as one transaction and is idempotent.
"""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from pathlib import Path

from academy.research.changelog import parse_changelog
from academy.research.fetcher import FetchResult
from academy.research.store import SnapshotStore, ingest
from academy.research.text import contains_quote

COMPANY_NAME = "HeyClicky"
COMPANY_WEBSITE = "https://www.heyclicky.com"
YC_BATCH = "Spring 2026"
FOUNDER_NAME = "Farza"
FOUNDER_HOMEPAGE = "https://farza.com"
FARZA_URL = "https://farza.com/"
YC_URL = "https://www.ycombinator.com/companies/heyclicky"
CHANGELOG_URL = "https://www.heyclicky.com/changelog"
FETCHED_AT = "2026-10-15T21:16:00Z"
CADENCE_DAYS = 7

# The extracted YC text has no space after the colon ("Batch:Spring 2026"), so the shortest
# verbatim excerpt that holds "Spring 2026" is this one: bare "Spring 2026" is 11 characters
# and fails contains_quote's 12-character minimum.
BATCH_EXCERPT = "Batch:Spring 2026"

INTEREST_STATEMENT = "Shubhra admires the colour grading in Farza's reels."
PHOTOGRAPHY_LABEL = "Photography club"
PHOTOGRAPHY_VALUE = "Shoots and colour-grades; part of the photography club"
ADMIRES_LABEL = "Admires"
ADMIRES_VALUE = "Farza's colour-graded, well-shot reels"

PROPOSAL_STATEMENT = (
    "A specific, honest opener: HeyClicky is used to learn DaVinci Resolve, and you colour-grade."
)
PROPOSAL_INTERPRETATION = (
    "Your photography interest overlaps with a real use of his product. "
    "That's a reason to write, not proof he wants to hear it."
)
PROPOSAL_UNKNOWNS = (
    "Whether Farza cares about colour-grading workflows; "
    "whether HeyClicky wants creator feedback now."
)

_WATCHED_SOURCES = (
    ("watched_source_farza", FARZA_URL),
    ("watched_source_yc", YC_URL),
    ("watched_source_changelog", CHANGELOG_URL),
)

_SNAPSHOTS = (
    ("snapshot_farza", "farza_home.html", FARZA_URL),
    ("snapshot_yc", "yc_heyclicky_a.html", YC_URL),
    ("snapshot_changelog", "heyclicky_changelog.html", CHANGELOG_URL),
)

_PROFILE_FACTS = (
    ("profile_fact_photography_club", PHOTOGRAPHY_LABEL, PHOTOGRAPHY_VALUE),
    ("profile_fact_admires", ADMIRES_LABEL, ADMIRES_VALUE),
)

_EVIDENCE_LINKS = (
    ("connection_evidence_creators", "obs_creators"),
    ("connection_evidence_interest", "obs_interest"),
)


@dataclass(frozen=True)
class _PageObservation:
    """An observation whose quote comes from one of the plain HTML pages."""

    key: str
    subject: str
    snapshot_key: str
    statement: str
    excerpt: str
    locator: str


@dataclass(frozen=True)
class _ChangelogObservation:
    """An observation whose quote is one changelog entry's title."""

    key: str
    version: str
    statement: str


_PAGE_OBSERVATIONS = (
    _PageObservation(
        "obs_founder",
        "founder",
        "snapshot_farza",
        "Farza is the founder of HeyClicky.",
        "im currently the founder of heyclicky",
        "farza.com, intro paragraph",
    ),
    _PageObservation(
        "obs_email",
        "founder",
        "snapshot_farza",
        "Farza generally answers emails under 300 characters that have a clear ask.",
        "i generally respond to most emails under 300 characters with a clear ask",
        "farza.com, contact paragraph",
    ),
    _PageObservation(
        "obs_batch",
        "company",
        "snapshot_yc",
        "HeyClicky is in Y Combinator's Spring 2026 batch.",
        BATCH_EXCERPT,
        "ycombinator.com, company page",
    ),
    _PageObservation(
        "obs_creators",
        "company",
        "snapshot_yc",
        "Content creators use HeyClicky to learn programs like After Effects and DaVinci Resolve.",
        "content creators using it to learn complex programs After Effects and DaVinci Resolve",
        "ycombinator.com, company page",
    ),
)

_CHANGELOG_OBSERVATIONS = (
    _ChangelogObservation(
        "obs_latest",
        "v1.0.53",
        "HeyClicky v1.0.53 (2 Oct 2026): several accounts per app.",
    ),
    _ChangelogObservation(
        "obs_agents",
        "v1.0.10",
        "HeyClicky v1.0.10 (27 Apr 2026): HeyClicky agents.",
    ),
    _ChangelogObservation(
        "obs_launch",
        "v1.0",
        "HeyClicky v1.0 (6 Apr 2026): introduced.",
    ),
)

_ALL_OBSERVATION_KEYS = (
    *(spec.key for spec in _PAGE_OBSERVATIONS),
    *(spec.key for spec in _CHANGELOG_OBSERVATIONS),
    "obs_interest",
)


def _load_result(fixtures_dir: Path, filename: str, url: str) -> FetchResult:
    """Read one fixture file and wrap it as a 200 HTML FetchResult for ingest."""
    body = (fixtures_dir / filename).read_bytes()
    return FetchResult(
        url=url,
        final_url=url,
        status=200,
        content_type="text/html",
        body=body,
        fetched_at=FETCHED_AT,
        redirects=(),
    )


def _stored_text(conn: sqlite3.Connection, store: SnapshotStore, snapshot_id: int) -> str:
    """Read a snapshot's stored text file back from disk."""
    row = conn.execute(
        "SELECT text_path FROM source_snapshot WHERE id = ?", (snapshot_id,)
    ).fetchone()
    return (store.root / row["text_path"]).read_text(encoding="utf-8")


def _insert_observation(
    conn: sqlite3.Connection,
    *,
    key: str,
    subject: str,
    subject_id: int,
    snapshot_id: int | None,
    statement: str,
    excerpt: str | None,
    locator: str | None,
    stated_date: str | None,
    date_basis: str,
    provenance: str,
    created_by: str,
    now: str,
) -> int:
    """Insert one observation row and return its id."""
    cursor = conn.execute(
        "INSERT INTO observation(snapshot_id, subject_type, subject_id, statement, excerpt, locator, "
        "stated_date, date_basis, provenance, origin_key, created_by, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            snapshot_id,
            subject,
            subject_id,
            statement,
            excerpt,
            locator,
            stated_date,
            date_basis,
            provenance,
            key,
            created_by,
            now,
        ),
    )
    observation_id = cursor.lastrowid
    assert observation_id is not None
    return observation_id


def _insert_page_observations(
    conn: sqlite3.Connection,
    store: SnapshotStore,
    ids: dict[str, int],
    now: str,
) -> None:
    """Insert the page-sourced observations, raising if a quote is not on its snapshot."""
    for spec in _PAGE_OBSERVATIONS:
        snapshot_id = ids[spec.snapshot_key]
        if not contains_quote(_stored_text(conn, store, snapshot_id), spec.excerpt):
            raise ValueError(f"excerpt not verbatim in {spec.snapshot_key}: {spec.excerpt!r}")
        subject_id = ids["founder"] if spec.subject == "founder" else ids["company"]
        ids[spec.key] = _insert_observation(
            conn,
            key=spec.key,
            subject=spec.subject,
            subject_id=subject_id,
            snapshot_id=snapshot_id,
            statement=spec.statement,
            excerpt=spec.excerpt,
            locator=spec.locator,
            stated_date=None,
            date_basis="unknown",
            provenance="source_verified",
            created_by="pipeline",
            now=now,
        )


def _insert_changelog_observations(
    conn: sqlite3.Connection,
    store: SnapshotStore,
    fixtures_dir: Path,
    ids: dict[str, int],
    now: str,
) -> None:
    """Insert the changelog observations, taking title, date and locator from parse_changelog."""
    html = (fixtures_dir / "heyclicky_changelog.html").read_text(encoding="utf-8")
    entries = {entry.version: entry for entry in parse_changelog(html)}
    snapshot_id = ids["snapshot_changelog"]
    text = _stored_text(conn, store, snapshot_id)
    for spec in _CHANGELOG_OBSERVATIONS:
        entry = entries[spec.version]
        if not contains_quote(text, entry.title):
            raise ValueError(f"changelog title not verbatim in snapshot: {entry.title!r}")
        ids[spec.key] = _insert_observation(
            conn,
            key=spec.key,
            subject="company",
            subject_id=ids["company"],
            snapshot_id=snapshot_id,
            statement=spec.statement,
            excerpt=entry.title,
            locator=entry.locator,
            stated_date=entry.date,
            date_basis="stated",
            provenance="source_verified",
            created_by="pipeline",
            now=now,
        )


def _seed_new(
    conn: sqlite3.Connection,
    store: SnapshotStore,
    fixtures_dir: Path,
    now: str,
) -> dict[str, int]:
    """Insert the whole brief once and return the ids it created, keyed by name."""
    ids: dict[str, int] = {}

    company_cursor = conn.execute(
        "INSERT INTO company(name, website, yc_batch) VALUES (?, ?, ?)",
        (COMPANY_NAME, COMPANY_WEBSITE, YC_BATCH),
    )
    company_id = company_cursor.lastrowid
    assert company_id is not None
    ids["company"] = company_id

    founder_cursor = conn.execute(
        "INSERT INTO founder(company_id, name, homepage) VALUES (?, ?, ?)",
        (company_id, FOUNDER_NAME, FOUNDER_HOMEPAGE),
    )
    founder_id = founder_cursor.lastrowid
    assert founder_id is not None
    ids["founder"] = founder_id

    for key, url in _WATCHED_SOURCES:
        cursor = conn.execute(
            "INSERT INTO watched_source(url, company_id, cadence_days) VALUES (?, ?, ?)",
            (url, company_id, CADENCE_DAYS),
        )
        watched_id = cursor.lastrowid
        assert watched_id is not None
        ids[key] = watched_id

    for key, filename, url in _SNAPSHOTS:
        ids[key] = ingest(conn, store, _load_result(fixtures_dir, filename, url))

    _insert_page_observations(conn, store, ids, now)
    _insert_changelog_observations(conn, store, fixtures_dir, ids, now)

    for key, label, value in _PROFILE_FACTS:
        cursor = conn.execute(
            "INSERT INTO profile_fact(label, value, selected) VALUES (?, ?, 1)",
            (label, value),
        )
        fact_id = cursor.lastrowid
        assert fact_id is not None
        ids[key] = fact_id

    ids["obs_interest"] = _insert_observation(
        conn,
        key="obs_interest",
        subject="founder",
        subject_id=founder_id,
        snapshot_id=None,
        statement=INTEREST_STATEMENT,
        excerpt=None,
        locator=None,
        stated_date=None,
        date_basis="unknown",
        provenance="user_provided",
        created_by="user",
        now=now,
    )

    proposal_cursor = conn.execute(
        "INSERT INTO connection_proposal(statement, interpretation, unknowns, proposed_by, status, "
        "created_at) VALUES (?, ?, ?, 'model', 'proposed', ?)",
        (PROPOSAL_STATEMENT, PROPOSAL_INTERPRETATION, PROPOSAL_UNKNOWNS, now),
    )
    proposal_id = proposal_cursor.lastrowid
    assert proposal_id is not None
    ids["proposal"] = proposal_id

    for key, observation_key in _EVIDENCE_LINKS:
        observation_id = ids[observation_key]
        conn.execute(
            "INSERT INTO connection_evidence(proposal_id, observation_id, stance) "
            "VALUES (?, ?, 'supports')",
            (proposal_id, observation_id),
        )
        ids[key] = observation_id

    return ids


def _existing_ids(conn: sqlite3.Connection, company_id: int) -> dict[str, int]:
    """Look up the ids of an already-seeded brief without inserting anything."""
    ids: dict[str, int] = {"company": company_id}
    ids["founder"] = conn.execute(
        "SELECT id FROM founder WHERE company_id = ? AND name = ?", (company_id, FOUNDER_NAME)
    ).fetchone()["id"]
    for key, url in _WATCHED_SOURCES:
        ids[key] = conn.execute(
            "SELECT id FROM watched_source WHERE url = ?", (url,)
        ).fetchone()["id"]
    for key, _filename, url in _SNAPSHOTS:
        ids[key] = conn.execute(
            "SELECT id FROM source_snapshot WHERE url = ? ORDER BY id LIMIT 1", (url,)
        ).fetchone()["id"]
    for key in _ALL_OBSERVATION_KEYS:
        ids[key] = conn.execute(
            "SELECT id FROM observation WHERE origin_key = ?", (key,)
        ).fetchone()["id"]
    for key, label, _value in _PROFILE_FACTS:
        ids[key] = conn.execute(
            "SELECT id FROM profile_fact WHERE label = ? ORDER BY id LIMIT 1", (label,)
        ).fetchone()["id"]
    ids["proposal"] = conn.execute(
        "SELECT id FROM connection_proposal WHERE statement = ? ORDER BY id LIMIT 1",
        (PROPOSAL_STATEMENT,),
    ).fetchone()["id"]
    for key, observation_key in _EVIDENCE_LINKS:
        ids[key] = ids[observation_key]
    return ids


def seed_farza(
    conn: sqlite3.Connection,
    store: SnapshotStore,
    fixtures_dir: Path,
    *,
    now: str,
) -> dict[str, int]:
    """Seed the Farza / HeyClicky brief v0, or return existing ids if it is already there.

    The whole seed runs as one transaction: it commits once at the end, and rolls back on any
    error. If the company HeyClicky already exists, nothing is inserted and the existing ids
    are returned instead.
    """
    existing = conn.execute(
        "SELECT id FROM company WHERE name = ?", (COMPANY_NAME,)
    ).fetchone()
    if existing is not None:
        return _existing_ids(conn, existing["id"])
    try:
        ids = _seed_new(conn, store, fixtures_dir, now)
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    return ids
