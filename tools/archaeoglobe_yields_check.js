#!/usr/bin/env node
// The ArchaeoGLOBE modifier is the layer and nothing else (bendang #50).
//
// The layer says what each region's multiplier is at each slice; the game reads it through
// WR.agMult(). This is the check that the two are the same thing: for every slice and for a year
// between two of them, a hex with a region earns exactly the layer's multiplier on its tile's yield,
// and a hex without one earns exactly what it earned before the model existed. Nothing here
// recomputes a number the layer holds; it asks the game's own yields() with the modifier on and off.
// Run: node tools/archaeoglobe_yields_check.js
const { load } = require("./core_sim.js");
const vm = require("vm");

/**
 * One row per sampled hex per year: the year, the hex, the layer's multiplier there, and the
 * game's own yields with the modifier on and with it off.
 * @param {object} c the site's context
 * @param {number[]} years the years to sample
 * @returns {Array} the rows
 */
function sample(c, years) {
  const run = (s) => vm.runInContext(s, c);
  return JSON.parse(
    run(`JSON.stringify((function () {
      const out = [];
      const step = 7; // every seventh hex: the whole board is sampled without 4,505 boots
      for (const year of ${JSON.stringify(years)}) {
        G.t = year;
        for (let h = 0; h < HEXES.length; h += step) {
          G.cities = [{ hex: h, name: "x", pop: 1 }];
          G.builds = { granary: 0, market: 0, fort: 0 };
          G.boons = [];
          G.ant = null;
          const on = yields().slice();
          const keep = WR.agMult;
          WR.agMult = () => 1;
          const off = yields().slice();
          WR.agMult = keep;
          out.push([year, h, WR.agMult(h, year), on, off]);
        }
      }
      return out;
    })())`),
  );
}

/**
 * What the sampled rows say: every row has to earn exactly the layer's multiplier, and a row with
 * no region has to earn exactly what it earned before the model existed.
 * @param {Array} res the rows sample() returned
 * @returns {{problems: string[], covered: number, uncovered: number, atFloor: number}}
 */
function check(res) {
  const problems = [];
  const fail = (what) => problems.push(what);
  let covered = 0,
    uncovered = 0,
    atFloor = 0;
  for (const [year, hex, m, on, off] of res) {
    if (m === 1) {
      uncovered++;
      if (on[0] !== off[0] || on[1] !== off[1] || on[2] !== off[2])
        fail(
          "hex " + hex + " at " + year + " has no region but its yield moved",
        );
      continue;
    }
    covered++;
    // Money is not the same shape as food and production, and the difference is a rule rather
    // than an accident (bendang #54, 28 December 2026). site/sim-econ.js computes a settlement's
    // money in two parts:
    //
    //   y[2] += Math.max(1, (b[2] + 1) * moneyRatio(c) * agm);          // the tile's own money
    //   y[2] += (c.pop || 0) * PEOPLE_GOLD * prod;                       // what its people earn
    //
    // with prod, the production figure, carrying the same agm. The clamp is on the first part
    // only - the tile's own money, before the people's earning is added - and the people's
    // earning is added afterwards and always scales with the land. So the figure is
    // max(1, tile x m) + people x m, and what a row does depends on the tile's own money, not on
    // the total:
    //
    //   - tile at or under the floor, which is most settled tiles: the 1 is a subsistence floor
    //     the multiplier does not touch and only the people's earning above it moves, so the
    //     figure is 1 + (off - 1) x m. Hex 28 in 1000 BCE is this case: its tile money is 0.8,
    //     under the floor both with the multiplier and without it, so the whole difference
    //     between 1.2720238095238097 and 1.2888892857142857 is the people's earning.
    //   - tile above the floor: nothing is clamped and both parts scale, which is off x m.
    //
    // A total above 1 says nothing on its own: a floor of 1 plus an earning is above 1 too. Both
    // are exact figures and a row has to match one of them to the last digit.
    //
    // The floor is applied after the multiplier, and that is the whole of what the modifier does
    // not touch: a poor tile cannot be pushed above 1 by good land, and a tile already above 1
    // gets the full benefit of it.
    const money = (off, m) => [Math.max(1, off * m), 1 + (off - 1) * m];
    for (let k = 0; k < 3; k++) {
      if (k === 2) {
        if (off[2] <= 1) {
          atFloor++;
          if (Math.abs(on[2] - 1) > 1e-9)
            fail(
              "hex " +
                hex +
                " at " +
                year +
                " reads " +
                on[2] +
                " in money, the layer's " +
                m +
                " leaves a settlement earning nothing above the floor at 1",
            );
          continue;
        }
        const [whole, surplus] = money(off[2], m);
        if (Math.abs(on[2] - whole) > 1e-9 && Math.abs(on[2] - surplus) > 1e-9)
          fail(
            "hex " +
              hex +
              " at " +
              year +
              " reads " +
              on[2] +
              " in money, the layer's " +
              m +
              " gives " +
              whole +
              ", or " +
              surplus +
              " where the floor holds",
          );
        continue;
      }
      // The game clamps every category to at least 1. A category above the floor has to be exactly
      // the layer's figure; one already at the floor was clamped up from something at or below 1, so
      // the raw number is not knowable from here. What is knowable: the multiplier can only lift it,
      // and never past itself, so it stays between the floor and the multiplier.
      if (off[k] <= 1) {
        atFloor++;
        const top = m > 1 ? m + 1e-9 : 1;
        if (on[k] < 1 || on[k] > top)
          fail(
            "hex " +
              hex +
              " at " +
              year +
              " is at the floor and reads " +
              on[k] +
              ", outside 1 to " +
              m,
          );
        continue;
      }
      // The clamp runs after the multiplier, so a multiplier below 1 can push a category back to the
      // floor and the clamp lifts it there: the exact figure is the product, floored at 1.
      const want = Math.max(1, off[k] * m);
      if (Math.abs(on[k] - want) > 1e-9)
        fail(
          "hex " +
            hex +
            " at " +
            year +
            " reads " +
            on[k] +
            ", the layer's " +
            m +
            " gives " +
            want,
        );
    }
  }

  return {
    problems: problems,
    covered: covered,
    uncovered: uncovered,
    atFloor: atFloor,
  };
}

/**
 * The run: sample the board, say what the rows show, and answer with the exit code.
 * @param {{c?: object, years?: number[], rows?: Array}} [o] the context, the years, or the rows a
 *   test hands in instead of sampling the board
 * @returns {number} 1 when a row disagrees with the layer
 */
function main(o = {}) {
  const c = o.c || load(7);
  const run = (s) => vm.runInContext(s, c);
  const slices = JSON.parse(run("JSON.stringify(AG_SLICES.map((s) => s[1]))"));
  // A year between slices reads the nearer one, so 1200 and 1900 are checked too.
  const years = o.years || [...slices, 1200, 1900];
  const r = check(o.rows || sample(c, years));
  for (const p of r.problems.slice(0, 8)) console.log(p);
  console.log(
    r.problems.length
      ? r.problems.length + " problem(s) with the ArchaeoGLOBE modifier"
      : "archaeoglobe yields: " +
          r.covered +
          " sampled hexes read the layer's multiplier, " +
          r.uncovered +
          " read nothing, " +
          r.atFloor +
          " categories sat at the floor, over " +
          years.length +
          " years",
  );
  return r.problems.length ? 1 : 0;
}

if (require.main === module) process.exit(main({}));

module.exports = { check, main, sample };
