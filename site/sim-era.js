// bendang rules core: era pattern per hex from HYDE 3.3 (backlog item 9, Irvan's picks 4 Dec
// 2026: cropland, grazing and population; anchors 700..2020; one-time download). HYDE is a model
// (estimates), used as a relative pattern only: a hex's share of the map that year against its
// share in 2020, clamped. All numbers are design settings, labeled on the Details page.
const ERA_GRAZ_SHARE = 0.5; // grazing moves production half as far as cropland moves food
const DEPOP_FROM = 2040; // fictional era: world population plateaus until this year ...
const DEPOP_PER_YEAR = 0.007; // ... then falls by this share of the cap per year (Japan's path)
const DEPOP_FLOOR = 0.55; // ... down to this share of the cap
const FERT_STEP_YEARS = 10; // a town above its cap loses 1 pop at each of these marks
const FERT_MIN_POP = 2; // ... and never goes below this
function hydeAt(tab, h, t) {
  const Y = HYDE_Y,
    n = Y.length;
  const q = (i) =>
    HYDE_LO + (HYDE_AL.indexOf(tab[i][h]) / 63) * (HYDE_HI - HYDE_LO);
  if (t <= Y[0]) return q(0);
  if (t >= Y[n - 1]) return q(n - 1);
  let i = 0;
  while (Y[i + 1] < t) i++;
  const w = (t - Y[i]) / (Y[i + 1] - Y[i]);
  return q(i) * (1 - w) + q(i + 1) * w;
}
function eraCrop(c) {
  return c.hex == null ? 1 : hydeAt(HYDE_CROP, c.hex, G.t);
}
function eraPop(c) {
  return c.hex == null ? 1 : hydeAt(HYDE_POP, c.hex, G.t);
}
function eraGraz(c) {
  return c.hex == null
    ? 1
    : 1 + (hydeAt(HYDE_GRAZ, c.hex, G.t) - 1) * ERA_GRAZ_SHARE;
}
function depopNow() {
  if (!G.fic || G.t <= DEPOP_FROM) return 1;
  return Math.max(DEPOP_FLOOR, 1 - DEPOP_PER_YEAR * (G.t - DEPOP_FROM));
}
// Falling births in the fictional era: people choosing to have fewer children. No deaths, no
// event card, no hunger. Each town remembers its largest size; from DEPOP_FROM its size cap eases
// down with the world plateau (peak x depopNow), growth stops at that cap, and a town above it
// gets one smaller at each decade mark.
function fertilityCap(c) {
  return Math.max(FERT_MIN_POP, (c.peak || 0) * depopNow());
}
function fertilityStep() {
  if (!G.fic) return;
  for (const c of G.cities) c.peak = Math.max(c.peak || 0, c.pop);
  if (G.t < DEPOP_FROM) return;
  const mark = Math.floor(G.t / FERT_STEP_YEARS);
  if (G.fertMark === mark) return;
  G.fertMark = mark;
  let n = 0;
  for (const c of G.cities) {
    if (c.pop > FERT_MIN_POP && c.pop > fertilityCap(c)) {
      c.pop--;
      n++;
    }
  }
  if (n)
    G.exNote =
      (G.exNote ? G.exNote + " " : "") +
      "Fewer children are born; the towns grow smaller.";
}
