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
          const city = { hex: h, name: "x", pop: 1 };
          G.cities = [city];
          G.builds = { granary: 0, market: 0, fort: 0 };
          G.boons = [];
          G.ant = null;
          const workOn = popWork(city);
          const on = yields().slice();
          const keep = WR.agMult;
          WR.agMult = () => 1;
          // The capacity the share is measured against is built from the tile's yields, so turning
          // the layer off changes the share as well as the yield: both are read here.
          const workOff = popWork(city);
          const off = yields().slice();
          WR.agMult = keep;
          // The share of the tile's capacity its people work (#96): the settlement's food and
          // production are the land's yield times this, so the check has to undo it before it can
          // apply the layer's multiplier and put it back.
          out.push([year, h, WR.agMult(h, year), on, off, workOn, workOff]);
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
function check(res, rule) {
  const compound = (rule && rule.compound) || 0;
  const peopleGold = (rule && rule.peopleGold) || 0;
  const problems = [];
  const fail = (what) => problems.push(what);
  let covered = 0,
    uncovered = 0,
    atFloor = 0;
  for (const [year, hex, m, on, off, workOn, workOff] of res) {
    if (m === 1) {
      uncovered++;
      if (on[0] !== off[0] || on[1] !== off[1] || on[2] !== off[2])
        fail(
          "hex " + hex + " at " + year + " has no region but its yield moved",
        );
      continue;
    }
    covered++;
    // The floor comes first and the multiplier second, for money as for the other two categories
    // (bendang #54, 28 December 2026). A settlement's money is its tile's own money floored at 1,
    // plus what its people earn from the production figure, and the modifier scales both:
    //
    //   y[2] += Math.max(1, (b[2] + 1) * moneyRatio(c)) * agm;   // floored, then scaled
    //   y[2] += (c.pop || 0) * PEOPLE_GOLD * prod;                // the people's earning, with agm
    //
    // So the whole figure scales, and the floor is what makes every settlement bring in at least
    // one unit of money: good land on a poor tile shows instead of being flattened to 1. The
    // order is the rule - Irvan chose it on 28 December 2026 over scaling first and flooring
    // after, where a poor tile's gain was swallowed by the floor. Hex 28 in 1000 BCE reads
    // 1.350889285714286, which is its 1.2720238095238097 at the floor, times 1.062.
    for (let k = 0; k < 3; k++) {
      const shareOn = workOn || 1;
      const shareOff = workOff || 1;
      // The tile's own figure with the layer applied, floored at 1 the way landYield() floors it:
      // the modifier is applied 1 + LAND_COMPOUND x (own - 1) times, once at the minimum and once
      // more for each unit the tile gives above it, and a loss is not compounded (bendang #54, so a
      // tile giving 2 takes the modifier twice and one giving 3 takes it three times).
      const once = (own) => {
        const at = Math.max(1, own);
        return Math.max(
          1,
          at * Math.pow(m, m > 1 ? 1 + compound * (at - 1) : 1),
        );
      };
      // Food and production are the land's yield times the share of it the settlement's people
      // work, floored at 1 (#96), so `off` is that product and not the tile's own figure: the share
      // comes back out, the layer goes on what is left, and the share goes back on. Money is two
      // figures - the tile's own money and what its people earn from the worked production - and
      // the worked production with the layer on is `on[1]`, so the earning is read from there
      // rather than recomputed from `off[1]`, which is the same figure before the share is applied.
      //
      // The game clamps every category to at least 1, and what a clamped figure was before the
      // clamp is not knowable from here, so a row whose layer-off reading sits at the floor is
      // bounded instead of equated.
      let lo, hi;
      if (k === 2 && off[2] <= 1) {
        // The whole money figure sits at the floor, so the layer can only lift it to what the tile
        // gives at the top of the range it is known to lie in, plus the people's earning.
        atFloor++;
        lo = 1;
        hi = once(1) + (on[1] > 1 ? peopleGold * on[1] : peopleGold);
      } else if (k === 2) {
        if (off[1] > 1 && on[1] > 1) {
          lo = hi =
            once(Math.max(0, off[2] - peopleGold * off[1])) +
            peopleGold * on[1];
        } else {
          // The people's earning is taken from the production figure before it is floored, so
          // where either reading sits at the floor the earning is only known to lie between
          // nothing and the rate: the tile's own money is what is left of the money once the
          // earning comes out, and both ends of that are carried through.
          lo = once(Math.max(0, off[2] - peopleGold));
          hi = once(off[2]) + peopleGold;
        }
      } else if (off[k] > 1) {
        lo = hi = Math.max(1, once(off[k] / shareOff) * shareOn);
      } else {
        // At the floor: the tile's own figure is only known to be at most 1 / shareOff, and the
        // modified figure grows with it, so that is the most the layer can lift the category to.
        atFloor++;
        lo = 1;
        hi = Math.max(1, once(1 / shareOff) * shareOn);
      }
      if (on[k] < lo - 1e-9 || on[k] > hi + 1e-9)
        fail(
          lo === hi
            ? "hex " +
                hex +
                " at " +
                year +
                " reads " +
                on[k] +
                ", the layer's " +
                m +
                " gives " +
                lo
            : "hex " +
                hex +
                " at " +
                year +
                " is at the floor and reads " +
                on[k] +
                ", outside " +
                lo +
                " to " +
                hi,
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
  const rule = {
    compound: Number(run("LAND_COMPOUND")),
    peopleGold: Number(run("PEOPLE_GOLD")),
  };
  const r = check(o.rows || sample(c, years), rule);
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
