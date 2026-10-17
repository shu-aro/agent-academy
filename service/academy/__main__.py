"""Start the Academy on this computer: python -m academy [--data-dir DIR] [--port N]."""
from __future__ import annotations

import argparse
from pathlib import Path

from academy.api import serve

DEFAULT_DATA = Path.home() / "Library" / "Application Support" / "Academy"


def main() -> None:
    """Parse the two options and run the server until it's stopped."""
    parser = argparse.ArgumentParser(prog="academy", description="Run the Academy on this computer.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA, help="where the ledger and session token live")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    serve(port=args.port, data_dir=args.data_dir)


if __name__ == "__main__":
    main()
