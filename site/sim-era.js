// bendang rules core: era pattern per hex from HYDE 3.3 (backlog item 9, Irvan's picks 4 Dec
// 2026: cropland, grazing and population; anchors 700..2020; one-time download). HYDE is a model
// (estimates), used as a relative pattern only: a hex's share of the map that year against its
// share in 2020, clamped. All numbers are design settings, labeled on the Details page.
const ERA_GRAZ_SHARE = 0.5;    // grazing moves production half as far as cropland moves food
const DEPOP_FROM = 2040;       // fictional era: world population plateaus until this year ...
const DEPOP_PER_YEAR = 0.0025; // ... then falls by this share of the cap per year
const DEPOP_FLOOR = 0.85;      // ... down to this share of the cap
function hydeAt(tab, h, t) {
  const Y = HYDE_Y, n = Y.length;
  const q = i => HYDE_LO + (HYDE_AL.indexOf(tab[i][h]) / 63) * (HYDE_HI - HYDE_LO);
  if (t <= Y[0]) return q(0);
  if (t >= Y[n - 1]) return q(n - 1);
  let i = 0; while (Y[i + 1] < t) i++;
  const w = (t - Y[i]) / (Y[i + 1] - Y[i]);
  return q(i) * (1 - w) + q(i + 1) * w;
}
function eraCrop(c) { return c.hex == null ? 1 : hydeAt(HYDE_CROP, c.hex, G.t); }
function eraPop(c) { return c.hex == null ? 1 : hydeAt(HYDE_POP, c.hex, G.t); }
function eraGraz(c) {
  return c.hex == null ? 1 : 1 + (hydeAt(HYDE_GRAZ, c.hex, G.t) - 1) * ERA_GRAZ_SHARE;
}
function depopNow() {
  if (!G.fic || G.t <= DEPOP_FROM) return 1;
  return Math.max(DEPOP_FLOOR, 1 - DEPOP_PER_YEAR * (G.t - DEPOP_FROM));
}
