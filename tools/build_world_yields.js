#!/usr/bin/env node
// Builds site/data-world-yields.js: settlement yield (food / production / money, "base plus 1"
// as the
// game counts it) for each of the 26,290 world tiles (tile index 4,505 and up). The rule is Irvan's
// pick of 7 Dec 2026 (the economy and resources note, section 2): elevation first (mean 1,500 m or
// more is Mountain, 600 m or more is Hills, as in Indonesia), otherwise the mix of the land-cover
// classes inside the tile, weighted by their ESA / SCAR / Natural Earth shares. Ice and water
// do not
// count as land; a tile with no land is closed. Moss counts as Grassland. No new number is
// invented.
//   node tools/build_world_yields.js <world_tile_shares.csv> > site/data-world-yields.js
// Inputs: the shares CSV (docs/world_tile_shares.csv) and
// site/horizon-world-elev.js (ETOPO 2022 mean elevation, one value per tile, 20 m units).
const fs = require("fs"),
  path = require("path"),
  vm = require("vm");
const { readElevSource } = require("./world_elev_source");
// The terrain yield table is the game's own, read out of site/sim-state.js rather than copied
// here: the rows the page plays by and the rows this build weights a tile by are one table, so a
// change to them reaches the built tiles without a second edit.
const TY = vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, "..", "site", "sim-state.js"), "utf8") +
    "\n;TYIELD",
);
// WE is one long string split into 80-character chunks: tools/world_elev_source.js reassembles it,
// for this build and for the tests.
const el = readElevSource(
  path.join(__dirname, "..", "site", "horizon-world-elev.js"),
);
const N0 = 4505;

/** The CSV as rows, header dropped. */
function readRows(text) {
  return text
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => l.split(","));
}

/** The table as data (bendang #86): the base tile, the three-character yield per tile and the
 * one-character surface per tile. Another tool reads this rather than running the page. */
function data(text) {
  return { n0: N0, ...codes(readRows(text)) };
}

function codes(rows) {
  let s = "",
    s2 = "";
  rows.forEach((r, k) => {
    if (+r[0] !== N0 + k) throw new Error("tile order broken at " + k);
    const [tree, shrub, grass, crop, built, bare, ice, water, wet, mang, moss] =
      r.slice(4, 15).map(Number);
    const e = parseInt(el.substr(k * 2, 2), 36) * 20,
      land = tree + shrub + grass + crop + built + bare + wet + mang + moss;
    let y = null;
    if (land > 0) {
      if (e >= 1500) y = TY[0].slice();
      else if (e >= 600) y = TY[1].slice();
      else {
        y = [0, 0, 0];
        for (const [c, x] of [
          [2, tree],
          [3, shrub],
          [4, grass + moss],
          [5, crop],
          [6, built],
          [7, bare],
          [8, wet],
          [9, mang],
        ])
          for (let j = 0; j < 3; j++) y[j] += (TY[c][j] * x) / land;
      }
    }
    // one base-36 character per number: the base value in tenths (0 to 30); the settlement yield
    // is 1 plus that.
    // "-" = closed (no land)
    s += y
      ? y.map((v) => Math.min(35, Math.round(v * 10)).toString(36)).join("")
      : "---";
    // What the tile's surface is, one character per tile: land where any land class covers part of
    // it, otherwise ice where the ice share outweighs the water, otherwise water. The shares were
    // already read for the yields and the ice and water ones were dropped; kept, so a rule can ask
    // what a tile is instead of guessing it from the yield.
    s2 += land > 0 ? "l" : ice > water ? "i" : "w";
  });
  return { wyield: s, wsurf: s2 };
}

/** The JSON source, exactly as the build writes it. */
function jsonOf(d) {
  return JSON.stringify(d, null, 2) + "\n";
}

/** The script the page loads, rendered from the data object alone. */
function render(d) {
  const s = d.wyield,
    s2 = d.wsurf;
  return (
    "// World tile settlement yields, built by tools/build_world_yields.js. " +
    "Read through world-rules.js: a\n" +
    "// settlement outside Indonesia earns its tile's yield, and a tile with " +
    "no land earns the floor of\n// the land tiles' ranges. Tile index 4,505 and up, 3 characters " +
    "per tile: food, production, money, each the base\n" +
    "// value in tenths in base 36 (so 'e' = 14 = 1.4 base, 2.4 settlement " +
    "yield). '---' = closed (no land).\n" +
    "// Sources: ESA WorldCover 2021 (CC BY 4.0), SCAR ADD (CC BY " +
    "4.0), Natural Earth, ETOPO 2022 (CC0).\n" +
    "// WSURF: what each tile's surface is, one character per tile, from the " +
    "same row: 'l' land, 'i' ice,\n" +
    "// 'w' water. Land where any land class covers part of the tile; otherwise " +
    "ice where the ice share\n" +
    "// outweighs the water, otherwise water.\n" +
    "const WYIELD_N0 = " +
    N0 +
    ', WYIELD = "' +
    s +
    '",\n  WSURF = "' +
    s2 +
    '";'
  );
}

module.exports = { data, jsonOf, render, readRows };

if (require.main === module) {
  // The script goes to stdout, which is how it has always been run
  // (`node tools/build_world_yields.js docs/world_tile_shares.csv > site/data-world-yields.js`).
  // --json-out writes the JSON source beside it, in the same run, from the same data object.
  const args = process.argv.slice(2);
  const at = args.indexOf("--json-out");
  const d = data(fs.readFileSync(args[0], "utf8"));
  if (at > 0) fs.writeFileSync(args[at + 1], jsonOf(d));
  process.stdout.write(render(d));
}
