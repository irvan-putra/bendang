#!/usr/bin/env node
// The regency outlines, from their JSON source (bendang #86).
//
// site/data-regency.js is one row per kabupaten and kota: its name, its province, the area in km2,
// the SVG path the map draws, its population and its PDRB. The paths are in the game's own map
// coordinates - ll2xy of the source's longitude and latitude with WLON from site/data-map.js - so
// this is not GeoJSON and does not pretend to be: the JSON source names the transform instead.
//
// The rows come from BIG through tools/build_regency.py, which writes the JSON; this tool writes
// the script the page loads from it, through the shared data-builder skeleton, so the committed
// script and the build are the same file.
//
// Run: node tools/build_regency.js
const path = require("path");
const { message, build, cli } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-regency.js");
const SOURCE = path.join(ROOT, "site", "data-regency.json");

const HEAD =
  "// Regency outlines (kabupaten and kota) in game map coordinates. Source: BIG\n" +
  "// (Badan Informasi Geospasial), Edisi Tahun 2026 Semester 1, via dmxsan/\n" +
  "// indonesia-admin-boundaries. Built by tools/build_regency.py.\n" +
  "// Fields: name, province, area km2 (from the polygons), SVG path, population, PDRB (billion Rp).\n";

// A path is one string, and the script wraps it: 90 characters to a chunk, joined with "+", which
// is how the file has always been written.
const CHUNK = 90;

/**
 * A path, wrapped the way the script carries it.
 * @param {string} d the SVG path
 * @returns {string} the path as the script writes it
 */
function wrap(d) {
  const parts = [];
  for (let i = 0; i < d.length; i += CHUNK)
    parts.push(JSON.stringify(d.slice(i, i + CHUNK)));
  return parts.join(" +\n  ");
}

/**
 * The script the page loads, for the rows the source carries.
 * @param {{missing: string[], rows: Array}} data the regencies BIG does not name, and the rows
 * @returns {string} the script, before prettier has laid it out
 */
function render(data) {
  const missing = data.missing.length
    ? "[\n  " +
      data.missing.map((n) => JSON.stringify(n)).join(",\n  ") +
      ",\n]"
    : "[]";
  const rows = data.rows
    .map(
      ([name, province, area, d, population, pdrb]) =>
        "[" +
        JSON.stringify(name) +
        ", " +
        JSON.stringify(province) +
        ", " +
        String(area) +
        ",\n  " +
        wrap(d) +
        ",\n  " +
        JSON.stringify(population) +
        ", " +
        JSON.stringify(pdrb) +
        "]",
    )
    .join(",\n");
  return (
    HEAD +
    "const REGENCY_MISSING = " +
    missing +
    ";\nconst REGENCY = [\n" +
    rows +
    "\n];\n"
  );
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  return build({
    name: "regency",
    source: SOURCE,
    out: OUT,
    text: render,
    say: (data, text) =>
      data.rows.length +
      " regencies, " +
      data.missing.length +
      " missing, " +
      text.length +
      " bytes",
    ...o,
  });
}

module.exports = { render, wrap, message, main, HEAD, CHUNK, OUT, SOURCE };

if (require.main === module) cli({ main, source: SOURCE, out: OUT });
