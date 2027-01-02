#!/usr/bin/env node
// The terrain class per hex, from its JSON source (bendang #86).
//
// site/data-terrain.js is one character per hex: the letter 'a' plus the class's index in TCLASS,
// the class list in site/page-data.js, which is what the page, the movement rules and the 3D view
// all decode. The string is data, so it lives in site/data-terrain.json with its encoding named,
// and this tool writes the script the page loads from it - through the shared data-builder
// skeleton, formatted by prettier, so the committed script and the build are the same file.
//
// Run: node tools/build_terrain.js
const path = require("path");
const { message, build, cli } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-terrain.js");
const SOURCE = path.join(ROOT, "site", "data-terrain.json");

const HEAD =
  "// bendang rules core: world data, terrain classes per hex. Pure move, no behavior change.\n";

// The source is one line and the script wraps it: 72 characters to a line, which is how the file
// has always been written and what the format check expects.
const CHUNK = 72;

/**
 * The script the page loads, for the string the source carries.
 * @param {{encoding: string, perHex: string}} data the classes, and what the letters mean
 * @returns {string} the script, before prettier has laid it out
 */
function render(data) {
  const parts = [];
  for (let i = 0; i < data.perHex.length; i += CHUNK)
    parts.push('"' + data.perHex.slice(i, i + CHUNK) + '"');
  return HEAD + "const TERRAIN =\n  " + parts.join(" +\n  ") + ";\n";
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  return build({
    name: "terrain",
    source: SOURCE,
    out: OUT,
    text: render,
    say: (data, text) =>
      data.perHex.length + " hexes, " + text.length + " bytes",
    ...o,
  });
}

module.exports = { render, message, main, HEAD, CHUNK, OUT, SOURCE };

if (require.main === module) cli({ main, source: SOURCE, out: OUT });
