#!/usr/bin/env python3
"""The coverage gate: everything this repository ships, measured by both runners, at 100%.

Two runners measure two languages here, and neither can see the other's files:

  - c8 over the V8 data the node processes wrote, for the JavaScript in the source roots;
  - coverage.py over the .coverage file pytest wrote, for the Python in the same roots.

Both are read here and reported together, because a gate that covers only one of them says
"everything is covered" about half the code. The source roots are discovered from disk: every
top-level directory that holds measured source and is not a test or generated tree. Nothing
names a file, so a file added tomorrow is gated the day it lands.

Two figures are printed and both are gated:
  - total, over every measured file including the tests themselves;
  - product-only, with the test files taken out, which is the number a reader means by "the
    code is covered".

Every measure each runner can report is gated: four on the JavaScript half (statements,
branches, functions, lines), three on the Python half (statements, branches, lines).
coverage.py has no function count, so that figure is JavaScript only rather than invented for
the other side; the output says so (settled by Irvan, 2026-12-26).

    python3 tools/coverage_gate.py            read the data both runners already wrote
    python3 tools/coverage_gate.py --list     print the files each runner measures, then stop

This reads coverage data; it does not produce it. tools/coverage.sh and tools/coverage_merge.sh
end with it, and so does the pytest task, so green means the same thing in every place.
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Trees that are not source: dependencies, the coverage output itself, generated data and the
# Python tests. Everything else that holds measured source is a source root.
NOT_SOURCE = {
    ".git",
    ".tools",
    "coverage",
    "data",
    "docs",
    "node_modules",
    "tests_py",
    "types",
}
SOURCE_EXT = {".js", ".mjs", ".cjs", ".py"}
TEST_NAME_HINTS = ("test_", "_test.", ".test.", "tests")


def source_roots():
    """Every top-level directory that holds measured source, discovered rather than listed."""
    roots = []
    for name in sorted(os.listdir(ROOT)):
        full = os.path.join(ROOT, name)
        if not os.path.isdir(full) or name in NOT_SOURCE or name.startswith("."):
            continue
        for _dirpath, dirnames, filenames in os.walk(full):
            dirnames[:] = [d for d in dirnames if d not in NOT_SOURCE]
            if any(os.path.splitext(f)[1] in SOURCE_EXT for f in filenames):
                roots.append(name)
                break
    return roots


def is_test(rel):
    """A file that is part of the test suite rather than the product."""
    parts = rel.split(os.sep)
    if any(p in ("tests_py", "tests", "__tests__") for p in parts[:-1]):
        return True
    name = parts[-1]
    return any(hint in name for hint in TEST_NAME_HINTS)


def js_report(roots):
    """c8's own JSON over the V8 data already on disk, by file."""
    out = tempfile.mkdtemp(prefix="bendang-c8-")
    args = [
        os.path.join(ROOT, "node_modules", ".bin", "c8"),
        "report",
        "--reporter=json",
        "--report-dir=" + out,
    ]
    for root in roots:
        args += ["--include", os.path.join(root, "**", "*")]
    env = dict(os.environ)
    env.setdefault("NODE_V8_COVERAGE", os.path.join(ROOT, "coverage", "tmp"))
    try:
        done = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, env=env)
    except OSError as exc:
        # A gate that dies with a FileNotFoundError traceback says nothing about what it was
        # checking. Name the tool, and how to get it (found 1 January 2027, running the gate in a
        # clone with no node_modules).
        raise SystemExit(
            f"coverage gate: cannot run {args[0]}, so the JavaScript figure cannot be read: {exc}\n"
            "run `npm ci` in the repository root first, which installs c8"
        ) from None
    path = os.path.join(out, "coverage-final.json")
    if not os.path.isfile(path):
        raise SystemExit(
            "coverage gate: c8 wrote no report, so the JavaScript figure cannot be read:\n"
            + (done.stderr or done.stdout).strip()
        )
    with open(path, encoding="utf-8") as f:
        raw = json.load(f)
    files = {}
    for path_, cov in raw.items():
        rel = os.path.relpath(path_, ROOT)
        statements = len(cov.get("s", {}))
        covered_s = sum(1 for n in cov.get("s", {}).values() if n)
        functions = len(cov.get("f", {}))
        covered_f = sum(1 for n in cov.get("f", {}).values() if n)
        branches = sum(len(v) for v in cov.get("b", {}).values())
        covered_b = sum(1 for v in cov.get("b", {}).values() for n in v if n)
        lines = {}
        for sid, loc in cov.get("statementMap", {}).items():
            line = loc.get("start", {}).get("line")
            if line is None:
                continue
            hit = cov.get("s", {}).get(sid, 0)
            lines[line] = max(lines.get(line, 0), hit)
        files[rel] = {
            "statements": (covered_s, statements),
            "functions": (covered_f, functions),
            "branches": (covered_b, branches),
            "lines": (sum(1 for n in lines.values() if n), len(lines)),
        }
    return files


