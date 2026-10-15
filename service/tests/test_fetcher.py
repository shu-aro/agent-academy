"""Tests for the bounded fetcher: no sockets, fake resolver and transport only."""
from __future__ import annotations

from collections.abc import Callable, Iterator

import pytest

from academy.research.fetcher import (
    FetchError,
    RawResponse,
    check_url,
    fetch,
    is_public_ip,
)

PUBLIC = ["93.184.216.34"]
ALLOWED = frozenset({"farza.com", "good.example"})


class ScriptedTransport:
    """A fake transport that returns a scripted response per URL and records calls."""

    def __init__(self, responses: dict[str, RawResponse]) -> None:
        self.responses = responses
        self.calls: list[str] = []

    def __call__(self, url: str, timeout: float) -> RawResponse:
        self.calls.append(url)
        return self.responses[url]


def resolver_for(host_ips: dict[str, list[str]]) -> Callable[[str], list[str]]:
    """Build a fake resolver that returns scripted IPs, defaulting to a public address."""

    def resolve(host: str) -> list[str]:
        return host_ips.get(host, PUBLIC)

    return resolve


def make_response(
    status: int,
    chunks: Iterator[bytes] | list[bytes] | None = None,
    headers: dict[str, str] | None = None,
) -> RawResponse:
    """Build a RawResponse from simple parts."""
    return RawResponse(status=status, headers=headers or {}, chunks=chunks or [b""])


def countdown(total: int) -> tuple[Callable[[], int], Iterator[bytes]]:
    """Return a counter and a generator of ``total`` five-byte chunks that bumps it."""
    state = {"count": 0}

    def counter() -> int:
        return state["count"]

    def generator() -> Iterator[bytes]:
        for _ in range(total):
            state["count"] += 1
            yield b"12345"

    return counter, generator()


def test_is_public_ip() -> None:
    """Private, loopback, link-local and mapped addresses are not public; others are."""
    for ip in (
        "10.0.0.5",
        "172.16.0.1",
        "192.168.1.1",
        "127.0.0.1",
        "169.254.169.254",
        "0.0.0.0",
        "::1",
        "fd00::1",
        "fe80::1",
        "::ffff:127.0.0.1",
    ):
        assert is_public_ip(ip) is False, ip
    assert is_public_ip("93.184.216.34") is True
    assert is_public_ip("2606:4700:4700::1111") is True


def test_check_url_rejects() -> None:
    """Bad schemes, disallowed hosts and private resolutions are each rejected."""
    with pytest.raises(FetchError) as bad_scheme:
        check_url("ftp://farza.com/", ALLOWED, resolver_for({}))
    assert bad_scheme.value.reason == "bad_scheme"

    with pytest.raises(FetchError) as not_allowed:
        check_url("https://evil.example/", ALLOWED, resolver_for({}))
    assert not_allowed.value.reason == "host_not_allowed"

    with pytest.raises(FetchError) as private:
        check_url("https://farza.com/", ALLOWED, resolver_for({"farza.com": ["127.0.0.1"]}))
    assert private.value.reason == "private_address"


def test_fetch_ok() -> None:
    """A 200 with three chunks joins the body and reports no redirects."""
    url = "https://farza.com/page"
    transport = ScriptedTransport({url: make_response(200, [b"a", b"b", b"c"])})
    result = fetch(url, allow_hosts=ALLOWED, transport=transport, resolver=resolver_for({}))
    assert result.body == b"abc"
    assert result.final_url == url
    assert result.redirects == ()
    assert result.fetched_at.endswith("Z")


def test_redirect_followed() -> None:
    """A 301 to a relative path is resolved and recorded."""
    start = "https://farza.com/"
    end = "https://farza.com/home"
    transport = ScriptedTransport(
        {
            start: make_response(301, headers={"location": "/home"}),
            end: make_response(200, [b"ok"]),
        }
    )
    result = fetch(start, allow_hosts=ALLOWED, transport=transport, resolver=resolver_for({}))
    assert result.final_url == end
    assert result.redirects == (end,)
    assert result.body == b"ok"


def test_redirect_to_disallowed_host() -> None:
    """A redirect to a host off the allowlist is rejected before it is requested."""
    start = "https://farza.com/"
    transport = ScriptedTransport(
        {
            start: make_response(302, headers={"location": "https://evil.example/"}),
            "https://evil.example/": make_response(200, [b"nope"]),
        }
    )
    with pytest.raises(FetchError) as err:
        fetch(start, allow_hosts=ALLOWED, transport=transport, resolver=resolver_for({}))
    assert err.value.reason == "host_not_allowed"
    assert "https://evil.example/" not in transport.calls


def test_redirect_to_private_ip() -> None:
    """A redirect to an allowed host that resolves privately is rejected."""
    start = "https://farza.com/"
    private = "https://good.example/"
    transport = ScriptedTransport(
        {
            start: make_response(302, headers={"location": private}),
            private: make_response(200, [b"secret"]),
        }
    )
    resolver = resolver_for({"good.example": ["10.0.0.7"]})
    with pytest.raises(FetchError) as err:
        fetch(start, allow_hosts=ALLOWED, transport=transport, resolver=resolver)
    assert err.value.reason == "private_address"


def test_too_many_redirects() -> None:
    """An endless redirect loop stops once the hop budget is spent."""
    url = "https://farza.com/loop"
    transport = ScriptedTransport({url: make_response(302, headers={"location": "/loop"})})
    with pytest.raises(FetchError) as err:
        fetch(url, allow_hosts=ALLOWED, transport=transport, resolver=resolver_for({}), max_redirects=3)
    assert err.value.reason == "too_many_redirects"


def test_too_large() -> None:
    """Reading stops as soon as the byte cap is crossed, consuming no more chunks."""
    url = "https://farza.com/big"
    counter, chunks = countdown(4)
    transport = ScriptedTransport({url: make_response(200, chunks)})
    with pytest.raises(FetchError) as err:
        fetch(url, allow_hosts=ALLOWED, transport=transport, resolver=resolver_for({}), max_bytes=10)
    assert err.value.reason == "too_large"
    assert counter() <= 3


def test_http_error() -> None:
    """A non-redirect, non-success status becomes an http_error carrying the status."""
    url = "https://farza.com/missing"
    transport = ScriptedTransport({url: make_response(404, [b"gone"])})
    with pytest.raises(FetchError) as err:
        fetch(url, allow_hosts=ALLOWED, transport=transport, resolver=resolver_for({}))
    assert err.value.reason == "http_error"
    assert err.value.status == 404


def test_timeout_passthrough() -> None:
    """A transport timeout surfaces as a FetchError with reason timeout."""

    def transport(url: str, timeout: float) -> RawResponse:
        raise FetchError("timeout")

    with pytest.raises(FetchError) as err:
        fetch("https://farza.com/", allow_hosts=ALLOWED, transport=transport, resolver=resolver_for({}))
    assert err.value.reason == "timeout"


def test_is_public_ip_rejects_shared_and_special_ranges() -> None:
    """Carrier-grade NAT (100.64.0.0/10) and other non-global ranges are never treated as public."""
    for ip in ("100.64.0.1", "100.127.255.254", "192.0.2.1", "198.18.0.1", "2001:db8::1", "64:ff9b::7f00:1"):
        assert not is_public_ip(ip), ip
