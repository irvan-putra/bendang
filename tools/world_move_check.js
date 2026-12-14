#!/usr/bin/env node
// Part 2 checks: step prices by centre distance, what the row drift costs, and old versus new
// journeys.
//   node tools/world_move_check.js
const vm = require("vm");
const { loadFiles } = require("./core_sim.js");
function load() {
  const ctx = vm.createContext({});
  loadFiles(ctx, [
    "data-map.js",
    "data-hexes.js",
    "data-world-tiles.js",
    "world-tiles.js",
    "world-move.js",
  ]);
  vm.runInContext(
    ";this.HEXES=HEXES;this.WLON=WLON;this.WT=WORLD_TILES;this.build=worldTilesBuild;this." +
      "mv=worldMoveBuild;",
    ctx,
  );
  const W = ctx.build(ctx.HEXES, ctx.WLON, ctx.WT, 2.875);
  return { W, M: ctx.mv(W, ctx.WLON), HEXES: ctx.HEXES };
}
// Random pairs of 50 km tiles: the distance cost of the route against counting every step at one
// ideal tile-width. Pairs that land on the same tile, and routes too short to compare, are
// dropped, which is why the caller checks how many journeys came back.
function journeyDiffs(W, t2, M, rnd, count) {
  const diffs = [];
  for (let k = 0; k < count; k++) {
    const a = t2[Math.floor(rnd() * t2.length)],
      b = t2[Math.floor(rnd() * t2.length)];
    if (a === b) continue;
    const r = M.route(a, b, 30, (i) => W.lvl[i] === 2);
    if (!r || r.path.length < 6) continue;
    const counted = ((r.path.length - 1) * Math.sqrt(3) * 50 * M.perTrue) / 30;
    diffs.push(r.cost / counted - 1);
  }
  return diffs.sort((x, y) => x - y);
}
// The same journeys twice: once allowed to cross into 25 km tiles, once on 12.5 km tiles only.
function routeCompare(grp, M, rnd, n0) {
  let tested = 0,
    changed = 0,
    faster = 0,
    worse = 0,
    maxPct = 0;
  for (const g of grp)
    for (let k = 0; k < 25; k++) {
      const a = g[Math.floor(rnd() * g.length)],
        b = g[Math.floor(rnd() * g.length)];
      if (a === b) continue;
      const o = M.route(a, b, 30, (i) => i < n0),
        nw = M.route(a, b, 30, null);
      if (!o || !nw) continue;
      tested++;
      const d = nw.cost - o.cost;
      if (Math.abs(d) > 1e-9) {
        changed++;
        if (d < 0) faster++;
        else worse++;
        const p = (100 * Math.abs(d)) / o.cost;
        if (p > maxPct) maxPct = p;
      }
    }
  return { tested, changed, faster, worse, maxPct };
}
function check(data) {
  const { W, M, HEXES } = data || load(),
    res = [],
    add = (name, ok, detail) => res.push({ name, ok, detail });
  // 1. Indonesia steps: same as planUnit (map units x 6.25), for every pair of touching 12.5 km
  // tiles
  let pairs = 0,
    bad = 0;
  for (let i = 0; i < W.n0; i++)
    for (const j of W.nbr[i])
      if (j > i && j < W.n0) {
        pairs++;
        const old =
          Math.hypot(HEXES[i][0] - HEXES[j][0], HEXES[i][1] - HEXES[j][1]) *
          6.25;
        if (Math.abs(M.stepKm(i, j) - old) > 1e-9) bad++;
      }
  add(
    "Indonesia steps cost exactly what planUnit charges today",
    bad === 0,
    bad + " of " + pairs.toLocaleString() + " pairs differ",
  );
  // 2. drift price: step cost against one ideal tile-width, same-size links at 25 and 50 km
  const hist = { lvl1: [0, 0, 0, 0], lvl2: [0, 0, 0, 0] };
  let tot1 = 0,
    tot2 = 0;
  for (let i = W.n0; i < W.n; i++)
    for (const j of W.nbr[i])
      if (j > i && W.lvl[i] === W.lvl[j]) {
        const r = M.stepKm(i, j) / (Math.sqrt(3) * W.rad[i] * M.perTrue),
          h = hist["lvl" + W.lvl[i]],
          b = r < 0.9 ? 0 : r < 1.1 ? 1 : r < 1.25 ? 2 : 3;
        h[b]++;
        W.lvl[i] === 1 ? tot1++ : tot2++;
      }
  const pc = (h, t) =>
    h.map((x) => ((100 * x) / t).toFixed(1) + "%").join(" / ");
  add(
    "drift price, same-size links (under 0.9, 0.9 to 1.1, 1.1 to " +
      "1.25, over 1.25 of one ideal step)",
    true,
    "25 km: " +
      pc(hist.lvl1, tot1) +
      " of " +
      tot1.toLocaleString() +
      "; 50 km: " +
      pc(hist.lvl2, tot2) +
      " of " +
      tot2.toLocaleString(),
  );
  // 3. journeys: random pairs of 50 km tiles in the biggest land piece, distance steps against
  // counting steps at one ideal step each
  const comp = new Int32Array(W.n).fill(-1);
  let nc = 0;
  const sizes = [];
  for (let i = 0; i < W.n; i++) {
    if (comp[i] >= 0) continue;
    const st = [i];
    let c = 0;
    comp[i] = nc;
    while (st.length) {
      const a = st.pop();
      c++;
      for (const b of W.nbr[a])
        if (comp[b] < 0) {
          comp[b] = nc;
          st.push(b);
        }
    }
    sizes.push(c);
    nc++;
  }
  const big = sizes.indexOf(Math.max(...sizes)),
    t2 = [];
  for (let i = W.n0 + W.n1; i < W.n; i++) if (comp[i] === big) t2.push(i);
  let seed = 12345;
  const rnd = () =>
    (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const diffs = journeyDiffs(W, t2, M, rnd, 60);
  const med = diffs[diffs.length >> 1];
  add(
    "journeys over 50 km tiles: distance cost against counting each step as one tile-width",
    diffs.length > 20,
    diffs.length +
      " journeys; median " +
      (100 * med).toFixed(1) +
      "%, from " +
      (100 * diffs[0]).toFixed(1) +
      "% to " +
      (100 * diffs[diffs.length - 1]).toFixed(1) +
      "%",
  );
  // 4. Indonesia journeys: only-12.5-km routes against routes that may also cross into 25 km tiles
  const lm = [];
  for (let i = 0; i < W.n0; i++) lm.push(i);
  const byComp = new Map();
  for (const i of lm) {
    (byComp.get(comp[i]) || byComp.set(comp[i], []).get(comp[i])).push(i);
  }
  const grp = [...byComp.values()]
    .filter((g) => g.length > 300)
    .sort((a, b) => b.length - a.length);
  const { tested, changed, faster, worse, maxPct } = routeCompare(
    grp,
    M,
    rnd,
    W.n0,
  );
  add(
    "Indonesia land journeys: routes that may also use 25 km tiles against 12.5 km only",
    worse === 0,
    tested +
      " random journeys inside " +
      grp.length +
      " big islands; " +
      changed +
      " change, " +
      faster +
      " faster, " +
      worse +
      " slower; biggest change " +
      maxPct.toFixed(1) +
      "%",
  );
  // 5. a destination on another landmass: the search has to say there is no way there, rather
  // than hand back a path across open water. Sea legs are not part of this part of the work, so a
  // route that does not exist is the honest answer.
  {
    const land = [];
    for (let i = W.n0; i < W.n; i++) if (W.lvl[i] > 0) land.push(i);
    const from = land[0],
      to = land[land.length - 1],
      r = land.length ? M.route(from, to) : null;
    add(
      "a destination on another landmass has no route, rather than one across open water",
      r === null,
      !land.length
        ? "no world land to ask about"
        : r === null
          ? "no route from " + from + " to " + to
          : "a route of " + r.cost.toFixed(1) + " game km",
    );
  }
  return { res };
}
function cli(opts) {
  const { res } = check(opts && opts.data);
  for (const r of res)
    console.log((r.ok ? "ok   " : "FAIL ") + r.name + ": " + r.detail);
  return res.some((r) => !r.ok) ? 1 : 0;
}

module.exports = { load, check, cli, journeyDiffs, routeCompare };
if (require.main === module) process.exit(cli());
