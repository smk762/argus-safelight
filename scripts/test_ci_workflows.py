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
PAGES = ROOT / ".github/workflows/pages.yml"
RELEASE = ROOT / ".github/workflows/release.yml"
BRANCH_RULES = ROOT / ".github/workflows/branch-rules.yml"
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

    def test_drift_checkout_disables_persist_credentials(self) -> None:
        text = DRIFT.read_text()
        self.assertIn("persist-credentials: false", text)

    def test_drift_opsec_fails_closed_without_denylist(self) -> None:
        text = DRIFT.read_text()
        self.assertNotIn("OPSEC_NO_DENYLIST", text)

    def test_drift_checks_pass_the_denylist_to_the_opsec_gate(self) -> None:
        # Without it darkroom:check refuses to run, and every sync PR says its checks failed.
        step = DRIFT.read_text().split("- name: Checks\n", 1)[1].split("- name:", 1)[0]
        self.assertIn("npm run darkroom:check", step)
        self.assertIn("OPSEC_DENYLIST: ${{ secrets.OPSEC_DENYLIST }}", step)

    def test_drift_pr_body_does_not_embed_checks_log(self) -> None:
        text = DRIFT.read_text()
        self.assertNotIn("checks.log", text)

    def test_drift_bot_only_check_requires_non_empty_authors(self) -> None:
        text = DRIFT.read_text()
        self.assertIn(".commits | length > 0", text)
        self.assertIn(".authors | length > 0", text)

    def test_drift_failure_issue_runs_on_any_job_failure(self) -> None:
        text = DRIFT.read_text()
        self.assertNotIn("steps.pull.outcome == 'failure'", text)
        self.assertRegex(text, r"(?m)^\s+if: failure\(\)$")

    def test_ci_opsec_fails_closed_except_fork_or_dependabot_prs(self) -> None:
        body = job(CI.read_text(), "web")
        self.assertNotIn("secrets.OPSEC_DENYLIST == ''", body)
        self.assertNotIn("export OPSEC_NO_DENYLIST=1", body)
        self.assertIn("github.event.pull_request.head.repo.fork", body)

    def test_release_passes_the_denylist_to_the_opsec_gate(self) -> None:
        # Without it the gate refuses to run in GitHub Actions, and the tag gets no release.
        step = job(RELEASE.read_text(), "verify").split("npm run darkroom:check", 1)[1].split("\n      - ", 1)[0]
        self.assertIn("OPSEC_DENYLIST: ${{ secrets.OPSEC_DENYLIST }}", step)

    def test_pages_tag_deploy_requires_passing_ci(self) -> None:
        text = PAGES.read_text()
        self.assertIn("actions: read", text)
        self.assertIn("actions/workflows/ci.yml/runs?head_sha=", text)

    def test_branch_rules_workflow_is_configured(self) -> None:
        self.assertTrue(BRANCH_RULES.is_file())
        text = BRANCH_RULES.read_text()
        self.assertIn("smk762/argus-ci/.github/workflows/branch-rules.yml@", text)
        self.assertIn("branches: [dev, main]", text)


if __name__ == "__main__":
    unittest.main()
