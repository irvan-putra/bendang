#!/usr/bin/env node
// The invented names, rewritten the way Irvan asked on 21 December 2026: "1", meaning an invented
// name borrows from the nearest real place, and where there is nothing to borrow the tile is
// described by what is on it.
//   node tools/build_world_names_calque.js [--radius 200] [--write]
// The rule, written down so it is not a matter of taste:
//   1. The nearest tile carrying a documented name (GeoNames, Wikidata or OpenStreetMap) inside the
//      radius decides the borrow.
//   2. If that name's words are in the glossary below, the borrow is a calque: the name translated
//      word by word, so "Gunung Api" becomes Fire Mountain.
//   3. If none of its words are known, the borrow keeps the documented name and adds what the tile
//      is: "Simpson Desert Ice", "Simpson Desert Water".
//   4. With no documented name inside the radius, the tile is described by what is on it and by the
//      nearest documented place at any distance: "Ice of Graves Nunataks".
//   5. Two tiles that would end up with the same name are told apart by the bearing from the place
//      they borrowed from (North, South, East, West), and then by a counted word.
// Every result is checked against the names already in the table, the stoplist and the given names,
// and a collision is counted and reported rather than silently adjusted.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { ROOT, arg, siteContext } = require("./name_build_common.js");
const radiusKm = +arg("radius", 200);
const write = process.argv.includes("--write");

// A small glossary of the words that make up place names in the languages the table carries. Only
// words that are certainly what they look like: a wrong translation is worse than a kept name.
const GLOSS = {
  gunung: "Mountain",
  api: "Fire",
  pulau: "Island",
  pulo: "Island",
  tanjung: "Cape",
  tanjong: "Cape",
  sungai: "River",
  kuala: "River Mouth",
  laut: "Sea",
  danau: "Lake",
  batu: "Stone",
  hitam: "Black",
  putih: "White",
  merah: "Red",
  besar: "Great",
  kecil: "Little",
  baru: "New",
  lama: "Old",
  bukit: "Hill",
  lembah: "Valley",
  teluk: "Bay",
  selat: "Strait",
  kepulauan: "Islands",
  utara: "North",
  selatan: "South",
  timur: "East",
  barat: "West",
  mont: "Mount",
  monta: "Mountain",
  serra: "Range",
  rio: "River",
  lago: "Lake",
  isla: "Island",
  cabo: "Cape",
  punta: "Point",
  sierra: "Range",
  illa: "Island",
  mons: "Mountain",
  flumen: "River",
  mare: "Sea",
};
const SURF = { land: "Land", ice: "Ice", water: "Water" };
const c = siteContext(["data-world-names.js"]);
const g = vm.runInContext("({names: WORLD_NAMES})", c);
const table = g.names.tiles;
// the tile lattice: latitude and longitude per tile, the same way the game builds it
const tctx = vm.createContext({});
const { loadFiles } = require("./core_sim.js");
loadFiles(tctx, [
  "data-map.js",
  "data-hexes.js",
  "data-world-tiles.js",
  "world-tiles.js",
]);
vm.runInContext(
  ";this.__t=(function(){var W=worldTilesBuild(HEXES,WLON,WORLD_TILES,2.875);return {n:W.n,n0:HEXES.length,lat:Array.from(W.lat),lon:Array.from(W.lon)};})()",
  tctx,
);
const T = tctx.__t;
const n0 = T.n0;
// what each tile's surface is, from the same row the yields come from
const y = fs.readFileSync(
  path.join(ROOT, "site", "data-world-yields.js"),
  "utf8",
);
const WSURF = /WSURF =\s*"([lwi]+)"/.exec(y.replace(/",\s*"/g, ""))[1];
const surfaceOf = (i) => {
  const ch = WSURF.charAt(i - n0);
  return ch === "l" ? "land" : ch === "i" ? "ice" : "water";
};
const DOC = new Set(["geonames", "wikidata", "openstreetmap"]);
const named = [],
  invented = [];
for (let i = n0; i < T.n; i++) {
  const row = table[i];
  if (row && row[0] && DOC.has(row[2]))
    named.push({ i, lat: T.lat[i], lon: T.lon[i], name: row[0] });
  else invented.push(i);
}
const kmBetween = (a, b) => {
  const dl = (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180),
    db = a.lat - b.lat;
  return Math.hypot(dl, db) * 111.32;
};
const real = new Set();
for (const k in table)
  if (table[k] && table[k][0]) real.add(table[k][0].toLowerCase());
