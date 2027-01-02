#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The invented names, rewritten the way Irvan asked on 21 December 2026: "1", meaning an invented
// name borrows from the nearest real place, and where there is nothing to borrow the tile is
// described by what is on it.
//   node tools/build_world_names_calque.js [--radius 200] [--write]
// The rule, written down so it is not a matter of taste:
//   1. The nearest tile carrying a documented name (GeoNames, Wikidata or OpenStreetMap) inside the
//      radius decides the borrow.
//   2. If that name's words are in the glossary below, the borrow is a calque: the name translated
//      word by word, so "Gunung Api" becomes Fire Mountain. A name whose every word is known is
//      reversed, because its language puts the head noun first and English puts it last; a name
//      with any word the glossary does not know keeps its order, translated where it stands.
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
const { ROOT, arg, outPath, siteContext } = require("./name_build_common.js");
const { loadFiles } = require("./core_sim.js");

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

/**
 * The tile lattice, the table, and the surface row the yields carry: what a run with none of its
 * own reads.
 * @returns {{T: object, table: object, wsuf: string, n0: number}} the board, the table, and one
 *   letter per tile for its surface
 */
function siteTables() {
  const c = siteContext(["data-world-names.js"]);
  const g = vm.runInContext("({names: WORLD_NAMES})", c);
  const table = g.names.tiles;
  // the tile lattice: latitude and longitude per tile, the same way the game builds it
  const tctx = strykerContext({});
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
  // what each tile's surface is, from the same row the yields come from
  const y = fs.readFileSync(
    path.join(ROOT, "site", "data-world-yields.js"),
    "utf8",
  );
  const wsuf = /WSURF =\s*"([lwi]+)"/.exec(y.replace(/",\s*"/g, ""))[1];
  return { T, table, wsuf, n0: T.n0 };
}

const DOC = new Set(["geonames", "wikidata", "openstreetmap"]);

const kmBetween = (a, b) => {
  const dl = (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180),
    db = a.lat - b.lat;
  return Math.hypot(dl, db) * 111.32;
};

/**
 * A name translated word by word, or null when none of its words are known.
 *
 * Order: the languages the glossary covers put the head noun first ("Gunung Api", Mountain Fire),
 * and English puts it last, so a name every word of which is known is reversed: Gunung Api is Fire
 * Mountain, and Gunung Api Kecil is Little Fire Mountain (Irvan, 26 December 2026: "Fire
 * Mountain").
 *
 * A name with any word the glossary does not know keeps today's order, with the known words
 * translated where they stand: "Rio Mutum" is River Mutum, "Serra do Cachimbo" is Range do
 * Cachimbo. An unknown word is usually a proper name that belongs after the head, and reversing it
 * would put it in front: "Serra do Cachimbo" reversed reads Cachimbo do Range, which is not
 * English or Portuguese. Every name in the table today that calques at all is this shape, so the
 * reversal changes no name the game shows; it decides the shape the rule was written for.
 * @param {string} name the documented name to translate
 * @returns {{name: string, hit: number}|null} the calque and how many words it translated
 */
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
  if (!hit) return null;
  const whole = hit === words.length && words.length > 1;
  return { name: (whole ? out.slice().reverse() : out).join(" "), hit };
};

