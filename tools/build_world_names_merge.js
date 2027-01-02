#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// Merge the later name passes into the world tile table, keeping every name with the source it came
// from and the date this merge ran, so a later crawl can be compared with it rather than replacing
// it silently.
//   node tools/build_world_names_merge.js --wikidata found.json --invented site/data-world-names-invented.js
// Nothing is dropped: a tile that already has a name keeps it, and a pass that finds nothing for a
// tile leaves it alone.
//
// The table it writes is an argument, like every other builder's destination: --out, defaulting to
// the file the site loads. The merge itself is a function of its options, so its cases (a name that
// is already there, a rewritten invented pass, a table with no source recorded) are driven from
// tools/build_tools_tests.js instead of only being reachable by running this file by hand.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { ROOT, arg, siteContext } = require("./name_build_common.js");

const tablePath = path.join(ROOT, "site", "data-world-names.js");

/**
 * Where the table goes: the file the site loads when the caller names none. Its own default is
 * tested from tools/build_tools_tests.js, which is how the other builders' destinations are tested.
 * @param {string} [given] the destination the caller named
 * @returns {string} the destination to write
 */
function outPath(given) {
  return given || tablePath;
}

/**
 * The comment block the table carries. Every value it names comes from the table's own meta, so the
 * wrap of the JSON source (#86) writes the same header as the merge that made the JSON.
 * @param {{built: string, source?: string, sources: string}} m the table's meta
 * @returns {string} the header, ending with the line that starts the table itself
 */
function headOf(m) {
  return (
    "// bendang world tile names: the place each tile outside Indonesia carries, and the source it came\n" +
    "// from. Built by tools/build_world_names.js from " +
    (m.source || "GeoNames") +
    ", then merged by\n" +
    "// tools/build_world_names_merge.js on " +
    m.built +
    " with the Wikidata and invented passes.\n" +
    "// Sources: " +
    m.sources +
    ". A tile with no documented place anywhere takes an invented\n" +
    "// name, labelled invented, and the game shows that label where a player meets it. Do not edit by\n" +
    "// hand.\n"
  );
}

/**
 * Write the table from its JSON source: the meta names the header, the tiles are the table.
 * @param {string} source the JSON source's path
 * @param {string} out where the table goes
 * @returns {{tiles: number, js: string, out: string}} what was written
 */
function wrap(source, out) {
  const doc = JSON.parse(fs.readFileSync(source, "utf8"));
  const m = doc.meta;
  const js =
    headOf(m) +
    "globalThis.WORLD_NAMES = " +
    JSON.stringify({
      built: m.built,
      source: m.source,
      km: m.km,
      tiles: doc.tiles,
    }) +
    ";\n";
  fs.writeFileSync(out, js);
  return { tiles: Object.keys(doc.tiles).length, js, out };
}

/**
 * Merge the later passes into a world tile table and write it where it is told.
 * @param {{wikidata?: string, invented?: string, replaceInvented?: boolean, out?: string,
 *   table?: object, today?: string}} opts the passes to merge, the destination, and, for a test,
 *   the table to merge into and the date to record
 * @returns {{tiles: object, before: object, added: object, js: string, out: string}} what was
 *   written, and how many tiles carried each source before and after
 */
function merge(opts = {}) {
  const table = opts.table || siteContext(["data-world-names.js"]).WORLD_NAMES;
  const tiles = table.tiles;
  const out = outPath(opts.out);

  const before = {};
  for (const k in tiles) {
    const s = tiles[k][2] || "unknown";
    before[s] = (before[s] || 0) + 1;
  }

  const added = {};
  const add = (i, name, km, source) => {
    const cur = tiles[i];
    // A documented name wins over an invented one, and nothing else displaces anything: a
    // documented name never overwrites another documented name, and an invented name never
    // overwrites anything (Irvan, 26 December 2026: "real names win").
    const wins = !cur || (source !== "invented" && cur[2] === "invented");
    if (!wins) return false;
    if (cur) before.invented = before.invented - 1;
    tiles[i] = [name, km, source];
    added[source] = (added[source] || 0) + 1;
    return true;
  };

  if (opts.wikidata)
    for (const r of JSON.parse(fs.readFileSync(opts.wikidata, "utf8")))
      add(r.tile, r.name, r.km, "wikidata");

  // A rewritten invented pass replaces the invented names already in the table rather than adding to
  // them: the tiles it names are exactly the ones the table must not keep from the pass before.
  if (opts.replaceInvented)
    for (const k in tiles)
      if (tiles[k] && tiles[k][2] === "invented") {
        delete tiles[k];
        before.invented = before.invented - 1;
      }
  if (opts.invented) {
    const c2 = { console };
    c2.globalThis = c2;
    strykerContext(c2);
    vm.runInContext(
      fs.readFileSync(path.resolve(ROOT, opts.invented), "utf8"),
      c2,
    );
    const invTable = c2.WORLD_NAMES_INVENTED;
    for (const [i, name, source] of invTable.tiles) add(i, name, 0, source);
  }

  const today = opts.today || new Date().toISOString().slice(0, 10);
  const sources = Object.keys(before)
    .concat(Object.keys(added))
    .filter((v, i, a) => a.indexOf(v) === i)
    .map((s) => s + " " + ((before[s] || 0) + (added[s] || 0)))
    .join(", ");
  const js =
    headOf({ built: today, source: table.source, sources }) +
    "globalThis.WORLD_NAMES = " +
    JSON.stringify({
      built: today,
      source: table.source,
      km: table.km,
      tiles,
    }) +
    ";\n";
  fs.writeFileSync(out, js);
  return { tiles, before, added, js, out };
}

if (require.main === module) {
  const fromJson = arg("from-json", null);
  if (fromJson) {
    const w = wrap(fromJson, outPath(arg("out", null)));
    console.log(
      JSON.stringify({ tiles: w.tiles, bytes: w.js.length, wrapped: w.out }),
    );
    return;
  }
  const r = merge({
    wikidata: arg("wikidata", null),
    invented: arg("invented", null),
    replaceInvented: process.argv.includes("--replace-invented"),
    out: outPath(arg("out", null)),
  });
  console.log(
    JSON.stringify({
      tiles: Object.keys(r.tiles).length,
      before: r.before,
      added: r.added,
      bytes: r.js.length,
    }),
  );
}

module.exports = { merge, headOf, wrap, outPath, tablePath };
