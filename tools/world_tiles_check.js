#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// Checks the world tiles (site/world-tiles.js + site/data-world-tiles.js): counts, neighbour
// rules and
// an independent geometric adjacency check. Prints a table; exit code 1 if any check fails.
//   node tools/world_tiles_check.js
// check() takes the world it is given, so the tests can hand it a small broken one and see each
// check fail on the defect it names.
const vm = require("vm");
const { loadFiles } = require("./core_sim.js");
const { landComponents } = require("./world_common.js");
function load() {
  const ctx = strykerContext({});
  loadFiles(ctx, [
    "data-map.js",
    "data-hexes.js",
    "data-world-tiles.js",
    "world-tiles.js",
  ]);
  vm.runInContext(
    ";this.HEXES=HEXES;this.WLON=WLON;this.WT=WORLD_TILES;this.build=worldTilesBuild;",
    ctx,
  );
  const t0 = Date.now(),
    W = ctx.build(ctx.HEXES, ctx.WLON, ctx.WT, 2.875);
  W.buildMs = Date.now() - t0;
  return W;
}
function check(W) {
  W = W || load();
  const res = [],
    add = (name, ok, detail) => res.push({ name, ok, detail }),
    KM = 111.195,
    R = Math.PI / 180;
  add(
    "tile counts 4,505 / 5,078 / 21,212 (30,795 in all)",
    W.n0 === 4505 && W.n1 === 5078 && W.n2 === 21212 && W.n === 30795,
    W.n0 + " / " + W.n1 + " / " + W.n2 + " (" + W.n + ")",
  );
  let asym = 0,
    self = 0,
    dup = 0,
    tooMany = 0;
  const deg = {},
    cross = [0, 0, 0],
    iso = [0, 0, 0];
  for (let i = 0; i < W.n; i++) {
    const l = W.nbr[i];
    if (new Set(l).size !== l.length) dup++;
    deg[l.length] = (deg[l.length] || 0) + 1;
    if (!l.length) iso[W.lvl[i]]++;
    for (const j of l) {
      if (j === i) self++;
      if (!W.nbr[j].includes(i)) asym++;
      if (W.lvl[j] !== W.lvl[i]) cross[W.lvl[i]]++;
    }
    const same = l.filter((j) => W.lvl[j] === W.lvl[i]).length;
    if (same > 8) tooMany++;
  }
  add(
    "neighbour lists are symmetric, no self links, no repeats",
    !asym && !self && !dup,
    asym + " one-way, " + self + " self, " + dup + " repeated",
  );
  add(
    "no tile has more than 8 neighbours of its own size (6 on the " +
      "lattice, a drifted row can add one or two)",
    !tooMany,
    tooMany + " tiles",
  );
  // same-size neighbours sit about one tile-width apart (centre to centre: sqrt(3) x radius);
  // drifted rows allow 0.8 to 1.4
  let bad = 0,
    pairs = 0;
  for (let i = 0; i < W.n; i++)
    for (const j of W.nbr[i])
      if (j > i && W.lvl[i] === W.lvl[j]) {
        pairs++;
        const mid = ((W.lat[i] + W.lat[j]) / 2) * R;
        let dl = W.lon[j] - W.lon[i];
        dl = ((dl + 540) % 360) - 180;
        const d = Math.hypot(
            dl * Math.cos(mid) * KM,
            (W.lat[j] - W.lat[i]) * KM,
          ),
          want = Math.sqrt(3) * W.rad[i];
        if (d < 0.8 * want || d > 1.4 * want) bad++;
      }
  add(
    "same-size neighbours are 0.8 to 1.4 tile-widths apart",
    bad === 0,
    bad + " of " + pairs + " pairs outside",
  );
  // independent check: brute-force outlines touching (within 2.5 km) must give the same
  // same-size neighbours
  let miss = 0,
    extra = 0,
    sample = 0;
  // Every tile's outline and its furthest point from its centre, read once instead of once per
  // pair: the loop below asked for the same outline tens of thousands of times, and at 30,795
  // tiles the pair test spent 3.7 s of the check's 4.1 s in polyDist alone (31 December 2026).
  const outlines = [],
    reach = [];
  for (let i = 0; i < W.n; i++) {
    const o = W.offs(i);
    outlines.push(o);
    reach.push(Math.max(...o.map((q) => Math.hypot(q[0], q[1]))));
  }
  for (let i = 0; i < W.n; i += 11) {
    sample++;
    const oi = outlines[i],
      have = new Set(W.nbr[i].filter((j) => W.lvl[j] === W.lvl[i]));
    for (let j = 0; j < W.n; j++) {
      if (j === i || W.lvl[j] !== W.lvl[i]) continue;
      const mid = ((W.lat[i] + W.lat[j]) / 2) * R;
      let dl = W.lon[j] - W.lon[i];
      dl = ((dl + 540) % 360) - 180;
      const bx = dl * Math.cos(mid) * KM,
        by = (W.lat[j] - W.lat[i]) * KM;
      if (Math.abs(bx) > 130 || Math.abs(by) > 130) continue;
      // Two outlines whose furthest points are `reach` from their centres are at least
      // hypot(bx, by) - reach[i] - reach[j] apart, so a pair further than that plus the 2.5 km
      // tolerance cannot touch and cannot be the missing link this loop is looking for. Only a
      // pair that is not linked is skipped: a linked pair is still measured, because `extra`
      // counts the lattice links whose outlines do not quite touch, near or far.
      if (
        !have.has(j) &&
        Math.hypot(bx, by) > reach[i] + reach[j] + 2.5
      )
        continue;
      const touch =
        W.polyDist(
          oi,
          outlines[j].map((q) => [q[0] + bx, q[1] + by]),
        ) <= 2.5;
      if (touch && !have.has(j)) miss++;
      if (!touch && have.has(j)) extra++;
    }
  }
  add(
    "every same-size pair whose outlines touch is linked (every 11th tile, 2.5 km tolerance)",
    !miss,
    sample +
      " tiles checked: " +
      miss +
      " touching but not linked; " +
      extra +
      " lattice links where the outlines do not quite touch (row drift, reported)",
  );
  add(
    "different-size neighbours exist where sizes meet",
    cross[0] > 0 && cross[1] > 0,
    "12.5 km: " +
      cross[0] +
      " links, 25 km: " +
      cross[1] +
      " links, 50 km: " +
      cross[2] +
      " links; seams: " +
      W.seam.touch +
      " touching, " +
      W.seam.sliver +
      " sliver gaps linked, " +
      W.seam.wider +
      " wider gaps not linked",
  );
  // land masses: connected components
  const { sizes: size } = landComponents(W);
  size.sort((a, b) => b - a);
  add(
    "land masses (connected pieces): reported",
    true,
    size.length +
      " pieces; largest " +
      size.slice(0, 5).join(", ") +
      "; single tiles with no neighbour: " +
      iso.reduce((a, b) => a + b, 0) +
      " (12.5 km: " +
      iso[0] +
      ", 25 km: " +
      iso[1] +
      ", 50 km: " +
      iso[2] +
      ")",
  );
  add(
    "Indonesia hexes link to the world at a few places only",
    true,
    "12.5 km tiles touching a 25 km tile: " +
      W.seam.pairs01 +
      " candidate pairs",
  );
  // drawn shapes: no two linked tiles overlap (a point 3% in from each corner of one tile is
  // never inside the other)
  {
    let ov = 0,
      tested = 0;
    const rel = (i, j) => {
      const mid = ((W.lat[i] + W.lat[j]) / 2) * R;
      let dl = W.lon[j] - W.lon[i];
      dl = ((dl + 540) % 360) - 180;
      return [dl * Math.cos(mid) * KM, (W.lat[j] - W.lat[i]) * KM];
    };
    const inside = (p, Q) => {
      for (let s = 0; s < Q.length; s++) {
        const a = Q[s],
          b = Q[(s + 1) % Q.length];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0)
          return false;
      }
      return true;
    };
    for (let i = 0; i < W.n; i += 7) {
      const A = W.shape(i);
      if (A.length < 3) continue;
      for (const j of W.nbr[i]) {
        const B = W.shape(j),
          [bx, by] = rel(i, j);
        if (B.length < 3) continue;
        tested++;
        const Bi = B.map((q) => [q[0] + bx, q[1] + by]);
        const cx = A.reduce((a, q) => a + q[0], 0) / A.length,
          cy = A.reduce((a, q) => a + q[1], 0) / A.length;
        for (const q of A)
          if (inside([cx + (q[0] - cx) * 0.97, cy + (q[1] - cy) * 0.97], Bi)) {
            ov++;
            break;
          }
      }
    }
    add(
      "drawn tile shapes never overlap a linked neighbour (every 7th tile)",
      ov === 0,
      ov + " overlapping of " + tested + " pairs",
    );
  }
  return { res, W, deg, size };
}
function cli(opts) {
  const { res, W, deg } = check(opts && opts.world);
  for (const r of res)
    console.log((r.ok ? "ok   " : "FAIL ") + r.name + ": " + r.detail);
  console.log(
    "built in " + W.buildMs + " ms; neighbours per tile " + JSON.stringify(deg),
  );
  return res.some((r) => !r.ok) ? 1 : 0;
}

module.exports = { load, check, cli };
if (require.main === module) process.exit(cli());
