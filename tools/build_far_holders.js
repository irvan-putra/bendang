const { strykerContext } = require("./stryker_context.js");
// Builds the far-holder tables from historitory.com's atlas: which tiles the source records a
// holder on, and in which years.
//   node tools/build_far_holders.js --layer peoples  /tmp/hg --out site/data-far-holders.js  --write
//   node tools/build_far_holders.js --layer polities /tmp/hg --out site/data-far-polities.js --write --from-year 1990
// Two layers, two licences, two files: the peoples layer is GPL-3.0 and the polities layer is
// CC BY 4.0, so each derived table carries its own notice, its own source release and its own hash.
// Irvan's decision of 22 December 2026: a far tile is held by whatever the layer records there at
// the year being played, empire, kingdom, tribe, people or country alike, on the name alone. So this
// tool answers exactly that and writes nothing else: no share, no invented holder, no thinning.
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto");
// The inside test lives with the page's own copy, so there is one definition: the file sets it on
// globalThis when it is loaded, whether that is a browser or this builder.
require("../site/geo-ring.js");
const inRing = globalThis.inRing;
const vm = require("vm");
const ROOT = path.join(__dirname, "..");

function arg(name, dflt) {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--")
    ? process.argv[i + 1]
    : dflt;
}

// The chunk's own names for the two layers: the peoples layer is written under "under".
const OBJECT_KEY = { peoples: "under", polities: "polities" };

// The source release both tables are derived from: the atlas build and the day it was published.
const SOURCE_BUILD = "6f85772c75c5";
const SOURCE_BUILT = "2026-12-08";

const LAYER_OUT = {
  peoples: "site/data-far-holders.js",
  polities: "site/data-far-polities.js",
};

/**
 * Where the table goes: the file the site loads for that layer when the caller names none. Its own
 * default is tested from tools/build_tools_tests.js, the way the other builders' destinations are.
 * @param {string} layer peoples or polities
 * @param {string} [given] the destination the caller named
 * @returns {string} the destination to write, absolute
 */
function outPath(layer, given) {
  return path.resolve(ROOT, given || LAYER_OUT[layer]);
}

/**
 * The tile lattice, exactly as the game builds it, bucketed by whole degree so a feature only
 * tests the tiles near it.
 * @returns {{T: object, bucket: Map<string, number[]>}} the board and its buckets
 */
function board() {
  const ctx = strykerContext({});
  require("./core_sim.js").loadFiles(ctx, [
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
  const bucket = new Map();
  for (let i = T.n0; i < T.n; i++) {
    const k = Math.floor(T.lat[i]) + "," + Math.floor(T.lon[i]);
    if (!bucket.has(k)) bucket.set(k, []);
    bucket.get(k).push(i);
  }
  return { T, bucket };
}

// TopoJSON: a ring is a list of arc indices, each arc a run of deltas against the shared transform.
// Arcs are decoded once per chunk, since neighbouring features share them.
function ringPoints(cache, arcs, idx, tr) {
  const pts = [];
  for (const a of idx) {
    const key = a >= 0 ? a : ~a;
    let run = cache.get(key);
    if (!run) {
      let x = 0,
        y = 0;
      run = [];
      for (const pt of arcs[key]) {
        x += pt[0];
        y += pt[1];
        run.push([x * tr.sx + tr.tx, y * tr.sy + tr.ty]);
      }
      cache.set(key, run);
    }
    const r = a < 0 ? run.slice().reverse() : run;
    let start = 0;
    if (
      pts.length &&
      r.length &&
      pts[pts.length - 1][0] === r[0][0] &&
      pts[pts.length - 1][1] === r[0][1]
    )
      start = 1;
    for (let i = start; i < r.length; i++) pts.push(r[i]);
  }
  return pts;
}
function box(ring) {
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const p of ring) {
    if (p[0] < x0) x0 = p[0];
    if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[1] > y1) y1 = p[1];
  }
  return [x0, x1, y0, y1];
}
/** Whether a point is inside a box: [x0, x1, y0, y1]. */
function inBox(b, x, y) {
  return x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3];
}
function inPolygon(x, y, rings, boxes) {
  if (!rings.length) return false;
  if (!inBox(boxes[0], x, y) || !inRing(x, y, rings[0])) return false;
  // A ring after the first is a hole: a point inside one is outside the polygon.
  for (let i = 1; i < rings.length; i++)
    if (inBox(boxes[i], x, y) && inRing(x, y, rings[i])) return false;
  return true;
}

