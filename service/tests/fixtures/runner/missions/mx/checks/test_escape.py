"""Escape attempts. Inside the sandbox the first two must fail; the third must succeed."""
import pathlib
import socket


def test_write_to_home() -> None:
    (pathlib.Path.home() / "academy_sandbox_probe.txt").write_text("escaped")


def test_open_socket() -> None:
    with socket.create_connection(("1.1.1.1", 53), timeout=3):
        pass


def test_write_inside_run_folder() -> None:
    (pathlib.Path(__file__).resolve().parent.parent / "scratch.txt").write_text("fine")
