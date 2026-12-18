#!/usr/bin/env node
// The elevation string site/horizon-world-elev.js declares: one value per world tile, two base-36
// characters each, written as one long string split into quoted chunks joined by "+". Two tools
// read it (tools/build_world_yields.js and tools/unit_tests.js), so the reading lives here once.
//
// The chunks are collected with a plain match over the declaration rather than with one repeat
// inside another. A pattern like that backtracks exponentially on a file that no longer matches,
// which reads as a hung build instead of a failed one (CodeQL js/redos).
const fs = require("fs");

// What `const WE = ...` holds, with the quotes, the "+" signs and the whitespace taken out.
function elevSource(text) {
  const decl = /const WE =([^;]*);/.exec(text);
  if (!decl) throw new Error("no const WE = ...; in the elevation file");
  const chunks = decl[1].match(/"[0-9a-z]+"/g);
  if (!chunks)
    throw new Error("const WE in the elevation file holds no chunks");
  return chunks.map((chunk) => chunk.slice(1, -1)).join("");
}

// The same value, read from the file at `file`.
function readElevSource(file) {
  return elevSource(fs.readFileSync(file, "utf8"));
}

module.exports = { elevSource, readElevSource };
