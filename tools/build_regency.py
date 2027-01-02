#!/usr/bin/env python3
"""Build site/data-regency.json from the district GeoJSON of dmxsan/indonesia-admin-boundaries,
which republishes Badan Informasi Geospasial (BIG) boundaries (Edisi Tahun 2026 Semester 1,
June 2026) under BIG's terms: credit BIG, no resale of the raw data, indicative boundaries are
not a legal reference. Usage:
python3 tools/build_regency.py /path/kab.json [/path/wilayah_penduduk.sql [gdp.json]]
Population: Kemendagri file (cahyadsn/wilayah, MIT), matched by regency code, then by name.
gdp.json: {"<code or name>": billion Rp} from the BPS regency PDRB tables.
Paths use the game's SVG coordinates (ll2xy), simplified with Douglas-Peucker. Area in km2 is
computed from the full-detail polygons (equirectangular, spherical).

The output is the table as data, not the script the page loads: tools/build_regency.js writes
site/data-regency.js from it, which is the side that can run prettier. The JSON names the
transform, because these are the game's map coordinates and not longitude and latitude."""

import json
import math
import re
import sys

WLON = [25.574645, -2418.5375, -24.677241, 157.7717]
TOL = 0.30


def xy(lo, la):
    return (WLON[0] * lo + WLON[1], WLON[2] * la + WLON[3])


def rdp(p, t):
    if len(p) < 3:
        return p
    a, b = p[0], p[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    best, bi = -1, 0
    for i in range(1, len(p) - 1):
        q = p[i]
        d = (
            math.hypot(q[0] - a[0], q[1] - a[1])
            if L == 0
            else abs(dy * (q[0] - a[0]) - dx * (q[1] - a[1])) / L
        )
        if d > best:
            best, bi = d, i
    if best <= t:
        return [a, b]
    return rdp(p[: bi + 1], t)[:-1] + rdp(p[bi:], t)


def ring_km2(r):
    R = 6371.0088
    s = 0
    for (x1, y1), (x2, y2) in zip(r, r[1:], strict=False):
        s += math.radians(x2 - x1) * (
            2 + math.sin(math.radians(y1)) + math.sin(math.radians(y2))
        )
    return abs(s) * R * R / 2


def polys(g):
    return g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]


def base(n):
    return re.sub(r"^(Kabupaten|Kab\.?|Kota)\s+", "", n).strip().lower()


pop = {}
popn = {}
if len(sys.argv) > 2:
    for m in re.finditer(
        r"\('(\d\d\.\d\d)','([^']*)','(\d+)','(\d+)','(\d+)'\)",
        open(sys.argv[2]).read(),
    ):
        pop[m[1]] = int(m[5])
        popn[(base(m[2]), m[2].startswith("Kota"))] = int(m[5])
gdp = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else {}
nomatch = []
out = []
missing = []
for f in json.load(open(sys.argv[1]))["features"]:
    p = f["properties"]
    g = f["geometry"]
    if not g:
        missing.append(str(p["WADMKK"]) + ", " + str(p["WADMPR"]))
        continue
    km = 0
    segs = []
    for poly in polys(g):
        km += ring_km2(poly[0]) - sum(ring_km2(h) for h in poly[1:])
        for ring in poly:
            q = [xy(*c[:2]) for c in ring]
            if ring_km2(ring) < 4 and len(poly) == 1 and len(polys(g)) > 1:
                continue
            s = rdp(q, TOL)
            if len(s) < 4:
                continue
            segs.append(
                "M" + "L".join("{:.1f} {:.1f}".format(*c) for c in s[:-1]) + "Z"
            )
    if not segs:  # only tiny islands (Kepulauan Seribu): keep them unsimplified
        for poly in polys(g):
            q = [xy(*c[:2]) for c in poly[0]]
            if len(q) >= 4:
                segs.append(
                    "M" + "L".join("{:.1f} {:.1f}".format(*c) for c in q[:-1]) + "Z"
                )
    if not segs:
        continue
    code = p["KDPKAB"]
    kota = code[3:5] >= "71"
    pv = pop.get(code) or popn.get((base(p["WADMKK"]), kota))
    if pop and pv is None:
        nomatch.append(p["WADMKK"])
    gp = gdp.get(code)
    if gp is None:
        gp = gdp.get(p["WADMKK"]) or gdp.get(p["WADMKK"] + "|" + p["WADMPR"])
    out.append([p["WADMKK"], p["WADMPR"], round(km), "".join(segs), pv, gp])


# What the paths are in. The game draws on a plate-carree board and every vertex has been through
# ll2xy, so these are not longitude and latitude and the source says so rather than leaving a
# reader to find out by drawing them on a map.
TRANSFORM = (
    "game map coordinates: each vertex is ll2xy(lon, lat) with WLON from site/data-map.js, "
    "not longitude and latitude"
)

with open("site/data-regency.json", "w") as fh:
    json.dump(
        {"transform": TRANSFORM, "missing": missing, "rows": out},
        fh,
        separators=(",", ":"),
    )
    fh.write("\n")
print(len(out), "regencies,", len(missing), "missing; no population:", nomatch)
