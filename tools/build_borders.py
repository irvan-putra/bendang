#!/usr/bin/env python3
"""Derive bendang's border layer from Cliopatria, clipped and simplified (#43).

Bendang's "Realms over time" draws nine realms' dots on an empty blue field. This tool derives the
coastlines and polities of the years that view plays (600 to 2024), from Cliopatria v0.2.2
(Seshat Global History Databank, CC BY 4.0), so the page can draw what the year looked like
underneath. The source atlas is 62.6 MB gzipped and 22 million vertices: right for a world atlas,
wrong for a game page with a size budget, so the layer here is clipped to a box round Indonesia and
its neighbours, simplified, and stored as change windows rather than one map per year.

    python3 tools/build_borders.py <cliopatria.geojson.zip> --out site/data-borders.js

The output carries the source release, the source file's SHA-256, the box and the simplification,
so a later run can be compared with it rather than replacing it silently.
"""

import argparse
import hashlib
import json
import math
import zipfile
from pathlib import Path

# The box round Indonesia and its neighbours: the Indian Ocean to the Pacific, China to Australia.
BOX = (90.0, -14.0, 145.0, 24.0)
# The earliest realm start we have (Kutai, 400), to the last year the view shows. The source has rows
# before 400 and they are not used: no realm of ours exists that early, and a layer that starts before
# the first realm invites reading it as history we are claiming (Irvan, 21 Dec 2026).
FROM_YEAR, TO_YEAR = 400, 2024
SIMPLIFY_DEG = (
    0.15  # about 28 km at the equator: half a 50 km tile, which is what the view needs
)
MIN_AREA = 0.6  # drop specks smaller than this many square degrees


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def rings_of(geom):
    """Every ring of a Polygon or MultiPolygon."""
    if geom.get("type") == "Polygon":
        return [geom["coordinates"][0]]
    if geom.get("type") == "MultiPolygon":
        return [poly[0] for poly in geom["coordinates"]]
    return []


def clip_ring(ring, box):
    """Sutherland-Hodgman clip of one ring against the box, as (xmin, ymin, xmax, ymax)."""
    xmin, ymin, xmax, ymax = box

    def clip_edge(points, inside, intersect):
        out = []
        if not points:
            return out
        prev = points[-1]
        for cur in points:
            if inside(cur):
                if not inside(prev):
                    out.append(intersect(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(intersect(prev, cur))
            prev = cur
        return out

    def ix_vertical(p, q, x):
        t = (x - p[0]) / (q[0] - p[0])
        return [x, p[1] + t * (q[1] - p[1])]

    def ix_horizontal(p, q, y):
        t = (y - p[1]) / (q[1] - p[1])
        return [p[0] + t * (q[0] - p[0]), y]

    pts = list(ring)
    pts = clip_edge(pts, lambda p: p[0] >= xmin, lambda p, q: ix_vertical(p, q, xmin))
    pts = clip_edge(pts, lambda p: p[0] <= xmax, lambda p, q: ix_vertical(p, q, xmax))
    pts = clip_edge(pts, lambda p: p[1] >= ymin, lambda p, q: ix_horizontal(p, q, ymin))
    pts = clip_edge(pts, lambda p: p[1] <= ymax, lambda p, q: ix_horizontal(p, q, ymax))
    return pts


def area_deg(ring):
    a = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i][0], ring[i][1]
        x2, y2 = ring[i + 1][0], ring[i + 1][1]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


def simplify(points, tol):
    """Douglas-Peucker, iteratively, on a ring."""
    if len(points) < 5:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a][0], points[a][1]
        bx, by = points[b][0], points[b][1]
        dx, dy = bx - ax, by - ay
        norm = math.hypot(dx, dy)
        best, bi = 0.0, -1
        for i in range(a + 1, b):
            px, py = points[i][0], points[i][1]
            if norm == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                d = abs(dy * (px - ax) - dx * (py - ay)) / norm
            if d > best:
                best, bi = d, i
        if best > tol and bi > 0:
            keep[bi] = True
            stack.append((a, bi))
            stack.append((bi, b))
    return [p for p, k in zip(points, keep, strict=True) if k]


def header(data, global_name):
    """The comment block the layer carries, written from the values in its own data."""
    return (
        "// bendang borders: the coastlines and polities of the years Realms over time plays, derived\n"
        "// from Cliopatria "
        + data["release"]
        + " (Seshat Global History Databank, CC BY 4.0, doi:"
        + data["doi"]
        + ")\n"
        "// by tools/build_borders.py on "
        + data["built"]
        + ". Source sha256 "
        + data["sha256"]
        + ".\n"
        "// Clipped to "
        + str(tuple(round(v, 3) for v in data["box"]))
        + ", simplified at "
        + str(data["simplifyDeg"])
        + " degrees, POLITY rows only, "
        + str(data["from"])
        + " to "
        + str(data["to"])
        + ".\n"
        "// Stored as change windows, not one map per year. Do not edit by hand.\n"
        "globalThis." + global_name + " = "
    )


