#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// Rules and tests, step 4a check: the world rules answer exactly as the game does for every Indonesia tile.
//   node tools/world_rules_check.js
const vm = require("vm"),
  path = require("path");
const S = (f) => source(path.join(__dirname, "..", "site", f));
// opts carries a patch for either side of the comparison, so the check can be run against a
// world that answers wrongly: a check nobody has seen fail is a check nobody can trust, and the
// failure arms below are the only place its answers are ever judged.
/** A world, loaded the way the page loads it. `extra` names files a caller also needs in it. */
function loadWorld(extra) {
  const ctx = strykerContext({});
  const { loadFiles } = require("./core_sim.js");
  loadFiles(
    ctx,
    [
      "data-map.js",
      "data-hexes.js",
      "data-hexreg.js",
      "data-world-tiles.js",
      "data-world-yields.js",
    ].concat(extra || [], ["world-tiles.js", "world-rules.js"]),
  );
  vm.runInContext(
    S("sim-move.js").split("function planUnit")[0] +
      ";this.HEXES=HEXES;this.WLON=WLON;this.WT=WORLD_TILES;this.build=worldTilesBuild;this." +
      "rules=worldRulesBuild;this.lazy=worldRulesLazy;" +
      "this.hexReg=hexReg;this.hexRid=hexRid;this.near=near;this.hexGrid0=()=>{HGRID=new Map();" +
      "HEXES.forEach((h,i)=>{const k=Math.floor(h[0]/6)+','+Math.floor(h[1]/6);if(!HGRID.has" +
      "(k))HGRID.set(k,[]);HGRID.get(k).push(i);});};",
    ctx,
  );
  const W = ctx.build(ctx.HEXES, ctx.WLON, ctx.WT, 2.875);
  return { ctx, W, R: ctx.rules(W, ctx.hexReg, ctx.hexRid) };
}

