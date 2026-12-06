// bendang rules core: simulation, routes and voyages: trade routes, intros, traits, voyage pay
// mixes. Pure move, no behavior change.
// Routes to the North Moluccas in Ptak, Archipel 1992: the Java route, the Borneo route, and
// the northern route via the Sulu Sea. Waypoints are approximate.
const TERNATE_ROUTES = [
  {n: "Java route", col: "#1d4e89", pts: [[127.4, 0.8], [129.9, -4.5, "Banda"], [112.65, -7.16]]},
  {n: "Borneo route", col: "#a0522d", pts: [[127.4,
   0.8], [119.5, 7.5], [114.9, 4.9, "Brunei"],
   [109.2, 12.2]]},
  {n: "Northern route", col: "#6a3d9a", pts: [[127.4,
   0.8], [121.0, 6.0, "Sulu Sea"], [121.0,
   13.0, "Mindoro"], [113.26, 23.13]]}
];
// One-line realm traits for the picker (the "why" for each line is on Details). Money and food
// words come from the balance sweep.
const INTROS = {
  "Bali": "Warmadewa dynasty, Medang's contemporary, carrying on as " +
  "Gelgel; its notes take in Lombok's Sasak kingdom.",
  "Gowa": "The Makassar trading power of south Sulawesi; its notes " +
  "take in Bima's sultanate on Sumbawa and Larantuka's " +
  "Portuguese centuries on Flores.",
  "Kutai": "Its Yupa stones are Indonesia's oldest inscriptions (4th century).",
  "Medang": "Java's great early realm, its line of rulers carrying on " +
  "through Kediri, Singhasari, Majapahit and Demak.",
  "Pajajaran": "Holds West Java, its line of rulers carrying on as Banten.",
  "Pasai": "The first Islamic sultanate, its line of rulers carrying on as Aceh.",
  "Raja Ampat": "The Four Kings stand in for Papua's coastal rajas.",
  "Srivijaya": "The great early sea empire.",
  "Ternate & Tidore": "Two rival clove sultanates of the Moluccas."
};
const TRAITS = {
  "Bali": "Island farm kingdom: no documented voyages, good food, little spare money.",
  "Gowa": "Sea trader with good food: two documented voyages.",
  "Kutai": "River kingdom: no documented voyages, thin records, quiet money and food.",
  "Medang": "Rice and temples: two documented Ming-era voyages in its later " +
  "centuries, almost no spare money.",
  "Pajajaran": "Highland kingdom: no documented voyages, steady money, but " +
  "its towns can outgrow the food.",
  "Pasai": "Port town: one documented trading voyage, little food, a small army.",
  "Raja Ampat": "Island chiefs under a larger lord: no documented voyages, very thin records.",
  "Srivijaya": "Strait trader: three documented voyages bring the money, the home fields are thin.",
  "Ternate & Tidore": "Spice islands: one clove voyage, and two starting towns to pay for."
};
const VOYAGES = {
  "Srivijaya": [
    {name: "a tribute-trade mission to Guangzhou, China",
   to: ["Guangzhou", 113.26, 23.13], doc: true,
   routes: [{n: "To Guangzhou", col: "#1d4e89",
   pts: [[null],[108,3,""],[109.3,12],[111,
  19],[113.26,23.13]]}], days: 365, pay: [30,
   60]},
    {name: "a voyage to Nagapattinam, India, renewing the Nalanda ties",
   to: ["Nagapattinam", 79.84, 10.77], routes: [{n: "To Nagapattinam",
   col: "#a0522d", pts: [[null],[101,3],
  [95.5,6],[88,8.5],[79.84,10.77]]}], days: 365,
   pay: [25, 50]},
    {name: "a long voyage west toward Madagascar",
   to: ["Madagascar", 47.0, -19.0], routes: [{n: "To Madagascar",
   col: "#6a3d9a", pts: [[null],[105.8,-6.5],
  [95,-12],[70,-15],[47,-19]]}], days: 540,
   pay: [40, 90], hypo: true}
  ],
  // The Medang line's Majapahit chapter (succ text, from 1293). The Ming missions are gated by
  // their documented years so they cannot sail centuries early.
  "Medang": [{name: "a tribute mission to Nanjing, the Ming capital",
   to: ["Nanjing", 118.8, 32.06], doc: true, from: 1368,
   routes: [{n: "To Nanjing", col: "#2e7d32",
   pts: [[null],[110,-4],[109,6],[114,16],
  [118,24],[118.8,32.06]]}], days: 730, pay: [30,
   60]},
  // The fifth treasure-fleet voyage (1417-1419) called at Java, then reached Mogadishu,
  // Brava and Malindi on the East African coast (Mills, Ying-yai Sheng-lan; Duyvendak).
  {name: "a voyage west to Malindi, East Africa, with the Ming treasure fleets",
   to: ["Malindi", 40.12, -3.22], doc: true, from: 1417,
   routes: [{n: "To Malindi", col: "#c25e10",
   pts: [[null],[105.8,-6.5],[99,2],[95.5,6],[80.5,7.5],[59,4],[46.5,-1.5],[40.12,-3.22]]}],
   days: 730, pay: [30, 60]}],
  "Gowa": [
    {name: "a trepang voyage to Marege', the northern Australian coast",
   to: ["Marege'", 134.0, -12.5], routes: [{n: "To Marege'",
   col: "#b3261e", pts: [[null],[124,-9],
  [130,-11.5],[134,-12.5]]}], days: 240,
   pay: [25, 45]},
    {name: "a Makassar trading run to Malacca",
   to: ["Malacca", 102.25, 2.19], days: 270,
   routes: [{n: "To Malacca", col: "#1d4e89",
   pts: [[null],[115,-3.5],[106,-3.5],[103.5,
  1.5],[102.25,2.19]]}], pay: [20, 40]},
  // Hypothesized (Irvan, 6 Dec 2026): same frame as the Ternate east voyage.
  {name: "a long voyage east into the open Pacific",
   to: ["the open Pacific", 150.0, -2.0], routes: [{n: "To the open Pacific",
   col: "#6a3d9a", pts: [[null],[124,-4],
  [129,-3],[136,-2],[143,-2],[150,-2]]}], days: 600,
   pay: [40, 90], hypo: true}
  ],
  "Raja Ampat": [
  // Hypothesized (Irvan, 6 Dec 2026): same frame as the Ternate east voyage.
  {name: "a long voyage east into the open Pacific",
   to: ["the open Pacific", 150.0, -2.0], routes: [{n: "To the open Pacific",
   col: "#6a3d9a", pts: [[null],[133,-0.5],
  [138,-1],[144,-1.5],[150,-2]]}], days: 480,
   pay: [40, 90], hypo: true}
  ],
  "Ternate & Tidore": [{name: "a clove run to Gresik, along the Java route",
   to: ["Gresik", 112.65, -7.16], routes: TERNATE_ROUTES,
   days: 365, pay: [25, 50]},
  // Hypothesized, Irvan's pick (6 Dec 2026): no documented voyage east of Papua; same frame as
  // Madagascar (hypo tag, alternative timeline, +60 drift).
  {name: "a long voyage east into the open Pacific",
   to: ["the open Pacific", 150.0, -2.0], routes: [{n: "To the open Pacific",
   col: "#6a3d9a", pts: [[null],[129.5,0.5],
  [136,0],[143,-1],[150,-2]]}], days: 540,
   pay: [40, 90], hypo: true}],
  "Pasai": [{name: "a trading run to Malacca, in the strait traffic",
   to: ["Malacca", 102.25, 2.19], days: 240,
   routes: [{n: "To Malacca", col: "#a0522d",
   pts: [[null],[99.5,4],[102.25,2.19]]}],
   pay: [20, 40]}]
};
const SPEED = {horse: 30, train: 500, car: 450, ship: 150, river: 60, steam: 450, plane: 10000};
function pick(mix, rnd) { let r = (rnd || Math.random)(),
   a = 0; for (const [k, w] of mix) { a += w; if (r < a) return k; } return mix[0][0]; }
