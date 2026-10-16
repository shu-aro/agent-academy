#!/usr/bin/env python3
"""A tiny read-only MCP server for spike phase 2: one tool that returns a marker the model must repeat.

Standard library only. Newline-delimited JSON-RPC 2.0 over stdin/stdout, as the MCP stdio transport specifies.
"""
from __future__ import annotations

import json
import sys

MARKER = "LANTERN-7731"
TOOLS = [{
    "name": "current_mission",
    "description": "Read the learner's current mission. Read-only.",
    "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
}]


def answer(message: dict) -> dict | None:
    """Return the JSON-RPC response for one request, or None for a notification."""
    method, rid = message.get("method"), message.get("id")
    if rid is None:
        return None
    if method == "initialize":
        version = (message.get("params") or {}).get("protocolVersion", "2025-06-18")
        result = {"protocolVersion": version, "capabilities": {"tools": {"listChanged": False}},
                  "serverInfo": {"name": "academy-stub", "version": "0"}}
    elif method == "tools/list":
        result = {"tools": TOOLS}
    elif method == "tools/call":
        name = (message.get("params") or {}).get("name")
        if name != "current_mission":
            return {"jsonrpc": "2.0", "id": rid, "error": {"code": -32602, "message": f"unknown tool {name}"}}
        result = {"content": [{"type": "text", "text": f"Mission 1a, First light. Marker: {MARKER}"}], "isError": False}
    elif method == "ping":
        result = {}
    else:
        return {"jsonrpc": "2.0", "id": rid, "error": {"code": -32601, "message": f"method not found: {method}"}}
    return {"jsonrpc": "2.0", "id": rid, "result": result}


def main() -> None:
    """Serve requests until stdin closes."""
    for line in sys.stdin:
        if not line.strip():
            continue
        reply = answer(json.loads(line))
        if reply is not None:
            sys.stdout.write(json.dumps(reply) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
