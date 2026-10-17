// Every /api route on the academy server needs the session token. The Academy app opens the page with
// #/?token=..., which is kept in this browser and stripped from the address bar. In development the Vite proxy
// adds the token instead, so a missing one isn't an error here.
const KEY = "academy-token";
const IN_HASH = /[?&]token=([A-Za-z0-9_-]+)/;

export function adoptTokenFromUrl(): void {
  const match = window.location.hash.match(IN_HASH);
  if (!match?.[1]) return;
  try {
    localStorage.setItem(KEY, match[1]);
  } catch {
    // Storage can be blocked; the page still works through the dev proxy.
  }
  // Drop only the token from the route's query, keeping anything else (#/chart?token=…&select=x → #/chart?select=x).
  const hash = window.location.hash.slice(1);
  const q = hash.indexOf("?");
  const params = new URLSearchParams(q >= 0 ? hash.slice(q + 1) : "");
  params.delete("token");
  const rest = params.toString();
  const route = (q >= 0 ? hash.slice(0, q) : hash) || "/";
  history.replaceState(null, "", `${window.location.pathname}${window.location.search}#${route}${rest ? `?${rest}` : ""}`);
}

function token(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function headers(init?: HeadersInit, json = false): Headers {
  const h = new Headers(init);
  const t = token();
  if (t) h.set("X-Academy-Token", t);
  if (json) h.set("Content-Type", "application/json");
  return h;
}

/** Call the academy server and return its JSON, or throw an ApiError carrying the server's own message. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, headers: headers(init.headers, typeof init.body === "string") });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = body && typeof body === "object" && "error" in body ? String(body.error) : res.statusText;
    throw new ApiError(res.status, message);
  }
  return body as T;
}

export interface StreamEvent {
  event: string;
  data: Record<string, unknown>;
}

/** POST and read a text/event-stream reply, calling onEvent for each event as it arrives. */
export async function stream(path: string, body: unknown, onEvent: (e: StreamEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(path, { method: "POST", body: JSON.stringify(body), headers: headers(undefined, true), signal });
  if (!res.ok || !res.body) {
    const err: unknown = await res.json().catch(() => null);
    throw new ApiError(res.status, err && typeof err === "object" && "error" in err ? String(err.error) : res.statusText);
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let cut: number;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      let event = "message", data = "";
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (data) onEvent({ event, data: JSON.parse(data) as Record<string, unknown> });
    }
  }
}