// Vehicles follow the Expedition Design review (Irvan's picks, 3 Dec 2026): by date, never random.
// Land is horse. Trains run on the rail layer and cars on the road layer (data-rail.js,
// sim-move.js).
// Cars from 1924: the earliest figure found for private cars in the Indies (539 imported in 1924).
const CAR_FROM = 1924;
function landMix(t) { return [["horse", 1]]; }
// Water: sailing ship before 1891 (KPM steamships), steamship from 1891, plane from 1948.
function seaMix(t) { return t < 1891 ? [["ship", 1]] : t < 1948 ? [["steam", 1]] : [["plane", 1]]; }
// Monsoon sailing (v1.3.22). Months from the monsoon source on Details: the northeast monsoon
// runs about November to March (winds blow toward the southwest), the southwest monsoon about
// May to September (toward the northeast); April and October are transition months with light,
// variable winds. Behaviour follows the Oceania seafaring simulations (Montenegro et al., PNAS
// 2016): with the wind is fast, against it is slow, and crews waited for the turn. The factors
// are design settings, labelled on Details.
function monsoon(t) {
  const m = Math.floor(((t % 1) + 1) % 1 * 12);   // 0 = January
  if (m >= 10 || m <= 2) return {v: [-1, -1], name: "northeast monsoon"};
  if (m >= 4 && m <= 8) return {v: [1, 1], name: "southwest monsoon"};
  return {v: [0, 0], name: "light and variable winds"};
}
function windSail(t, dLon, dLat) {
  const w = monsoon(t);
  const len = Math.hypot(dLon, dLat) || 1;
  const dot = (w.v[0] * dLon / len + w.v[1] * dLat / len) / Math.SQRT2;
  if (dot > 0.25) return {f: 0.85, note: "the " + w.name + " is with the ship"};
  if (dot < -0.25) return {f: 1.25, note: "the " + w.name + " is against the ship"};
  return {f: 1, note: w.name};
}
// Wind on a voyage's outward leg, from the home port toward the destination.
function voyageWind(v) {
  const o = G.cities.length && G.cities[0].hex != null ? hexLL(G.cities[0].hex) : null;
  if (!o || !v.to) return {f: 1, note: "light and variable winds"};
  return windSail(G.t, v.to[1] - o[0], v.to[2] - o[1]);
}
