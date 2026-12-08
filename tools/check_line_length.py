#!/usr/bin/env python3
"""Fail if any tracked text file has a line longer than 100 characters.

  python3 tools/check_line_length.py            # every tracked text file
  python3 tools/check_line_length.py a.js b.md  # just these files

Every long line can be wrapped (a URL inside an href can break across lines; the URL parser
removes the newline), so no exceptions are allowed.
"""

import subprocess
import sys

LIMIT = 100
SUFFIXES = (
    ".js",
    ".html",
    ".css",
    ".json",
    ".jsonc",
    ".md",
    ".py",
    ".yml",
    ".yaml",
    ".sh",
    ".toml",
)
SKIP = ("package-lock.json",)


def tracked_files():
    out = subprocess.check_output(["git", "ls-files"], text=True)
    return [f for f in out.splitlines() if f.endswith(SUFFIXES) and f not in SKIP]


def check(path):
    """Return (line number, length) pairs for lines over the limit in one file."""
    with open(path, encoding="utf-8") as fh:
        return [
            (n, len(line)) for n, line in enumerate(fh.read().split("\n"), 1) if len(line) > LIMIT
        ]


def main(paths):
    bad = 0
    for path in paths:
        for number, length in check(path):
            print(f"{path}:{number}: {length} characters (limit {LIMIT})")
            bad += 1
    print(f"{bad} lines over {LIMIT} characters")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:] or tracked_files()))
