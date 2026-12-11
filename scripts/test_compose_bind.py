"""Compose publishes every port on SAFELIGHT_BIND, loopback by default, never on every interface."""

from __future__ import annotations

import re
import unittest
from pathlib import Path

COMPOSE = Path(__file__).resolve().parent.parent / "docker-compose.yaml"
BOUND = '"${SAFELIGHT_BIND:-127.0.0.1}:'


def port_entries(text: str) -> list[str]:
    """The list items under each `ports:` key.

    Only block lists (`- item` lines) are read. Any other `ports:` value, such as an inline
    `ports: ["8080:80"]`, raises rather than being skipped, so no published port goes unchecked.
    """
    entries: list[str] = []
    parsed: set[int] = set()
    for block in re.finditer(r"^(\s*)ports:\s*\n((?:\1\s+-.*\n|\s*#.*\n)+)", text, re.MULTILINE):
        parsed.add(block.end(1))
        entries += [m.group(1).strip() for m in re.finditer(r"^\s+-\s*(.+?)\s*(?:#.*)?$", block.group(2), re.MULTILINE)]
    for key in re.finditer(r"^[ \t]*[\"']?(ports)[\"']?[ \t]*:.*$", text, re.MULTILINE):
        if key.start(1) not in parsed:
            raise ValueError(f"unparsed ports key, write it as a block list: {key.group(0).strip()}")
    return entries


class ComposeBind(unittest.TestCase):
    def test_every_port_binds_safelight_bind_defaulting_to_loopback(self) -> None:
        entries = port_entries(COMPOSE.read_text())
        self.assertEqual(len(entries), 2, entries)
        for entry in entries:
            self.assertTrue(entry.startswith(BOUND), entry)

    def test_the_parser_sees_an_unbound_port(self) -> None:
        text = 'services:\n  a:\n    ports:\n      # note\n      - "3097:3097"\n      - "${SAFELIGHT_BIND:-127.0.0.1}:1:1"\n'
        self.assertEqual(port_entries(text), ['"3097:3097"', '"${SAFELIGHT_BIND:-127.0.0.1}:1:1"'])

    def test_an_inline_ports_list_is_refused_not_skipped(self) -> None:
        for line in ('ports: ["0.0.0.0:8080:80"]', "ports: [8080:80]", "ports: []", '"ports": ["8080:80"]', "ports:"):
            text = f"services:\n  a:\n    image: x\n    {line}\n  b:\n    ports:\n      - \"${{SAFELIGHT_BIND:-127.0.0.1}}:1:1\"\n"
            with self.subTest(line=line), self.assertRaises(ValueError):
                port_entries(text)


if __name__ == "__main__":
    unittest.main()
