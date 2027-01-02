#!/usr/bin/env node
// The hex grid, from the table's JSON source (bendang #86).
//
// site/data-hexes.js is the grid every view draws on: one row per hex, its x and y on the map and
// the size it is drawn at. The rows are data and they existed only as JavaScript, so nothing else
// could read the grid without running the game. site/data-hexes.json is the same rows, and this
// tool writes the script the page loads from them - formatted by prettier, so the committed script
// and the build are the same file.
//
// Run: node tools/build_hexes.js
const path = require("path");
const { message, coord, build, cli } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-hexes.js");
const SOURCE = path.join(ROOT, "site", "data-hexes.json");

const HEAD =
  "// bendang rules core: world data, the hex grid (x, y, size). Pure move, no behavior change.\n";

/**
 * The script the page loads, for the rows the source carries.
 * @param {Array} hexes the rows: x, y and the size the hex is drawn at
 * @returns {string} the script, before prettier has laid it out
 */
function render(hexes) {
  const rows = hexes.map(
    ([x, y, size]) =>
      "[" + coord(x) + ", " + coord(y) + ", " + String(size) + "]",
  );
  return HEAD + "const HEXES = [\n  " + rows.join(",\n  ") + ",\n];\n";
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  return build({
    name: "hexes",
    source: SOURCE,
    out: OUT,
    text: render,
    say: (hexes, text) => hexes.length + " rows, " + text.length + " bytes",
    ...o,
  });
}

module.exports = { render, coord, message, main, HEAD, OUT, SOURCE };

if (require.main === module) cli({ main, source: SOURCE, out: OUT });
