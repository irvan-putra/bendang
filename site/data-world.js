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
function nextTarget() {
  const K = KINGDOMS[G.k];
  const used = G.cities.map((c) => c.name).concat(G.units.map((u) => u.target));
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