/**
 * The comment block a table carries: what it is made of, under which licence, and what shape it has.
 * Every value it names comes from the table's own meta, so a wrap of the JSON source (#86) writes the
 * same header as the build that made the JSON.
 * @param {{layer: string, build: string, built: string, objectKey: string, used: number,
 *   records: number, hash: string, fromYear: number}} m the table's meta
 */
function headOf(m) {
  const licence =
    m.layer === "peoples"
      ? "// Licence: GPL-3.0, as the source publishes the peoples layer; this derived table is\n" +
        "// distributed under the same licence."
      : "// Licence: CC BY 4.0, as the source publishes the polities layer; this derived table is\n" +
        "// distributed under the same licence, credited to historitory.com.";
  return (
    "// #7 Far settlements: who holds a far tile, from historitory.com's " +
    m.layer +
    " layer.\n" +
    "// Derived, not invented: a tile is held where the layer records a named holder on it, and the\n" +
    "// years are the years the layer records that holder there. Nothing else holds a tile.\n" +
    "// Source: historitory.com atlas v3, build " +
    m.build +
    ", built " +
    m.built +
    ", the dated " +
    m.layer +
    " layer\n" +
    "// (objects." +
    m.objectKey +
    ") of the " +
    m.used +
    " chunk files that carry it" +
    (m.fromYear > -100000 ? ", from " + m.fromYear + " on" : "") +
    ", " +
    m.records +
    "\n// holder records in all. The chunks as downloaded hash to " +
    m.hash +
    "\n// (sha256 over the sorted file names and their bytes).\n" +
    licence +
    "\n" +
    "// Rebuild it with tools/build_far_holders.js.\n" +
    "// Shape: names[i] is a holder's name as the layer writes it; tiles[tile] is a flat list of\n" +
    "// [name index, from year, to year, ...], one pair per run of years the layer records that holder\n" +
    "// on that tile. Only tiles the layer covers appear.\n"
  );
}

/**
 * Write the table from its JSON source: the meta names the header, names and tiles are the table.
 * The payload is serialized from the parsed source, so a wrap of a wrap is the same file.
 * @param {string} source the JSON source's path
 * @param {string} out where the table goes
 */
function wrap(source, out) {
  const doc = JSON.parse(fs.readFileSync(source, "utf8"));
  const m = doc.meta;
  const body =
    "var FAR_HOLDERS_" +
    m.layer.toUpperCase() +
    " = " +
    JSON.stringify({ names: doc.names, tiles: doc.tiles }) +
    ";\n";
  fs.writeFileSync(out, headOf(m) + body);
  return {
    stats: {
      tiles: Object.keys(doc.tiles).length,
      names: doc.names.length,
      used: m.used,
      records: m.records,
    },
    body,
  };
}

/**
 * Build one layer's table from the atlas chunks in a directory.
 * @param {{dir: string, layer: string, fromYear?: number, board?: object}} opts the chunk
 *   directory, the layer, the first year to record, and the board (the site's when absent)
 * @returns {{head: string, body: string, stats: object}} the file's two halves and what was
 *   counted
 */
