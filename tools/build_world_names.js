#!/usr/bin/env node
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

const MAX_KM = 35; // the radius the proposal page used
const R = Math.PI / 180;

function tiles() {
  const ctx = vm.createContext({});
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

function geonames(file) {
  const rows = fs.readFileSync(file, "utf8").split("\n");
  const places = [];
  for (const row of rows) {
    if (!row) continue;
    const c = row.split("\t");
    // geonameid, name, asciiname, alternatenames, lat, lon, feature class, feature code, ...
    const lat = +c[4],
      lon = +c[5];
    if (!c[1] || !isFinite(lat) || !isFinite(lon)) continue;
    places.push({ id: +c[0], name: c[1], lat, lon, cls: c[6], code: c[7] });
  }
  return places;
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

function main() {
  const args = process.argv.slice(2),
    get = (f, d) => {
      const k = args.indexOf(f);
      return k >= 0 ? args[k + 1] : d;
    };
  const gn = get("--geonames");
  if (!gn) {
    console.error(
      "usage: node tools/build_world_names.js --geonames <cities.txt> [--out <file>]",
    );
    process.exit(2);
  }
  const T = tiles(),
    P = geonames(gn);
  // A coarse bucket so every tile does not scan every place: 1 degree cells, and the eight around.
  const B = new Map();
  for (const p of P) {
    const k = Math.floor(p.lat) + "," + Math.floor(p.lon);
    if (!B.has(k)) B.set(k, []);
    B.get(k).push(p);
  }
  const found = new Map();
  let near = 0;
  for (const t of T) {
    const la = Math.floor(t.lat),
      lo = Math.floor(t.lon);
    let best = null,
      bd = Infinity;
    for (let dla = -1; dla <= 1; dla++)
      for (let dlo = -1; dlo <= 1; dlo++) {
        const cell = B.get(la + dla + "," + (lo + dlo));
        if (!cell) continue;
        for (const p of cell) {
          const d = km(t, p);
          if (d < bd || (d === bd && best && p.id < best.id)) {
            bd = d;
            best = p;
          }
        }
      }
    if (best && bd <= MAX_KM) {
      found.set(t.i, { name: best.name, km: +bd.toFixed(1), src: "geonames" });
      near++;
    }
  }
  const out = get("--out");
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
  console.log("places read: " + P.length + ", source: " + path.basename(gn));
  if (out) {
    const body =
      "// bendang world tile names: the documented place nearest each tile outside Indonesia, and the\n" +
      "// source it came from. Built by tools/build_world_names.js on " +
      new Date().toISOString().slice(0, 10) +
      " from\n" +
      "// " +
      path.basename(gn) +
      " (GeoNames, CC BY 4.0, https://www.geonames.org/)" +
      " (" +
      P.length +
      " places, " +
      near +
      " tiles matched within " +
      MAX_KM +
      " km). Do not edit by hand.\n" +
      "const WORLD_NAMES = " +
      JSON.stringify(
        {
          built: new Date().toISOString().slice(0, 10),
          source: path.basename(gn),
          km: MAX_KM,
          tiles: Object.fromEntries(
            [...found].map(([k, v]) => [k, [v.name, v.km, v.src]]),
          ),
        },
        null,
        0,
      ) +
      ";\n";
    fs.writeFileSync(path.join(__dirname, "..", out), body);
    console.log(
      "wrote " + out + " (" + (body.length / 1024).toFixed(0) + " KB)",
    );
  }
}
main();