function check(opts) {
  const o = opts || {},
    loaded = loadWorld(),
    ctx = loaded.ctx,
    W = loaded.W,
    R = (o.patchRules || ((x) => x))(loaded.R),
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
    missed = 0;
  for (let i = 0; i < 4505; i++) {
    const nb = R.indonesiaNeighbours(i),
      nr = new Set(ctx.near(H[i][0], H[i][1], 5.6));
    nr.delete(i);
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
  // The game does not build the world rules up front: it asks through worldRulesLazy, which builds
  // them the first time a rule reaches outside Indonesia. That copy has to answer exactly as the
  // one checked above, or the game and this check would be reading two different worlds.
  const LZ = (o.patchLazy || ((x) => x))(
    ctx.lazy(ctx.HEXES, ctx.WLON, ctx.WT, 2.875, ctx.hexReg, ctx.hexRid),
  );
  add(
    "the lazy copy answers as the checked one does",
    (() => {
      if (LZ.n0 !== R.indonesiaCount) return false;
      if (LZ.get() !== LZ.get()) return false;
      if (LZ.hexList(0).length !== 4505) return false;
      for (const i of [0, 1, 1000, 4504]) {
        const a = LZ.regionOf(i),
          b = R.regionOf(i);
        if (!a || !b || a.rid !== b.rid) return false;
        // The region answer is a list, so it is compared by what it holds rather than by identity.
        const reg = JSON.stringify(a.reg);
        if (reg !== JSON.stringify(b.reg)) return false;
        if (JSON.stringify(LZ.reg(i)) !== reg) return false;
        if (LZ.rid(i) !== b.rid) return false;
        if (LZ.regionOf(i + 4505) !== null) return false;
        if (
          JSON.stringify(LZ.neighbours(i)) !== JSON.stringify(R.neighbours(i))
        )
          return false;
        if (LZ.yieldOf(i) !== null) return false;
      }
      for (const i of [4505, 6000, 20000, 30794]) {
        if (JSON.stringify(LZ.yieldOf(i)) !== JSON.stringify(R.yieldOf(i)))
          return false;
        if (
          JSON.stringify(LZ.neighbours(i)) !== JSON.stringify(R.neighbours(i))
        )
          return false;
        if (LZ.regionOf(i) !== null) return false;
      }
      return LZ.hexList(2).length === 21212;
    })(),
    "4 Indonesia tiles and 4 world tiles, every answer compared",
  );
  add(
    "the size, position and neighbour helpers answer for both kinds of tile",
    R.isIndonesia(0) &&
      !R.isIndonesia(4505) &&
      !R.isIndonesia(-1) &&
      R.level(0) === 0 &&
      JSON.stringify(R.pos(0)) === JSON.stringify([W.lat[0], W.lon[0]]) &&
      R.indonesiaNeighbours(0).every((j) => j < 4505) &&
      R.indonesiaNeighbours(4505).length === 0,
    "one Indonesia tile and one world tile",
  );
  // The edges of each guard, one answer at a time. A range check written as `i >= 0 && i < n0`
  // survives a mutation test that only ever asks it about tiles in the middle of the range: every
  // branch has to be asked about the value that decides it, which is what these do.
  add(
    "isIndonesia answers at both edges and outside them",
    R.isIndonesia(0) === true &&
      R.isIndonesia(R.indonesiaCount - 1) === true &&
      R.isIndonesia(R.indonesiaCount) === false &&
      R.isIndonesia(R.count) === false &&
      R.isIndonesia(-1) === false,
    "0, " +
      (R.indonesiaCount - 1) +
      ", " +
      R.indonesiaCount +
      ", " +
      R.count +
      ", -1",
  );
  add(
    "hexList with no size is every tile, and a copy of them",
    (() => {
      const all0 = R.hexList();
      const len = all0.length;
      all0.push(-1);
      return (
        len === R.count &&
        R.hexList(null).length === R.count &&
        R.hexList().length === R.count &&
        R.hexList().indexOf(-1) === -1
      );
    })(),
    "no argument and null both answer " +
      R.count +
      ", and editing the answer changes nothing",
  );
  add(
    "hexList at each size answers only that size",
    [0, 1, 2].every((lv) => R.hexList(lv).every((i) => R.level(i) === lv)) &&
      R.hexList(3).length === 0,
    "0, 1, 2 and a size nothing is",
  );
  add(
    "regionOf answers null at both edges of the world and of Indonesia",
    R.regionOf(0) !== null &&
      R.regionOf(-1) === null &&
      R.regionOf(R.indonesiaCount) === null &&
      R.regionOf(R.count) === null,
    "0 and -1, " + R.indonesiaCount + " and " + R.count,
  );
  add(
    "yieldOf answers null inside Indonesia and past the last tile",
    R.yieldOf(0) === null &&
      R.yieldOf(R.indonesiaCount - 1) === null &&
      R.yieldOf(R.count) === null,
    "0, " + (R.indonesiaCount - 1) + ", " + R.count,
  );
  add(
    "surface answers null inside Indonesia and past the last tile, and a word for a world tile",
    R.surface(0) === null &&
      R.surface(R.indonesiaCount) !== null &&
      R.surface(R.count) === null &&
      ["land", "ice", "water"].includes(R.surface(R.indonesiaCount)),
    "0, " + R.indonesiaCount + ", " + R.count,
  );
  add(
    "agMult answers 1 where the layer is not loaded, which is where this check runs",
    vm.runInContext('typeof AG_HEXREGION === "undefined"', ctx) &&
      R.agMult(0, 1500) === 1 &&
      R.agMult(R.count - 1, 1850) === 1 &&
      R.agMult(-1, 1500) === 1,
    "no layer: 1 everywhere, inside and outside the world",
  );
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
  // The ArchaeoGLOBE modifier with the layer actually loaded, which is the only way its guard arms
  // can be asked anything: without the layer every call answers 1 at the first condition and the
  // other four are never reached.
  const ag = loadWorld(["data-archaeoglobe.js"]);
  // A const at the top of a vm script is a binding in the context, not a property of its global
  // object, so the layer is read by evaluating its name rather than by reaching into the context.
  const read = (name) => vm.runInContext(name, ag.ctx);
  const hexRegion = read("AG_HEXREGION"),
    regions = read("AG_REGIONS"),
    mult = read("AG_MULT"),
    slices = read("AG_SLICES");
  const regionAt = (i) => regions[parseInt(hexRegion.charAt(i), 36)];
  const tiles = Array.from({ length: hexRegion.length }, (_, i) => i);
  const noneAt = tiles.find((i) => regionAt(i) === "none");
  const someAt = tiles.find((i) => regionAt(i) && regionAt(i) !== "none");
  const sliceFor = (year) =>
    slices.reduce((best, [name, y]) => {
      const d = Math.abs(year - y);
      return !best || d < best.d ? { d, name, year: y } : best;
    }, null);
  add(
    "agMult answers 1 outside the layer's own range",
    ag.R.agMult(-1, 1500) === 1 &&
      ag.R.agMult(hexRegion.length, 1500) === 1 &&
      ag.R.agMult(hexRegion.length + 1, 1500) === 1,
    "-1, " + hexRegion.length + ", " + (hexRegion.length + 1),
  );
  add(
    "no hex records the none region, so the arm that answers for it cannot be reached here",
    noneAt === undefined && regions.indexOf("none") === -1,
    "the uncovered choice this layer records is " +
      vm.runInContext("AG_UNCOVERED", ag.ctx) +
      ", so its region list has no none in it",
  );
  add(
    "agMult reads the nearest slice's multiplier for the hex's region",
    someAt !== undefined &&
      ag.R.agMult(someAt, 1500) === mult["1500CE"][regionAt(someAt)] &&
      ag.R.agMult(someAt, 1750) === mult["1750CE"][regionAt(someAt)],
    "tile " + someAt + ", " + regionAt(someAt),
  );
  add(
    "agMult moves to the nearer slice when the year sits between two",
    someAt !== undefined &&
      ag.R.agMult(someAt, 1600) ===
        mult[sliceFor(1600).name][regionAt(someAt)] &&
      ag.R.agMult(someAt, 1700) ===
        mult[sliceFor(1700).name][regionAt(someAt)] &&
      sliceFor(1600).name !== sliceFor(1700).name,
    sliceFor(1600).name + " at 1600, " + sliceFor(1700).name + " at 1700",
  );
  add(
    "agSlice names the nearest slice and the year that slice states",
    JSON.stringify(ag.R.agSlice(1500)) ===
      JSON.stringify({ slice: "1500CE", year: 1500 }) &&
      JSON.stringify(ag.R.agSlice(1625)) ===
        JSON.stringify({
          slice: sliceFor(1625).name,
          year: sliceFor(1625).year,
        }),
    "1500 exactly, and the tie at 1625 resolved to " + sliceFor(1625).name,
  );
  return res;
}
// The command line part, as a function so a test can run it against a broken world and read the
// answer instead of only the exit code.
function cli(opts) {
  let fail = 0;
  for (const x of check(opts)) {
    console.log((x.ok ? "ok   " : "FAIL ") + x.name + " :: " + x.detail);
    if (!x.ok) fail++;
  }
  return fail ? 1 : 0;
}
module.exports = { check, cli };
if (require.main === module) process.exit(cli());
