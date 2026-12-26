#!/usr/bin/env node
// Every tile gives at least 1, in every category, in every era (Irvan, 21 Dec 2026: "all the tiles
// is at minimum 1 per category"). This is the check that holds that promise, and it asks the game's
// own yields() rather than recomputing the rule, so a change to the yield function cannot pass it
// without meeting the promise:
//   - every world tile with land, one town on it, nothing built: each category at least 1;
//   - a settlement on a tile with no land: each category at least 1;
//   - every Indonesian hex, in every era and at every year the era data covers: each category at
//     least 1, through the class table, the HYDE era factors, the yieldprov factor and the regency
//     money ratio, with whatever the yield function does to them.
//   node tools/yield_floor_check.js
const { load } = require("./core_sim.js");
const vm = require("vm");

const c = load(7);
const run = (s) => vm.runInContext(s, c);

const res = run(`(() => {
  const bad = [];
  const one = (c0) => {
    G.cities = [c0];
    G.builds = { granary: 0, market: 0, fort: 0 };
    G.boons = [];
    G.ant = null;
    return yields();
  };
  const minWorld = { f: Infinity, p: Infinity, m: Infinity };
  let land = 0, closed = 0, noLand = null;
  const W = WYIELD, n0 = WYIELD_N0, n = WR.count;
  for (let i = n0; i < n; i++) {
    const s = W.substr((i - n0) * 3, 3);
    const closedTile = s.charAt(0) === "-";
    const y = one({ hex: null, tile: i, name: "x", pop: 1 });
    if (closedTile) {
      closed++;
      if (!noLand) noLand = y.slice();
    } else {
      land++;
      minWorld.f = Math.min(minWorld.f, y[0]);
      minWorld.p = Math.min(minWorld.p, y[1]);
      minWorld.m = Math.min(minWorld.m, y[2]);
    }
    if (y[0] < 1 || y[1] < 1 || y[2] < 1) bad.push({ tile: i, f: y[0], p: y[1], m: y[2] });
  }
  const floor = WR.yieldFloor();
  const years = (typeof HYDE_Y !== "undefined" ? HYDE_Y.slice() : [800, 1850, 2023]).concat([2040, 2100]);
  const minIndo = { f: Infinity, p: Infinity, m: Infinity };
  let hexes = 0;
  for (const t of years) {
    G.t = t;
    G.era = t < 1600 ? "early" : t < 1945 ? "colonial" : "modern";
    G.fic = t >= 2024;
    for (let h = 0; h < HEXES.length; h++) {
      const y = one({ hex: h, name: "x", pop: 1 });
      hexes++;
      minIndo.f = Math.min(minIndo.f, y[0]);
      minIndo.p = Math.min(minIndo.p, y[1]);
      minIndo.m = Math.min(minIndo.m, y[2]);
      if (y[0] < 1 || y[1] < 1 || y[2] < 1) bad.push({ hex: h, year: t, f: y[0], p: y[1], m: y[2] });
    }
  }
  return { land, closed, floor, noLand, minWorld, minIndo, hexes, years: years.length, bad: bad.slice(0, 10), badCount: bad.length };
})()`);

/**
 * The checks, over one measured result.
 * @param {object} res the figures the measurement produced
 * @returns {{name: string, ok: boolean, detail: string}[]} one result per check
 */
function checks(res) {
  const out = [];
  const add = (name, ok, detail) => out.push({ name, ok, detail });
  add(
    "every world tile with land yields at least 1 in all three",
    res.bad.every((b) => b.tile === undefined || b.tile === null) ||
      res.badCount === 0,
    res.land +
      " land tiles, lowest food " +
      res.minWorld.f.toFixed(2) +
      ", production " +
      res.minWorld.p.toFixed(2) +
      ", money " +
      res.minWorld.m.toFixed(2),
  );
  add(
    "a settlement with no land earns at least 1 in all three",
    res.noLand.every((v) => v >= 1) && res.floor.every((v) => v >= 1),
    "floor " +
      res.floor.map((v) => v.toFixed(2)).join(" / ") +
      " gives a town " +
      res.noLand.map((v) => v.toFixed(2)).join(" / ") +
      " over " +
      res.closed +
      " closed tiles",
  );
  add(
    "every Indonesian hex yields at least 1 in all three, in every era and year",
    res.bad.every((b) => b.hex === undefined || b.hex === null) ||
      res.badCount === 0,
    res.hexes +
      " hex-years over " +
      res.years +
      " years, lowest food " +
      res.minIndo.f.toFixed(2) +
      ", production " +
      res.minIndo.p.toFixed(2) +
      ", money " +
      res.minIndo.m.toFixed(2),
  );
  add(
    "nothing anywhere is below 1",
    res.badCount === 0,
    res.badCount === 0
      ? "no tile is below 1"
      : res.badCount + " cases below 1, first " + JSON.stringify(res.bad[0]),
  );

  return out;
}

/**
 * Print the checks and say whether the run failed.
 * @param {{name: string, ok: boolean, detail: string}[]} out one result per check
 * @param {Function} log where to print
 * @returns {number} the exit code
 */
function report(out, log = console.log) {
  let bad = 0;
  for (const c2 of out) {
    log((c2.ok ? "ok   " : "FAIL ") + c2.name + " :: " + c2.detail);
    if (!c2.ok) bad++;
  }
  return bad ? 1 : 0;
}

module.exports = { checks, report, res };

if (require.main === module) process.exit(report(checks(res)));
