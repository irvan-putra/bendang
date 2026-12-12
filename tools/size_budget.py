#!/usr/bin/env python3
"""Size budget for every published page: what the page actually weighs over the wire.

One budget per page, in gzipped bytes: the page's own html plus every script and stylesheet
it loads. Gzip rather than raw, because raw bytes punish comments and whitespace that cost
nothing over the wire, and per page rather than per file, because moving a function from one
file to another is not a size event.

Budgets live in tools/size_budget.json as a table of page to gzipped bytes, measured with
`--write`. A page within its number passes. A page over it by no more than WARN_PCT warns and
still passes, so an honest small addition is visible without stopping a push. Past that band
the check fails. A published page with no entry fails rather than going unbudgeted, which is
what keeps the table honest as pages are added.

    python3 tools/size_budget.py            check, exit 1 on a breach
    python3 tools/size_budget.py --write    refresh the table from today's weights
"""

import gzip
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = Path(__file__).with_name("size_budget.json")
# How far over its number a page may go and only warn.
WARN_PCT = 5
REF = re.compile(r'<script[^>]*src="([^"]+)"|<link[^>]*href="([^"]+)"')
# A reference that is not a file in this repo.
EXTERNAL = re.compile(r"^(https?:|//|#|mailto:|data:)")
ASSET = re.compile(r"\.(js|css)$")


def published_pages(site_dir):
    """Every page under the site, at any depth, in a stable order."""
    return sorted(
        str(p.relative_to(site_dir)).replace("\\", "/")
        for p in site_dir.rglob("*.html")
        if not p.name.startswith("_")
    )


def page_files(site_dir, page):
    """The page's own html plus every script and stylesheet it loads, deduplicated."""
    html = (site_dir / page).read_text(encoding="utf-8", errors="replace")
    files = [page]
    for m in REF.finditer(html):
        ref = m.group(1) or m.group(2)
        if not ref or EXTERNAL.match(ref) or not ASSET.search(ref):
            continue
        target = (site_dir / page).parent / ref.split("?")[0]
        try:
            rel = target.resolve().relative_to(site_dir.resolve())
        except ValueError:
            continue
        if (site_dir / rel).is_file():
            files.append(str(rel).replace("\\", "/"))
    return sorted(set(files))


def measure(path):
    """(raw bytes, gzip bytes) of one file, with a deterministic gzip header."""
    data = path.read_bytes()
    return len(data), len(gzip.compress(data, compresslevel=9, mtime=0))


def weights(site_dir):
    """{page: {"raw": n, "gzip": n}} for every published page, as the page loads."""
    out = {}
    for page in published_pages(site_dir):
        raw = gz = 0
        for name in page_files(site_dir, page):
            r, g = measure(site_dir / name)
            raw += r
            gz += g
        out[page] = {"raw": raw, "gzip": gz}
    return out


def budgets(measured, warn_pct=WARN_PCT):
    """The table --write stores: each page's gzipped weight, and the warn band with it."""
    return {
        "note": (
            "Gzipped bytes per published page, its own html plus every script and "
            "stylesheet it loads. A page over its number by more than warn_pct fails."
        ),
        "warn_pct": warn_pct,
        "pages": {page: size["gzip"] for page, size in sorted(measured.items())},
    }


def check(site_dir, config_path, out=sys.stdout):
    """Print the table and return the breaches; warnings are printed and not returned."""
    config = json.loads(config_path.read_text(encoding="utf-8"))
    table = config["pages"]
    warn_pct = config.get("warn_pct", WARN_PCT)
    measured = weights(site_dir)
    over, warned = [], []
    print(f"{'page':<44}{'gzip':>9}{'budget':>9}{'delta':>8}", file=out)
    for page, size in sorted(measured.items()):
        gz = size["gzip"]
        budget = table.get(page)
        if budget is None:
            over.append(f"{page}: no budget (run size_budget.py --write)")
            print(f"{page:<44}{gz:>9}{'-':>9}{'-':>8}", file=out)
            continue
        delta = gz - budget
        print(f"{page:<44}{gz:>9}{budget:>9}{delta:>+8}", file=out)
        if delta > budget * warn_pct / 100:
            over.append(f"{page}: {gz} gzip over {budget} by more than {warn_pct}%")
        elif delta > 0:
            warned.append(f"{page}: {gz} gzip over {budget} by {delta}")
    for page in sorted(set(table) - set(measured)):
        over.append(f"{page}: budgeted but not published any more (drop it)")
    print(
        f"{len(measured)} pages, {sum(s['gzip'] for s in measured.values())} gzip total"
    )
    for line in warned:
        print(f"warn: {line}", file=out)
    return over


def main(argv):
    if "--write" in argv:
        CONFIG.write_text(
            json.dumps(budgets(weights(ROOT / "site")), indent=2) + "\n",
            encoding="utf-8",
        )
        print(
            f"wrote {CONFIG} for {len(budgets(weights(ROOT / 'site'))['pages'])} pages"
        )
        return 0
    over = check(ROOT / "site", CONFIG)
    for line in over:
        print(line)
    print(f"{len(over)} size budget breaches")
    return 1 if over else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