def py_report():
    """coverage.py's JSON, from the file a job uploaded or from the .coverage pytest wrote."""
    path = os.path.join(ROOT, "coverage", "python.json")
    done = None
    if not os.path.isfile(path):
        out = tempfile.mkdtemp(prefix="bendang-py-")
        path = os.path.join(out, "coverage.json")
        done = subprocess.run(
            [sys.executable, "-m", "coverage", "json", "-o", path],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
    if not os.path.isfile(path):
        detail = (
            (done.stderr or done.stdout).strip() if done else "no coverage/python.json"
        )
        raise SystemExit(
            "coverage gate: no coverage.py report, so the Python figure cannot be read; run the "
            "pytest task first, which writes coverage/python.json:\n" + detail
        )
    with open(path, encoding="utf-8") as f:
        raw = json.load(f)
    files = {}
    for path_, entry in raw.get("files", {}).items():
        rel = os.path.relpath(path_, ROOT)
        summary = entry.get("summary", {})
        files[rel] = {
            "statements": (
                summary.get("covered_lines", 0),
                summary.get("num_statements", 0),
            ),
            "branches": (
                summary.get("covered_branches", 0),
                summary.get("num_branches", 0),
            ),
            "lines": (
                summary.get("covered_lines", 0),
                summary.get("num_statements", 0),
            ),
        }
    return files


MEASURES = ("statements", "functions", "branches", "lines")
# The branches no run can take, each with the reason it cannot. The file is read here rather than
# named in the report, so a reader of a red gate can open it and read why a figure is not 100.
UNREACHABLE = os.path.join(ROOT, "tools", "unreachable_ranges.json")


def unreachable_ranges():
    """The branches this repository says no run can take, keyed by file and measure."""
    if not os.path.isfile(UNREACHABLE):
        return {}, 0
    with open(UNREACHABLE, encoding="utf-8") as f:
        raw = json.load(f)
    out = {}
    total = 0
    for entry in raw.get("ranges", []):
        key = (entry["file"], entry["measure"])
        out[key] = entry
        total += entry.get("short", 0)
    return out, total


def totals(files, measure):
    covered = sum(v[measure][0] for v in files.values() if measure in v)
    total = sum(v[measure][1] for v in files.values() if measure in v)
    return covered, total


def figure(files, measure):
    covered, total = totals(files, measure)
    if not total:
        return None
    return 100.0 * covered / total


def report(runner, files, problems, exempt=None):
    """Print one runner's two figures and record what is below 100.

    A figure the unreachable list explains is printed as explained rather than as a problem, and
    a figure whose shortfall is not the number the list states is a problem: that is how the list
    stays honest when a branch is added or when one of the listed ones starts being taken.
    """
    exempt = exempt or {}
    explained = set()
    product = {k: v for k, v in files.items() if not is_test(k)}
    print(f"\n== {runner}: {len(files)} files measured")
    for label, group in (("total", files), ("product-only", product)):
        parts = []
        for measure in MEASURES:
            value = figure(group, measure)
            if value is None:
                parts.append(f"{measure} n/a")
                continue
            parts.append(f"{measure} {value:.2f}%")
            if value < 100:
                under = sorted(
                    (k, v[measure])
                    for k, v in group.items()
                    if measure in v and v[measure][0] < v[measure][1]
                )
                for name, (covered, total) in under:
                    entry = exempt.get((name, measure))
                    if entry is None:
                        problems.append(
                            f"{runner} {label}: {name} is {covered} of {total} ({measure})"
                        )
                    elif entry.get("short") != total - covered:
                        problems.append(
                            f"{runner} {label}: {name} is {covered} of {total} ({measure}), and "
                            f"tools/unreachable_ranges.json explains {entry.get('short')}: the "
                            "count changed, so either a branch was added or a listed one is now "
                            "taken"
                        )
                    else:
                        explained.add((name, measure))
        joined = ", ".join(parts)
        print(f"  {label:<13} {joined}")
    return explained


def stale_entries(exempt, explained, measured):
    """The listed branches that are measured and no longer short.

    A file the report does not carry at all is not stale: it was not measured here, so this run has
    nothing to say about whether its reason still holds. A file that is measured and at 100 is
    stale, and its line has to come off the list.
    """
    return [
        key for key in sorted(exempt) if key not in explained and key[0] in measured
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--list", action="store_true", help="print the files each runner measures"
    )
    args = parser.parse_args()

    roots = source_roots()
    print("coverage gate: source roots {}".format(", ".join(roots)))
    problems = []
    missing = []
    exempt, unreachable_total = unreachable_ranges()
    try:
        js = js_report(roots)
    except SystemExit as e:
        js = {}
        missing.append(str(e))
    try:
        py = py_report()
    except SystemExit as e:
        py = {}
        missing.append(str(e))
    if args.list:
        for rel in sorted(js):
            print(f"  js {rel}")
        for rel in sorted(py):
            print(f"  py {rel}")
        return 0

    explained = set()
    if js:
        explained |= report("javascript", js, problems, exempt)
        # A listed branch that is no longer short is a stale line rather than a green one: the
        # reason it gives has stopped being true, and the list has to be corrected rather than
        # quietly carrying a range that is now covered.
        for key in stale_entries(exempt, explained, js):
            problems.append(
                f"javascript: {key[0]} is no longer short of {key[1]}, and "
                "tools/unreachable_ranges.json still lists it"
            )
    if py:
        report("python", py, problems)
    if exempt:
        listed = sorted({key[0] for key in exempt})
        print(
            f"\ncoverage gate: {unreachable_total} branch(es) are unreachable by construction, "
            "each with its reason in tools/unreachable_ranges.json: "
            + ", ".join(listed)
        )
    for line in missing:
        print("\n" + line)
    print(
        "\ncoverage gate: every measure each runner can report is gated - four on the JavaScript "
        "half, three on the Python half. coverage.py has no function count, so that figure is "
        "JavaScript only rather than invented for the other side (settled 2026-12-26)."
    )
    if problems or missing:
        for line in problems[:60]:
            print("FAIL coverage " + line)
        if len(problems) > 60:
            print(f"FAIL coverage ... and {len(problems) - 60} more")
        if problems:
            print(f"coverage gate: {len(problems)} figure(s) below 100")
        if missing:
            print(
                f"coverage gate: {len(missing)} runner(s) could not be read, so nothing here is green"
            )
        return 1
    print(
        "coverage gate: every measured file is at 100 on every measure both runners take"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
