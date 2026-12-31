"""Malformed request targets and Host headers must not crash scripts/mock_darkroom.mjs."""

from __future__ import annotations

import os
import re
import shutil
import socket
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MOCK = ROOT / "scripts" / "mock_darkroom.mjs"


def start_mock() -> tuple[subprocess.Popen[str], int]:
    node = shutil.which("node")
    if node is None:
        raise unittest.SkipTest("node is not installed on PATH")
    env = {**os.environ, "MOCK_PORT": "0", "MOCK_HOST": "127.0.0.1"}
    proc = subprocess.Popen(
        [node, str(MOCK)],
        cwd=ROOT,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    assert proc.stdout is not None
    line = proc.stdout.readline()
    match = re.search(r"http://127\.0\.0\.1:(\d+)", line)
    if not match:
        stderr = proc.stderr.read() if proc.stderr else ""
        proc.kill()
        raise AssertionError(f"mock_darkroom did not print bound port: {line!r} {stderr!r}")
    return proc, int(match.group(1))


def raw_request(port: int, payload: bytes) -> bytes:
    with socket.create_connection(("127.0.0.1", port), timeout=5) as sock:
        sock.settimeout(5)
        sock.sendall(payload)
        chunks: list[bytes] = []
        while True:
            chunk = sock.recv(4096)
            if not chunk:
                break
            chunks.append(chunk)
        return b"".join(chunks)


class MockDarkroomUrlParsing(unittest.TestCase):
    proc: subprocess.Popen[str]
    port: int

    def setUp(self) -> None:
        self.proc, self.port = start_mock()

    def tearDown(self) -> None:
        self.proc.terminate()
        try:
            self.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait(timeout=5)

    def _assert_healthy(self) -> None:
        self.assertIsNone(self.proc.poll(), "mock_darkroom exited unexpectedly")
        resp = raw_request(
            self.port,
            f"GET /health HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nConnection: close\r\n\r\n".encode(),
        )
        self.assertTrue(resp.startswith(b"HTTP/1.1 200 "), f"expected 200 from /health, got {resp[:120]!r}")

    def test_double_slash_target_does_not_crash_server(self) -> None:
        resp = raw_request(
            self.port,
            f"GET // HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nConnection: close\r\n\r\n".encode(),
        )
        self.assertRegex(resp, rb"^HTTP/1\.1 (400|404) ")
        self._assert_healthy()

    def test_malformed_host_header_does_not_crash_server(self) -> None:
        resp = raw_request(
            self.port,
            b"GET /health HTTP/1.1\r\nHost: a b\r\nConnection: close\r\n\r\n",
        )
        self.assertRegex(resp, rb"^HTTP/1\.1 (200|400) ")
        self._assert_healthy()

    def test_non_origin_form_target_returns_400_without_crashing(self) -> None:
        resp = raw_request(
            self.port,
            f"GET http://example.com/health HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nConnection: close\r\n\r\n".encode(),
        )
        self.assertTrue(resp.startswith(b"HTTP/1.1 400 "), f"expected 400, got {resp[:120]!r}")
        self._assert_healthy()


if __name__ == "__main__":
    unittest.main()
