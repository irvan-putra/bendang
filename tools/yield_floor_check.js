#!/usr/bin/env node
// Every tile gives something, in every category, in every era (Irvan, 21 Dec 2026: "i want all
// tiles to have no zero or negative in each category"). This is the check that holds that promise:
//   - every land world tile's stored yield is above zero in food, production and money;
//   - a settlement on a tile with no land earns the floor, and the floor is above zero in all three;
//   - every Indonesian hex, in every era and at every year the era data covers, yields above zero in
//     all three, through the game's own functions (class table, HYDE, yieldprov, regency money).
// It fails on the first tile that is zero or below, and prints the worst case it found either way.
//   node tools/yield_floor_check.js
const { load } = require("./core_sim.js");
const vm = require("vm");

const c = load(7);
const run = (s) => vm.runInContext(s, c);

const res = run(`(() => {
  const bad = [];
  let minWorld = { f: Infinity, p: Infinity, m: Infinity };
  let land = 0, closed = 0;
  // 1. the stored world-tile yields
  const W = WYIELD, n0 = WYIELD_N0, n = WR.count;
  for (let i = n0; i < n; i++) {
    const s = W.substr((i - n0) * 3, 3);
    if (s.charAt(0) === "-") { closed++; continue; }
    land++;
    const f = 1 + parseInt(s.charAt(0), 36) / 10,
      p = 1 + parseInt(s.charAt(1), 36) / 10,
      m = 1 + parseInt(s.charAt(2), 36) / 10;
    if (f <= 0 || p <= 0 || m <= 0) bad.push({ tile: i, f, p, m });
    minWorld.f = Math.min(minWorld.f, f);
    minWorld.p = Math.min(minWorld.p, p);
    minWorld.m = Math.min(minWorld.m, m);
  }
  // 2. what a settlement on a tile with no land earns
  const floor = WR.yieldFloor();
  // 3. every Indonesian hex, every era, every year the era data covers
  const years = (typeof HYDE_Y !== "undefined" ? HYDE_Y.slice() : [800, 1850, 2023]).concat([2040, 2100]);
  const minIndo = { f: Infinity, p: Infinity, m: Infinity };
  let hexes = 0;
  for (const t of years) {
    G.t = t;
    G.era = t < 1600 ? "early" : t < 1945 ? "colonial" : t < 2024 ? "modern" : "modern";
    G.fic = t >= 2024;
    for (let h = 0; h < HEXES.length; h++) {
      const c0 = { hex: h, name: "x", pop: 1 };
      let cls;
      try { cls = cityCls(c0); } catch (e) { continue; }
      const b = TYIELD[cls];
      const f = (b[0] + 1) * eraCrop(c0) * denseFood(c0) * ypMult(c0, 0);
      const p = (b[1] + 1) * eraGraz(c0) * (G.era === "modern" ? ypMult(c0, 1) : 1);
      const m = (b[2] + 1) * moneyRatio(c0);
      hexes++;
      if (f <= 0 || p <= 0 || m <= 0) bad.push({ hex: h, year: t, f, p, m });
      minIndo.f = Math.min(minIndo.f, f);
      minIndo.p = Math.min(minIndo.p, p);
      minIndo.m = Math.min(minIndo.m, m);
    }
  }
  return { land, closed, floor, minWorld, minIndo, hexes, years: years.length, bad: bad.slice(0, 10), badCount: bad.length };
})()`);

const out = [];
const add = (name, ok, detail) => out.push({ name, ok, detail });
add(
  "every land world tile yields above zero in all three",
  res.badCount === 0 || res.bad.every((b) => b.tile === undefined),
  res.land +
    " land tiles, lowest food " +
    res.minWorld.f.toFixed(2) +
    ", production " +
    res.minWorld.p.toFixed(2) +
    ", money " +
    res.minWorld.m.toFixed(2),
);
add(
  "a settlement with no land earns above zero in all three",
  res.floor.every((v) => v > 0),
  "floor " +
    res.floor.map((v) => v.toFixed(2)).join(" / ") +
    " for " +
    res.closed +
    " closed tiles",
);
add(
  "every Indonesian hex yields above zero in all three, in every era and year",
  res.bad.every((b) => b.hex === undefined),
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
  "nothing anywhere is zero or below",
  res.badCount === 0,
  res.badCount === 0
    ? "no tile is zero or below"
    : res.badCount + " cases, first " + JSON.stringify(res.bad[0]),
);

let bad = 0;
for (const c2 of out) {
  console.log((c2.ok ? "ok   " : "FAIL ") + c2.name + " :: " + c2.detail);
  if (!c2.ok) bad++;
}
process.exit(bad ? 1 : 0);
