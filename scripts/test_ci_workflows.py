"""CI workflow shape: the mock must be waited on, and pins must be checked before GITHUB_OUTPUT.

Bombadil's `continue-on-error` stays under `with:`. The pinned bombadil.yml declares that input
and applies it on the step. A job-level key beside `uses:` is invalid, and the workflow never starts.
"""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CI = ROOT / ".github/workflows/ci.yml"
DRIFT = ROOT / ".github/workflows/darkroom-drift.yml"
PINS = ROOT / "web/schema/pins.json"
COMMIT_RE = re.compile(r"^[0-9a-f]{40}$")
VERSION_RE = re.compile(r"^[0-9]+\.[0-9]+\.[0-9]+(?:[.+\-][0-9A-Za-z]+)*$")


def job(text: str, name: str) -> str:
    found = re.search(rf"\n  {re.escape(name)}:\n(.*?)(?=\n(?! )\S|\n  \S|\Z)", text, re.DOTALL)
    if found is None:
        raise AssertionError(f"no job {name}")
    return found.group(1)


class CiWorkflows(unittest.TestCase):
    def test_job_stops_before_later_top_level_yaml_sections(self) -> None:
        sample = (
            "jobs:\n"
            "  last:\n"
            "    runs-on: ubuntu-latest\n"
            "    steps:\n"
            "      - run: echo ok\n"
            "concurrency:\n"
            "  group: main\n"
        )
        body = job(sample, "last")
        self.assertIn("echo ok", body)
        self.assertNotIn("concurrency:", body)
        self.assertNotIn("group: main", body)
    def test_bombadil_continue_on_error_stays_a_workflow_input(self) -> None:
        body = job(CI.read_text(), "bombadil")
        self.assertNotRegex(body, r"(?m)^    continue-on-error:")
        with_block = re.split(r"(?m)^    with:", body, maxsplit=1)[1]
        self.assertRegex(with_block, r"(?m)^      continue-on-error: true$")

    def test_mock_job_polls_health_instead_of_a_fixed_sleep(self) -> None:
        body = job(CI.read_text(), "mock")
        self.assertNotIn("sleep 1", body)
        self.assertIn("curl --retry 20 --retry-connrefused --retry-delay 1 -sf localhost:8106/health", body)

    def test_pins_values_are_checked_before_they_reach_github_output(self) -> None:
        step = DRIFT.read_text().split("Has anything moved?", 1)[1].split("- name:", 1)[0]
        self.assertIn("process.exit(1)", step)
        self.assertIn("^[0-9a-f]{40}$", step)
        self.assertNotIn("console.log(`short=${p.commit.slice(0,7)}", step)
        pins = json.loads(PINS.read_text())["darkroom"]
        self.assertRegex(pins["commit"], COMMIT_RE)
        self.assertRegex(pins["version"], VERSION_RE)


if __name__ == "__main__":
    unittest.main()
