// bendang rules core: fog of war (Irvan's picks, 4 Dec 2026; numbers are design settings,
// labeled on Details). Three states per hex: Unknown (dark), Seen (terrain only), Known (all).
// No dice. The fog lifts at the 17 Aug 1945 declaration whenever it happens in that game: on
// the documented course at 1945.62; a diverged realm lifts it when it returns to the
// documented timeline (conv1945 or conv2022); if it never returns, the fog ends at the
// 1 Jan 2024 fictional banner. Once lifted it never returns; the fictional era has no fog.
const FOG_RING1 = 5.6,
  FOG_RING2 = 10.2,
  FOG_RINGSTEP = 5.1;
const FOG_NEIGHBOR = 32; // about 145 km in map units
// Like nearestHex (events-serve.js) but with a wider reach, so a label or target that sits
// near a hex corner still resolves to that hex. Fog hiding must not leak a name.
function fogHexAt(xy) {
  let best = -1,
    bd = Infinity;
  for (let i = 0; i < HEXES.length; i++) {
    const d = Math.hypot(HEXES[i][0] - xy[0], HEXES[i][1] - xy[1]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return bd < 5.5 ? best : -1;
}
const FOG_TECH_RING = 25,
  FOG_TECH_COAST = 100;
// Dated cards tied to one clear mappable place: the card makes that place Known (a record of
// contact). Extend the table as cards gain place references.
const FOG_CARD_PLACES = { proc1945: [-6.2, 106.816] };
// Fog of war is always on (the Fog toggle was removed, 6 Dec 2026).
function fogOn() {
  return true;
}
let fogVer = 0;
function fogActive() {
  return !!(fogOn() && G.on && !G.fogEnd && !G.fic);
}
function fogEnsure() {
  if (G.fog && G.fog.length === HEXES.length) return;
  G.fog = "0".repeat(HEXES.length);
  if (G.fogTier == null) G.fogTier = 0;
  if (!G.on) return;
  hexGrid();
  for (const c of G.cities || []) if (c.hex != null) fogTown(c.hex);
  fogTechApply();
  if (G.fic || (!G.alt && G.t >= 1945.62)) G.fogEnd = true;
  fogVer++;
}
function fogReveal(h, k) {
  if (h == null || h < 0 || h >= HEXES.length) return;
  const cur = G.fog.charCodeAt(h) - 48;
  if (cur >= k) return;
  G.fog = G.fog.slice(0, h) + k + G.fog.slice(h + 1);
  fogVer++;
}
function fogKnown(h) {
  return !!(G.fog && G.fog.charAt(h) === "2");
}
function fogRing(h, r, k) {
  for (const i of near(HEXES[h][0], HEXES[h][1], r)) fogReveal(i, k);
}
// A new settlement: its hex and one ring Known, two rings Seen.
function fogTown(h) {
  if (h == null || !HEXES[h]) return;
  hexGrid();
  fogRing(h, FOG_RING1, 2);
  // Rule 5 (design setting): a dense regency (top third by people per km2) is seen one ring wider.
  fogRing(h, FOG_RING2 + (WR.reg(h)[1] === 2 ? FOG_RINGSTEP : 0), 1);
}
// An expedition or trading call: every hex on the route Seen, the target and its ring Known.
function fogRoute(path) {
  for (const h of path || []) fogReveal(h, 1);
}
function fogRouteLL(pts) {
  for (const p of pts || []) {
    const h = fogHexAt(ll2xy(p[0], p[1]));
    if (h >= 0) fogReveal(h, 1);
  }
}
function fogTargetLL(ll) {
  const h = fogHexAt(ll2xy(ll[0], ll[1]));
  if (h >= 0) fogTown(h);
}
// Tech: every 25 tech adds one ring of Seen around each town; at 100 the coast of the realm's
// own island is Known.
function fogTechApply() {
  const tier = Math.min(3, Math.floor(G.tech / FOG_TECH_RING));
  while ((G.fogTier || 0) < tier) {
    G.fogTier++;
    const r = FOG_RING2 + FOG_RINGSTEP * G.fogTier;
    for (const c of G.cities) if (c.hex != null) fogRing(c.hex, r, 1);
  }
  if (G.tech >= FOG_TECH_COAST && !G.fogCoast) {
    G.fogCoast = true;
    fogCoastKnow();
  }
}
// The coast of the landmass each town stands on, by flood fill over land hexes: a coast hex
// has fewer than six land neighbors (the count includes the hex itself).
function fogCoastKnow() {
  hexGrid();
  const done = new Uint8Array(HEXES.length),
    queue = [];
  for (const c of G.cities)
    if (c.hex != null && !done[c.hex]) {
      done[c.hex] = 1;
      queue.push(c.hex);
    }
  while (queue.length) {
    const a = queue.pop(),
      ax = HEXES[a][0],
      ay = HEXES[a][1];
    const nb = near(ax, ay, FOG_RING1);
    if (nb.length < 7) fogReveal(a, 2);
    for (const b of nb)
      if (!done[b]) {
        done[b] = 1;
        queue.push(b);
      }
  }
}
// A neighbor realm that exists: its capital is Seen once a known hex comes within about
// 200 km of it.
function fogNeighbors() {
  for (let i = 0; i < KINGDOMS.length; i++) {
    const K2 = KINGDOMS[i];
    if (i === G.k || K2.year > G.t || (K2.end && K2.end.y < G.t)) continue;
    const ch = K2.hex;
    if (ch == null || G.fog.charAt(ch) !== "0") continue;
    const cx = HEXES[ch][0],
      cy = HEXES[ch][1];
    for (const h of near(cx, cy, FOG_NEIGHBOR))
      if (fogKnown(h)) {
        fogReveal(ch, 1);
        break;
      }
  }
}
// A documented dated card for a place: the place becomes Known.
function fogCardDone(cid) {
  const p = FOG_CARD_PLACES[cid];
  if (p && fogActive()) fogTargetLL(p);
}
// True when the fog hides at least one place the expedition planner could otherwise offer,
// for the Outfit button's reason line.
function fogHidesTargets() {
  const K = KINGDOMS[G.k];
  const used = G.cities.map((c) => c.name).concat(G.units.map((u) => u.target));
  for (const nm of K.cities) {
    const s = K.sites[nm];
    if (!used.includes(nm) && typeof s === "number" && !fogKnown(s))
      return true;
  }
  const own = new Set(Object.keys(K.sites || {}));
  for (let i = 0; i < KINGDOMS.length; i++) {
    const K2 = KINGDOMS[i];
    if (i === G.k || K2.year > G.t || (K2.end && K2.end.y < G.t)) continue;
    for (const [n, s] of Object.entries(K2.sites || {}))
      if (typeof s === "number" && !own.has(n) && !fogKnown(s)) return true;
  }
  return false;
}
// Called once per ordinary turn from endTurn (not in day-by-day windows).
function fogTick() {
  if (!G.on) return;
  if (typeof stepNow === "function" && stepNow().zoom) return;
  fogEnsure();
  if (!G.fogEnd && (G.fic || (!G.alt && G.t >= 1945.62))) G.fogEnd = true;
  if (!fogActive()) return;
  fogTechApply();
  fogNeighbors();
}