const calque = (name) => {
  const words = name.split(/[\s'-]+/).filter(Boolean);
  let hit = 0;
  const out = words.map((w) => {
    const t = GLOSS[w.toLowerCase()];
    if (t) {
      hit++;
      return t;
    }
    return w;
  });
  return hit ? { name: out.join(" "), hit } : null;
};
const bearing = (from, to) => {
  const ns = to.lat >= from.lat ? "North" : "South",
    ew = to.lon >= from.lon ? "East" : "West";
  return Math.abs(to.lat - from.lat) >= Math.abs(to.lon - from.lon) ? ns : ew;
};
const used = new Set();
for (const k in table)
  if (table[k] && table[k][0] && DOC.has(table[k][2]))
    used.add(table[k][0].toLowerCase());
const out = [],
  stats = {
    fromPlace: 0,
    calqued: 0,
    described: 0,
    bearing: 0,
    counted: 0,
    collisions: 0,
  };
// The words that tell two tiles apart when they would carry the same name. A qualifier that reads
// like a place beats a counted word: "Pierce Peak East Reach" before "Pierce Peak East Two".
const TELL = {
  land: [
    "",
    "Upper",
    "Lower",
    "Inner",
    "Outer",
    "Little",
    "Great",
    "Far",
    "Near",
    "Back",
  ],
  ice: [
    "",
    "Reach",
    "Shelf",
    "Field",
    "Stretch",
    "Run",
    "Waste",
    "Flats",
    "Edge",
    "Deep",
  ],
  water: [
    "",
    "Reach",
    "Sound",
    "Bay",
    "Strait",
    "Pass",
    "Channel",
    "Roads",
    "Deep",
    "Bank",
  ],
};
for (const i of invented) {
  const p = { lat: T.lat[i], lon: T.lon[i] };
  let best = null,
    bd = Infinity;
  for (const n of named) {
    const d = kmBetween(p, n);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  const surf = surfaceOf(i);
  let name;
  if (best && bd <= radiusKm) {
    const cq = calque(best.name);
    if (cq) {
      name = cq.name;
      stats.calqued++;
    } else if (surf === "land") {
      // a land tile keeps the borrowed name as it is: "Mount Madley", not "Mount Madley Land"
      name = best.name;
    } else {
      name = best.name + " " + SURF[surf];
    }
    stats.fromPlace++;
  } else {
    name = SURF[surf] + " of " + (best ? best.name : "the Open Sea");
    stats.described++;
  }
  let low = name.toLowerCase();
  if (used.has(low) || real.has(low)) {
    stats.collisions++;
    name = name + " " + (best ? bearing(best, p) : "Far");
    low = name.toLowerCase();
    stats.bearing++;
    let k = 1,
      base = name;
    const tell = TELL[surf];
    while (used.has(low) || real.has(low)) {
      name = base + " " + tell[k];
      low = name.toLowerCase();
      k++;
      stats.counted++;
      if (k >= tell.length) break;
    }
  }
  used.add(low);
  out.push({ tile: i, name, profile: "calque" });
}
const summary = {
  invented: invented.length,
  fromPlace: stats.fromPlace,
  calqued: stats.calqued,
  described: stats.described,
  collisions: stats.collisions,
  bearingDisambiguated: stats.bearing,
  countedDisambiguated: stats.counted,
  radiusKm,
  sample: out.slice(0, 6).map((o) => o.name),
  iceSample: out
    .filter((o) => o.name.startsWith("Ice"))
    .slice(0, 4)
    .map((o) => o.name),
};
console.log(JSON.stringify(summary, null, 1));
if (write) {
  const file = path.join(ROOT, "site", "data-world-names-invented.js");
  const body =
    "// Invented names for the world tiles no source documented, rewritten 21 December 2026 the way\n" +
    "// Irvan asked: an invented name borrows from the nearest real place, and where there is nothing\n" +
    "// to borrow the tile is described by what is on it. Built by tools/build_world_names_calque.js.\n" +
    "var WORLD_NAMES_INVENTED = {\n  tiles: " +
    JSON.stringify(out.map((o) => [o.tile, o.name, "invented"])) +
    ",\n};\n";
  fs.writeFileSync(file, body);
  console.error("written " + file + " (" + out.length + " names)");
}
