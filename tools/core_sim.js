#!/usr/bin/env node
// Headless auto-play of bendang using site/core.js only (no browser, no DOM).
// Same seeded RNG and policies as tools/balance_sim.py, so the two can be compared run for run.
//   node tools/core_sim.js run --games 4 --until 1650 --out /tmp/core.json
//   node tools/core_sim.js one Srivijaya 7 first 1650      (prints the per-step trace as JSON)
// Policies: random (any open button, in option order), first, last.
const fs = require("fs"), vm = require("vm"), path = require("path");
const SRC = fs.readFileSync(path.join(__dirname, "..", "site", "core.js"), "utf8");

function load(seed) {
  const ctx = vm.createContext({console, Math: Object.create(Math), Date, JSON, Map, Set, performance: {now: () => 0}});
  let a = seed >>> 0;
  ctx.Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  vm.runInContext(SRC, ctx);
  return ctx;
}
const snapOf = G => ({t: +G.t.toFixed(1), era: G.era, gold: Math.round(G.gold), food: Math.round(G.food), prod: Math.round(G.prod), tech: Math.round(G.tech), str: Math.round(G.str), happy: Math.round(G.happy), cities: G.cities.length});

function play(realm, seed, policy, until, trace) {
  const c = load(seed), run = s => vm.runInContext(s, c);
  const idx = run("KINGDOMS.findIndex(k => k.name === " + JSON.stringify(realm) + ")");
  if (idx < 0) return {error: "no realm " + realm};
  run("startGame(" + idx + ")");
  const out = {realm, seed, policy, snaps: {}, gates: {}, cards: 0, steps: []};
  const marks = [1602, 1950, 2023];
  let guard = 0;
  while (guard++ < 12000) {
    const G = run("G"), t = G.t;
    for (const m of marks) if (t >= m && !out.snaps[m]) out.snaps[m] = snapOf(G);
    if (t >= until) break;
    if (G.pending) {
      out.cards++;
      const opts = G.pending.opts, open = [];
      opts.forEach((o, i) => {
        const dis = !!run("gateReason(G.pending.opts[" + i + "])");
        if (!dis) open.push(i);
      });
      if (!open.length) { out.stuck = snapOf(G); break; }
      let i;
      if (policy === "first") i = open[0]; else if (policy === "last") i = open[open.length - 1];
      else i = open[Math.floor(c.Math.random() * open.length)];
      run("choose(" + i + ")");
      if (trace) out.steps.push(i);
      continue;
    }
    run("skipAhead()");
    if (trace) out.steps.push("a" + G.t.toFixed(3));
  }
  out.final = snapOf(run("G"));
  out.hash = run("JSON.stringify(G, (k, v) => (k === 'look' || k === 'pv') ? undefined : v)");
  return out;
}
module.exports = {play, load};

if (require.main === module) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "one") {
    const [realm, seed, policy, until] = rest;
    const r = play(realm, +seed, policy, +until, true);
    console.log(JSON.stringify(r));
  } else if (cmd === "run") {
    const get = (k, d) => { const i = rest.indexOf("--" + k); return i < 0 ? d : rest[i + 1]; };
    const games = +get("games", 4), until = +get("until", 1650), outp = get("out", "/tmp/core.json");
    const ctx = load(1), realms = vm.runInContext("KINGDOMS.filter(k => !k.nostart).map(k => k.name)", ctx);
    const res = [], t0 = Date.now();
    for (const realm of realms) for (const policy of ["random", "first", "last"]) for (let s = 1; s <= games; s++) res.push(play(realm, s, policy, until, false));
    fs.writeFileSync(outp, JSON.stringify(res.map(r => { delete r.steps; delete r.hash; return r; })));
    console.log(res.length + " games in " + ((Date.now() - t0) / 1000).toFixed(1) + " s -> " + outp);
  }
}
