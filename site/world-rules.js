// bendang world rules, part of the playable world's rules. Pure data lookups, no DOM, no game state. Not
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
  let yFloor = null;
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
      if (i < n0 || i >= W.n) return null;
      const s = WYIELD.substr((i - WYIELD_N0) * 3, 3);
      if (s.charAt(0) === "-") return null;
      return [
        1 + parseInt(s.charAt(0), 36) / 10,
        1 + parseInt(s.charAt(1), 36) / 10,
        1 + parseInt(s.charAt(2), 36) / 10,
      ];
    },
    // What a world tile's surface is, from data-world-yields.js: "land", "water" or "ice". The
    // same row the yields come from, so a rule can ask what a tile is instead of reading it out of
    // the yield. Null inside Indonesia, where the game's own class table decides.
    surface: (i) => {
      if (i < n0 || i >= W.n) return null;
      const ch = WSURF.charAt(i - WYIELD_N0);
      return ch === "l" ? "land" : ch === "i" ? "ice" : "water";
    },
    // The floor of the world tiles' yields, resource by resource: the least any land tile gives.
    // A settlement on a tile with no land earns exactly this (Irvan, 20 Dec 2026), derived from the
    // data rather than written down, so it moves when the data moves. If the data ever holds a zero
    // in a resource, the floor is zero: that is the rule, not an accident of today's numbers.
    // The ArchaeoGLOBE modifier for a hex at a year (bendang #50): the region the hex's island
    // belongs to, and that region's multiplier at the nearest slice. 1 where the hex has no region
    // or the layer is not loaded, so the model changes nothing where it has nothing to say. The
    // slice's own year is what the pages print beside the figure, never the played year.
    agMult: (i, year) => {
      if (
        typeof AG_HEXREGION === "undefined" ||
        i < 0 ||
        i >= AG_HEXREGION.length
      )
        return 1;
      // No guard for a region that is missing or named "none": every hex names one that is
      // there, which tools/data_invariants_check.js holds the data to, so a hex added without a
      // region fails that check loudly instead of leaving a branch here nothing can take.
      const r = AG_REGIONS[parseInt(AG_HEXREGION.charAt(i), 36)];
      const slices = /** @type {[string, number][]} */ (AG_SLICES);
      let best = null;
      for (const [name, y] of slices) {
        const d = Math.abs(year - y);
        if (!best || d < best.d) best = { d, name };
      }
      // Every region has a number in every slice, which the same check holds the data to, so the
      // 1 for a region with no multiplier is not a state this data can reach.
      return AG_MULT[best.name][r];
    },
    // The slice a year reads, with its stated year: what the label says beside the figure.
    agSlice: (year) => {
      const slices = /** @type {[string, number][]} */ (AG_SLICES);
      let best = null;
      for (const [name, y] of slices) {
        const d = Math.abs(year - y);
        if (!best || d < best.d) best = { d, name, year: y };
      }
      // AG_SLICES has entries, which the check holds the data to, so the loop always sets best.
      return { slice: best.name, year: best.year };
    },
    yieldFloor: () => {
      if (yFloor) return yFloor.slice();
      let f = Infinity,
        p = Infinity,
        m = Infinity;
      for (let i = n0; i < W.n; i++) {
        const s = WYIELD.substr((i - WYIELD_N0) * 3, 3);
        if (s.charAt(0) === "-") continue;
        f = Math.min(f, 1 + parseInt(s.charAt(0), 36) / 10);
        p = Math.min(p, 1 + parseInt(s.charAt(1), 36) / 10);
        m = Math.min(m, 1 + parseInt(s.charAt(2), 36) / 10);
      }
      yFloor = [f, p, m];
      return yFloor.slice();
    },
    neighbours: (i) => W.nbr[i].slice(),
    indonesiaNeighbours: (i) =>
      i >= 0 && i < n0 ? W.nbr[i].filter((j) => j < n0) : [],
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
    // How many tiles there are, both sets: asked only when a rule addresses a world tile, so the
    // build is paid for then and not at the start of every game.
    get count() {
      return get().count;
    },
    // The built tiles themselves, for the movement rules: one build, shared, not a second copy.
    build: () => (get(), W),
    reg: (i) => hexReg(i),
    rid: (i) => hexRid(i),
    regionOf: (i) =>
      i >= 0 && i < n0 ? { rid: hexRid(i), reg: hexReg(i) } : null,
    // Where a tile is: latitude and longitude, which is where the movement rules put a world
    // journey on the map.
    pos: (i) => get().pos(i),
    yieldOf: (i) => get().yieldOf(i),
    surface: (i) => get().surface(i),
    yieldFloor: () => get().yieldFloor(),
    agMult: (i, year) => get().agMult(i, year),
    agSlice: (year) => get().agSlice(year),
    neighbours: (i) => get().neighbours(i),
    hexList: (level) =>
      level === 0
        ? Array.from({ length: n0 }, (_, i) => i)
        : get().hexList(level),
  };
}
