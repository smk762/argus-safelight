"""DEVMODE purge routes on scripts/mock_darkroom.mjs must reject non-loopback Host headers (DNS rebinding)."""

from __future__ import annotations

import json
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
    env = {**os.environ, "MOCK_PORT": "0", "MOCK_HOST": "127.0.0.1", "MOCK_DEVMODE": "1"}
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


def raw_http(port: int, method: str, path: str, host: str, origin: str | None = None, body: dict | None = None) -> tuple[int, dict]:
    encoded = json.dumps(body).encode() if body is not None else b""
    headers = [
        f"{method} {path} HTTP/1.1",
        f"Host: {host}",
        "Connection: close",
    ]
    if origin is not None:
        headers.append(f"Origin: {origin}")
    if body is not None:
        headers.append("Content-Type: application/json")
        headers.append(f"Content-Length: {len(encoded)}")
    payload = ("\r\n".join(headers) + "\r\n\r\n").encode() + encoded
    with socket.create_connection(("127.0.0.1", port), timeout=5) as sock:
        sock.settimeout(5)
        sock.sendall(payload)
        chunks: list[bytes] = []
        while True:
            chunk = sock.recv(4096)
            if not chunk:
                break
            chunks.append(chunk)
    raw = b"".join(chunks)
    head, _, resp_body = raw.partition(b"\r\n\r\n")
    status_line = head.split(b"\r\n", 1)[0].decode()
    status = int(status_line.split()[1])
    return status, json.loads(resp_body.decode()) if resp_body else {}


class MockPurgeHostGuard(unittest.TestCase):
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

    def test_purge_rejects_dns_rebinding_host(self) -> None:
        status, before = raw_http(self.port, "GET", "/records", f"localhost:{self.port}")
        self.assertEqual(status, 200)
        self.assertGreater(before["total"], 0)

        status, _ = raw_http(
            self.port,
            "POST",
            "/purge",
            host=f"evil.example:{self.port}",
            origin=f"http://evil.example:{self.port}",
            body={"confirm": "purge"},
        )
        self.assertEqual(status, 403)

        status, after = raw_http(self.port, "GET", "/records", f"localhost:{self.port}")
        self.assertEqual(status, 200)
        self.assertEqual(after["total"], before["total"])

    def test_purge_by_id_rejects_dns_rebinding_host(self) -> None:
        status, before = raw_http(self.port, "GET", "/records", f"localhost:{self.port}")
        self.assertEqual(status, 200)
        record_id = before["records"][0]["id"]

        status, _ = raw_http(
            self.port,
            "POST",
            f"/purge/{record_id}",
            host=f"evil.example:{self.port}",
            origin=f"http://evil.example:{self.port}",
            body={"confirm": "purge"},
        )
        self.assertEqual(status, 403)

    def test_purge_allows_loopback_host(self) -> None:
        status, body = raw_http(
            self.port,
            "POST",
            "/purge",
            host=f"localhost:{self.port}",
            origin="http://localhost:3097",
            body={"confirm": "purge"},
        )
        self.assertEqual(status, 200)
        self.assertGreater(body["records"], 0)


if __name__ == "__main__":
    unittest.main()
