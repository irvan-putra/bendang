#!/usr/bin/env node
// The resistance table, from its JSON source into the script the page loads (bendang #86).
//
// RESIST was a hand-formatted array inside site/game-cards.js, which is the file index.html loads,
// so nothing but the page could read it without running the page. It is site/data-resist.json now,
// and this build wraps it into site/game-cards-resist.js, which index.html loads before
// game-cards.js: the same seven rows, one per line, and the same name the game already uses.
//
//   node tools/build_resist.js            write site/game-cards-resist.js
//   BENDANG_BUILD_OUT=FILE node ...       write somewhere else, which is how the drift check
//                                         compares the committed file with what this makes
//
// The rows are written one per line, in the order the JSON holds them: the file is generated, so
// nothing about its layout is worth reading by hand.
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const SOURCE = path.join(ROOT, "site", "data-resist.json");

/**
 * Where a build writes: the file the page loads, unless BENDANG_BUILD_OUT names another one, which
 * is how the drift check and the tests compare a build without touching the page's file.
 * @param {NodeJS.ProcessEnv} [env] the environment to read the choice from
 * @returns {string} the path to write
 */
function outPath(env = process.env) {
  return (
    env.BENDANG_BUILD_OUT || path.join(ROOT, "site", "game-cards-resist.js")
  );
}

/**
 * The file the page loads: the table as the JSON holds it.
 * @param {object[]} rows the resistance cards
 * @returns {string} the script
 */
function build(rows) {
  return (
    "// bendang rules core: world data, the resistance cards.\n" +
    "// Built by tools/build_resist.js from site/data-resist.json: edit the JSON, not this file.\n" +
    "const RESIST = [\n" +
    rows.map((r) => "  " + JSON.stringify(r) + ",").join("\n") +
    "\n];\n"
  );
}

if (require.main === module) {
  const rows = JSON.parse(fs.readFileSync(SOURCE, "utf8"));
  const out = outPath();
  fs.writeFileSync(out, build(rows));
  console.log(`built ${path.relative(ROOT, out)} from ${rows.length} rows`);
}

module.exports = { build, outPath, SOURCE };
