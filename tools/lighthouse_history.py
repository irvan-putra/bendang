"""Append one Lighthouse run to docs/lighthouse-history.json.

Takes the manifest treosh/lighthouse-ci-action writes and keeps, for each page, the performance
score and the three numbers that move first: largest contentful paint, total blocking time and
cumulative layout shift. Newest entry first, so the top of the file is the latest run.

    python3 tools/lighthouse_history.py .lighthouseci/manifest.json
"""

import datetime
import json
import os
import pathlib
import sys

HISTORY = pathlib.Path(__file__).resolve().parent.parent / "docs/lighthouse-history.json"
# The audit ids Lighthouse reports these numbers under, in the unit the entry stores them in.
NUMBERS = (
    ("lcp_ms", "largest-contentful-paint", 1),
    ("tbt_ms", "total-blocking-time", 1),
    ("cls", "cumulative-layout-shift", 1000),
)


def read_page(entry):
    report = json.loads(pathlib.Path(entry["jsonPath"]).read_text())
    page = {
        "url": entry["url"],
        "performance": round(report["categories"]["performance"]["score"] * 100, 1),
    }
    for key, audit, scale in NUMBERS:
        value = report["audits"].get(audit, {}).get("numericValue")
        page[key] = None if value is None else round(value / scale, 3)
    return page


def main(argv):
    if len(argv) != 2:
        sys.exit("usage: lighthouse_history.py <manifest.json>")
    manifest = json.loads(pathlib.Path(argv[1]).read_text())
    pages = [read_page(e) for e in manifest]
    if not pages:
        sys.exit("lighthouse_history.py: the manifest holds no results")

    history = []
    if HISTORY.exists():
        history = json.loads(HISTORY.read_text())
    history.insert(
        0,
        {
            "run_at": os.environ.get("RUN_AT")
            or datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "commit": (os.environ.get("GITHUB_SHA") or "")[:7],
            "pages": pages,
        },
    )
    HISTORY.parent.mkdir(parents=True, exist_ok=True)
    HISTORY.write_text(json.dumps(history, indent=2) + "\n")
    for page in pages:
        print(
            f"{page['url']}: performance {page['performance']}, "
            f"lcp {page['lcp_ms']} ms, tbt {page['tbt_ms']} ms, cls {page['cls']}"
        )


if __name__ == "__main__":
    main(sys.argv)
