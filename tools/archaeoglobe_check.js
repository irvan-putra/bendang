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
const { source } = require("./module_host.js");
const path = require("path");
const vm = require("vm");
const { load } = require("./core_sim.js");

const ROOT = path.join(__dirname, "..");
const LAYER = path.join(ROOT, "site", "data-archaeoglobe.js");

/** How many hexes the board has, read off the game's own data. */
function hexCount() {
  return vm.runInContext("HEXES.length", load(7));
}

/** The layer as the site loads it: its own text, and the numbers it declares. */
function layerAt(file) {
  const src = source(file);
  const L = vm.runInNewContext(
    src +
      "\n({ AG_PIN, AG_SLICES, AG_REGIONS, AG_HEXREGION, AG_MULT, AG_LEVELS, AG_UNCOVERED })",
    {},
  );
  return { src: src, L: L };
}

/**
 * Every problem the layer shows. `o` is the layer to check and what to check it against, so a test
 * can hand in a doctored layer, a board of another size, or a builder of its own:
 *   L the layer's numbers; src its own text; hexes the board's size;
 *   source the file to rebuild from, when it is here; build the builder to rebuild with.
 * @param {{L: object, src?: string, hexes?: number, source?: string, build?: object}} o
 * @returns {string[]} the problems, in the order they were found
 */
function check(o) {
  const L = o.L;
  const src = o.src == null ? "" : o.src;
  const hexes = o.hexes == null ? hexCount() : o.hexes;
  const problems = [];
  const fail = (what) => problems.push(what);

  // The ladder, recomputed from the intensities the layer carries.
  for (const [slice] of L.AG_SLICES) {
    const levels = L.AG_LEVELS[slice];
    if (!levels) {
      fail("the layer has no intensities for " + slice);
      continue;
    }
    // The mean the ladder measures against is the five regions', never Indonesia's own row: the
    // uncovered choice reads that row for hexes outside the five, it is not a sixth region.
    const names = Object.keys(levels).filter((r) => r !== "indonesia");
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
  // Uncovered means the hex carries the region the layer calls "none". With the Indonesia choice there
  // is no such region and no hex is uncovered, which is the point of that choice.
  const noneAt = L.AG_REGIONS.indexOf("none");
  const none = noneAt < 0 ? 0 : counts[noneAt.toString(36)] || 0;
  if (L.AG_UNCOVERED === "none" && none === 0)
    fail('no hex is left uncovered, but the uncovered choice is "none"');
  if (L.AG_UNCOVERED === "indonesia" && none > 0)
    fail(
      none +
        " hexes are still uncovered, but the uncovered choice reads the Indonesia row",
    );

  // The board itself: the layer has to speak for exactly the hexes the game has.
  if (digits.length !== hexes)
    fail(
      "the layer covers " + digits.length + " hexes, the board has " + hexes,
    );

  // The release, when it is here: the layer has to be exactly what the source builds.
  if (o.source && fs.existsSync(o.source)) {
    // Byte for byte: the layer is generated data and is kept out of prettier for exactly this, so
    // a reformat is a change and the rebuild has to match it.
    // The rebuild reads the uncovered choice the layer records, so it builds the same layer.
    process.env.AG_UNCOVERED = L.AG_UNCOVERED;
    const build = o.build || require("./build_archaeoglobe.js");
    if (build.layer().text !== src)
      fail(
        "the layer is not what the source builds: run tools/build_archaeoglobe.js",
      );
  } else {
    console.log(
      "archaeoglobe: the source is not here, so the rebuild was not run (" +
        path.basename(o.source || path.join(ROOT, "data", L.AG_PIN.file)) +
        ")",
    );
  }
  return problems;
}

/**
 * The run: check the layer, say what is wrong with it or that it holds, and answer with the exit
 * code. `o` carries the layer, the arguments and the builder a test hands in.
 * @param {{layer?: object, argv?: string[], build?: object}} [o]
 * @returns {number} 1 when the layer has a problem
 */
function main(o = {}) {
  const layer = o.layer || layerAt(LAYER);
  const argv = o.argv || process.argv.slice(2);
  const at = argv.indexOf("--source");
  // A --source with no file after it is no source named: the run falls back to the file in data/.
  const source =
    at >= 0 && argv[at + 1] != null
      ? argv[at + 1]
      : path.join(ROOT, "data", layer.L.AG_PIN.file);
  const hexes = hexCount();
  const problems = check({
    L: layer.L,
    src: layer.src,
    hexes: hexes,
    source: source,
    build: o.build,
  });
  for (const p of problems) console.log(p);
  console.log(
    problems.length
      ? problems.length + " problem(s) with the ArchaeoGLOBE layer"
      : "archaeoglobe: the ladder, the coverage and the release hold, " +
          hexes +
          " hexes",
  );
  return problems.length ? 1 : 0;
}

if (require.main === module) process.exit(main({}));

module.exports = { check, main, layerAt, hexCount };
