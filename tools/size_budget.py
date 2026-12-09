#!/usr/bin/env python3
"""Size budget for the start page: raw and gzip bytes per loaded file, plus the total.

Budgets live in tools/size_budget.json. Default mode measures site/index.html and every
script and stylesheet it loads, prints the table, and fails when a file, an unlisted
file, or the total is over budget. `--write` refreshes the budgets from today's sizes
plus a small headroom, so normal edits fit but real growth is caught.
"""

import gzip
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = Path(__file__).with_name("size_budget.json")
HEADROOM_PCT = 5
REF = re.compile(r'<script[^>]*src="([^"]+)"|<link[^>]*href="([^"]+)"')


def loaded_files(site_dir):
    """index.html plus every script and stylesheet it references, in order."""
    html = (site_dir / "index.html").read_text(encoding="utf-8")
    names = [a or b for a, b in REF.findall(html)]
    return ["index.html"] + names


def measure(path):
    """(raw bytes, gzip bytes) of one file, with a deterministic gzip header."""
    data = path.read_bytes()
    return len(data), len(gzip.compress(data, compresslevel=9, mtime=0))


def budgets(sizes, headroom_pct):
    """Budget table from measured sizes: each number plus headroom, rounded up."""

    def cap(n):
        return math.ceil(n * (1 + headroom_pct / 100))

    files = {name: {"raw": cap(r), "gzip": cap(g)} for name, (r, g) in sizes.items()}
    total = {
        "raw": cap(sum(r for r, _ in sizes.values())),
        "gzip": cap(sum(g for _, g in sizes.values())),
    }
    return {"headroom_pct": headroom_pct, "files": files, "total": total}


def check(site_dir, config_path, out=sys.stdout):
    """Print the size table and return the list of budget breaches."""
    config = json.loads(config_path.read_text(encoding="utf-8"))
    rows, over = [], []
    total_raw = total_gzip = 0
    for name in loaded_files(site_dir):
        raw, gz = measure(site_dir / name)
        total_raw += raw
        total_gzip += gz
        cap = config["files"].get(name)
        if cap is None:
            over.append(f"{name}: no budget (run size_budget.py --write)")
            rows.append((name, raw, "-", gz, "-"))
            continue
        rows.append((name, raw, cap["raw"], gz, cap["gzip"]))
        if raw > cap["raw"] or gz > cap["gzip"]:
            over.append(
                f"{name}: {raw} raw / {gz} gzip over {cap['raw']} / {cap['gzip']}"
            )
    rows.append(
        (
            "TOTAL",
            total_raw,
            config["total"]["raw"],
            total_gzip,
            config["total"]["gzip"],
        )
    )
    if total_raw > config["total"]["raw"] or total_gzip > config["total"]["gzip"]:
        over.append(f"total: {total_raw} raw / {total_gzip} gzip over budget")
    print(f"{'file':<34}{'raw':>9}{'budget':>9}{'gzip':>9}{'budget':>9}", file=out)
    for name, raw, cap_r, gz, cap_g in rows:
        print(f"{name:<34}{raw:>9}{cap_r:>9}{gz:>9}{cap_g:>9}", file=out)
    return over


def main(argv):
    if "--write" in argv:
        sizes = {
            name: measure(ROOT / "site" / name) for name in loaded_files(ROOT / "site")
        }
        CONFIG.write_text(json.dumps(budgets(sizes, HEADROOM_PCT), indent=2) + "\n")
        print(f"wrote {CONFIG} with {HEADROOM_PCT}% headroom")
        return 0
    over = check(ROOT / "site", CONFIG)
    for line in over:
        print(line)
    print(f"{len(over)} size budget breaches")
    return 1 if over else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
