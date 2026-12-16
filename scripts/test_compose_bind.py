"""Compose publishes every port on SAFELIGHT_BIND, loopback by default, never on every interface."""

from __future__ import annotations

import re
import unittest
from pathlib import Path

COMPOSE = Path(__file__).resolve().parent.parent / "docker-compose.yaml"
BOUND = '"${SAFELIGHT_BIND:-127.0.0.1}:'
# A nested key under a `-` item. Short syntax (`"host:published:target"`) has none of these.
_LONG_PORT = re.compile(r"^(?:target|published|host_ip|protocol|mode|name|app_protocol)[ \t]*:", re.IGNORECASE)


def port_entries(text: str) -> list[str]:
    """The list items under each `ports:` key.

    Only block lists (`- item` lines) are read. Any other `ports:` value, such as an inline
    `ports: ["8080:80"]`, raises rather than being skipped, so no published port goes unchecked.
    A block runs on across comments and blank lines, and its last item needs no final newline.
    A long-syntax mapping (``target`` / ``published`` / ``host_ip``) raises: reading only its first
    line would hide the host the bind check is there to see.
    """
    if not text.endswith("\n"):
        text += "\n"
    entries: list[str] = []
    parsed: set[int] = set()
    # Indents are `[ \t]*`, not `\s*`: `\s` also matches a newline, which would end a block early.
    # A line indented under an item that is not itself a `-` item is long syntax (`published:`, `host_ip:`).
    for block in re.finditer(
        r"^([ \t]*)ports:[ \t]*\n((?:\1[ \t]+-.*\n|[ \t]*#.*\n|[ \t]*\n|\1[ \t]+(?!-)[ \t]*\S.*\n)+)",
        text,
        re.MULTILINE,
    ):
        body = block.group(2)
        if re.search(r"^[ \t]+(?![-#])\S", body, re.MULTILINE):
            raise ValueError("long-syntax port mapping is not checked; write each port as a short host:container string")
        items = [m.group(1).strip() for m in re.finditer(r"^[ \t]+-[ \t]*(.+?)[ \t]*(?:#.*)?$", body, re.MULTILINE)]
        if any(_LONG_PORT.match(entry) for entry in items):
            raise ValueError("long-syntax port mapping is not checked; write each port as a short host:container string")
        # Only comments or blank lines under the key: its list, if any, is one this pattern can't read (at the key's
        # own indent, say), so the key stays unparsed and raises below rather than passing with nothing checked.
        if items:
            parsed.add(block.end(1))
            entries += items
    for key in re.finditer(r"^[ \t]*[\"']?(ports)[\"']?[ \t]*:.*$", text, re.MULTILINE):
        if key.start(1) not in parsed:
            raise ValueError(f"unparsed ports key, write it as a block list: {key.group(0).strip()}")
    return entries


class ComposeBind(unittest.TestCase):
    def test_the_ui_publishes_on_safelight_bind_and_the_mock_stays_on_loopback(self) -> None:
        text = COMPOSE.read_text()
        entries = port_entries(text)
        self.assertEqual(len(entries), 2, entries)
        web = [entry for entry in entries if "MOCK_PORT" not in entry and not entry.endswith(':8106"')]
        mock = [entry for entry in entries if entry not in web]
        self.assertEqual(web, ['"${SAFELIGHT_BIND:-127.0.0.1}:${PORT:-3097}:${PORT:-3097}"'])
        self.assertEqual(mock, ['"127.0.0.1:${MOCK_PORT:-8106}:8106"'])
        for entry in entries:
            self.assertNotIn("0.0.0.0", entry)
        # Purge routes have no auth, so a LAN SAFELIGHT_BIND must not publish the mock.
        self.assertNotIn("SAFELIGHT_BIND", mock[0])
        self.assertTrue(web[0].startswith(BOUND), web[0])

    def test_the_web_build_default_darkroom_url_follows_mock_port(self) -> None:
        text = COMPOSE.read_text()
        self.assertIn("${NEXT_PUBLIC_DARKROOM_URL:-http://localhost:${MOCK_PORT:-8106}}", text)
        self.assertNotIn("http://localhost:8106}", text)

    def test_the_parser_sees_an_unbound_port(self) -> None:
        text = 'services:\n  a:\n    ports:\n      # note\n      - "3097:3097"\n      - "${SAFELIGHT_BIND:-127.0.0.1}:1:1"\n'
        self.assertEqual(port_entries(text), ['"3097:3097"', '"${SAFELIGHT_BIND:-127.0.0.1}:1:1"'])

    def test_a_blank_line_or_a_missing_final_newline_drops_no_item(self) -> None:
        for text in (
            'services:\n  a:\n    ports:\n      - "1:1"\n\n      - "9000:9000"\n',
            'services:\n  a:\n    ports:\n      - "1:1"\n    \n      # note\n\n      - "9000:9000"\n  b:\n    image: x\n',
            'services:\n  a:\n    ports:\n      - "1:1"\n      - "9000:9000"',
        ):
            with self.subTest(text=text):
                self.assertEqual(port_entries(text), ['"1:1"', '"9000:9000"'])

    def test_a_long_syntax_port_mapping_is_refused_not_partially_read(self) -> None:
        for text in (
            'services:\n  a:\n    ports:\n      - target: 80\n        published: "8080"\n        host_ip: 0.0.0.0\n',
            "services:\n  a:\n    ports:\n      - target: 80\n",
        ):
            with self.subTest(text=text), self.assertRaises(ValueError):
                port_entries(text)

    def test_a_list_at_the_keys_own_indent_is_refused_not_skipped(self) -> None:
        for text in (
            'services:\n  a:\n    ports:\n\n    - "0.0.0.0:8080:80"\n',
            'services:\n  a:\n    ports:\n    # note\n    - "0.0.0.0:8080:80"\n',
        ):
            with self.subTest(text=text), self.assertRaises(ValueError):
                port_entries(text)

    def test_an_inline_ports_list_is_refused_not_skipped(self) -> None:
        for line in ('ports: ["0.0.0.0:8080:80"]', "ports: [8080:80]", "ports: []", '"ports": ["8080:80"]', "ports:"):
            text = f"services:\n  a:\n    image: x\n    {line}\n  b:\n    ports:\n      - \"${{SAFELIGHT_BIND:-127.0.0.1}}:1:1\"\n"
            with self.subTest(line=line), self.assertRaises(ValueError):
                port_entries(text)


if __name__ == "__main__":
    unittest.main()
