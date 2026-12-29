#!/usr/bin/env node
// The river table, from its JSON source into the script the page loads (bendang #86).
//
// The table is data, not code: a list of rivers, each a name and its course packed as
// "lon,lat;lon,lat;...". It lives in site/data-rivers.json so a tool, a test or another data file
// can read it without running the page, and this build wraps it into site/data-rivers.js, which is
// the file index.html loads and the one place RIVERS and RIVERPTS come from.
//
//   node tools/build_rivers.js            write site/data-rivers.js
//   BENDANG_BUILD_OUT=FILE node ...       write somewhere else, which is how the drift check
//                                         compares the committed file with what this makes
//
// The rows are written one per line, in the order the JSON holds them: the file is generated, so
// nothing about its layout is worth reading by hand.
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const SOURCE = path.join(ROOT, "site", "data-rivers.json");
/**
 * Where a build writes: the file the page loads, unless BENDANG_BUILD_OUT names another one, which
 * is how the drift check and the tests compare a build without touching the page's file. It is a
 * function rather than a constant so the choice can be asked for with an environment handed in,
 * and answered without running a build or writing a byte.
 */
function outPath(env = process.env) {
  return env.BENDANG_BUILD_OUT || path.join(ROOT, "site", "data-rivers.js");
}

/** The file the page loads: the table as the JSON holds it, and the helper that unpacks it. */
function build(rows) {
  const lines = rows.map((r) => "  " + JSON.stringify(r) + ",");
  return (
    "// bendang rules core: world data, rivers (needs ll2xy from data-map.js).\n" +
    "// Built by tools/build_rivers.js from site/data-rivers.json: edit the JSON, not this file.\n" +
    "const RIVERS = [\n" +
    lines.join("\n") +
    "\n];\n" +
    "const RIVERPTS = (() => {\n" +
    "  const out = [];\n" +
    "  for (const [, str] of RIVERS) {\n" +
    '    const pts = str.split(";").map((q) => {\n' +
    '      const [lo, la] = q.split(",").map(Number);\n' +
    "      return ll2xy(lo, la);\n" +
    "    });\n" +
    "    for (let i = 0; i < pts.length; i++) {\n" +
    "      out.push(pts[i]);\n" +
    "      if (i) {\n" +
    "        const m = [\n" +
    "          (pts[i][0] + pts[i - 1][0]) / 2,\n" +
    "          (pts[i][1] + pts[i - 1][1]) / 2,\n" +
    "        ];\n" +
    "        out.push(m);\n" +
    "      }\n" +
    "    }\n" +
    "  }\n" +
    "  return out;\n" +
    "})();\n"
  );
}

// The build itself, when this file is run: required as a module it only hands out what it can
// build and where it would write, so a test can ask both without writing anything.
if (require.main === module) {
  const rows = JSON.parse(fs.readFileSync(SOURCE, "utf8"));
  const out = outPath();
  fs.writeFileSync(out, build(rows));
  console.log("rivers: " + rows.length + " rows written to " + out);
}

module.exports = { build, outPath };
