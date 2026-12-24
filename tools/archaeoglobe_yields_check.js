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

const c = load(7);
const run = (s) => vm.runInContext(s, c);
const problems = [];
const fail = (what) => problems.push(what);

const slices = JSON.parse(run("JSON.stringify(AG_SLICES.map((s) => s[1]))"));
// A year between slices reads the nearer one, so 1200 and 1900 are checked too.
const testYears = [...slices, 1200, 1900];

const res = JSON.parse(
  run(`JSON.stringify((function () {
    const out = [];
    const step = 7; // every seventh hex: the whole board is sampled without 4,505 boots
    for (const year of ${JSON.stringify(testYears)}) {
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

let covered = 0,
  uncovered = 0,
  atFloor = 0;
for (const [year, hex, m, on, off] of res) {
  if (m === 1) {
    uncovered++;
    if (on[0] !== off[0] || on[1] !== off[1] || on[2] !== off[2])
      fail("hex " + hex + " at " + year + " has no region but its yield moved");
    continue;
  }
  covered++;
  for (let k = 0; k < 3; k++) {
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

for (const p of problems.slice(0, 8)) console.log(p);
console.log(
  problems.length
    ? problems.length + " problem(s) with the ArchaeoGLOBE modifier"
    : "archaeoglobe yields: " +
        covered +
        " sampled hexes read the layer's multiplier, " +
        uncovered +
        " read nothing, " +
        atFloor +
        " categories sat at the floor, over " +
        testYears.length +
        " years",
);
process.exit(problems.length ? 1 : 0);
