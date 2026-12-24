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
// Inputs: the shares CSV (the world-tile-shares note, world_tile_shares.csv) and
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
const rows = fs
  .readFileSync(process.argv[2], "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map((l) => l.split(","));
const N0 = 4505;
let s = "",
  s2 = "";
rows.forEach((r, k) => {
  if (+r[0] !== N0 + k) throw new Error("tile order broken at " + k);
  const [tree, shrub, grass, crop, built, bare, ice, water, wet, mang, moss] = r
    .slice(4, 15)
    .map(Number);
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
console.log(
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
    '";',
);