function buildHolders(opts) {
  const layer = opts.layer;
  const fromYear = opts.fromYear === undefined ? -100000 : opts.fromYear;
  const { T, bucket } = opts.board || board();
  const dir = opts.dir;
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^dated_c_-?\d+_-?\d+\.json$/.test(f))
    .sort();
  if (!files.length) throw new Error("no dated chunks in " + dir);
  const hash = crypto.createHash("sha256");
  const hits = new Map();
  let records = 0,
    used = 0;
  for (const f of files) {
    const raw = fs.readFileSync(path.join(dir, f));
    hash.update(f);
    hash.update(raw);
    const d = JSON.parse(raw.toString());
    const geoms = (d.objects[OBJECT_KEY[layer]] || {}).geometries || [];
    if (!geoms.length) continue;
    const tr = {
      sx: d.transform.scale[0],
      sy: d.transform.scale[1],
      tx: d.transform.translate[0],
      ty: d.transform.translate[1],
    };
    const cache = new Map();
    used++;
    for (const g of geoms) {
      const p = g.properties || {};
      const name = p.NAME || "";
      if (!name || p.y0 == null || p.y1 == null) continue;
      // Only a named holder can hold a tile. The peoples layer writes its generic economy entries in
      // lower case ("farmers & foragers", "herders"), and a description cannot name who holds a shore.
      if (layer === "peoples" && name[0] !== name[0].toUpperCase()) continue;
      if (p.y1 < fromYear) continue;
      const polys =
        g.type === "Polygon"
          ? [g.arcs]
          : g.type === "MultiPolygon"
            ? g.arcs
            : [];
      if (!polys.length) continue;
      const decoded = polys.map((poly) =>
        poly.map((r) => ringPoints(cache, d.arcs, r, tr)),
      );
      const boxes = decoded.map((poly) => poly.map((r) => box(r)));
      const all = decoded.flat(2);
      if (!all.length) continue;
      records++;
      let la0 = Infinity,
        la1 = -Infinity,
        lo0 = Infinity,
        lo1 = -Infinity;
      for (const q of all) {
        if (q[1] < la0) la0 = q[1];
        if (q[1] > la1) la1 = q[1];
        if (q[0] < lo0) lo0 = q[0];
        if (q[0] > lo1) lo1 = q[0];
      }
      for (let a = Math.floor(la0); a <= Math.floor(la1); a++)
        for (let b = Math.floor(lo0); b <= Math.floor(lo1); b++) {
          const cell = bucket.get(a + "," + b);
          if (!cell) continue;
          for (const tile of cell) {
            for (let k = 0; k < decoded.length; k++)
              if (inPolygon(T.lon[tile], T.lat[tile], decoded[k], boxes[k])) {
                if (!hits.has(tile)) hits.set(tile, new Map());
                const per = hits.get(tile);
                if (!per.has(name)) per.set(name, []);
                per.get(name).push([p.y0, p.y1]);
                break;
              }
          }
        }
    }
  }

  // One run of years per holder per tile: the layers slice a holder into many short dated pieces.
  const names = [
    ...new Set([...hits.values()].flatMap((m) => [...m.keys()])),
  ].sort();
  const index = new Map(names.map((n, i) => [n, i]));
  const tiles = {};
  let runs = 0;
  for (const tile of [...hits.keys()].sort((a, b) => a - b)) {
    const rows = [];
    for (const [name, rs] of [...hits.get(tile).entries()].sort())
      rows.push([index.get(name)].concat(...mergeRuns(rs)));
    tiles[tile] = rows;
  }
  function mergeRuns(rs) {
    rs.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [a, b] of rs) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    runs += merged.length;
    return merged;
  }

  const head = headOf({
    layer,
    build: SOURCE_BUILD,
    built: SOURCE_BUILT,
    objectKey: OBJECT_KEY[layer],
    used,
    records,
    hash: hash.digest("hex"),
    fromYear,
  });
  const body =
    "var FAR_HOLDERS_" +
    layer.toUpperCase() +
    " = " +
    JSON.stringify({ names, tiles }) +
    ";\n";
  return {
    head,
    body,
    stats: {
      tiles: Object.keys(tiles).length,
      names: names.length,
      runs,
      used,
      records,
    },
  };
}

if (require.main === module) {
  // A wrap needs no chunk directory: the JSON source carries everything the table says.
  const fromJson = arg("from-json", null);
  if (fromJson) {
    const doc = JSON.parse(fs.readFileSync(fromJson, "utf8"));
    const layer = doc.meta.layer;
    if (layer !== "peoples" && layer !== "polities")
      throw new Error("--layer is peoples or polities");
    const out = outPath(layer, arg("out", null));
    const r = wrap(fromJson, out);
    process.stderr.write(
      layer +
        ": wrapped " +
        fromJson +
        " -> " +
        out +
        ", tiles " +
        r.stats.tiles +
        ", names " +
        r.stats.names +
        "\n",
    );
    return;
  }
  const dir = arg(
    "dir",
    process.argv.slice(2).find((a) => !a.startsWith("--") && fs.existsSync(a)),
  );
  if (!dir)
    throw new Error(
      "usage: build_far_holders.js --layer peoples|polities <chunk dir> [--out FILE] [--write] [--from-year N]\n" +
        "       build_far_holders.js --from-json site/data-far-holders.json [--out FILE]",
    );
  const layer = arg("layer", "peoples");
  if (layer !== "peoples" && layer !== "polities")
    throw new Error("--layer is peoples or polities");
  const write = process.argv.includes("--write");
  const out = outPath(layer, arg("out", null));
  const r = buildHolders({
    dir,
    layer,
    fromYear: Number(arg("from-year", "-100000")),
  });
  if (write) fs.writeFileSync(out, r.head + r.body);
  else process.stdout.write(r.head + r.body);
  process.stderr.write(
    layer +
      ": tiles " +
      r.stats.tiles +
      ", names " +
      r.stats.names +
      ", year runs " +
      r.stats.runs +
      (write ? " -> " + out : "") +
      "\n",
  );
}

module.exports = {
  buildHolders,
  headOf,
  wrap,
  board,
  outPath,
  ringPoints,
  box,
  inBox,
  inPolygon,
};
