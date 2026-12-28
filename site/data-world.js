// bendang rules core: world data, helpers: UI stub and the site pickers. Pure move, no behavior
// change.
// bendang game core: data and rules, no DOM. Loaded by index.html and by tools/core_sim.js.
/* eslint-disable no-empty-function -- the core runs without a DOM, so its UI stub is deliberately inert */
const UI = {
  version: "core",
  fit() {},
  ensure() {},
  started() {},
  ended() {},
  afterSkip() {},
};
/* eslint-enable no-empty-function */
function worldInfo(K, settleT, offT, voy, calls) {
  const o =
    G.cities.length && G.cities[0].hex != null ? hexLL(G.cities[0].hex) : null;
  if (!o) return null;
  const dests = [],
    stLL = (nm) => {
      const st = K.sites[nm];
      return Array.isArray(st) ? st : st != null ? hexLL(st) : null;
    };
  for (const nm of [settleT, offT])
    if (nm) {
      const ll = stLL(nm);
      if (ll) dests.push({ n: nm, ll });
    }
  for (const c of calls || []) dests.push({ n: c.name, ll: hexLL(c.hex) });
  for (const v of voy)
    if (v.to)
      dests.push({ n: v.to[0], ll: [v.to[1], v.to[2]], noLine: !!v.routes });
  const routes = voy
    .flatMap((v) => v.routes || [])
    .map((r) => ({
      n: r.n,
      col: r.col,
      pts: r.pts.map((q) => (q[0] === null ? [o[0], o[1]] : q)),
    }));
  return {
    from: {
      n: K.caps && G.cities.length > 1 ? K.name : G.cities[0].name,
      ll: o,
    },
    dests,
    routes,
  };
}
// Twin-seat realms (caps): expeditions leave from each seat in turn, so neither harbor comes first.
function nextSeat() {
  const cs = G.cities.filter((c) => c.hex != null);
  if (!cs.length) return G.cities[0];
  G.seatN = ((G.seatN == null ? -1 : G.seatN) + 1) % cs.length;
  return cs[G.seatN];
}
// #7: a shore beyond the realm, for the fictional era where the world map is drawn. Only tiles the
// name table can name are offered: a town nobody can name is not a place the player chose, and the
// table marks every tile it could not verify rather than dropping it. Only land is offered, because
// a settlement needs a yield, and only tiles inside the reach below, so the voyage is a voyage and
// not a step to the next island.
const FAR_REACH = [60, 1400];
// The nearest tile with no land that a settler could reach: open water, or ice inside the polar
// circles. His words, 8 Dec 2026: "seems like humans can settle anywhere, including living on ship
// for water and icebreaker ships, let's enable that for our players", and on the distance, 21 Dec
// 2026: "yes, no cap". A ship can sail anywhere, so there is no upper limit, only the same minimum
// a far shore has; a tile the table cannot name is offered by what it is, never by a name nobody
// checked.
function farNoLandTile() {
  if (!G.fic) return null;
  const from = G.cities.filter((c) => c.hex != null)[0];
  if (!from) return null;
  const o = nodeXY(from.hex);
  let best = null;
  for (let i = HEXES.length; i < WR.count; i++) {
    if (WR.surface(i) === "land") continue;
    if (G.cities.some((c) => c.tile === i)) continue;
    if (G.units.some((u) => u.tile === i)) continue;
    const p = nodeXY(i),
      d = Math.hypot(p[0] - o[0], p[1] - o[1]);
    if (d < FAR_REACH[0]) continue;
    if (!best || d < best.d)
      best = { tile: i, d: d, km: Math.round(d * 6.25), kind: farKind(i) };
  }
  return best;
}
function farShoreTiles(n) {
  if (!G.fic || !worldNamesReady()) return [];
  const from = G.cities.filter((c) => c.hex != null)[0];
  if (!from) return [];
  const o = nodeXY(from.hex),
    out = [];
  for (let i = HEXES.length; i < WR.count; i++) {
    if (G.cities.some((c) => c.tile === i)) continue;
    if (G.units.some((u) => u.tile === i)) continue;
    const p = nodeXY(i),
      d = Math.hypot(p[0] - o[0], p[1] - o[1]);
    if (d < FAR_REACH[0] || d > FAR_REACH[1]) continue;
    if (!WR.yieldOf(i)) continue;
    const nm = worldTileName(i);
    if (!nm) continue;
    out.push({
      tile: i,
      name: nm.name,
      src: nm.source || "",
      y: WR.yieldOf(i),
      km: Math.round(d * 6.25),
    });
    if (out.length >= n) break;
  }
  return out;
}
function nextTarget() {
  const K = KINGDOMS[G.k];
  // A post given up to the company is not the realm's to found again (bendang #54). Without this a
  // realm re-founded the same documented site every half century and the colonial order took it
  // again each time: Kutai Lama was lost five times at 1786.8, 1839.6, 1892.4, 1942.8 and 1950.3,
  // each founding the same place with the same people. A town lost to hunger or unrest can still
  // come back - that is the loss-back card, and it is the realm's own people asking - but a cession
  // is a cession.
  const ceded = ((G.loss && G.loss.lost) || [])
    .filter((l) => l.cause === "press")
    .map((l) => l.name);
  const used = G.cities
    .map((c) => c.name)
    .concat(G.units.map((u) => u.target))
    .concat(ceded);
  for (const nm of K.cities)
    if (
      !used.includes(nm) &&
      K.sites[nm] != null &&
      !Array.isArray(K.sites[nm])
    )
      return nm;
  return null;
}
function nextOffmap() {
  const K = KINGDOMS[G.k];
  const used = G.cities.map((c) => c.name).concat(G.units.map((u) => u.target));
  for (const nm of K.cities)
    if (
      !used.includes(nm) &&
      (K.sites[nm] == null || Array.isArray(K.sites[nm]))
    )
      return nm;
  return null;
}
