// bendang rules core: documented rivals (backlog item 10, Irvan's picks 4 Dec 2026: scope C,
// documented now and simulated considered after the full game layer; all three interactions;
// hollow rings; conflict cards fire on the date alone, a surprise from the fog is fine).
// Rivals live on the record: no free will, no dice, no random timers. All numbers are design
// settings, labeled on the Details page.
// A rival is another realm alive at the game's year: founded at its documented year, gone at its
// documented end. Each rival shows one town, its capital (the game has no per-town founding
// years for other realms, so none are invented).
const RIVAL_HEIGHT = {"Aceh": [1607, 1636], "Mataram Sultanate": [1613, 1645]};
const RIVAL_HEIGHT_X = 1.25;   // trading-call pay at a rival's documented height
const RIVAL_FADE_YEARS = 50;   // pay falls over this many years before the documented end
const RIVAL_FADE_MIN = 0.6;    // ... down to this factor at the end
function rivalAlive(K2, t) { return K2.year <= t && !(K2.end && K2.end.y <= t); }
function rivalList() {
  if (G.fic || G.era === "modern" || !G.on) return [];
  const out = [];
  for (let i = 0; i < KINGDOMS.length; i++) {
    if (i === G.k) continue;
    const K2 = KINGDOMS[i];
    if (!rivalAlive(K2, G.t) || typeof K2.hex !== "number" || !HEXES[K2.hex]) continue;
    if (G.cities.some(c => c.hex === K2.hex)) continue;
    out.push({realm: K2.name, name: K2.cap, hex: K2.hex, color: K2.color});
  }
  return out;
}
// Pay factor for a trading call on a town of this realm.
function rivalFactor(K2) {
  if (!K2) return 1;
  const h = RIVAL_HEIGHT[K2.name];
  if (h && G.t >= h[0] && G.t < h[1]) return RIVAL_HEIGHT_X;
  if (K2.end && K2.end.y - G.t < RIVAL_FADE_YEARS && K2.end.y > G.t)
    return RIVAL_FADE_MIN + (1 - RIVAL_FADE_MIN) * (K2.end.y - G.t) / RIVAL_FADE_YEARS;
  return 1;
}
// Documented conflict cards. The record in the game supports one pair where a playable realm
// and a living neighbor meet: Majapahit takes Bali in 1343. (The other two, Majapahit and
// Palembang in 1377 and Aceh and Pasai in 1524, are the endings of those realms and already
// play as their end events.)
REALM_CARDS.push(
  {id: "ba1343", realm: "Bali", y: 1343, w: 20, kind: "diplomacy",
   text: "1343: Majapahit's ships and armies come for Bali. The court at Bedulu must answer " +
  "before they land.",
   opts: [
    {label: "Receive Majapahit's envoys and take its terms (+5 money, -2 happy)",
   run: () => { G.gold += 5; G.happy = Math.max(0, G.happy - 2);
  return "The court takes Majapahit's terms (+5 money, -2 happy)."; }},
    {label: "Hold the passes (-3 money, -2 strength)", gate: {gold: 3},
   run: () => { G.gold = Math.max(0, G.gold - 3); G.str = Math.max(0, G.str - 2);
  return "The court holds the passes (-3 money, -2 strength)."; }}
   ]}
);
