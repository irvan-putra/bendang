#!/usr/bin/env node
// Country names for the real-history era, from the table's JSON source (bendang #86).
//
// site/data-countries.js is a hand-written table: one row per country, the point on the land its
// name is drawn at, and a rank that decides which name wins when two collide. The rows are data,
// so they live in site/data-countries.json and this tool writes the script the page loads from
// them - formatted by prettier, so the committed script and this build are the same file.
//
// Run: node tools/build_countries.js
const path = require("path");
const { message, coord, build, cli } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-countries.js");
const SOURCE = path.join(ROOT, "site", "data-countries.json");

// What the table is and what its columns mean. Prose, not data: it stays here rather than in the
// JSON, so a reader of the source sees rows and a reader of the script sees what they mean.
const HEAD =
  "// Country names shown on foreign land in the real-history era (up to 31 Dec 2023), all three views.\n" +
  "// [name, lon, lat, rank]: a point on the land, rank 1 = shown first when two names collide.\n" +
  "// The land outlines carry no country borders or names, so each point is placed by hand\n" +
  "// (unverified).\n" +
  "// Not used in the fictional era, where foreign powers stay unnamed.\n";

/**
 * The script the page loads, for the rows the source carries.
 * @param {Array} labels the rows: name, lon, lat, rank, and an outline where one is given
 * @returns {string} the script, before prettier has laid it out
 */
function render(labels) {
  const rows = labels.map(([name, lon, lat, rank, outline]) => {
    const row = [JSON.stringify(name), coord(lon), coord(lat), String(rank)];
    if (outline)
      row.push(
        "[" +
          outline
            .map(([x, y]) => "[" + coord(x) + ", " + coord(y) + "]")
            .join(", ") +
          "]",
      );
    return "[" + row.join(", ") + "]";
  });
  return HEAD + "const COUNTRY_LABELS = [\n  " + rows.join(",\n  ") + ",\n];\n";
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  return build({
    name: "countries",
    source: SOURCE,
    out: OUT,
    text: render,
    say: (labels, text) => labels.length + " rows, " + text.length + " bytes",
    ...o,
  });
}

module.exports = { render, coord, message, main, HEAD, OUT, SOURCE };

if (require.main === module) cli({ main, source: SOURCE, out: OUT });
