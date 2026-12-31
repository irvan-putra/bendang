#!/usr/bin/env python3
"""Write this run's coverage point into coverage-history.json through the contents API.

The record step in the coverage workflow does not commit anything. It writes this run's
point to an artifact, and this script - run by the recorder workflow from the default
branch - puts that one file into the repository with a single-file commit.

Irvan, app chat 2026-12-27 01:20: a workflow can only run the tree of the commit that was
pushed, so a guard inside the checkout can be reverted by the very checkout that needs it,
which is what deleted test files in sapa and bidik three times on 27 December 2026. This
script never checks out a tree and never commits one: it reads the file through the API,
appends the points that are not there yet, and writes that file back. It can touch nothing
else by construction, and its own definition comes from the default branch.

    python3 tools/record_coverage_point.py --point point/point.json

Environment: GITHUB_TOKEN (contents: write), GITHUB_REPOSITORY, GITHUB_API_URL.
Exits non-zero on any failure. There is no fallback that commits a tree.
"""

import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from typing import Any

HISTORY = "coverage-history.json"


PRETTIER = "prettier@3.10.2"
# The step in code-checks.yml that fails when a coverage slice did not run. A red
# coverage-report job has two shapes and they are not the same fact: this step failing
# means nothing was merged, while the gate failing on figures below 100 means everything
# was measured and came out short. The name is the only place the difference is written
# down, so it lives here once and both the recorder and its tests read it.
REFUSAL_STEP = "Refuse a report with a slice missing"


def through_prettier(text):
    """Format the record the way the repository's own format check wants it.

    The record step committed this file as json.dumps wrote it, and Prettier
    puts short objects and arrays on one line where json.dumps never does, so
    the next run failed its format group on a file the record step itself had
    produced. If Prettier cannot be reached the plain form is committed with a
    note rather than the point being lost.
    """
    handle, path = tempfile.mkstemp(suffix=".json")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as fh:
            fh.write(text)
        subprocess.run(
            ["npx", "--yes", PRETTIER, "--write", path],
            check=True,
            capture_output=True,
            timeout=180,
        )
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except (OSError, subprocess.SubprocessError) as exc:
        print(
            f"record: prettier unavailable ({exc}); keeping the plain form",
            file=sys.stderr,
        )
        return text
    finally:
        os.unlink(path)


def api(method: str, url: str, token: str, body: dict[str, Any] | None = None) -> Any:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Authorization", "Bearer " + token)
    req.add_header("Accept", "application/vnd.github+json")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")
        raise SystemExit(
            f"record_coverage_point: {method} {url} failed: HTTP {e.code} {detail}"
        ) from None
    except urllib.error.URLError as e:
        raise SystemExit(
            f"record_coverage_point: {method} {url} failed: {e.reason}"
        ) from None


