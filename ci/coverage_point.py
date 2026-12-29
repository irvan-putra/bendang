#!/usr/bin/env python3
"""Append this run's coverage to this repository's own history file.

Irvan, app chat 2026-12-26 18:52: the history lives where the work does. Each
repository with a coverage gate writes its own summary as part of its own run,
and patuh reads those files with no credential at all.

    python3 tools/coverage_point.py --jacoco path/to/jacocoTestReport.xml
    python3 tools/coverage_point.py --lcov coverage/lcov.info
    python3 tools/coverage_point.py --istanbul coverage/coverage-summary.json
    python3 tools/coverage_point.py --coverage-json coverage.json

One point per run, keyed on the run id, so a re-run of the same workflow - or a
second run of this script in the same job - does not duplicate it:

    {"started": "2026-12-26",
     "points": [{"run_id": "...", "run_at": "...", "statements": 100.0,
                 "branches": 100.0, "functions": 100.0, "lines": 100.0,
                 "excluded": 10, "excluded_list": "tools/unreachable_ranges.json"}]}

excluded is how many branches the gate excludes by construction, so a point that reads
99.94 on branches while the gate is green can be reconciled with it in one line instead
of being read as a red gate that someone missed.

Run id and time come from GITHUB_RUN_ID and GITHUB_RUN_ATTEMPT when the script
runs in Actions; outside Actions they come from --run-id and --now, so a local
run can be recorded honestly instead of pretending to be a workflow.
"""

import argparse
import datetime
import json
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEFAULT = os.path.join(ROOT, "coverage-history.json")


def parse_jacoco(xml):
    """The report-level counters, as percentages and as the raw counts.

    The counts matter: one aggregate line over every repository has to weight a
    large repository above a small one, and that cannot be done from percentages
    (Irvan, app chat 2026-12-26 19:16).
    """
    out = {}
    for kind, name in (
        ("INSTRUCTION", "statements"),
        ("BRANCH", "branches"),
        ("METHOD", "functions"),
        ("LINE", "lines"),
    ):
        found = re.findall(
            rf'<counter type="{kind}" missed="(\d+)" covered="(\d+)"/>', xml
        )
        if not found:
            continue
        missed, covered = int(found[-1][0]), int(found[-1][1])
        total = missed + covered
        out[name] = covered
        out[name + "_total"] = total
    return _with_percentages(out)


def parse_lcov(text):
    def last(key):
        found = re.findall(rf"^{key}:(\d+)$", text, re.M)
        return int(found[-1]) if found else None

    out = {}
    for name, hit_key, total_key in (
        ("lines", "LH", "LF"),
        ("branches", "BRH", "BRF"),
        ("functions", "FNH", "FNF"),
    ):
        hit, total = last(hit_key), last(total_key)
        if hit is not None and total:
            out[name], out[name + "_total"] = hit, total
    out.setdefault("lines", out.get("statements"))
    out["statements"] = out.get("lines")
    out["statements_total"] = out.get("lines_total")
    return _with_percentages(out)


def parse_istanbul(doc):
    """The totals, from either shape istanbul writes.

    `coverage-summary.json` carries a `total` block with every counter. `coverage-final.json` -
    what the merge step writes, and what this was handed - carries one entry per file holding the
    raw hit counts and no total at all, so it read as an empty report and recorded nothing: the
    JavaScript history was frozen for 26 runs before anyone noticed (27 December 2026). Both shapes
    are read now, and the merge writes the summary as well so the counters it cannot see - lines -
    are there.
    """
    doc = doc or {}
    total = doc.get("total") or {}
    if total:
        return _from_total(total)
    files = {k: v for k, v in doc.items() if isinstance(v, dict) and "s" in v}
    if files:
        return _from_files(files)
    return {}


def _from_total(total):
    out = {}
    for name in ("statements", "branches", "functions", "lines"):
        block = total.get(name) or {}
        if isinstance(block.get("covered"), int) and isinstance(
            block.get("total"), int
        ):
            out[name], out[name + "_total"] = block["covered"], block["total"]
    return _with_percentages(out)


def _from_files(files):
    """The same counters, summed from the per-file hit maps of coverage-final.json.

    A statement or a function is covered when its count is above zero; a branch path is covered
    when its own count is. There is no line counter in that file, and a line is not a statement,
    so lines is left out rather than reported as statements.
    """
    covered = {"statements": 0, "branches": 0, "functions": 0}
    totals = {"statements": 0, "branches": 0, "functions": 0}
    for f in files.values():
        for key, name in (("s", "statements"), ("f", "functions")):
            hits = f.get(key) or {}
            totals[name] += len(hits)
            covered[name] += sum(1 for v in hits.values() if v)
        for counts in (f.get("b") or {}).values():
            totals["branches"] += len(counts)
            covered["branches"] += sum(1 for v in counts if v)
    out = {}
    for name in ("statements", "branches", "functions"):
        out[name] = covered[name]
        out[name + "_total"] = totals[name]
    return _with_percentages(out)


