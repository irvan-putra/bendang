#!/usr/bin/env node
// Merge the later name passes into the world tile table, keeping every name with the source it came
// from and the date this merge ran, so a later crawl can be compared with it rather than replacing
// it silently.
//   node tools/build_world_names_merge.js --wikidata found.json --invented site/data-world-names-invented.js
// Nothing is dropped: a tile that already has a name keeps it, and a pass that finds nothing for a
// tile leaves it alone.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { ROOT, arg, siteContext } = require("./name_build_common.js");

const tablePath = path.join(ROOT, "site", "data-world-names.js");
const table = siteContext(["data-world-names.js"]).WORLD_NAMES;
const tiles = table.tiles;

const before = {};
for (const k in tiles) {
  const s = tiles[k][2] || "unknown";
  before[s] = (before[s] || 0) + 1;
}

let added = {};
const add = (i, name, km, source) => {
  if (tiles[i]) return false;
  tiles[i] = [name, km, source];
  added[source] = (added[source] || 0) + 1;
  return true;
};

const wd = arg("wikidata", null);
if (wd)
  for (const r of JSON.parse(fs.readFileSync(wd, "utf8")))
    add(r.tile, r.name, r.km, "wikidata");

// A rewritten invented pass replaces the invented names already in the table rather than adding to
// them: the tiles it names are exactly the ones the table must not keep from the pass before.
if (process.argv.includes("--replace-invented"))
  for (const k in tiles)
    if (tiles[k] && tiles[k][2] === "invented") {
      delete tiles[k];
      before.invented = (before.invented || 1) - 1;
    }
const inv = arg("invented", null);
if (inv) {
  const c2 = { console };
  c2.globalThis = c2;
  vm.createContext(c2);
  vm.runInContext(fs.readFileSync(path.resolve(ROOT, inv), "utf8"), c2);
  const invTable = c2.WORLD_NAMES_INVENTED;
  for (const [i, name, source] of invTable.tiles) add(i, name, 0, source);
}

const today = new Date().toISOString().slice(0, 10);
const sources = Object.keys(before)
  .concat(Object.keys(added))
  .filter((v, i, a) => a.indexOf(v) === i)
  .map((s) => s + " " + ((before[s] || 0) + (added[s] || 0)))
  .join(", ");
const js =
  "// bendang world tile names: the place each tile outside Indonesia carries, and the source it came\n" +
  "// from. Built by tools/build_world_names.js from " +
  (table.source || "GeoNames") +
  ", then merged by\n" +
  "// tools/build_world_names_merge.js on " +
  today +
  " with the Wikidata and invented passes.\n" +
  "// Sources: " +
  sources +
  ". A tile with no documented place anywhere takes an invented\n" +
  "// name, labelled invented, and the game shows that label where a player meets it. Do not edit by\n" +
  "// hand.\n" +
  "globalThis.WORLD_NAMES = " +
  JSON.stringify({ built: today, source: table.source, km: table.km, tiles }) +
  ";\n";
fs.writeFileSync(tablePath, js);
console.log(
  JSON.stringify({
    tiles: Object.keys(tiles).length,
    before,
    added,
    bytes: js.length,
  }),
);
