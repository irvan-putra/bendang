#!/usr/bin/env python3
"""Every mise-action step installs from the lock: the workflow has to pass --locked itself.

mise-action runs a plain `mise install` and adds no flag of its own. Without --locked, a tool
that mise.toml has and mise.lock does not is installed rather than failing the job, which is the
drift the pinned toolchain exists to stop: on 13 December 2026 the workflow comment, the README
and the commit all said CI installed from the lock, and the job installed unlocked for a day
(issue 31). This reads the workflow files and fails on a mise step whose install_args is missing
or does not carry --locked, and on a run that finds no mise step at all, so a check that looks at
nothing is an error rather than a pass.

    python3 tools/mise_lock_check.py                 every workflow under .github/workflows
    python3 tools/mise_lock_check.py FILE...         just these files
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORKFLOWS = ROOT / ".github" / "workflows"
# A list item opens a block and a sibling item at the same indent closes it, so a step keeps the
# lines indented under it and loses nothing to a list nested inside it.
ITEM = re.compile(r"^(\s*)-\s")
USES = re.compile(r"^\s*(?:-\s+)?uses:\s*['\"]?(jdx/mise-action@\S*?)['\"]?\s*$")
ARGS = re.compile(r"^\s*install_args:\s*(.*?)\s*$")
NAME = re.compile(r"^\s*(?:-\s+)?name:\s*(.*?)\s*$")


def blocks(text):
    """The text split into list items: each item's first line and the lines indented under it."""
    out, current, indent = [], None, 0
    for line in text.splitlines():
        found = ITEM.match(line)
        if found and (current is None or len(found.group(1)) <= indent):
            if current is not None:
                out.append(current)
            current, indent = [line], len(found.group(1))
        elif current is not None:
            current.append(line)
    if current is not None:
        out.append(current)
    return out


def mise_blocks(text):
    """Only the list items that run jdx/mise-action."""
    return [b for b in blocks(text) if any(USES.match(line) for line in b)]


def install_args(block):
    """The step's install_args, unquoted, or None when the step sets none."""
    for line in block:
        found = ARGS.match(line)
        if found:
            return found.group(1).strip().strip("'\"")
    return None


def label(block):
    """What a failure calls the step: its name, or that it has none."""
    for line in block:
        found = NAME.match(line)
        if found:
            return f"step {found.group(1).strip().strip(chr(39) + chr(34))}"
    return "the unnamed step"


def check_file(path):
    """The problems in one workflow file, and how many mise steps it has."""
    found, steps = [], 0
    for block in mise_blocks(Path(path).read_text(encoding="utf-8")):
        steps += 1
        args = install_args(block)
        if args is None:
            found.append(
                f"{path}: {label(block)} has no install_args, so it installs without --locked"
            )
        elif "--locked" not in args.split():
            found.append(
                f"{path}: {label(block)} passes install_args: {args}, without --locked"
            )
    return found, steps


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv:
        files = [Path(a) for a in argv]
    else:
        files = sorted(p for p in WORKFLOWS.iterdir() if p.suffix in (".yml", ".yaml"))
    problems, steps = [], 0
    for path in files:
        try:
            found, count = check_file(path)
        except OSError as err:
            problems.append(f"{path}: {err.strerror}")
            continue
        problems += found
        steps += count
    for line in problems:
        print("FAIL " + line)
    if not problems and not steps:
        print(
            "FAIL no mise step in "
            + ", ".join(str(p) for p in files)
            + ": the check would pass having looked at nothing"
        )
        problems.append("no mise step")
    if problems:
        return 1
    print(f"ok   {steps} mise steps in {len(files)} workflow files pass --locked")
    return 0


if __name__ == "__main__":
    sys.exit(main())
