#!/usr/bin/env python3
"""Fail if any tracked text file has a line longer than 100 characters.

  python3 tools/check_line_length.py            # every tracked text file
  python3 tools/check_line_length.py a.js b.md  # just these files

Two kinds of long line cannot be wrapped and are counted but allowed:
  - a line that is one unbroken token (a long URL or an href="..." attribute);
  - a line in a .json file that ends in a quoted string value (JSON strings cannot be split).
"""

import re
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
JSON_STRING_LINE = re.compile(r'"\s*,?\s*$')


def tracked_files():
    out = subprocess.check_output(["git", "ls-files"], text=True)
    return [f for f in out.splitlines() if f.endswith(SUFFIXES) and f not in SKIP]


def is_unwrappable(line, path):
    if len(line.split()) == 1:
        return True
    return path.endswith(".json") and bool(JSON_STRING_LINE.search(line))


def check(path):
    """Return (too_long, allowed) for one file: lists of (line number, length)."""
    too_long, allowed = [], []
    with open(path, encoding="utf-8") as fh:
        for number, line in enumerate(fh.read().split("\n"), 1):
            if len(line) > LIMIT:
                (allowed if is_unwrappable(line, path) else too_long).append((number, len(line)))
    return too_long, allowed


def main(paths):
    bad = 0
    allowed_total = 0
    for path in paths:
        too_long, allowed = check(path)
        allowed_total += len(allowed)
        for number, length in too_long:
            print(f"{path}:{number}: {length} characters (limit {LIMIT})")
        bad += len(too_long)
    print(f"{bad} lines over {LIMIT} characters; {allowed_total} unwrappable lines allowed")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:] or tracked_files()))
