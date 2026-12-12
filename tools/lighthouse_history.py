"""Append one Lighthouse run to docs/lighthouse-history.json.

Reads the report JSONs the Lighthouse CI run leaves in its output directory, keeps one result per
URL, and records the performance score and the three numbers that move first: largest contentful
paint, total blocking time and cumulative layout shift. Newest entry first, so the top of the
file is the latest run.

    python3 tools/lighthouse_history.py .lighthouseci
"""

import json
import os
import pathlib
import sys
import time

# LIGHTHOUSE_HISTORY points the file somewhere else; the tests use it so a test run never
# writes into the repo's own history.
HISTORY = pathlib.Path(
    os.environ.get("LIGHTHOUSE_HISTORY")
    or pathlib.Path(__file__).resolve().parent.parent / "docs/lighthouse-history.json"
)
# The audit ids Lighthouse reports these numbers under, and the divisor that turns each into
# the unit the history stores. Lighthouse already reports every one of these in the unit we
# want: milliseconds for the two timings, and cumulative layout shift as the unitless score
# itself, so nothing is divided. An earlier version divided the layout shift by 1000, which
# stored it a thousand times too small; the entry recorded then was converted back by hand.
NUMBERS = (
    ("lcp_ms", "largest-contentful-paint", 1),
    ("tbt_ms", "total-blocking-time", 1),
    ("cls", "cumulative-layout-shift", 1),
)


def read_page(report):
    """One page's entry from a Lighthouse report."""
    page = {
        "url": report["finalUrl"] or report["finalDisplayedUrl"],
        "performance": round(report["categories"]["performance"]["score"] * 100, 1),
    }
    for key, audit, scale in NUMBERS:
        value = report["audits"].get(audit, {}).get("numericValue")
        page[key] = None if value is None else round(value / scale, 3)
    return page


def pages_from(directory):
    """One entry per URL, the last report winning when a URL was measured more than once."""
    pages = {}
    for path in sorted(pathlib.Path(directory).glob("*.report.json")):
        page = read_page(json.loads(path.read_text()))
        pages[page["url"]] = page
    return list(pages.values())


def main(argv):
    directory = argv[1] if len(argv) > 1 else ".lighthouseci"
    pages = pages_from(directory)
    if not pages:
        sys.exit(f"lighthouse_history.py: no *.report.json under {directory}")

    history = []
    if HISTORY.exists():
        history = json.loads(HISTORY.read_text())
    history.insert(
        0,
        {
            "run_at": os.environ.get("RUN_AT")
            or time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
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
