#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// Builds site/data-world-tiles.js: which 25 km and 50 km hex tiles of the world are land.
// The same lattice and land test the tile prototypes used, before they went,
// so the
// counts match: 4,505 / 5,078 / 21,212. Output is only row and column runs; site/world-tiles.js
// turns
// them into tiles and neighbours. Run: node tools/build_world_tiles.js
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const S = (f) => source(path.join(__dirname, "..", "site", f));
const ctx = strykerContext({});
vm.runInContext(
  // data-map.js first: WLON moved there in the data reorg, and horizon-world.js itself is gone
  // (git history keeps it): the page's own copy in page-data.js is the one that is read here now
  S("data-map.js") + S("page-data.js") + "\nthis.WLON=WLON;this.WORLD=WORLD;",
  ctx,
);
const { WLON, WORLD } = ctx;
const hexes = vm.runInContext(S("data-hexes.js") + ";HEXES", ctx);
const R = Math.PI / 180,
  SQ3 = Math.sqrt(3),
  KM = 111.195;
// The points of one path in board space, unwrapped across the dateline, plus the box that holds
// them. A path that crosses the dateline and one that reaches a pole are cases the tools' test
// hands in, so neither arm is a line nothing runs.
function pathBounds(p) {
  const lo = [],
    la = [];
  let pl = null,
    ux = 0,
    x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  for (let i = 0; i < p.length; i += 2) {
    const a = (p[i] - WLON[1]) / WLON[0],
      b = (p[i + 1] - WLON[3]) / WLON[2];
    if (pl === null) ux = a;
    else {
      let d = a - pl;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      ux += d;
    }
    pl = a;
    lo.push(ux);
    la.push(b);
    x0 = Math.min(x0, ux);
    x1 = Math.max(x1, ux);
    y0 = Math.min(y0, b);
    y1 = Math.max(y1, b);
  }
  if (Math.abs(lo[lo.length - 1] - lo[0]) > 180) {
    const pole = la.reduce((a, b) => a + b, 0) < 0 ? -90 : 90;
    lo.push(lo[lo.length - 1], lo[0]);
    la.push(pole, pole);
    y0 = Math.min(y0, pole);
    y1 = Math.max(y1, pole);
  }
  return { lo, la, x0, x1, y0, y1, n: lo.length };
}
const PL = WORLD.map((p) => pathBounds(p));
function isLand(lon, lat) {
  for (const p of PL) {
    if (lat < p.y0 || lat > p.y1) continue;
    for (let k = -360; k <= 360; k += 360) {
      const x = lon + k;
      if (x < p.x0 || x > p.x1) continue;
      let ins = false;
      for (let i = 0, j = p.n - 1; i < p.n; j = i++) {
        const yi = p.la[i],
          yj = p.la[j];
        if (
          yi > lat !== yj > lat &&
          x < ((p.lo[j] - p.lo[i]) * (lat - yi)) / (yj - yi) + p.lo[i]
        )
          ins = !ins;
      }
      if (ins) return true;
    }
  }
  return false;
}
const L0lon = [],
  L0lat = [],
  L0g = new Map();
hexes.forEach((h, i) => {
  L0lon[i] = (h[0] - WLON[1]) / WLON[0];
  L0lat[i] = (h[1] - WLON[3]) / WLON[2];
  const k = Math.floor(L0lon[i] * 2) * 1000 + Math.floor(L0lat[i] * 2);
  (L0g.get(k) || L0g.set(k, []).get(k)).push(i);
});
const nearL0 = (lon, lat, km) => {
  const cl = Math.cos(lat * R),
    a = Math.floor(lon * 2),
    b = Math.floor(lat * 2);
  for (let u = -1; u <= 1; u++)
    for (let v = -1; v <= 1; v++) {
      const l = L0g.get((a + u) * 1000 + b + v);
      if (!l) continue;
      for (const j of l) {
        const dx = (L0lon[j] - lon) * cl * KM,
          dy = (L0lat[j] - lat) * KM;
        if (dx * dx + dy * dy < km * km) return true;
      }
    }
  return false;
};
const BOX = { lat0: -25, lat1: 25, lon0: 80, lon1: 160 },
  inBox = (lon, lat) =>
    lat >= BOX.lat0 && lat <= BOX.lat1 && lon >= BOX.lon0 && lon <= BOX.lon1;
