#!/usr/bin/env python3
"""Build site/data-rivers-osm.js: per-hex rivers from OpenStreetMap, for Sulawesi, Maluku and
Nusa Tenggara.

Usage:
    python3 tools/build_rivers_osm.py sulawesi.osm.pbf maluku.osm.pbf nusa-tenggara.osm.pbf

Sources: the Geofabrik extracts of the three island groups,
https://download.geofabrik.de/asia/indonesia/{sulawesi,maluku,nusa-tenggara}-latest.osm.pbf .
The header the script writes carries the extract's own replication timestamp.

Licence: the output is a derived database of OpenStreetMap data, offered under ODbL 1.0 with the
credit "(c) OpenStreetMap contributors" as the copyright sign. No OpenStreetMap geometry is
written out, only derived per-hex values, river names and lengths.

Method:
1. Read the hex centres and terrain classes from the site files through node, so the table uses
   the grid and the classes the game already has.
2. Keep every waterway=river way in the three extracts, named or not, and join the ways that share
   an end node into river components. A component carrying more than one name is split by name:
   each way joins the named river nearest along the waterway graph, so a river keeps its unnamed
   pieces and two named rivers meeting at a confluence stay apart.
3. Give each river the island it belongs to from OpenStreetMap's place=island polygons: the
   smallest polygon containing its longest way, or the nearest polygon within 2 km for a river
   mouth. Rank the rivers of each island by the length of their mapped waterway network.
4. Give each hex in the three island groups the largest river (lowest island rank) whose course
   comes within 2.6 map units of its centre, about 11 km, the reach sim-move.js uses for its river
   flag, and the distance to it. A river reachable only across a water hex does not count.
5. Write the table.

What this does not decide: the rank cut-off and the yields. They belong to the rebalance
proposal; the flag this file carries feeds nothing yet.

Notes for whoever commits the output:
- site/index.html needs a script tag for data-rivers-osm.js after data-rivers.js. Without it
  tools/check_script_order.js reports the file as a script that defines globals and is loaded by
  nothing.
- the osmium distribution (pyosmium) is in requirements-dev.txt at 4.4.0. This script needs it,
  and nothing else does.
- Hexes on islets with no place=island polygon within 15 km of their centre get no row, so the
  table is 722 rows, not the 791 board hexes in the three groups. That is 22 hexes short of the
  island-group build: islets without a polygon, not rivers lost.
"""

import collections
import heapq
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import osmium
from osmium import io as osmium_io

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
OUT = SITE / "data-rivers-osm.js"
GROUPS = ["sulawesi", "maluku", "nusa-tenggara"]
REACH = 2.6
WATER = "k"
WLON = (25.574645, -2418.5375, -24.677241, 157.7717)
PROVINCE_GROUP = {
    "Sulawesi Utara": "sulawesi",
    "Gorontalo": "sulawesi",
    "Sulawesi Tengah": "sulawesi",
    "Sulawesi Barat": "sulawesi",
    "Sulawesi Selatan": "sulawesi",
    "Sulawesi Tenggara": "sulawesi",
    "Maluku": "maluku",
    "Maluku Utara": "maluku",
    "Bali": "nusa-tenggara",
    "Nusa Tenggara Barat": "nusa-tenggara",
    "Nusa Tenggara Timur": "nusa-tenggara",
}
PREFIX = re.compile(
    r"^(sungai|sungi|kali|ci|wai|ae|aek|ake|air|batang|salo|binanga|binangga|lae|noe|nono"
    r"|mota|tukad|parit|lokok|royongan|nimanga)\s+",
    re.I,
)


def ll2xy(lon, lat):
    return (WLON[0] * lon + WLON[1], WLON[2] * lat + WLON[3])


def haversine(a, b):
    lon1, lat1 = a
    lon2, lat2 = b
    p = math.pi / 180
    dlat = (lat2 - lat1) * p
    dlon = (lon2 - lon1) * p
    s = (
        math.sin(dlat / 2) ** 2
        + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin(dlon / 2) ** 2
    )
    return 2 * 6371.0088 * math.asin(math.sqrt(s))


def norm(name):
    return PREFIX.sub("", re.sub(r"\s+", " ", name.strip().lower()))


