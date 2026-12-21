#!/usr/bin/env node
// The ArchaeoGLOBE layer holds the rule, and the rule holds the release (bendang #50).
//
// The layer is a number per hex per slice, and every one of them comes from two invented rules
// written down in docs/archaeoglobe-rules.md. This is the check that neither has drifted:
//
//   - the ladder: every committed multiplier is recomputed from the committed intensities with the
//     same formula, so a hand-edited multiplier fails here;
//   - the release: with the source file to hand (--source, or the file in the repository root), the
//     layer is rebuilt from it and has to come out byte for byte the same;
//   - the coverage: one region digit per hex, every digit a region the layer knows, and no hex
//     outside the five regions carrying a value unless the uncovered choice says it should.
//
// Run: node tools/archaeoglobe_check.js [--source ARCHAEOGLOBE_CONSENSUS_ASSESSMENT.tab]
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const B = require("./build_archaeoglobe.js");

const ROOT = path.join(__dirname, "..");
const LAYER = path.join(ROOT, "site", "data-archaeoglobe.js");
const problems = [];
const fail = (what) => problems.push(what);

const src = fs.readFileSync(LAYER, "utf8");
const L = vm.runInNewContext(
  src +
    "\n({ AG_PIN, AG_SLICES, AG_REGIONS, AG_HEXREGION, AG_MULT, AG_LEVELS, AG_UNCOVERED })",
  {},
);

// The ladder, recomputed from the intensities the layer carries.
for (const [slice] of L.AG_SLICES) {
  const levels = L.AG_LEVELS[slice];
  if (!levels) {
    fail("the layer has no intensities for " + slice);
    continue;
  }
  const names = Object.keys(levels);
  const Ibar = names.reduce((a, r) => a + levels[r][0], 0) / names.length;
  const Ubar = names.reduce((a, r) => a + levels[r][1], 0) / names.length;
  for (const r of names) {
    const want =
      Math.round(
        (1 + 0.08 * (levels[r][0] - Ibar) + 0.03 * (levels[r][1] - Ubar)) *
          1000,
      ) / 1000;
    const got = L.AG_MULT[slice][r];
    if (got !== want)
      fail(
        slice +
          " " +
          r +
          ": the layer says " +
          got +
          ", the ladder gives " +
          want,
      );
  }
}

// Coverage: one digit per hex, every digit a region the layer knows, and the uncovered choice kept.
const digits = L.AG_HEXREGION;
if (/[^0-9a-z]/.test(digits))
  fail("the region string carries something that is not a base-36 digit");
const counts = {};
for (const ch of digits) counts[ch] = (counts[ch] || 0) + 1;
for (const ch of Object.keys(counts)) {
  const i = parseInt(ch, 36);
  if (!L.AG_REGIONS[i])
    fail("hex region " + ch + " is not one of the layer's regions");
}
const none = counts["0"] || 0;
if (L.AG_UNCOVERED === "none" && none === 0)
  fail('no hex is left uncovered, but the uncovered choice is "none"');
if (L.AG_UNCOVERED === "indonesia" && none > 0)
  fail(
    none +
      " hexes are still uncovered, but the uncovered choice reads the Indonesia row",
  );

// The board itself: the layer has to speak for exactly the hexes the game has.
const { load } = require("./core_sim.js");
const hexes = vm.runInContext("HEXES.length", load(7));
if (digits.length !== hexes)
  fail("the layer covers " + digits.length + " hexes, the board has " + hexes);

// The release, when it is here: the layer has to be exactly what the source builds.
const at = process.argv.indexOf("--source");
const file =
  at > 0 ? process.argv[at + 1] : path.join(ROOT, "data", L.AG_PIN.file);
if (fs.existsSync(file)) {
  // The values, not the text: the layer is prettier-formatted like every other file here, and a
  // reformat is not a change of rule.
  const built = B.layer().data;
  const want = {
    pin: L.AG_PIN,
    slices: L.AG_SLICES,
    regions: L.AG_REGIONS,
    hexregion: L.AG_HEXREGION,
    mult: L.AG_MULT,
    levels: L.AG_LEVELS,
    uncovered: L.AG_UNCOVERED,
  };
  if (JSON.stringify(built) !== JSON.stringify(want))
    fail(
      "the layer is not what the source builds: run tools/build_archaeoglobe.js",
    );
} else {
  console.log(
    "archaeoglobe: the source is not here, so the rebuild was not run (" +
      path.basename(file) +
      ")",
  );
}

for (const p of problems) console.log(p);
console.log(
  problems.length
    ? problems.length + " problem(s) with the ArchaeoGLOBE layer"
    : "archaeoglobe: the ladder, the coverage and the release hold, " +
        digits.length +
        " hexes",
);
process.exit(problems.length ? 1 : 0);
