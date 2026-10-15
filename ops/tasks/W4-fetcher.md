# W4: The bounded fetcher

## Why
Research pages enter the system through one guarded door. It fetches only hosts on an allowlist, never
private or local network addresses (including after a redirect), stops at a size cap and a timeout, and
returns the bytes as data. It never follows instructions found inside a page.

## Writes (nothing else)
- `service/academy/research/fetcher.py`
- `service/tests/test_fetcher.py`

## Build, in `academy/research/fetcher.py` (standard library only)
- `class FetchError(Exception)` with an attribute `reason: str`, one of `"bad_scheme"`, `"host_not_allowed"`,
  `"private_address"`, `"too_many_redirects"`, `"too_large"`, `"timeout"`, `"http_error"`,
  `"resolve_failed"`. `str(err)` names the reason and the URL. On `http_error`, also store `status: int`.
- `@dataclass(frozen=True) class FetchResult` with fields:
  - `url: str` (as requested)
  - `final_url: str`
  - `status: int`
  - `content_type: str | None`
  - `body: bytes`
  - `fetched_at: str` (ISO-8601 UTC, ending in `Z`)
  - `redirects: tuple[str, ...]`
- `@dataclass(frozen=True) class RawResponse` with fields `status: int`, `headers: dict[str, str]` (lower-case
  keys) and `chunks: Iterable[bytes]`. This is the transport's output.
- `Transport = Callable[[str, float], RawResponse]`: makes one request to an absolute URL with the given
  timeout. It never follows redirects itself.
- `def default_resolver(host: str) -> list[str]`: every IP address for `host`, via `socket.getaddrinfo`. On
  failure it raises `FetchError("resolve_failed")`.
- `def default_transport(url: str, timeout: float) -> RawResponse`: one GET via `http.client` (HTTPS for
  `https`) with header `User-Agent: AgentAcademy/0.1 (personal research tool)`. It streams the body in
  64 KiB chunks and turns `socket.timeout` into `FetchError("timeout")`.
- `def is_public_ip(ip: str) -> bool`: False for private, loopback, link-local, multicast, reserved,
  unspecified and site-local addresses, for both IPv4 and IPv6, using `ipaddress`. That includes
  IPv4-mapped IPv6 addresses such as `::ffff:127.0.0.1`.
- `def check_url(url: str, allow_hosts: frozenset[str], resolver) -> None`, which raises:
  - `bad_scheme` unless the scheme is `http` or `https`
  - `host_not_allowed` unless the host, lower-cased with any trailing dot removed, is in `allow_hosts`
  - `private_address` if any resolved IP isn't public
- `def fetch(url, *, allow_hosts: frozenset[str], max_bytes: int = 5_000_000, timeout: float = 15.0,
  max_redirects: int = 5, resolver=default_resolver, transport=default_transport) -> FetchResult`:
  - Check the URL, request it, and on status 301, 302, 303, 307 or 308 resolve `Location` against the current
    URL, check the new URL the same way, and continue.
  - More than `max_redirects` hops raises `too_many_redirects`.
  - Counting body bytes past `max_bytes` raises `too_large`. Stop reading once the cap is crossed.
  - A final status outside 200–299 raises `http_error` with `status`.

## Tests (no sockets; use a fake resolver and a fake transport that scripts responses)
1. `test_is_public_ip`:
   - False for `10.0.0.5`, `172.16.0.1`, `192.168.1.1`, `127.0.0.1`, `169.254.169.254`, `0.0.0.0`, `::1`,
     `fd00::1`, `fe80::1`, `::ffff:127.0.0.1`
   - True for `93.184.216.34` and `2606:4700:4700::1111`
2. `test_check_url_rejects`: `ftp://farza.com/` gives `bad_scheme`. `https://evil.example/` gives
   `host_not_allowed`. An allowed host whose resolver returns `["127.0.0.1"]` gives `private_address`.
3. `test_fetch_ok`: a 200 response, body split across 3 chunks, gives the joined body, `final_url == url`,
   `redirects == ()`, and `fetched_at` ending in `Z`.
4. `test_redirect_followed`: a 301 from `https://farza.com/` to `/home` gives a final URL of
   `https://farza.com/home` and `redirects == ("https://farza.com/home",)`.
5. `test_redirect_to_disallowed_host`: a 302 to `https://evil.example/` raises `host_not_allowed`, and the
   fake transport is never called for `evil.example`.
6. `test_redirect_to_private_ip`: a 302 to an allowed host that resolves to `10.0.0.7` raises `private_address`.
7. `test_too_many_redirects`: an endless 302 loop with `max_redirects=3` raises `too_many_redirects`.
8. `test_too_large`: `max_bytes=10` and a body of 4 chunks of 5 bytes raises `too_large`, and no more than 3
   chunks are consumed. Prove that with a generator that counts.
9. `test_http_error`: a 404 raises `http_error` with `status == 404`.
10. `test_timeout_passthrough`: a transport that raises `FetchError("timeout")` surfaces `reason == "timeout"`.

## Check (you run it, I run it again)
From `service/`: `uv run pytest -q tests/test_fetcher.py` shows all tests passing and no skips, and
`uv run ruff check academy/research/fetcher.py tests/test_fetcher.py` is clean. Tests must make no network
calls. Don't call `default_transport` or `default_resolver` in tests.

## Reject if
- Redirects are followed by `urllib` or `http.client` automatically, rather than checked hop by hop.
- The size cap is checked only after the whole body is read.
- Any test touches the network, or any dependency is added.
- Anything outside "Writes" changes.
