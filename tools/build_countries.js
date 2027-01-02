#!/usr/bin/env node
// Country names for the real-history era, from the table's JSON source (bendang #86).
//
// site/data-countries.js is a hand-written table: one row per country, the point on the land its
// name is drawn at, and a rank that decides which name wins when two collide. The rows are data,
// so they live in site/data-countries.json and this tool writes the script the page loads from
// them - formatted by prettier, so the committed script and this build are the same file.
//
// Run: node tools/build_countries.js
const fs = require("fs"),
  path = require("path"),
  prettier = require("prettier");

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
 * A coordinate as the table writes it: one decimal place, which is what every point in this table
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
    const labels = JSON.parse(fs.readFileSync(opt.source, "utf8"));
    const text = await prettier.format(render(labels), { filepath: opt.out });
    fs.writeFileSync(opt.out, text);
    opt.log(
      "countries: " +
        labels.length +
        " rows, " +
        text.length +
        " bytes -> " +
        path.relative(ROOT, opt.out),
    );
    return 0;
  } catch (e) {
    opt.err("countries: " + message(e));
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