def wrap(source, out, global_name):
    """Write the .js the page loads from the layer's JSON source (#86).

    The payload is the source's own text rather than a re-serialization of it, so wrapping a wrap
    is the same file byte for byte: the committed layer and the JSON beside it cannot drift, and a
    reader who wants the numbers reads the JSON instead of parsing the script.
    """
    text = Path(source).read_text().strip()
    data = json.loads(text)
    js = header(data, global_name) + text + ";\n"
    Path(out).write_text(js)
    print(
        json.dumps(
            {
                "source": str(source),
                "out": str(out),
                "polities": len(data["polities"]),
                "windows": len(data["windows"]),
                "bytes": len(js),
            }
        )
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "source", nargs="?", help="cliopatria.geojson.zip from the pinned release"
    )
    ap.add_argument(
        "--from-json",
        dest="from_json",
        help="the layer's JSON source: wrap it into the .js the page loads, instead of "
        "rebuilding the layer from the archive",
    )
    ap.add_argument("--out", default="site/data-borders.js")
    ap.add_argument("--release", default="v0.2.2")
    ap.add_argument("--doi", default="10.5281/zenodo.24518977")
    ap.add_argument("--concept-doi", default="10.5281/zenodo.13363120")
    ap.add_argument("--box", default=",".join(str(v) for v in BOX))
    ap.add_argument("--global", dest="global_name", default="BORDERS")
    ap.add_argument("--from-year", type=int, default=FROM_YEAR)
    ap.add_argument("--to-year", type=int, default=TO_YEAR)
    ap.add_argument("--simplify", type=float, default=SIMPLIFY_DEG)
    ap.add_argument("--min-area", type=float, default=MIN_AREA)
    ap.add_argument("--concept-recid", default="13363120")
    ap.add_argument(
        "--no-json",
        action="store_true",
        help="write only the .js: for a trial build whose layer is not the one that ships",
    )
    args = ap.parse_args()

    out = Path(args.out)
    if args.from_json:
        return wrap(args.from_json, out, args.global_name)
    if not args.source:
        ap.error(
            "give the Cliopatria archive, or --from-json for the layer's JSON source"
        )

    src = Path(args.source)
    file_hash = sha256_of(src)
    xmin, ymin, xmax, ymax = (float(v) for v in args.box.split(","))
    box = (xmin, ymin, xmax, ymax)
    simp_deg, min_area = args.simplify, args.min_area
    from_year, to_year = args.from_year, args.to_year

    kept, edges = [], set()
    with zipfile.ZipFile(src) as z:
        name = [n for n in z.namelist() if n.endswith(".geojson")][0]
        with z.open(name) as f:
            for raw in f:
                line = raw.strip().decode("utf-8")
                if not line.startswith('{ "type": "Feature"'):
                    continue
                if line.endswith(","):
                    line = line[:-1]
                try:
                    feat = json.loads(line)
                except json.JSONDecodeError:
                    continue
                p = feat.get("properties") or {}
                if p.get("Type") != "POLITY":
                    continue
                f0, f1 = int(p.get("FromYear", 0)), int(p.get("ToYear", 0))
                if f1 < from_year or f0 > to_year:
                    continue
                geom = feat.get("geometry")
                if not geom:
                    continue
                rings = []
                for ring in rings_of(geom):
                    xs = [pt[0] for pt in ring]
                    ys = [pt[1] for pt in ring]
                    if (
                        max(xs) < xmin
                        or min(xs) > xmax
                        or max(ys) < ymin
                        or min(ys) > ymax
                    ):
                        continue
                    clipped = clip_ring(ring, box)
                    if len(clipped) < 4:
                        continue
                    if clipped[0] != clipped[-1]:
                        clipped.append(clipped[0])
                    if area_deg(clipped) < min_area:
                        continue
                    simp = simplify(clipped, simp_deg)
                    if len(simp) < 4:
                        continue
                    rings.append([[round(x, 2), round(y, 2)] for x, y in simp])
                if not rings:
                    continue
                start = max(f0, from_year)
                end = min(f1, to_year)
                kept.append(
                    {
                        "n": p.get("Name", ""),
                        "a": start,
                        "b": end,
                        "r": rings,
                    }
                )
                edges.add(start)
                edges.add(end)

    edges = sorted(e for e in edges if from_year <= e <= to_year)
    windows = []
    for i, e in enumerate(edges):
        end = edges[i + 1] - 1 if i + 1 < len(edges) else to_year
        windows.append([e, end])

    rows = [[k["n"], k["a"], k["b"], k["r"]] for k in kept]
    data = {
        "built": __import__("datetime").date.today().isoformat(),
        "source": "Cliopatria",
        "release": args.release,
        "doi": args.doi,
        "conceptDoi": args.concept_doi,
        "conceptRecid": args.concept_recid,
        "sha256": file_hash,
        "licence": "CC BY 4.0, Seshat Global History Databank",
        "box": [round(v, 3) for v in box],
        "simplifyDeg": simp_deg,
        "from": from_year,
        "to": to_year,
        "windows": windows,
        "polities": rows,
    }
    payload = json.dumps(data, separators=(",", ":"))
    js = header(data, args.global_name) + payload + ";\n"
    out.write_text(js)
    if not args.no_json:
        out.with_suffix(".json").write_text(payload + "\n")
    verts = sum(len(ring) for _, _, _, rings in rows for ring in rings)
    print(
        json.dumps(
            {
                "polities": len(rows),
                "windows": len(windows),
                "vertices": verts,
                "bytes": len(js),
            }
        )
    )


if __name__ == "__main__":
    main()