def measured_in_full(
    api_url: str, repo: str, token: str, run_id: Any, job_name: str
) -> bool:
    """Whether the run has a coverage report job, and what that job concluded.

    A red coverage report still measured something: the gate fails on figures
    below 100, and a history that only holds green runs cannot show a drop,
    which is the one thing the page exists for. So a failed job is recorded
    and said out loud rather than refused - the gate's colour is the gate's
    business, and the reader of the history can see the run was red.

    A run with no coverage report job is still refused. That is not a colour,
    it is the report never having run, and a point from such a run would be
    the artifact of something else.

    A red job is refused when the step that failed is the one that refuses a missing
    slice: that run never merged a report, so its figure is a measurement of part of the
    tree and not of the run. That is #122, and the reason the gate's colour is read apart
    from it. A job that reports no steps at all is taken on the gate's colour, which is
    what #124 asked for.
    """
    if not job_name:
        return True
    run = str(run_id or "").split(".")[0]
    if not run:
        print(
            "record_coverage_point: the point names no run, so the job that "
            "measured it cannot be checked",
            file=sys.stderr,
        )
        return False
    jobs = api("GET", f"{api_url}/repos/{repo}/actions/runs/{run}/jobs", token)
    for job in jobs.get("jobs") or []:
        if job.get("name") != job_name:
            continue
        if job.get("conclusion") == "success":
            return True
        refused = [
            step
            for step in job.get("steps") or []
            if step.get("name") == REFUSAL_STEP and step.get("conclusion") == "failure"
        ]
        if refused:
            print(
                f"record_coverage_point: {job_name} in run {run} never merged a report - "
                f'"{REFUSAL_STEP}" failed, so a slice did not run and nothing is recorded',
                file=sys.stderr,
            )
            return False
        print(
            f"record_coverage_point: {job_name} concluded "
            f"{job.get('conclusion')} in run {run}; recording the point anyway, "
            "because a red run's figure is a measurement and the gate's colour "
            "is the gate's business",
            file=sys.stderr,
        )
        return True
    print(
        f"record_coverage_point: run {run} has no {job_name} job, so nothing is recorded",
        file=sys.stderr,
    )
    return False


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        description="write this run's coverage point through the API"
    )
    ap.add_argument("--point", required=True, help="the artifact this run uploaded")
    ap.add_argument("--history", default=HISTORY)
    ap.add_argument(
        "--require-job",
        default="coverage-report",
        help=(
            "the job in the run that has to have succeeded before a point is "
            "written; the coverage report is the job that refuses a missing "
            "slice, so a point written past it is a point from a run that did "
            "not measure everything"
        ),
    )
    ap.add_argument(
        "--branch", default=None, help="defaults to the repository's default branch"
    )
    args = ap.parse_args(argv)

    token = os.environ.get("GITHUB_TOKEN")
    repo = os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        print(
            "record_coverage_point: GITHUB_TOKEN and GITHUB_REPOSITORY are required",
            file=sys.stderr,
        )
        return 2
    api_url = os.environ.get("GITHUB_API_URL", "https://api.github.com")

    if not os.path.exists(args.point):
        # A run that uploaded no point recorded nothing, and a green record step then proves
        # nothing: on 2026-12-29 run 52367332730 concluded success with "Artifact not found for
        # name: coverage-point" in its log and nothing in the history. The coverage run this
        # records was a success or a failure - a cancelled or skipped one is excluded by the
        # workflow's own `if` - so a missing point means the measurement did not upload what it
        # said it did, and that is a failure of this step.
        print(
            "record_coverage_point: this run uploaded no point, so nothing is recorded",
            file=sys.stderr,
        )
        return 1
    try:
        with open(args.point, encoding="utf-8") as f:
            incoming: dict[str, Any] = json.load(f)
    except (OSError, ValueError) as e:
        print(f"record_coverage_point: cannot read {args.point}: {e}", file=sys.stderr)
        return 1
    points: list[dict[str, Any]] = incoming.get("points") or []
    if not points:
        print(
            f"record_coverage_point: {args.point} carries no point, so nothing is recorded",
            file=sys.stderr,
        )
        return 1

    if not measured_in_full(
        api_url, repo, token, points[0].get("run_id"), args.require_job
    ):
        return 1

    branch = args.branch
    if not branch:
        info = api("GET", f"{api_url}/repos/{repo}", token)
        branch = info.get("default_branch") or "main"

    url = f"{api_url}/repos/{repo}/contents/{args.history}?ref={branch}"
    doc: dict[str, Any]
    sha: Any
    try:
        current = api("GET", url, token)
        content = base64.b64decode(current["content"]).decode("utf-8")
        doc = json.loads(content)
        sha = current["sha"]
    except SystemExit as e:
        if "HTTP 404" not in str(e):
            raise
        doc, sha = {"started": points[0].get("run_at", "")[:10], "points": []}, None

    recorded: list[dict[str, Any]] = doc.get("points", [])
    have = {p.get("run_id") for p in recorded}
    added = [p for p in points if p.get("run_id") not in have]
    if not added:
        print(
            f"record_coverage_point: run {points[0].get('run_id')} is already recorded"
        )
        return 0
    recorded.extend(added)
    recorded.sort(key=lambda p: (p.get("run_at") or "", p.get("run_id") or ""))

    body: dict[str, Any] = {
        "message": "chore: record this run's coverage",
        "content": base64.b64encode(
            through_prettier(json.dumps(doc, indent=2) + "\n").encode("utf-8")
        ).decode("ascii"),
        "branch": branch,
    }
    if sha:
        body["sha"] = sha
    api("PUT", f"{api_url}/repos/{repo}/contents/{args.history}", token, body)
    print(
        f"record_coverage_point: wrote {len(added)} point(s) for run "
        f"{added[0].get('run_id')} into {args.history}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