def parse_coverage_json(doc):
    """Python's own coverage json (`coverage json -o coverage.json`).

    It reports statements and lines as the same figure and has no function
    counter, so functions is left None rather than invented: a page that shows
    no function figure for these repositories is telling the truth, and a zero
    would read as a measurement.
    """
    totals = (doc or {}).get("totals") or {}
    out = {}
    statements = totals.get("num_statements")
    covered = totals.get("covered_lines")
    if isinstance(statements, int) and isinstance(covered, int):
        out["statements"], out["statements_total"] = covered, statements
        out["lines"], out["lines_total"] = covered, statements
    branches, branches_covered = (
        totals.get("num_branches"),
        totals.get("covered_branches"),
    )
    if isinstance(branches, int) and isinstance(branches_covered, int) and branches:
        out["branches"], out["branches_total"] = branches_covered, branches
    return _with_percentages(out)


def _with_percentages(counts):
    """Both the percentages the page shows and the counts the aggregate needs."""
    out = {}
    for name in ("statements", "branches", "functions", "lines"):
        covered, total = counts.get(name), counts.get(name + "_total")
        out[name] = (
            (
                100.0
                if covered >= total
                else math.floor(10000.0 * covered / total) / 100.0
            )
            if covered is not None and total
            else None
        )
        if covered is not None and total:
            out[name + "_covered"], out[name + "_total"] = covered, total
    return out


def gate_exclusions():
    """How many branches the gate excludes by construction, from the gate's own list.

    The point and the gate have to agree about what is excluded, or a reader sees 99.94
    in the history beside a green gate and has to guess which one is wrong. So this asks
    the gate rather than counting the file a second way (main, 2026-12-29 20:28).
    """
    tools_dir = os.path.join(ROOT, "tools")
    if tools_dir not in sys.path:
        sys.path.insert(0, tools_dir)
    try:
        import coverage_gate
    except Exception:
        return None
    _, total = coverage_gate.unreachable_ranges()
    return total


def load(path):
    if not os.path.exists(path):
        return {"started": datetime.date.today().isoformat(), "points": []}
    with open(path, encoding="utf-8") as f:
        doc = json.load(f)
    doc.setdefault("points", [])
    doc.setdefault("started", datetime.date.today().isoformat())
    return doc


def append(doc, point):
    """True when the point was added, False when that run is already recorded."""
    key = str(point.get("run_id"))
    for existing in doc["points"]:
        if str(existing.get("run_id")) == key:
            return False
    doc["points"].append(point)
    doc["points"].sort(key=lambda p: p.get("run_at") or "")
    return True


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="record this run's coverage in this repository"
    )
    ap.add_argument("--jacoco")
    ap.add_argument("--lcov")
    ap.add_argument("--istanbul")
    ap.add_argument("--coverage-json")
    ap.add_argument("--history", default=DEFAULT)
    ap.add_argument("--run-id", default=os.environ.get("GITHUB_RUN_ID"))
    ap.add_argument("--now", default=None)
    args = ap.parse_args(argv)

    counts = None
    if args.jacoco:
        counts = parse_jacoco(open(args.jacoco, encoding="utf-8").read())
    elif args.lcov:
        counts = parse_lcov(open(args.lcov, encoding="utf-8").read())
    elif args.istanbul:
        counts = parse_istanbul(json.load(open(args.istanbul, encoding="utf-8")))
    elif args.coverage_json:
        counts = parse_coverage_json(
            json.load(open(args.coverage_json, encoding="utf-8"))
        )
    else:
        print(
            "coverage_point: name one of --jacoco, --lcov, --istanbul or --coverage-json",
            file=sys.stderr,
        )
        return 2
    if not counts or all(v is None for k, v in counts.items() if "_" not in k):
        print(
            "coverage_point: no counters found, so nothing was recorded",
            file=sys.stderr,
        )
        return 1

    run_id = args.run_id
    if not run_id:
        print(
            "coverage_point: no run id (set GITHUB_RUN_ID or --run-id), so a re-run "
            "could not be told from the first run",
            file=sys.stderr,
        )
        return 2
    attempt = os.environ.get("GITHUB_RUN_ATTEMPT")
    if attempt and attempt != "1":
        run_id = f"{run_id}.{attempt}"
    now = args.now or datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")

    point = dict(run_id=run_id, run_at=now, **counts)
    excluded = gate_exclusions()
    if excluded is not None:
        point["excluded"] = excluded
        point["excluded_list"] = "tools/unreachable_ranges.json"
    doc = load(args.history)
    added = append(doc, point)
    with open(args.history, "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=1)
        f.write("\n")
    print(
        "coverage_point: {} run {} ({} lines)".format(
            "recorded" if added else "already recorded", run_id, counts.get("lines")
        )
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
