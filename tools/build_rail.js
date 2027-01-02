#!/usr/bin/env node
// The rail and road layers, from their JSON source (bendang #86).
//
// site/data-rail.js is the travel layer: the rail segments and the roads, each row the year it
// opens, whether the year or the route is an estimate, its name, and the two towns it joins. The
// rows are data, so they live in site/data-rail.json and this tool writes the script the page
// loads from them - through the shared data-builder skeleton, formatted by prettier, so the
// committed script and the build are the same file.
//
// Run: node tools/build_rail.js
const path = require("path");
const { message, coord, build, cli } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-rail.js");
const SOURCE = path.join(ROOT, "site", "data-rail.json");

// What the table is and what its columns mean. Prose, not data: it stays here rather than in the
// JSON, so a reader of the source sees rows and a reader of the script sees what they mean.
const HEAD =
  "// bendang rules core: rail and road layers (the rail and road layers section, picks of 3 Dec\n" +
  "// 2026).\n" +
  "// Each row: [opened, estimate, name, [lon, lat] of one town, [lon, lat] of the other].\n" +
  "// opened: the year the segment opens in the game (the later year when the source gives a range).\n" +
  "// estimate: 1 when the year or the route is an estimate (a weak or missing date, or a route read\n" +
  "// off the towns); 0 when documented. Town positions are rounded centres, not surveyed tracks.\n" +
  "// Sources and notes per row are on\n" +
  "// https://vanipy.com/bendang/notes/how-the-game-plays/#travel-and-lateness .\n";

/**
 * One table's rows, as the script writes them.
 * @param {Array} segs the rows: opened, estimate, name, and the two towns it joins
 * @returns {string} the rows, one to a line
 */
function rowsOf(segs) {
  return segs
    .map(([opened, estimate, name, a, b]) => {
      const town = (t) => "[" + coord(t[0]) + ", " + coord(t[1]) + "]";
      return (
        "[" +
        [
          String(opened),
          String(estimate),
          JSON.stringify(name),
          town(a),
          town(b),
        ].join(", ") +
        "]"
      );
    })
    .join(",\n  ");
}

/**
 * The script the page loads, for the two tables the source carries: the rail segments and the
 * roads, which are the same row shape and were always written the same way.
 * @param {{rail: Array, road: Array}} data the two tables
 * @returns {string} the script, before prettier has laid it out
 */
function render(data) {
  return (
    HEAD +
    "const RAILSEGS = [\n  " +
    rowsOf(data.rail) +
    ",\n];\n" +
    "const ROADSEGS = [\n  " +
    rowsOf(data.road) +
    ",\n];\n"
  );
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  return build({
    name: "rail",
    source: SOURCE,
    out: OUT,
    text: render,
    say: (data, text) =>
      data.rail.length +
      " rail segments and " +
      data.road.length +
      " road segments, " +
      text.length +
      " bytes",
    ...o,
  });
}

module.exports = { render, rowsOf, message, main, HEAD, OUT, SOURCE };

if (require.main === module) cli({ main, source: SOURCE, out: OUT });
