"""Git tracks no `.env` file. `.gitignore` alone lets `git add -f` through."""

from __future__ import annotations

import subprocess
import unittest
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parent.parent


def env_files(paths: list[str]) -> list[str]:
    """The `.env` files among *paths*, in any folder: `.env` and `.env.*` (a backup, `.env.local`), not `.env.example`."""
    names = ((path, PurePosixPath(path).name) for path in paths)
    return [path for path, name in names if (name == ".env" or name.startswith(".env.")) and name != ".env.example"]


class NoEnvFile(unittest.TestCase):
    def test_git_tracks_no_env_file(self) -> None:
        listed = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, text=True, check=True, timeout=30)
        tracked = [path for path in listed.stdout.split("\0") if path]
        self.assertIn(".env.example", tracked)  # the listing is this repo's, not an empty one
        self.assertEqual(env_files(tracked), [])

    def test_env_files_are_matched_by_name_in_any_folder(self) -> None:
        paths = [".env", "web/.env", ".env.local", ".env.bak-2026", ".env.example", "web/next-env.d.ts", "docs/env.md"]
        self.assertEqual(env_files(paths), [".env", "web/.env", ".env.local", ".env.bak-2026"])


if __name__ == "__main__":
    unittest.main()
