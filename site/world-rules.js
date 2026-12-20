// bendang world rules, Part 4 step 4a of stage C. Pure data lookups, no DOM, no game state. Not
// loaded by the game yet: tools/world_rules_check.js proves first that every Indonesia tile
// (index 0 to 4,504) answers exactly as the game does today. The three lookups the game rules need:
// hexList(level) the tile indices, all or one size (0 = 12.5 km Indonesia, 1 = 25 km, 2 = 50
// km)
//   regionOf(i)      Indonesia tiles: {rid, reg} from the regency data the game reads today;
//                    world tiles have no regency data yet (yields wait for Irvan's yes), so null
//   neighbours(i)    touching tiles; indonesiaNeighbours(i) keeps only the 12.5 km Indonesia ones
function worldRulesBuild(W, hexReg, hexRid) {
  const n0 = W.n0,
    all = [];
  for (let i = 0; i < W.n; i++) all.push(i);
  return {
    count: W.n,
    indonesiaCount: n0,
    isIndonesia: (i) => i >= 0 && i < n0,
    level: (i) => W.lvl[i],
    pos: (i) => [W.lat[i], W.lon[i]],
    hexList: (level) =>
      level == null ? all.slice() : all.filter((i) => W.lvl[i] === level),
    regionOf: (i) =>
      i >= 0 && i < n0 ? { rid: hexRid(i), reg: hexReg(i) } : null,
    // settlement yield [food, production, money] of a world tile from data-world-yields.js;
    // null for an
    // Indonesia tile (the game's class table decides there) and for a closed tile (no land)
    yieldOf: (i) => {
      if (i < n0 || i >= W.n || typeof WYIELD === "undefined") return null;
      const s = WYIELD.substr((i - WYIELD_N0) * 3, 3);
      if (s.charAt(0) === "-") return null;
      return [
        1 + parseInt(s.charAt(0), 36) / 10,
        1 + parseInt(s.charAt(1), 36) / 10,
        1 + parseInt(s.charAt(2), 36) / 10,
      ];
    },
    neighbours: (i) => W.nbr[i].slice(),
    indonesiaNeighbours: (i) =>
      i >= 0 && i < n0 ? W.nbr[i].filter((j) => j < n0) : [],
    // What one step between two touching tiles costs: the distance between their centres, in
    // kilometres, which is what Irvan picked on 6 December. Rows drift, so a lattice neighbour can
    // be a little more than one tile-width away and the cost says so instead of pretending it is 1.
    // null when the two are not neighbours: a step that does not touch is not a step.
    stepCost: (i, j) => {
      if (i === j || i < 0 || j < 0 || i >= W.n || j >= W.n) return null;
      if (!W.nbr[i].includes(j)) return null;
      const R = Math.PI / 180,
        la1 = W.lat[i] * R,
        la2 = W.lat[j] * R,
        dlon = (W.lon[j] - W.lon[i]) * R,
        c =
          Math.sin(la1) * Math.sin(la2) +
          Math.cos(la1) * Math.cos(la2) * Math.cos(dlon);
      return 6371 * Math.acos(Math.max(-1, Math.min(1, c)));
    },
  };
}
// The game's own copy. Indonesia answers need no world build, so they cost nothing at start; the
// world tiles are built the first time a rule asks about a tile outside Indonesia (neighbours,
// lists by size). Region answers for a tile with no data are the ones hexReg and hexRid give today.
function worldRulesLazy(HEXES, WLON, WT, hexR, hexReg, hexRid) {
  let W = null,
    R = null;
  const n0 = HEXES.length,
    get = () => {
      if (!R) {
        W = worldTilesBuild(HEXES, WLON, WT, hexR);
        R = worldRulesBuild(W, hexReg, hexRid);
      }
      return R;
    };
  return {
    n0: n0,
    get: get,
    reg: (i) => hexReg(i),
    rid: (i) => hexRid(i),
    regionOf: (i) =>
      i >= 0 && i < n0 ? { rid: hexRid(i), reg: hexReg(i) } : null,
    yieldOf: (i) => get().yieldOf(i),
    neighbours: (i) => get().neighbours(i),
    hexList: (level) =>
      level === 0
        ? Array.from({ length: n0 }, (_, i) => i)
        : get().hexList(level),
  };
}
