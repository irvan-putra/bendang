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
const fs = require("fs"),
  path = require("path"),
  prettier = require("prettier");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-hexes.js");
const SOURCE = path.join(ROOT, "site", "data-hexes.json");

const HEAD =
  "// bendang rules core: world data, the hex grid (x, y, size). Pure move, no behavior change.\n";

/**
 * A coordinate as the table writes it: one decimal place, which is what every point in this grid
 * carries. JSON drops the ".0" from a whole number, so the renderer puts it back; a value that is
 * not a whole number prints exactly as it is held, so nothing is ever rounded here.
 * @param {number} n the coordinate
 * @returns {string} the text the table carries
 */
function coord(n) {
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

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
 * What went wrong, as a line: an error's own message when it has one, and the value itself when
 * something was thrown that is not an error.
 * @param {unknown} e what was thrown
 * @returns {string} the line
 */
function message(e) {
  return String(e && e.message ? e.message : e);
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  const opt = Object.assign(
    { source: SOURCE, out: OUT, log: console.log, err: console.error },
    o,
  );
  try {
    const hexes = JSON.parse(fs.readFileSync(opt.source, "utf8"));
    const text = await prettier.format(render(hexes), { filepath: opt.out });
    fs.writeFileSync(opt.out, text);
    opt.log(
      "hexes: " +
        hexes.length +
        " rows, " +
        text.length +
        " bytes -> " +
        path.relative(ROOT, opt.out),
    );
    return 0;
  } catch (e) {
    opt.err("hexes: " + message(e));
    return 1;
  }
}

module.exports = { render, coord, message, main, HEAD, OUT, SOURCE };

if (require.main === module) {
  // The source and the destination are arguments, so a test can build into a tree of its own
  // without writing over the file the site loads.
  const arg = (name, dflt) => {
    const i = process.argv.indexOf("--" + name);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
  };
  main({ source: arg("source", SOURCE), out: arg("out", OUT) }).then((code) => {
    process.exitCode = code;
  });
}
