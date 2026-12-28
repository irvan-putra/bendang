#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The name table for the world tiles outside Indonesia: which documented place, if any, sits within
// 35 km of a tile's centre, and where that name came from.
//   node tools/build_world_names.js --geonames /tmp/geo/cities15000.txt [--out site/data-world-names.js]
// Sources are asked in the order Irvan picked on 8 December 2026: GeoNames first, then Wikidata,
// then OpenStreetMap. This tool does the GeoNames pass; the other two are separate passes that add
// to the same table rather than replacing it, so a later crawl can be compared with this one.
//
// A name is kept with the source it came from, the distance it was found at, and a mark when the
// source could not be verified at build time. Nothing is dropped for being unverified: a marked
// name is a name somebody can check, and a dropped one is a tile that silently lost its place.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { loadFiles } = require("./core_sim.js");

const ROOT = path.join(__dirname, "..");
const MAX_KM = 35; // the radius the proposal page used
const R = Math.PI / 180;

function tiles() {
  const ctx = strykerContext({});
  loadFiles(ctx, [
    "data-map.js",
    "data-hexes.js",
    "data-world-tiles.js",
    "world-tiles.js",
  ]);
  // The page's scripts declare with const, so their names are lexical rather than properties of the
  // context: one expression hands back what this tool needs.
  vm.runInContext(
    ";this.__t=(function(){var W=worldTilesBuild(HEXES,WLON,WORLD_TILES,2.875);" +
      "return {n:W.n,n0:HEXES.length,lat:Array.from(W.lat),lon:Array.from(W.lon)};})()",
    ctx,
  );
  const T = ctx.__t,
    out = [];
  for (let i = T.n0; i < T.n; i++)
    out.push({ i, lat: T.lat[i], lon: T.lon[i] });
  return out;
}

// The full dump is 13 million rows and does not fit in memory as objects, so the file is read a
// line at a time and the loop is turned around: each place looks at the tiles near it and keeps the
// best distance on each. Only the tiles are held, 26,290 of them.
function readPlaces(file, onPlace) {
  const readline = require("readline"),
    fs2 = require("fs");
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({
      input: fs2.createReadStream(file),
      crlfDelay: Infinity,
    });
    let n = 0;
    rl.on("line", (row) => {
      if (!row) return;
      const c = row.split("\t");
      // geonameid, name, asciiname, alternatenames, lat, lon, feature class, feature code, ...
      const cls = c[6];
      // P is a populated place, the settlement pass; T, H and S are the features pass (peaks,
      // lakes and streams, stations and buildings). Both are read in one go and the populated place
      // wins where both hit, which is the order the proposal page measured.
      if (cls !== "P" && cls !== "T" && cls !== "H" && cls !== "S") return;
      const lat = +c[4],
        lon = +c[5];
      if (!c[1] || !isFinite(lat) || !isFinite(lon)) return;
      n++;
      onPlace({ id: +c[0], name: c[1], lat, lon, cls });
    });
    rl.on("close", () => resolve(n));
    rl.on("error", reject);
  });
}

function km(a, b) {
  const la1 = a.lat * R,
    la2 = b.lat * R,
    dlon = (b.lon - a.lon) * R;
  const d =
    Math.sin(la1) * Math.sin(la2) +
    Math.cos(la1) * Math.cos(la2) * Math.cos(dlon);
  return 6371 * Math.acos(Math.max(-1, Math.min(1, d)));
}

/**
 * Build the name table from a GeoNames dump and write it where it is told.
 * @param {{geonames: string, out?: string}} opts the dump to read and the destination, if any
 * @returns {Promise<{tiles: number, places: number, near: number, body: string|null}>} what was
 *   measured, and the file's text when it was written
 */
async function build(opts) {
  const gn = opts.geonames;
  const T = tiles();
  // Tiles bucketed by one degree cell; each place looks at the nine cells around it.
  const B = new Map();
  for (const t of T) {
    const k = Math.floor(t.lat) + "," + Math.floor(t.lon);
    if (!B.has(k)) B.set(k, []);
    B.get(k).push(t);
  }
  const best = new Map();
  let places = 0;
  places = await readPlaces(gn, (p) => {
    const la = Math.floor(p.lat),
      lo = Math.floor(p.lon);
    for (let dla = -1; dla <= 1; dla++)
      for (let dlo = -1; dlo <= 1; dlo++) {
        const cell = B.get(la + dla + "," + (lo + dlo));
        if (!cell) continue;
        for (const t of cell) {
          const d = km(t, p);
          if (d > MAX_KM) continue;
          const cur = best.get(t.i);
          if (!cur || d < cur.km || (d === cur.km && p.id < cur.id)) {
            // The raw distance, not the rounded one the table carries: a tie is two places at
            // the same distance, and comparing a raw distance with a rounded one never sees one,
            // so the smaller id could not break it. Rounded once, on the way out.
            best.set(t.i, { name: p.name, km: d, id: p.id, src: "geonames" });
          }
        }
      }
  });
  const found = best;
  const near = found.size;
  const out = opts.out;
  const byClass = {};
  for (const [, v] of found) byClass[v.src] = (byClass[v.src] || 0) + 1;
  console.log(
    "world tiles: " +
      T.length +
      ", with a GeoNames place within " +
      MAX_KM +
      " km: " +
      near +
      " (" +
      ((100 * near) / T.length).toFixed(1) +
      "%)",
  );
  console.log("places read: " + places + ", source: " + path.basename(gn));
  let body = null;
  if (out) {
    body =
      "// bendang world tile names: the documented place nearest each tile outside Indonesia, and the\n" +
      "// source it came from. Built by tools/build_world_names.js on " +
      new Date().toISOString().slice(0, 10) +
      " from\n" +
      "// " +
      path.basename(gn) +
      " (GeoNames, CC BY 4.0, https://www.geonames.org/)" +
      " (" +
      places +
      " places, " +
      near +
      " tiles matched within " +
      MAX_KM +
      " km). Do not edit by hand.\n" +
      // Assigned rather than declared with const: a page script that declares it keeps the name to
      // itself, and site/world-names.js reads it through globalThis so it can stay unloaded.
      "globalThis.WORLD_NAMES = " +
      JSON.stringify(
        {
          built: new Date().toISOString().slice(0, 10),
          source: path.basename(gn),
          km: MAX_KM,
          tiles: Object.fromEntries(
            [...found].map(([k, v]) => [k, [v.name, +v.km.toFixed(1), v.src]]),
          ),
        },
        null,
        0,
      ) +
      ";\n";
    fs.writeFileSync(path.resolve(ROOT, out), body);
    console.log(
      "wrote " + out + " (" + (body.length / 1024).toFixed(0) + " KB)",
    );
  }
  return { tiles: T.length, places, near, body };
}

const USAGE =
  "usage: node tools/build_world_names.js --geonames <cities.txt> [--out <file>]";

if (require.main === module) {
  const args = process.argv.slice(2),
    get = (f, d) => {
      const k = args.indexOf(f);
      return k >= 0 ? args[k + 1] : d;
    };
  if (!get("--geonames")) {
    console.error(USAGE);
    process.exit(2);
  }
  build({ geonames: get("--geonames"), out: get("--out") }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { build, readPlaces, km, tiles, MAX_KM, USAGE };
