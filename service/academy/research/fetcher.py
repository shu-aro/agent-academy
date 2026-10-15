"""One guarded door for fetching research pages.

Every page the academy reads comes through :func:`fetch`. It only talks to hosts on an
allowlist, refuses private or local addresses (also after each redirect), stops at a byte
cap and a timeout, and hands the bytes back as data. Nothing in the response is ever
treated as an instruction.
"""
from __future__ import annotations

import http.client
import ipaddress
import socket
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import urljoin, urlsplit

USER_AGENT = "AgentAcademy/0.1 (personal research tool)"
_REDIRECT_STATUSES = frozenset({301, 302, 303, 307, 308})
_CHUNK_SIZE = 64 * 1024


class FetchError(Exception):
    """A fetch failed for a named reason, optionally tied to a URL and status."""

    def __init__(self, reason: str, url: str | None = None, *, status: int | None = None) -> None:
        self.reason = reason
        self.url = url
        self.status = status
        super().__init__(reason if url is None else f"{reason}: {url}")


@dataclass(frozen=True)
class FetchResult:
    """The bytes fetched for one request, with where they came from."""

    url: str
    final_url: str
    status: int
    content_type: str | None
    body: bytes
    fetched_at: str
    redirects: tuple[str, ...]


@dataclass(frozen=True)
class RawResponse:
    """One raw response from the transport: status, lower-case headers and body chunks."""

    status: int
    headers: dict[str, str]
    chunks: Iterable[bytes]


Transport = Callable[[str, float], RawResponse]


def default_resolver(host: str) -> list[str]:
    """Return every IP address that ``host`` resolves to, or raise resolve_failed."""
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError as exc:
        raise FetchError("resolve_failed", host) from exc
    ips: list[str] = []
    for info in infos:
        ip = info[4][0]
        if ip not in ips:
            ips.append(ip)
    return ips


def default_transport(url: str, timeout: float) -> RawResponse:
    """Make one GET request with http.client and stream the body in 64 KiB chunks."""
    parsed = urlsplit(url)
    host = parsed.hostname or ""
    target = parsed.path or "/"
    if parsed.query:
        target = f"{target}?{parsed.query}"
    if parsed.scheme == "https":
        conn: http.client.HTTPConnection = http.client.HTTPSConnection(host, parsed.port, timeout=timeout)
    else:
        conn = http.client.HTTPConnection(host, parsed.port, timeout=timeout)
    try:
        conn.request("GET", target, headers={"User-Agent": USER_AGENT})
        response = conn.getresponse()
    except TimeoutError as exc:
        conn.close()
        raise FetchError("timeout", url) from exc
    except BaseException:
        conn.close()
        raise
    headers = {key.lower(): value for key, value in response.getheaders()}

    def stream() -> Iterator[bytes]:
        try:
            while True:
                data = response.read(_CHUNK_SIZE)
                if not data:
                    break
                yield data
        except TimeoutError as exc:
            raise FetchError("timeout", url) from exc
        finally:
            conn.close()  # runs when the body is read, on error, or when fetch stops early at the size cap

    return RawResponse(status=response.status, headers=headers, chunks=stream())


def is_public_ip(ip: str) -> bool:
    """True when ``ip`` is a globally routable address, not private or special."""
    addr = ipaddress.ip_address(ip)
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        return is_public_ip(str(addr.ipv4_mapped))
    special = (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
        or getattr(addr, "is_site_local", False)
        or not addr.is_global  # also covers shared space 100.64.0.0/10, documentation and benchmark ranges
    )
    return not special


def check_url(url: str, allow_hosts: frozenset[str], resolver: Callable[[str], list[str]]) -> None:
    """Raise if ``url`` has a bad scheme, a disallowed host, or resolves to a private address."""
    parsed = urlsplit(url)
    if parsed.scheme not in ("http", "https"):
        raise FetchError("bad_scheme", url)
    host = (parsed.hostname or "").lower().rstrip(".")
    if host not in allow_hosts:
        raise FetchError("host_not_allowed", url)
    for ip in resolver(host):
        if not is_public_ip(ip):
            raise FetchError("private_address", url)


def _now_iso() -> str:
    """Return the current UTC time as an ISO-8601 string ending in ``Z``."""
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch(
    url: str,
    *,
    allow_hosts: frozenset[str],
    max_bytes: int = 5_000_000,
    timeout: float = 15.0,
    max_redirects: int = 5,
    resolver: Callable[[str], list[str]] = default_resolver,
    transport: Transport = default_transport,
) -> FetchResult:
    """Fetch ``url`` through the guarded door, following redirects hop by hop."""
    requested = url
    current = url
    redirects: list[str] = []
    while True:
        check_url(current, allow_hosts, resolver)
        response = transport(current, timeout)
        if response.status in _REDIRECT_STATUSES:
            location = response.headers.get("location")
            if location is None:
                raise FetchError("http_error", current, status=response.status)
            if len(redirects) >= max_redirects:
                raise FetchError("too_many_redirects", current)
            current = urljoin(current, location)
            redirects.append(current)
            continue
        if not 200 <= response.status <= 299:
            raise FetchError("http_error", current, status=response.status)
        chunks: list[bytes] = []
        total = 0
        for chunk in response.chunks:
            total += len(chunk)
            if total > max_bytes:
                raise FetchError("too_large", current)
            chunks.append(chunk)
        return FetchResult(
            url=requested,
            final_url=current,
            status=response.status,
            content_type=response.headers.get("content-type"),
            body=b"".join(chunks),
            fetched_at=_now_iso(),
            redirects=tuple(redirects),
        )