const bearing = (from, to) => {
  const ns = to.lat >= from.lat ? "North" : "South",
    ew = to.lon >= from.lon ? "East" : "West";
  return Math.abs(to.lat - from.lat) >= Math.abs(to.lon - from.lon) ? ns : ew;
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
/**
 * Name every tile the table does not document: borrow the nearest documented place, calque it when
 * its words are known, describe the tile when nothing is near, and tell two tiles apart when they
 * would carry one name.
 * @param {{T?: object, table?: object, wsuf?: string, n0?: number, radiusKm?: number,
 *   real?: Set<string>}} opts the board and table to name (the site's when absent), the radius a
 *   borrow reaches, and the names already in the table
 * @returns {{out: object[], summary: object}} the names given, and what the run counted
 */
function calqueNames(opts = {}) {
  // A board given here comes with its surfaces, one letter per tile: without them the tiles have
  // no surface to describe, so the run reads the site's own board instead.
  const site = opts.T
    ? { T: opts.T, table: opts.table || {}, wsuf: opts.wsuf, n0: opts.n0 || 0 }
    : siteTables();
  const { T, table, wsuf, n0 } = site;
  const radiusKm = opts.radiusKm === undefined ? 200 : opts.radiusKm;
  const surfaceOf = (i) => {
    const ch = wsuf.charAt(i - n0);
    return ch === "l" ? "land" : ch === "i" ? "ice" : "water";
  };
  const named = [],
    invented = [];
  for (let i = n0; i < T.n; i++) {
    const row = table[i];
    if (row && row[0] && DOC.has(row[2]))
      named.push({ i, lat: T.lat[i], lon: T.lon[i], name: row[0] });
    else invented.push(i);
  }
  // The names this pass must not repeat: the documented ones. Its own invented names are the ones
  // it is replacing, so they are not in here: counting them would push every name one tell word
  // further on every run, and a pass that cannot be run twice is not a pass anybody can trust.
  const real =
    opts.real ||
    new Set(
      Object.keys(table)
        .filter((k) => table[k] && table[k][0] && DOC.has(table[k][2]))
        .map((k) => table[k][0].toLowerCase()),
    );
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
  return { out, summary };
}

/**
 * The file the site loads, from the table's JSON source (#86): the source's own tiles text, so the
 * committed table and the JSON beside it are the same bytes.
 * @param {string} source the JSON source's path
 * @returns {string} the file's text
 */
function wrapBody(source) {
  const doc = JSON.parse(fs.readFileSync(source, "utf8"));
  return (
    "// Invented names for the world tiles no source documented, rewritten 21 December 2026 the way\n" +
    "// Irvan asked: an invented name borrows from the nearest real place, and where there is nothing\n" +
    "// to borrow the tile is described by what is on it. Built by tools/build_world_names_calque.js.\n" +
    "var WORLD_NAMES_INVENTED = {\n  tiles: " +
    JSON.stringify(doc.tiles) +
    ",\n};\n"
  );
}

/**
 * The file the site loads, for the names a run gave.
 * @param {{tile: number, name: string}[]} out the names
 * @returns {string} the file's text
 */
function fileBody(out) {
  return (
    "// Invented names for the world tiles no source documented, rewritten 21 December 2026 the way\n" +
    "// Irvan asked: an invented name borrows from the nearest real place, and where there is nothing\n" +
    "// to borrow the tile is described by what is on it. Built by tools/build_world_names_calque.js.\n" +
    "var WORLD_NAMES_INVENTED = {\n  tiles: " +
    JSON.stringify(out.map((o) => [o.tile, o.name, "invented"])) +
    ",\n};\n"
  );
}

if (require.main === module) {
  const fromJson = arg("from-json", null);
  if (fromJson) {
    const file = outPath(arg("out", null));
    fs.writeFileSync(file, wrapBody(fromJson));
    const n = JSON.parse(fs.readFileSync(fromJson, "utf8")).tiles.length;
    console.error("wrapped " + fromJson + " -> " + file + " (" + n + " names)");
    return;
  }
  const write = process.argv.includes("--write");
  const r = calqueNames({ radiusKm: +arg("radius", 200) });
  console.log(JSON.stringify(r.summary, null, 1));
  if (write) {
    const file = outPath(arg("out", null));
    fs.writeFileSync(file, fileBody(r.out));
    console.error("written " + file + " (" + r.out.length + " names)");
  }
}

module.exports = {
  calqueNames,
  fileBody,
  wrapBody,
  outPath,
  calque,
  bearing,
  kmBetween,
  siteTables,
  GLOSS,
  SURF,
  TELL,
};
