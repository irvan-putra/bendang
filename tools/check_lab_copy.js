#!/usr/bin/env node
// site/flood-lab.html is site/index.html with three marked blocks inserted, so the flood pictures
// can be regenerated from the real page. Nothing else compares the two, so a change to index.html
// would leave the lab drawing an older game and the pictures would quietly stop meaning what the
// page says. This check fails when they differ.
// Run: node tools/check_lab_copy.js
// Exit code 1 when the copy has drifted, or when its markers are gone.
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const LAB = path.join(ROOT, "site", "flood-lab.html");
const INDEX = path.join(ROOT, "site", "index.html");

// A whole marked block, from its start marker line to its end marker line.
const BLOCK =
  /^[ \t]*<!-- lab:insert-start[^>]*-->[ \t]*\n[\s\S]*?^[ \t]*<!-- lab:insert-end[ \t]*-->[ \t]*\n/gm;

/**
 * The failures in one lab page: markers that do not pair up, and a copy that is not the game page.
 * Takes its files so a test can hand it a fixture tree instead of this repo.
 * @param {{root: string, lab: string, index: string}} o
 */
function main(o) {
  const lab = fs.readFileSync(o.lab, "utf8");
  const index = fs.readFileSync(o.index, "utf8");
  const rel = path.relative(o.root, o.lab);
  const game = path.relative(o.root, o.index);

  const starts = lab.match(/<!-- lab:insert-start/g) || [];
  const ends = lab.match(/<!-- lab:insert-end/g) || [];
  if (!starts.length || starts.length !== ends.length) {
    console.log(
      "FAIL " +
        rel +
        " has " +
        starts.length +
        " insert-start markers and " +
        ends.length +
        " insert-end markers, so its copy of " +
        game +
        " cannot be read",
    );
    return 1;
  }

  const copy = lab.replace(BLOCK, "");
  if (copy === index) {
    console.log(
      "ok   " +
        rel +
        " is " +
        game +
        " with " +
        starts.length +
        " blocks inserted",
    );
    return 0;
  }

  const mine = copy.split("\n"),
    theirs = index.split("\n");
  let line = 0;
  while (line < mine.length && mine[line] === theirs[line]) line++;
  console.log(
    "FAIL " + rel + " has drifted from " + game + " at line " + (line + 1),
  );
  console.log("  " + game + " has: " + String(theirs[line]));
  console.log("  " + rel + " has: " + String(mine[line]));
  console.log(
    "  regenerate it: copy " +
      game +
      " and put the three marked blocks back in the same three places",
  );
  return 1;
}

/** The exit code for what it found, so a test can ask for both answers. */
function cli(o) {
  const bad = main(o);
  process.exitCode = bad ? 1 : 0;
  return bad;
}

if (require.main === module) cli({ root: ROOT, lab: LAB, index: INDEX });

module.exports = { main, cli };
