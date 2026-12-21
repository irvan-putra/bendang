// Builds site/data-far-holders.js: which far tiles historitory.com's peoples layer records a named
// people on, and in which years.
//   node tools/build_far_holders.js /tmp/hg --write
// The input is the dated chunks of the atlas's peoples layer (objects.under), as downloaded from
// the source. The output is derived data with the source's release, hash and licence beside it; the
// layer itself is never vendored.
// Irvan's decision of 21 December 2026: a far tile is held when the layer has a people there at the
// year being played, and nothing else holds a tile. So this tool answers exactly that question and
// writes nothing else: no share, no invented holder, no thinning.
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto");
const ROOT = path.join(__dirname, "..");
const dir = process.argv[2];
if (!dir || !fs.existsSync(dir))
  throw new Error("usage: build_far_holders.js <chunk dir> [--write]");
const write = process.argv.indexOf("--write") >= 0;

// The tile lattice, exactly as the game builds it.
const vm = require("vm");
const { loadFiles } = require("./core_sim.js");
const ctx = vm.createContext({});
loadFiles(ctx, [
  "data-map.js",
  "data-hexes.js",
  "data-world-tiles.js",
  "world-tiles.js",
]);
vm.runInContext(
  ";this.__t=(function(){var W=worldTilesBuild(HEXES,WLON,WORLD_TILES,2.875);return {n:W.n,n0:HEXES.length,lat:Array.from(W.lat),lon:Array.from(W.lon)};})()",
  ctx,
);
const T = ctx.__t;

// Tiles bucketed by whole degree, so a feature only tests the tiles near it.
const bucket = new Map();
for (let i = T.n0; i < T.n; i++) {
  const k = Math.floor(T.lat[i]) + "," + Math.floor(T.lon[i]);
  if (!bucket.has(k)) bucket.set(k, []);
  bucket.get(k).push(i);
}
function tilesIn(lat0, lat1, lon0, lon1) {
  const out = [];
  for (let a = Math.floor(lat0); a <= Math.floor(lat1); a++)
    for (let b = Math.floor(lon0); b <= Math.floor(lon1); b++) {
      const v = bucket.get(a + "," + b);
      if (v) for (const t of v) out.push(t);
    }
  return out;
}

// TopoJSON: a ring is a list of arc indices, each arc a run of deltas against the shared transform.
function ringPoints(arcs, idx, tr) {
  const [sx, sy] = tr.scale,
    [tx, ty] = tr.translate;
  const pts = [];
  let x = 0,
    y = 0;
  for (const a of idx) {
    const arc = arcs[a >= 0 ? a : ~a];
    const run = [];
    x = 0;
    y = 0;
    for (const [px, py] of arc) {
      x += px;
      y += py;
      run.push([x * sx + tx, y * sy + ty]);
    }
    if (a < 0) run.reverse();
    if (
      pts.length &&
      run.length &&
      pts[pts.length - 1][0] === run[0][0] &&
      pts[pts.length - 1][1] === run[0][1]
    )
      run.shift();
    for (const p of run) pts.push(p);
  }
  return pts;
}
function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      yi = ring[i][1],
      xj = ring[j][0],
      yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}
function inPoly(x, y, rings) {
  if (!rings.length || !inRing(x, y, rings[0])) return false;
  for (let i = 1; i < rings.length; i++)
    if (inRing(x, y, rings[i])) return false;
  return true;
}

const files = fs
  .readdirSync(dir)
  .filter((f) => /^dated_c_.*\.json$/.test(f))
  .sort();
if (!files.length) throw new Error("no dated chunks in " + dir);
const hash = crypto.createHash("sha256");
const hits = new Map();
let records = 0;
for (const f of files) {
  const raw = fs.readFileSync(path.join(dir, f));
  hash.update(f);
  hash.update(raw);
  const d = JSON.parse(raw.toString());
  const geoms = (d.objects.under || {}).geometries || [];
  for (const g of geoms) {
    const p = g.properties || {};
    // Only a named people can hold a tile: the layer writes its generic economy entries in lower
    // case ("farmers & foragers", "herders") and its peoples' names capitalized. A description
    // cannot name who holds a shore, so it is not a holder.
    const name = p.NAME || "";
    if (!name || name[0] !== name[0].toUpperCase()) continue;
    if (p.y0 == null || p.y1 == null) continue;
    const polys =
      g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : [];
    if (!polys.length) continue;
    const decoded = polys.map((poly) =>
      poly.map((ring) => ringPoints(d.arcs, ring, d.transform)),
    );
    const flat = decoded.flat(2);
    if (!flat.length) continue;
    records++;
    const lats = flat.map((q) => q[1]),
      lons = flat.map((q) => q[0]);
    for (const tile of tilesIn(
      Math.min(...lats),
      Math.max(...lats),
      Math.min(...lons),
      Math.max(...lons),
    )) {
      for (const rings of decoded)
        if (inPoly(T.lon[tile], T.lat[tile], rings)) {
          if (!hits.has(tile)) hits.set(tile, new Map());
          const per = hits.get(tile);
          if (!per.has(name)) per.set(name, []);
          per.get(name).push([p.y0, p.y1]);
          break;
        }
    }
  }
}

// One run of years per people per tile: the layer slices a people into many short dated pieces.
const names = [
  ...new Set([...hits.values()].flatMap((m) => [...m.keys()])),
].sort();
const index = new Map(names.map((n, i) => [n, i]));
const tiles = {};
let runs = 0;
for (const tile of [...hits.keys()].sort((a, b) => a - b)) {
  const rows = [];
  for (const [name, rs] of [...hits.get(tile).entries()].sort()) {
    rs.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [a, b] of rs) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    runs += merged.length;
    rows.push([index.get(name)].concat(...merged));
  }
  tiles[tile] = rows;
}

const head =
  "// #7 Far settlements: who holds a far tile, from historitory.com's peoples layer.\n" +
  "// Derived, not invented: a tile is held where the layer names a people on it, and the years are the\n" +
  "// years the layer records that people there. Nothing else holds a tile, and no share is picked.\n" +
  "// Source: historitory.com atlas v3, build 6f85772c75c5, built 2026-12-08, the dated peoples layer\n" +
  "// (objects.under) of " +
  files.length +
  " chunk files, " +
  records +
  " people records in all. The chunks as\n" +
  "// downloaded hash to " +
  hash.digest("hex") +
  " (sha256 over the sorted file names\n" +
  "// and their bytes). Licence: GPL-3.0, as the source publishes it, and this derived table is\n" +
  "// distributed under the same licence. Rebuild it with tools/build_far_holders.js.\n" +
  "// Shape: names[i] is a people's name as the layer writes it; tiles[tile] is a flat list of\n" +
  "// [name index, from year, to year, ...], one pair per run of years the layer records that people\n" +
  "// on that tile. Only tiles the layer covers appear.\n";
const body = "var FAR_HOLDERS = " + JSON.stringify({ names, tiles }) + ";\n";
const out = path.join(ROOT, "site", "data-far-holders.js");
if (write) fs.writeFileSync(out, head + body);
else process.stdout.write(head + body);
process.stderr.write(
  "tiles held " +
    Object.keys(tiles).length +
    ", names " +
    names.length +
    ", year runs " +
    runs +
    (write ? " -> " + out : "") +
    "\n",
);
