#!/usr/bin/env node
// The game page loads site/page-data.js, and inside it sits a copy of the WORLD polygon block
// that site/horizon-world.js also holds. Nothing generates either file, so nothing else would
// notice the copy the tests read drifting from the copy the page loads: this compares them, line
// for line with the indentation ignored, and names the first line that differs.
//   node tools/bundle_drift_check.js    exit 1 when the two copies disagree
// A line removed on either side, or two lines swapped, is a mismatch. The source's first line is
// its own header comment and is not in the bundle by design, so it is not compared.
const fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const SOURCE = path.join("site", "horizon-world.js");
const BUNDLE = path.join("site", "page-data.js");
// What the bundle declares after the copied block, once any comment lines between them are
// skipped. Its presence there is what pins the end of the copy: a line added to the bundle's copy
// pushes this one out of place and is reported.
const AFTER = "const WORLD2 = WORLD.map((p) =>";

const lines = (file) =>
  fs
    .readFileSync(file, "utf8")
    .split("\n")
    .map((l) => l.trim());

/**
 * The source's lines that the bundle has to still carry, in order: everything after its header
 * comment, up to the derived declaration at its end, which the bundle carries after a comment of
 * its own.
 */
function copied(root) {
  const all = lines(path.join(root, SOURCE)).slice(1).filter(Boolean);
  const end = all.findIndex((l) => l.startsWith("const WORLD2"));
  return end < 0 ? all : all.slice(0, end);
}

/**
 * Where the two copies disagree, or null when they agree. The report names the file, the line in
 * it and the line the other side has, so a failure says which copy moved.
 */
function check(o) {
  const root = (o && o.root) || ROOT;
  const src = copied(root);
  const bun = lines(path.join(root, BUNDLE));
  const start = bun.findIndex((l) => l === src[0]);
  if (start < 0)
    return {
      source: SOURCE,
      bundle: BUNDLE,
      line: 2,
      expected: src[0],
      got: "(the bundle does not carry it anywhere)",
    };
  for (let i = 0; i < src.length; i++)
    if (bun[start + i] !== src[i])
      return {
        source: SOURCE,
        bundle: BUNDLE,
        line: i + 2,
        expected: src[i],
        got:
          bun[start + i] === undefined ? "(end of the bundle)" : bun[start + i],
      };
  let after = start + src.length;
  while (bun[after] !== undefined && bun[after].startsWith("//")) after++;
  if (bun[after] !== AFTER)
    return {
      source: SOURCE,
      bundle: BUNDLE,
      line: after + 1,
      expected: AFTER,
      got: bun[after] === undefined ? "(end of the bundle)" : bun[after],
    };
  return null;
}

/** The command line entry: prints what drifted, and sets the exit code from it. */
function cli(o) {
  const bad = check(o);
  if (!bad) {
    console.log("ok   " + BUNDLE + " still carries every line of " + SOURCE);
    return 0;
  }
  console.log(
    "drift: " +
      bad.bundle +
      " no longer matches " +
      bad.source +
      " at line " +
      bad.line,
  );
  console.log("  source has: " + bad.expected);
  console.log("  bundle has: " + bad.got);
  console.log(
    "One of the two copies was edited and the other was not. Change both, or change neither.",
  );
  process.exitCode = 1;
  return 1;
}

if (require.main === module) cli();

module.exports = { check, cli, copied, AFTER };
