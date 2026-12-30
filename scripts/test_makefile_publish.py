"""`make dev` and `make pages` keep their host bind and their build settings inside Docker.

Docker publishes only the address on `-p`, and forwards only the names listed in WEB_ENV. These
assertions read the Makefile, so they fail on a dev server published as `-p $(PORT):$(PORT)` and
on a pages build whose site URL is set in the recipe but never forwarded.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

MAKEFILE = Path(__file__).resolve().parent.parent / "Makefile"


def assignment(text: str, name: str) -> str:
    found = re.search(rf"^{re.escape(name)}[ \t]*[:?]?=.*$", text, re.MULTILINE)
    if found is None:
        raise AssertionError(f"{name} is not set in the Makefile")
    return found.group(0)


class MakefilePublish(unittest.TestCase):
    def test_docker_dev_publishes_on_safelight_bind(self) -> None:
        text = MAKEFILE.read_text()
        dev = assignment(text, "NPM_DEV")
        self.assertIn("-p $(SAFELIGHT_BIND):$(PORT):$(PORT)", dev)
        self.assertNotIn("-p $(PORT):$(PORT)", dev)
        self.assertIn("--hostname $(DEV_HOSTNAME)", text)
        host = assignment(text, "DEV_HOSTNAME")
        self.assertIn("$(SAFELIGHT_BIND)", host)

    def test_docker_mock_publishes_on_loopback_only(self) -> None:
        node = assignment(MAKEFILE.read_text(), "NODE")
        self.assertIn("-p 127.0.0.1:$(MOCK_PORT):$(MOCK_PORT)", node)
        self.assertIn("MOCK_HOST=$${MOCK_HOST:-127.0.0.1}", node)
        self.assertNotIn("$(SAFELIGHT_BIND)", node)

    def test_pages_build_forwards_site_url_into_docker(self) -> None:
        web_env = assignment(MAKEFILE.read_text(), "WEB_ENV")
        for name in ("NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SAFELIGHT_TAPE_URL", "SAFELIGHT_TAPE_DIR"):
            self.assertIn(name, web_env)


if __name__ == "__main__":
    unittest.main()