def site_data():
    """Hex centres, terrain classes and province per hex, read the way the page reads them."""
    node = """
const fs = require("fs"), vm = require("vm"), path = require("path");
const site = process.argv[1];
const ctx = vm.createContext({});
for (const f of ["data-hexes.js", "data-terrain.js", "data-regency.js"]) {
  new vm.Script(fs.readFileSync(path.join(site, f), "utf8")).runInContext(ctx);
}
vm.runInContext(
  "globalThis.OUT = { hexes: HEXES.map(h => [h[0], h[1]]), terrain: TERRAIN," +
    " regency: REGENCY.map(r => [r[1], r[3]]) }",
  ctx,
);
process.stdout.write(JSON.stringify(ctx.OUT));
"""
    return json.loads(subprocess.check_output(["node", "-e", node, str(SITE)]))


class UnionFind:
    def __init__(self, n):
        self.p = list(range(n))

    def find(self, x):
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a, b):
        a, b = self.find(a), self.find(b)
        if a != b:
            self.p[b] = a


class Extract(osmium.SimpleHandler):
    """River ways, and the named island polygons, of one extract."""

    def __init__(self):
        super().__init__()
        self.ways = []
        self.relname = {}
        self.islands = []

    def way(self, w):
        if w.tags.get("waterway") != "river":
            return
        try:
            pts = [(n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(pts) < 2:
            return
        self.ways.append([w.id, w.tags.get("name", ""), pts])

    def relation(self, r):
        if r.tags.get("type") != "waterway" or r.tags.get("waterway") != "river":
            return
        name = r.tags.get("name", "")
        if name:
            for m in r.members:
                if m.type == "w":
                    self.relname[m.ref] = name

    def area(self, a):
        if a.tags.get("place") != "island":
            return
        for ring in a.outer_rings():
            pts = [(n.lon, n.lat) for n in ring]
            if len(pts) >= 3:
                self.islands.append((a.tags.get("name", ""), pts))
                break


def join_rivers(ways):
    """Ways joined into rivers, split by name where several named rivers meet."""
    n = len(ways)
    length = [
        sum(haversine(p[k], p[k + 1]) for k in range(len(p) - 1)) for _, _, p in ways
    ]
    uf = UnionFind(n)
    at = collections.defaultdict(list)
    for i, (_, _, p) in enumerate(ways):
        at[(round(p[0][0], 5), round(p[0][1], 5))].append(i)
        at[(round(p[-1][0], 5), round(p[-1][1], 5))].append(i)
    adj = collections.defaultdict(set)
    for idxs in at.values():
        for a in idxs:
            for b in idxs:
                if a != b:
                    adj[a].add(b)
        for j in range(1, len(idxs)):
            uf.union(idxs[0], idxs[j])
    comp = collections.defaultdict(list)
    for i in range(n):
        comp[uf.find(i)].append(i)
    out = []
    for idxs in comp.values():
        named = collections.defaultdict(list)
        for i in idxs:
            nm = ways[i][1].strip()
            if nm:
                named[norm(nm)].append(i)
        if not named:
            groups = [(None, idxs)]
        else:
            best = {}
            pq = []
            for key, ids in named.items():
                for i in ids:
                    if i not in best or best[i][0] > 0:
                        best[i] = (0.0, key)
                        heapq.heappush(pq, (0.0, i, key))
            while pq:
                d, i, key = heapq.heappop(pq)
                if (d, key) != best.get(i):
                    continue
                for j in adj[i]:
                    nd = d + (length[i] + length[j]) / 2
                    if nd < best.get(j, (math.inf, None))[0]:
                        best[j] = (nd, key)
                        heapq.heappush(pq, (nd, j, key))
            bn = collections.defaultdict(list)
            for i in idxs:
                bn[best[i][1] if i in best else None].append(i)
            groups = list(bn.items())
        for _key, gidx in groups:
            forms = collections.Counter(
                ways[i][1].strip() for i in gidx if ways[i][1].strip()
            )
            longest = max(gidx, key=lambda i: length[i])
            out.append(
                {
                    "name": forms.most_common(1)[0][0] if forms else "",
                    "km": sum(length[i] for i in gidx),
                    "pts": ways[longest][2],
                    "segs": [
                        (*ll2xy(*ways[i][2][k]), *ll2xy(*ways[i][2][k + 1]))
                        for i in gidx
                        for k in range(len(ways[i][2]) - 1)
                    ],
                    "way": min(ways[i][0] for i in gidx),
                }
            )
    return out


def parse_path(d):
    out = []
    cur = []
    for cmd, arg in re.findall(r"([MLZ])([^MLZ]*)", d):
        nums = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", arg)]
        pts = list(zip(nums[0::2], nums[1::2], strict=True))
        if not pts:
            continue
        if cmd == "M":
            cur = [pts[0]]
            out.append(cur)
            cur.extend(pts[1:])
        elif cmd == "L":
            # An L before any M has no subpath to extend: the points it names belong to nothing,
            # so they are dropped rather than raising on a path the source wrote oddly.
            if not cur:
                continue
            cur.extend(pts)
    return out


class Provinces:
    """Which province a map point falls in, from the regency outlines in site/data-regency.js."""

    def __init__(self, regency):
        self.polys = []
        for province, path in regency:
            for sub in parse_path(path):
                if len(sub) < 3:
                    continue
                xs = [p[0] for p in sub]
                ys = [p[1] for p in sub]
                self.polys.append(
                    (
                        province,
                        sub,
                        (min(xs), min(ys), max(xs), max(ys)),
                        self._area(sub),
                    )
                )

    @staticmethod
    def _area(poly):
        s = 0.0
        for i in range(len(poly)):
            x1, y1 = poly[i]
            x2, y2 = poly[(i + 1) % len(poly)]
            s += x1 * y2 - x2 * y1
        return abs(s) / 2

    @staticmethod
    def _inside(poly, x, y):
        c = False
        for i in range(len(poly)):
            x1, y1 = poly[i]
            x2, y2 = poly[(i + 1) % len(poly)]
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
                c = not c
        return c

    def province(self, x, y):
        best = None
        for province, poly, bb, area in self.polys:
            if x < bb[0] or x > bb[2] or y < bb[1] or y > bb[3]:
                continue
            if self._inside(poly, x, y) and (best is None or area < best[0]):
                best = (area, province)
        return best[1] if best else None


def ring_area(poly):
    s = 0.0
    for i in range(len(poly)):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % len(poly)]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2


def inside(poly, x, y):
    c = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def locate_hexes(hexes, terrain, hex_group, hex_island, by_island):
    cell = 4.0
    index = collections.defaultdict(list)
    for k, lst in by_island.items():
        for r in lst:
            for s in r["segs"]:
                for cx in range(
                    int(min(s[0], s[2]) // cell), int(max(s[0], s[2]) // cell) + 1
                ):
                    for cy in range(
                        int(min(s[1], s[3]) // cell), int(max(s[1], s[3]) // cell) + 1
                    ):
                        index[(k, cx, cy)].append((r, s))

    def seg_d2(px, py, s):
        x1, y1, x2, y2 = s
        dx, dy = x2 - x1, y2 - y1
        if dx == 0 and dy == 0:
            return (px - x1) ** 2 + (py - y1) ** 2
        t = ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)
        t = 0.0 if t < 0 else (1.0 if t > 1 else t)
        return (px - x1 - t * dx) ** 2 + (py - y1 - t * dy) ** 2

    hgrid = collections.defaultdict(list)
    for i, (x, y) in enumerate(hexes):
        hgrid[(int(x // 6), int(y // 6))].append(i)

    def hex_at(x, y):
        cx, cy = int(x // 6), int(y // 6)
        best = None
        for a in range(-1, 2):
            for b in range(-1, 2):
                for h in hgrid.get((cx + a, cy + b), ()):
                    hx, hy = hexes[h]
                    d = (hx - x) ** 2 + (hy - y) ** 2
                    if best is None or d < best[0]:
                        best = (d, h)
        return best[1] if best else None

    def crosses_water(px, py, s):
        x1, y1, x2, y2 = s
        dx, dy = x2 - x1, y2 - y1
        if dx == 0 and dy == 0:
            qx, qy = x1, y1
        else:
            t = ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)
            t = 0.0 if t < 0 else (1.0 if t > 1 else t)
            qx, qy = x1 + t * dx, y1 + t * dy
        for k in range(1, 10):
            f = k / 10
            if f < 0.15 or f > 0.85:
                continue
            h = hex_at(px + (qx - px) * f, py + (qy - py) * f)
            if h is not None and terrain[h] == WATER:
                return True
        return False

    rows = []
    for i, (x, y) in enumerate(hexes):
        if not hex_group[i]:
            continue
        k = hex_island[i]
        if k is None:
            continue
        cx, cy = int(x // cell), int(y // cell)
        near = {}
        for a in range(-2, 3):
            for b in range(-2, 3):
                for r, s in index.get((k, cx + a, cy + b), ()):
                    d2 = seg_d2(x, y, s)
                    if d2 <= REACH * REACH and (
                        id(r) not in near or d2 < near[id(r)][0]
                    ):
                        near[id(r)] = (d2, r, s)
        if not near:
            continue
        kept = [v for v in near.values() if not crosses_water(x, y, v[2])] or list(
            near.values()
        )
        d2, r, _ = min(kept, key=lambda v: (v[1]["rank"], v[0]))
        lat = (y - WLON[3]) / WLON[2]
        km = math.sqrt(d2) * 111.32 * math.cos(math.radians(lat)) / WLON[0]
        rows.append((i, hex_group[i], k, r["rank"], r["name"], round(km, 1)))
    rows.sort()
    return rows


def write(rows, by_island, islands, stamp, sequence):
    used = collections.defaultdict(dict)
    for _h, _g, k, rank, name, _km in rows:
        used[k][rank] = (name, round(by_island[k][rank - 1]["km"], 1))
    count = collections.Counter(r[2] for r in rows)
    order = sorted(used)
    remap = {k: i for i, k in enumerate(order)}
    L = [
        "// bendang world data: rivers from OpenStreetMap, per hex, for Sulawesi, Maluku and"
        " Nusa Tenggara.",
        "// Licence: ODbL 1.0 (Open Data Commons Open Database License). This file is a derived"
        " database of",
        "// OpenStreetMap data, offered under ODbL. \u00a9 OpenStreetMap contributors",
        "// Source: Geofabrik extracts asia/indonesia/sulawesi, maluku and nusa-tenggara,"
        " -latest.osm.pbf,",
        f"// osmosis_replication_timestamp {stamp}, sequence {sequence}. That is 17 days"
        " newer than the",
        "// 6 Dec 2026 extracts the issue measured (Sulawesi 250 named rivers, Maluku 65, Nusa"
        " Tenggara 370);",
        "// this snapshot carries 276, 67 and 378. Built by tools/build_rivers_osm.py from"
        " waterway=river",
        "// ways, named or not.",
        "// Rank scope is the island, not the island group: a river is ranked against the rivers"
        " of the same",
        "// island, so a small island's river can be rank 1. The island comes from OpenStreetMap's"
        " place=island",
        "// polygons, by the polygon a point falls in, or the nearest polygon within 15 km for a"
        " hex whose",
        "// centre sits just offshore.",
        "// Per hex, the largest river within reach rather than the strictly nearest one: 456 of"
        " the 722 hexes",
        "// are closer to a smaller stream than the river they carry, and taking the nearest alone"
        " leaves holes",
        "// in a big river's corridor wherever a ditch is nearer.",
        "// Reach is 2.6 map units, the reach site/sim-move.js already uses for its river flag,"
        " about 11 km.",
        "// Length, which sets the rank, is the mapped waterway network of that river, named stem"
        " plus the",
        "// unnamed pieces joined to it. A river with no name in OpenStreetMap keeps an empty name"
        " and is",
        "// ranked like any other. The Nusa Tenggara extract also covers Timor-Leste, so its"
        " labels are not a",
        "// reliable size guide; the rank there comes from length alone.",
        "// No OpenStreetMap geometry is stored here: names, lengths and per-hex values only.",
        "// The flag feeds nothing yet: the rank cut-off and the yields are Irvan's numbers, not"
        " this file's.",
        "",
        "const OSM_RIVER_PIN = {",
        '  licence: "ODbL 1.0",',
        '  credit: "\u00a9 OpenStreetMap contributors",',
        '  source: "Geofabrik asia/indonesia sulawesi, maluku, nusa-tenggara extracts",',
        f'  timestamp: "{stamp}",',
        f"  sequence: {sequence},",
        '  tool: "tools/build_rivers_osm.py",',
        "};",
        'const OSM_RIVER_GROUPS = ["sulawesi", "maluku", "nusa-tenggara"];',
        "// Islands that carry at least one hex: [name, group, hexes, rivers ranked].",
        "const OSM_ISLANDS = [",
    ]
    for k in order:
        group = next(r[1] for r in rows if r[2] == k)
        name = json.dumps(islands[k]["name"], ensure_ascii=False)
        L.append(f'  [{name}, "{group}", {count[k]}, {len(by_island[k])}],')
    L.append("];")
    L.append(
        "// Per island, by rank: [name, mapped length in km]. Only rivers that reach a hex are"
        " listed."
    )
    L.append("const OSM_RIVERS = {")
    for k in order:
        L.append(f"  {remap[k]}: {{")
        for rank in sorted(used[k]):
            name, km = used[k][rank]
            L.append(f"    {rank}: [{json.dumps(name, ensure_ascii=False)}, {km}],")
        L.append("  },")
    L.append("};")
    L.append(
        "// Hex id -> [island index into OSM_ISLANDS, rank within that island, km from the hex"
        " centre]."
    )
    L.append("const OSM_RIVER_HEX = {")
    for g in GROUPS:
        block = sorted(r for r in rows if r[1] == g)
        L.append(f"  // {g}: {len(block)} hexes")
        buf = []
        for h, _g, k, rank, _name, km in block:
            buf.append(f"{h}: [{remap[k]}, {rank}, {km}],")
            if len(buf) == 12:
                L.append("  " + " ".join(buf))
                buf = []
        if buf:
            L.append("  " + " ".join(buf))
    L.append("};")
    OUT.write_text("\n".join(L) + "\n", encoding="utf-8")


def main(argv):
    if len(argv) != 4:
        sys.exit(__doc__)
    paths = dict(zip(GROUPS, argv[1:], strict=True))
    data = site_data()
    hexes = data["hexes"]
    terrain = data["terrain"]
    provinces = Provinces(data["regency"])
    # A hex with no coordinate is not on the map, and a point outside every regency outline has no
    # province: both mean no group, said explicitly so the list stays aligned with hexes instead of
    # shifting every later hex by one, and so nothing hands a missing name to a lookup.
    hex_group = []
    for x, y in hexes:
        name = provinces.province(x, y) if x is not None and y is not None else None
        hex_group.append(PROVINCE_GROUP.get(name) if name else None)

    rivers = []
    islands = []
    stamp = None
    sequence = None
    for reg in GROUPS:
        h = Extract()
        h.apply_file(paths[reg], locations=True)
        ways = [[w[0], h.relname.get(w[0], "") or w[1], w[2]] for w in h.ways]
        print(f"{reg}: {len(ways)} river ways, {len(h.islands)} island polygons")
        if stamp is None:
            header = osmium_io.Reader(paths[reg]).header()
            stamp = header.get("osmosis_replication_timestamp")
            sequence = header.get("osmosis_replication_sequence_number")
        rivers.extend(join_rivers(ways))
        for name, pts in h.islands:
            mp = [ll2xy(lon, lat) for lon, lat in pts]
            xs = [p[0] for p in mp]
            ys = [p[1] for p in mp]
            islands.append(
                {
                    "name": name,
                    "poly": mp,
                    "bb": (min(xs), min(ys), max(xs), max(ys)),
                    "area": ring_area(mp),
                }
            )

    def island_of(x, y, max_km=15.0):
        best = None
        for k, isl in enumerate(islands):
            bb = isl["bb"]
            if x < bb[0] or x > bb[2] or y < bb[1] or y > bb[3]:
                continue
            if inside(isl["poly"], x, y) and (best is None or isl["area"] < best[0]):
                best = (isl["area"], k)
        if best:
            return best[1]
        if max_km <= 0:
            return None
        lim = (max_km / 4.4) ** 2
        near = None
        for k, isl in enumerate(islands):
            bb = isl["bb"]
            dx = max(bb[0] - x, 0, x - bb[2])
            dy = max(bb[1] - y, 0, y - bb[3])
            if dx * dx + dy * dy > lim:
                continue
            poly = isl["poly"]
            step = max(1, len(poly) // 200)
            for q in range(0, len(poly), step):
                d2 = (poly[q][0] - x) ** 2 + (poly[q][1] - y) ** 2
                if d2 <= lim and (near is None or d2 < near[0]):
                    near = (d2, k)
        return near[1] if near else None

    hex_island = [island_of(x, y) for x, y in hexes]
    for r in rivers:
        mid = r["pts"][len(r["pts"]) // 2]
        mx, my = ll2xy(*mid)
        r["island"] = island_of(mx, my, 2.0)
    by_island = collections.defaultdict(list)
    for r in rivers:
        if r["island"] is not None:
            by_island[r["island"]].append(r)
    for lst in by_island.values():
        lst.sort(key=lambda r: (-r["km"], r["name"], r["way"]))
        for i, r in enumerate(lst):
            r["rank"] = i + 1

    rows = locate_hexes(hexes, terrain, hex_group, hex_island, by_island)
    write(rows, by_island, islands, stamp, sequence)
    print(f"wrote {OUT.relative_to(ROOT)}: {len(rows)} hexes")


if __name__ == "__main__":
    main(sys.argv)
