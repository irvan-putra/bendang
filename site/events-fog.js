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
  fogRecede();
  fogLanes();
}
// Fog recedes over time (Irvan, 20 December 2026): the ground a realm has held and sailed stops being
// unknown as the years pass, so a long run ends with the map clear instead of a small clearing around
// each town. Every FOG_SPREAD_TURNS turns the ring of country seen from each town widens by one step.
// The reach is stored on the realm, so a save carries the exploration with it and a recorded state
// draws what the run actually knew.
// One ring of country per round, wide enough that a realm's own run reaches the whole view by the
// time it peaks: 45 rounds is what Srivijaya has between 671 and 1015, and the frame it is drawn in
// is about 570 units from its towns at the farthest corner, so the ring has to widen by about 12.5
// units a round to be clear there. Numbers are design settings, labeled on Details.
const FOG_GROW = 12.5;
function fogRecede() {
  const steps = Math.max(0, G.turn || 0);
  if (steps <= (G.fogReach || 0)) return;
  G.fogReach = steps;
  const r = FOG_RING2 + FOG_GROW * steps,
    r2 = r * r,
    a = G.fog.split("");
  // Straight over the hexes, squared distances, one string rebuild: near() builds an array per
  // town per turn, and a ring this wide covers the map, which made a long auto-play take minutes.
  for (const c of G.cities) {
    if (c.hex == null) continue;
    const hx = HEXES[c.hex][0],
      hy = HEXES[c.hex][1];
    for (let i = 0; i < HEXES.length; i++) {
      if (a[i] !== "0") continue;
      const dx = HEXES[i][0] - hx,
        dy = HEXES[i][1] - hy;
      if (dx * dx + dy * dy <= r2) a[i] = "1";
    }
  }
  G.fog = a.join("");
  fogVer++;
}
// The water between two of the realm's own towns is water it sails: a voyage that reaches a port
// leaves the lane to it Seen, which is why the strait between the Musi and Kedah is not unknown at
// the peak. Redrawn only when the realm gains or loses a town.
function fogLanes() {
  const n = (G.cities || []).length;
  if (G.fogLanes === n) return;
  G.fogLanes = n;
  const pts = [];
  for (const c of G.cities) {
    if (c.hex != null && HEXES[c.hex]) pts.push(HEXES[c.hex]);
    else {
      const st = KINGDOMS[G.k].sites[c.name];
      // projLL is the page's projection-aware conversion; the headless rules context has
      // ll2xy only, and there the board is flat anyway.
      if (Array.isArray(st))
        pts.push(
          typeof projLL === "function"
            ? projLL(st[0], st[1])
            : ll2xy(st[0], st[1]),
        );
    }
  }
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i],
        b = pts[j],
        len = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n2 = Math.max(2, Math.round(len / 3));
      for (let k = 0; k <= n2; k++) {
        const t = k / n2,
          h = fogHexAt([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        if (h >= 0) fogReveal(h, 1);
      }
    }
  fogVer++;
}