const rowInfo = (Rk, r) => {
  const dLat = (1.5 * Rk) / KM,
    lat = r * dLat,
    ncol = Math.max(3, Math.round((360 * Math.cos(lat * R) * KM) / (SQ3 * Rk)));
  return { lat, ncol, dLon: 360 / ncol };
};
// The table, computed from the lattice and the land test. It lives in site/data-world-tiles.json,
// which the build reads; --compute rebuilds that JSON from here when either changes.
function compute() {
  const out = {};
  for (let li = 0; li < 2; li++) {
    const Rk = li ? 50 : 25,
      dLat = (1.5 * Rk) / KM,
      rA = Math.ceil(-88 / dLat),
      rB = Math.floor(88 / dLat);
    const rows = [];
    let count = 0;
    for (let r = rA; r <= rB; r++) {
      const ri = rowInfo(Rk, r);
      const runs = [];
      let cur = null;
      if (!(li === 0 && (ri.lat < BOX.lat0 || ri.lat > BOX.lat1)))
        for (let c = 0; c < ri.ncol; c++) {
          const lon = -180 + (c + 0.5 * (r & 1)) * ri.dLon;
          const ok =
            !(li === 0 ? !inBox(lon, ri.lat) : inBox(lon, ri.lat)) &&
            !(li === 0 && nearL0(lon, ri.lat, 30)) &&
            isLand(lon, ri.lat);
          if (ok) {
            count++;
            if (cur && cur[0] + cur[1] === c) cur[1]++;
            else runs.push((cur = [c, 1]));
          }
        }
      if (runs.length)
        rows.push(
          r.toString(36) +
            ":" +
            runs
              .map(
                (x) =>
                  x[0].toString(36) + (x[1] > 1 ? "+" + x[1].toString(36) : ""),
              )
              .join(","),
        );
    }
    out["L" + (li + 1)] = { R: Rk, n: count, rows: rows.join(";") };
    console.log(
      "level " +
        (li + 1) +
        " (" +
        Rk +
        " km): " +
        count +
        " tiles, " +
        rows.length +
        " rows",
    );
  }
  return out;
}
const { build } = require("./data_source_build.js");
const SOURCE = path.join(__dirname, "..", "site", "data-world-tiles.json");
const HEADER =
  "// bendang world tiles: which 25 km and 50 km hex tiles are land " +
  "(row:column runs, base 36).\n// Built by tools/build_world_tiles.js. " +
  "Same lattice and land test as the horizon world tiles pages.\n";

/** The script the page loads, rendered from the data object alone. */
function render(d) {
  return HEADER + "const WORLD_TILES = " + JSON.stringify(d) + ";\n";
}

/** The JSON source, exactly as the build writes it. */
function jsonOf(d) {
  return JSON.stringify(d, null, 2) + "\n";
}

/**
 * Where the JSON goes: beside the page's own file, and nowhere else. BENDANG_BUILD_JSON names
 * another path, which is how a test writes both files into a temporary tree.
 */
function jsonPath(out, env = process.env) {
  if (env.BENDANG_BUILD_JSON) return env.BENDANG_BUILD_JSON;
  return out === path.join(__dirname, "..", "site", "data-world-tiles.js")
    ? SOURCE
    : null;
}

function main(o) {
  o = o || {};
  const out = outPath(o.out || process.env.BENDANG_BUILD_OUT);
  return build({
    name: "world tiles",
    source: o.source || SOURCE,
    out,
    text: render,
    say: (d, text) =>
      Object.keys(d).length + " levels, " + text.length + " bytes",
    log: o.log,
    err: o.err,
  }).then((code) => {
    const json = jsonPath(out);
    if (code === 0 && json) {
      const d = JSON.parse(fs.readFileSync(o.source || SOURCE, "utf8"));
      fs.writeFileSync(json, jsonOf(d));
    }
    return code;
  });
}

// BENDANG_BUILD_OUT lets a check write the output somewhere else, so it can compare what the
// generator makes today with the file that is committed. The destination is a function so both of
// its arms can be reached: tools/build_tools_tests.js calls it with one and without.
function outPath(out) {
  return out || path.join(__dirname, "..", "site", "data-world-tiles.js");
}

/** The value of a --flag in an argv, or null when the flag is absent or has none. */
function flag(argv, name) {
  const i = argv.indexOf("--" + name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : null;
}

/** The table computed from the lattice, written where --compute puts it. */
function writeComputed(dest, log = console.log) {
  const d = compute();
  fs.writeFileSync(dest, jsonOf(d));
  log("wrote " + dest + ", levels " + Object.keys(d).length);
  return d;
}

module.exports = {
  outPath,
  pathBounds,
  compute,
  render,
  jsonOf,
  jsonPath,
  main,
  writeComputed,
  flag,
};
if (require.main === module) {
  if (process.argv.includes("--compute")) {
    writeComputed(process.env.BENDANG_BUILD_JSON || SOURCE);
  } else {
    main({
      source: flag(process.argv, "source"),
      out: flag(process.argv, "out"),
    }).then((code) => {
      process.exitCode = code;
    });
  }
}
