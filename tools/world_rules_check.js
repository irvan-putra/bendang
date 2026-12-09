#!/usr/bin/env node
// Part 4 step 4a check: the world rules answer exactly as the game does for every Indonesia tile.
//   node tools/world_rules_check.js
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const S = (f) => fs.readFileSync(path.join(__dirname, "..", "site", f), "utf8");
function check() {
  const ctx = vm.createContext({});
  const { loadFiles } = require("./core_sim.js");
  loadFiles(ctx, [
    "data-map.js",
    "data-hexes.js",
    "data-hexreg.js",
    "data-world-tiles.js",
    "data-world-yields.js",
    "world-tiles.js",
    "world-rules.js",
  ]);
  vm.runInContext(
    S("sim-move.js").split("function planUnit")[0] +
      ";this.HEXES=HEXES;this.WLON=WLON;this.WT=WORLD_TILES;this.build=worldTilesBuild;this." +
      "rules=worldRulesBuild;" +
      "this.hexReg=hexReg;this.hexRid=hexRid;this.near=near;this.hexGrid0=()=>{HGRID=new Map();" +
      "HEXES.forEach((h,i)=>{const k=Math.floor(h[0]/6)+','+Math.floor(h[1]/6);if(!HGRID.has" +
      "(k))HGRID.set(k,[]);HGRID.get(k).push(i);});};",
    ctx,
  );
  const W = ctx.build(ctx.HEXES, ctx.WLON, ctx.WT, 2.875),
    R = ctx.rules(W, ctx.hexReg, ctx.hexRid),
    res = [];
  const add = (name, ok, detail) => res.push({ name, ok, detail });
  add(
    "hex list: 30,795 tiles, 4,505 / 5,078 / 21,212 by size",
    R.count === 30795 &&
      R.hexList(0).length === 4505 &&
      R.hexList(1).length === 5078 &&
      R.hexList(2).length === 21212,
    R.hexList(0).length +
      " / " +
      R.hexList(1).length +
      " / " +
      R.hexList(2).length,
  );
  let bad = 0;
  const H = ctx.HEXES,
    L = ctx.WLON;
  for (let i = 0; i < 4505; i++) {
    const p = R.pos(i);
    if (
      Math.abs(p[1] - (H[i][0] - L[1]) / L[0]) > 1e-9 ||
      Math.abs(p[0] - (H[i][1] - L[3]) / L[2]) > 1e-9 ||
      R.level(i) !== 0
    )
      bad++;
  }
  add(
    "Indonesia tiles keep the game's index and position (0 to 4,504)",
    bad === 0,
    bad + " differ",
  );
  bad = 0;
  for (let i = 0; i < 4505; i++) {
    const r = R.regionOf(i),
      a = ctx.hexReg(i),
      b = ctx.hexRid(i);
    if (!r || r.rid !== b || r.reg.join() !== a.join()) bad++;
  }
  add(
    "region lookup equals hexReg and hexRid for every Indonesia tile",
    bad === 0,
    bad + " differ",
  );
  add(
    "world tiles have no region data yet",
    R.regionOf(4505) === null && R.regionOf(30794) === null,
    "null for tiles 4,505 and up",
  );
  ctx.hexGrid0();
  let notNear = 0,
    pairs = 0,
    tooMany = 0,
    missed = 0,
    withNbr = 0;
  for (let i = 0; i < 4505; i++) {
    const nb = R.indonesiaNeighbours(i),
      nr = new Set(ctx.near(H[i][0], H[i][1], 5.6));
    nr.delete(i);
    if (nb.length) withNbr++;
    if (nb.length > 8) tooMany++;
    for (const j of nb) {
      pairs++;
      if (!nr.has(j)) notNear++;
    }
    // a hex the game treats as a neighbour at 5 map units or less must be linked
    for (const j of ctx.near(H[i][0], H[i][1], 5.0))
      if (j !== i && !nb.includes(j)) missed++;
  }
  add(
    "every Indonesia neighbour link is within the game's own reach (5.6 map units)",
    notNear === 0,
    notNear + " of " + pairs.toLocaleString() + " links outside",
  );
  add(
    "every pair the game counts as touching (5 map units or less) is linked",
    missed === 0,
    missed + " missing",
  );
  add(
    "no Indonesia tile has more than 8 Indonesia neighbours",
    tooMany === 0,
    tooMany + " tiles",
  );
  {
    let bad = 0,
      closed = 0,
      ind = 0;
    for (let i = 0; i < W.n; i++) {
      const y = R.yieldOf(i);
      if (i < 4505) {
        if (y !== null) ind++;
        continue;
      }
      if (y === null) {
        closed++;
        continue;
      }
      for (const v of y) if (!(v >= 1 && v <= 4)) bad++;
    }
    add(
      "world yields: Indonesia tiles give null, 1,817 closed tiles, every yield between 1 and 4",
      ind === 0 && bad === 0 && closed === 1817,
      ind + " Indonesia, " + closed + " closed, " + bad + " out of range",
    );
  }
  add(
    "neighbours are symmetric over all tiles",
    (() => {
      for (let i = 0; i < W.n; i++)
        for (const j of R.neighbours(i))
          if (!R.neighbours(j).includes(i)) return false;
      return true;
    })(),
    "checked all 30,795",
  );
  return res;
}
module.exports = { check };
if (require.main === module) {
  const r = check();
  let fail = 0;
  for (const x of r) {
    console.log((x.ok ? "ok   " : "FAIL ") + x.name + " :: " + x.detail);
    if (!x.ok) fail++;
  }
  process.exit(fail ? 1 : 0);
}
