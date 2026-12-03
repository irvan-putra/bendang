// bendang rules core, part 2 of 4: simulation. Game state, gates, fate, movement, economy, budget, shocks. Loaded after data.js; no behavior change from the single core.js.
const TYIELD = [[0,1,0],[1,2,0],[1,2,0],[1,1,0],[2,1,0],[2,1,1],[1,1,2],[0,1,1],[1,0,1],[1,0,1],[1,0,2],[3,0,1]];
const G = {on: false, k: null, turn: 1, era: "early", cities: [], units: [], food: 0, prod: 0, gold: 0,
  happy: 60, str: 0, tech: 0, budget: {pros: 40, mil: 20, sci: 20, keep: 20}, boons: [], exp: null, expCd: 0,
  builds: {granary: 0, market: 0, fort: 0}, lastEv: 0, pending: null, note: "", exNote: ""};
function normalizeG() {
  if (typeof G.happy !== "number") G.happy = 60;
  if (typeof G.str !== "number") G.str = (G.builds && G.builds.fort) ? 20 : 0;
  if (typeof G.tech !== "number") G.tech = 0;
  if (!G.budget) G.budget = {pros: 40, mil: 20, sci: 20, keep: 20};
  if (!Array.isArray(G.boons)) G.boons = [];
  if (G.exp === undefined) G.exp = null;
  if (typeof G.expCd !== "number") G.expCd = 0;
  if (!G.era) G.era = "early";
  if (G.indT === undefined) G.indT = G.era === "modern" ? G.turn : null;
  if (G.alt === undefined) G.alt = false;
  if (typeof G.t !== "number") G.t = Math.max(KINGDOMS[G.k].year, legacyYear(G.turn));
  if (typeof G.drift !== "number") G.drift = G.alt ? 60 : 0;
  if (typeof G.dpeak !== "number") G.dpeak = G.drift;
  if (!Array.isArray(G.dlog)) G.dlog = [];
  if (!G.hid) G.hid = {grievance: 10, attn: 0};
  if (!Array.isArray(G.seen)) G.seen = [];
  if (!Array.isArray(G.seenCards)) G.seenCards = [];
  if (!Array.isArray(G.dipDone)) G.dipDone = [];
  if (G.realmEnded === undefined) G.realmEnded = false;
  if (!G.builds) G.builds = {granary: 0, market: 0, fort: 0};
  if (typeof G.pressure !== "number") G.pressure = 0;
  if (typeof G.unrest !== "number") G.unrest = 0;
  if (G.war === undefined) G.war = null;
  if (typeof G.warTurns !== "number") G.warTurns = 0;
  if (typeof G.support !== "number") G.support = 40;
}
const STAT_NAME = {happy: "happy", gold: "Treasury", prod: "production", food: "food", tech: "tech", str: "strength"};
// A button can carry a third item, {stat: minimum}. Below the minimum it is disabled and shows the reason. Minimums are design settings (Details).
// Same unit as the buttons: money, food and production limits read in the era's real unit (display layer in index.html); other stats stay plain numbers.
function statLim(k, n) {
  if (typeof fmtMoney !== "function") return n;
  return k === "gold" ? fmtMoney(n) : k === "food" ? fmtFood(n) : k === "prod" ? fmtProd(n) : n;
}
function gateReason(o) {
  const g = o && o[2]; if (!g) return null;
  if (g.soft !== undefined) return null;
  if (g.any) {
    let ok = false; for (const k in g.any) if (Math.round(G[k] || 0) >= g.any[k]) ok = true;
    if (!ok) return "Not available: needs " + Object.keys(g.any).map(k => statLim(k, g.any[k])).join(" or ");
    return null;
  }
  for (const k in g) if (Math.round(G[k] || 0) < g[k]) return "Not available: " + STAT_NAME[k] + " below " + statLim(k, g[k]);
  return null;
}
// Soft minimum on an option gate: {gold: N, soft: c}. The button always works; below the minimum it says "costs c money more" and takes c extra money (can run into debt, which lowers happy next turn). No other effect.
function softShort(o) {
  const g = o && o[2]; if (!g || g.soft === undefined) return null;
  const sh = []; for (const k in g) { if (k !== "soft" && Math.round(G[k] || 0) < g[k]) sh.push(STAT_NAME[k] + " below " + statLim(k, g[k])); }
  return sh.length ? {c: g.soft, why: sh.join(" or ")} : null;
}
function softSuffix(o) { const sf = softShort(o); return sf ? " (costs " + sf.c + " money more: " + sf.why + ")" : ""; }
// What the realm brings into a new age: the numbers are shown; food and tech convert into a small start bonus (design setting, Details).
function inherit(kind) {
  G.inh = G.inh || {};
  if (G.inh[kind]) return "";
  G.inh[kind] = 1;
  const g = Math.round(G.gold), f = Math.round(G.food), t = Math.round(G.tech), st = Math.round(G.str);
  const hb = Math.min(3, Math.floor(f / 10)), mb = Math.min(3, Math.floor(t / 10));
  G.happy = Math.min(100, G.happy + hb); G.gold += mb;
  return "Inheritance: Treasury " + g + ", food " + f + ", tech " + t + ", strength " + st + " carry on. Food gives +" + hb + " happy and tech gives +" + mb + " money at the start of this age.";
}
function resolveWar(win) {
  G.era = win ? "modern" : "colonial";
  G.war = null; G.warTurns = 0;
  if (win) {
    G.pressure = 0; G.unrest = 0;
    if (!G.boons.includes("Merdeka")) G.boons.push("Merdeka");
    G.happy = Math.min(100, G.happy + 20);
    G.inhNow = inherit("modern");
  } else {
    G.pressure = 40; G.unrest = Math.min(100, G.unrest + 20);
    G.str = Math.round(G.str / 2);
  }
  saveGame();
}
function hexLL(h) { return [(HEXES[h][0] - WLON[1]) / WLON[0], (HEXES[h][1] - WLON[3]) / WLON[2]]; }
const FATE_FX = {deviate: 5, follow: -0.5, holdingNoTie: 5, lossPerSettlement: 4, foundOffPeriod: 4};
// First written mention per settle site (one source each; ~ years are tradition-based). Used only by the fate check in foundCity.
const SITE_DOC = {
  "Palembang": 671, "Melayu": 671, "Bangka": 686, "Kedah": 200, "Chaiya": 775, "Tambralinga": 775, "Barus": 900, "Muara Takus": 1100, "Kota Cina": 1100,
  "Medang": 732, "Tamwlang": 929, "Watugaluh": 937, "Wwatan": 990, "Hujung Galuh": 1000, "Poh Pitu": 732,
  "Muara Kaman": 400, "Kutai Lama": 1300, "Pemarangan": 1300, "Tepian Pandan": 1782, "Samarenda": 1668, "Muara Badak": 1806,
  "Wilwatikta": 1293, "Daha": 1042, "Singhasari": 1222, "Tumapel": 1222, "Ganter": 1222, "Tuban": 1293, "Gresik": 1350, "Blambangan": 1365,
  "Bedulu": 800, "Tampaksiring": 962, "Sembiran": 955, "Julah": 955,
  "Gowa": 1300, "Tallo": 1450, "Maros": 1300, "Bone": 1300,
  "Ternate": 1257, "Tidore": 1257, "Jailolo": 1325, "Bacan": 1450, "Waigeo": 1500, "Misool": 1500, "Salawati": 1500, "Batanta": 1500,
  "Pasai": 1267, "Perlak": 840, "Lamuri": 1292, "Pedir": 1250, "Pakuan": 1030, "Sunda Kelapa": 1513, "Banten Girang": 950, "Cirebon": 1445,
  "Kutaraja": 1205, "Daya": 1450, "Demak": 1478, "Jepara": 700, "Semarang": 1547, "Pajang": 1568, "Kota Gede": 1586
};
// Design setting: founding this many years before a site's first written mention still counts as in-period.
const FOUND_MARGIN = 150;
function fateNudge(d, why) { G.drift = Math.max(0, Math.min(100, G.drift + d)); if (why && d > 0) G.dlog.push(why); }
// Routes to the North Moluccas in Ptak, Archipel 1992: the Java route, the Borneo route, and the northern route via the Sulu Sea. Waypoints are approximate.
const TERNATE_ROUTES = [
  {n: "Java route", col: "#1d4e89", pts: [[127.4, 0.8], [129.9, -4.5, "Banda"], [112.65, -7.16]]},
  {n: "Borneo route", col: "#a0522d", pts: [[127.4, 0.8], [119.5, 7.5], [114.9, 4.9, "Brunei"], [109.2, 12.2]]},
  {n: "Northern route", col: "#6a3d9a", pts: [[127.4, 0.8], [121.0, 6.0, "Sulu Sea"], [121.0, 13.0, "Mindoro"], [113.26, 23.13]]}
];
// One-line realm traits for the picker (the "why" for each line is on Details). Money and food words come from the balance sweep.
const INTROS = {
  "Bali": "Warmadewa dynasty, Medang's contemporary, carrying on as Gelgel; its notes take in Lombok's Sasak kingdom.",
  "Gowa": "The Makassar trading power of south Sulawesi; its notes take in Bima's sultanate on Sumbawa and Larantuka's Portuguese centuries on Flores.",
  "Kutai": "Its Yupa stones are Indonesia's oldest inscriptions (4th century).",
  "Medang": "Java's great early realm, its line of rulers carrying on through Kediri, Singhasari, Majapahit and Demak.",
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
  "Medang": "Rice and temples: no documented voyages, almost no spare money.",
  "Pajajaran": "Highland kingdom: no documented voyages, steady money, but its towns can outgrow the food.",
  "Pasai": "Port town: one documented trading voyage, little food, a small army.",
  "Raja Ampat": "Island chiefs under a larger lord: no documented voyages, very thin records.",
  "Srivijaya": "Strait trader: three documented voyages bring the money, the home fields are thin.",
  "Ternate & Tidore": "Spice islands: one clove voyage, and two starting towns to pay for."
};
const VOYAGES = {
  "Srivijaya": [
    {name: "a tribute-trade mission to Guangzhou, China", to: ["Guangzhou", 113.26, 23.13], doc: true, routes: [{n: "To Guangzhou", col: "#1d4e89", pts: [[null],[108,3,""],[109.3,12],[111,19],[113.26,23.13]]}], days: 365, pay: [30, 60]},
    {name: "a voyage to Nagapattinam, India, renewing the Nalanda ties", to: ["Nagapattinam", 79.84, 10.77], routes: [{n: "To Nagapattinam", col: "#a0522d", pts: [[null],[101,3],[95.5,6],[88,8.5],[79.84,10.77]]}], days: 365, pay: [25, 50]},
    {name: "a long voyage west toward Madagascar", to: ["Madagascar", 47.0, -19.0], routes: [{n: "To Madagascar", col: "#6a3d9a", pts: [[null],[105.8,-6.5],[95,-12],[70,-15],[47,-19]]}], days: 540, pay: [40, 90], hypo: true}
  ],
  "Majapahit": [{name: "a tribute mission to Nanjing, the Ming capital", to: ["Nanjing", 118.8, 32.06], doc: true, routes: [{n: "To Nanjing", col: "#2e7d32", pts: [[null],[110,-4],[109,6],[114,16],[118,24],[118.8,32.06]]}], days: 730, pay: [30, 60]}],
  "Gowa": [
    {name: "a trepang voyage to Marege', the northern Australian coast", to: ["Marege'", 134.0, -12.5], routes: [{n: "To Marege'", col: "#b3261e", pts: [[null],[124,-9],[130,-11.5],[134,-12.5]]}], days: 240, pay: [25, 45]},
    {name: "a Makassar trading run to Malacca", to: ["Malacca", 102.25, 2.19], days: 270, routes: [{n: "To Malacca", col: "#1d4e89", pts: [[null],[115,-3.5],[106,-3.5],[103.5,1.5],[102.25,2.19]]}], pay: [20, 40]}
  ],
  "Ternate & Tidore": [{name: "a clove run to Gresik, along the Java route", to: ["Gresik", 112.65, -7.16], routes: TERNATE_ROUTES, days: 365, pay: [25, 50]}],
  "Pasai": [{name: "a trading run to Malacca, in the strait traffic", to: ["Malacca", 102.25, 2.19], days: 240, routes: [{n: "To Malacca", col: "#a0522d", pts: [[null],[99.5,4],[102.25,2.19]]}], pay: [20, 40]}]
};
const SPEED = {horse: 30, train: 500, car: 600, ship: 150, river: 60, steam: 450, plane: 10000};
function pick(mix, rnd) { let r = (rnd || Math.random)(), a = 0; for (const [k, w] of mix) { a += w; if (r < a) return k; } return mix[0][0]; }
function landMix(t) { return t < 1880 ? [["horse", 1]] : t < 1945 ? [["horse", 0.65], ["train", 0.35]] : t < 1980 ? [["horse", 0.35], ["car", 0.45], ["train", 0.2]] : [["horse", 0.3], ["car", 0.5], ["train", 0.2]]; }
function seaMix(t) { return t < 1850 ? [["ship", 1]] : t < 1950 ? [["ship", 0.5], ["steam", 0.5]] : [["ship", 0.3], ["steam", 0.4], ["plane", 0.3]]; }
let HGRID = null, HRIVER = null;
function hexGrid() {
  if (HGRID) return;
  HGRID = new Map(); HRIVER = new Uint8Array(HEXES.length);
  const key = (x, y) => Math.floor(x / 6) + "," + Math.floor(y / 6);
  HEXES.forEach((h, i) => { const k = key(h[0], h[1]); if (!HGRID.has(k)) HGRID.set(k, []); HGRID.get(k).push(i); });
  for (const q of RIVERPTS) for (const i of near(q[0], q[1], 2.6)) HRIVER[i] = 1;
}
function near(x, y, r) {
  const out = [], c0 = Math.floor((x - r) / 6), c1 = Math.floor((x + r) / 6), r0 = Math.floor((y - r) / 6), r1 = Math.floor((y + r) / 6);
  for (let cx = c0; cx <= c1; cx++) for (let cy = r0; cy <= r1; cy++) { const l = HGRID.get(cx + "," + cy); if (l) for (const i of l) { const dx = HEXES[i][0] - x, dy = HEXES[i][1] - y; if (dx * dx + dy * dy <= r * r) out.push(i); } }
  return out;
}
function waterClear(ax, ay, bx, by) {
  const len = Math.hypot(bx - ax, by - ay), n = Math.ceil(len / 1.5);
  for (const i of [Math.round(n / 4), Math.round(n * 3 / 4)]) { const t = i / n; if (i > 0 && i < n && Math.hypot(t * (bx - ax), t * (by - ay)) > 3.2 && Math.hypot((1 - t) * (bx - ax), (1 - t) * (by - ay)) > 3.2 && near(ax + t * (bx - ax), ay + t * (by - ay), 2.2).length) return false; }
  for (let i = 1; i < n; i++) {
    const t = i / n, px = ax + t * (bx - ax), py = ay + t * (by - ay);
    if (t * len < 3.2 || (1 - t) * len < 3.2) continue;
    if (near(px, py, 2.2).length) return false;
  }
  return true;
}
function planUnit(u) {
  hexGrid();
  const th = KINGDOMS[G.k].sites[u.target];
  const lv = pick(landMix(G.t)), sv = pick(seaMix(G.t));
  const N = HEXES.length, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), pveh = new Array(N), done = new Uint8Array(N);
  dist[u.hex] = 0;
  const heap = [[0, u.hex]];
  const push = e => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, a] = pop();
    if (done[a]) continue; done[a] = 1;
    if (a === th) break;
    const ax = HEXES[a][0], ay = HEXES[a][1];
    for (const b of near(ax, ay, 40)) {
      if (b === a || done[b]) continue;
      const dx = HEXES[b][0] - ax, dy = HEXES[b][1] - ay, d2 = dx * dx + dy * dy, km = Math.sqrt(d2) * 5 * 1.25;
      let cost, veh;
      if (d2 < 30) {
        cost = km / SPEED[lv]; veh = lv;
        if (HRIVER[a] && HRIVER[b] && km / SPEED.river < cost) { cost = km / SPEED.river; veh = "ship"; }
      } else {
        // across water only: no hex near the midpoint means open water
        if (near(ax + dx / 2, ay + dy / 2, 2.5).length) continue;
        if (!waterClear(ax, ay, HEXES[b][0], HEXES[b][1])) continue;
        veh = sv === "plane" ? "plane" : sv; cost = km / SPEED[veh] * (veh === "plane" ? 1 : 1.3);
      }
      if (d + cost < dist[b]) { dist[b] = d + cost; prev[b] = a; pveh[b] = veh; push([d + cost, b]); }
    }
  }
  const path = [], vehs = [];
  if (prev[th] === -1 && u.hex !== th) { path.push(u.hex, th); vehs.push(sv); const km = Math.hypot(HEXES[th][0] - HEXES[u.hex][0], HEXES[th][1] - HEXES[u.hex][1]) * 5 * 1.25; u.cum = [km / SPEED[sv]]; u.total = u.cum[0]; u.path = path; u.vehs = vehs; u.t0 = G.t; return; }
  for (let c = th; c !== -1; c = prev[c]) { path.unshift(c); if (prev[c] !== -1) vehs.unshift(pveh[c]); }
  u.t0 = G.t; u.path = path; u.vehs = vehs; u.cum = [];
  let tot = 0;
  for (let k = 0; k < vehs.length; k++) { const km = Math.hypot(HEXES[path[k + 1]][0] - HEXES[path[k]][0], HEXES[path[k + 1]][1] - HEXES[path[k]][1]) * 5 * 1.25; tot += km / SPEED[vehs[k] === "ship" && HRIVERLEG(path[k], path[k + 1]) ? "river" : vehs[k]]; u.cum.push(tot); }
  u.total = tot;
}
function HRIVERLEG(a, b) { const dx = HEXES[b][0] - HEXES[a][0], dy = HEXES[b][1] - HEXES[a][1]; return dx * dx + dy * dy < 30 && HRIVER[a] && HRIVER[b]; }
let ANIMS = [], animTok = 0;
function yields() {
  const y = [0, 0, 0];
  for (const c of G.cities) {
    if (c.hex == null) { y[2] += 2; continue; }
    const b = TYIELD[cityCls(c)];
    y[0] += b[0] + 1; y[1] += b[1] + 1; y[2] += b[2] + 1;
  }
  y[0] += G.builds.granary * 2; y[2] += G.builds.market * 2;
  for (const bo of G.boons) {
    if (bo === "Terraced fields") y[0] += 2;
    else if ((bo === "Irrigated rice fields" || bo === "Irrigated rice fields")) { y[0] += 1; y[1] += 1; }
    else if (bo === "Harbor dues") y[2] += 2;
    else if (bo === "Merdeka") { y[0] += 1; y[2] += 2; }
  }
  return y;
}
const CAPT = [2, 4, 6, 4, 6, 10, 14, 2, 3, 2, 4, 16];
function capOf(c) {
  if (c.hex == null) return 6;
  let cap = CAPT[cityCls(c)] * (G.era === "modern" ? 3 : G.era === "early" ? 1 : 1.5);
  for (const bo of G.boons) { if (bo === "Terraced fields") cap += 4; else if (bo === "Irrigated rice fields") cap += 6; }
  return cap;
}
function eatNow() { const pop = G.cities.reduce((a, c) => a + c.pop, 0); return 0.35 * pop + (G.era === "early" ? 0.1 * pop : 0); }
// Economy sinks (design settings, unverified): settlement upkeep, expedition provisions, war costs, colonial tribute.
function sinksNow() {
  const pop = G.cities.reduce((a, c) => a + c.pop, 0);
  const up = (G.era === "early" ? UPKEEP_EARLY : 0.2) * pop + (G.exp ? 0.5 : 0) + (G.era === "war" ? 2 + 0.5 * G.cities.length : 0);
  const tribute = G.era === "colonial" ? yields()[2] * 0.2 * (G.pressure || 0) / 100 : 0;
  return {up: up, tribute: tribute};
}
// Before the modern era the budget is fixed (a design setting, labeled on Details): no document gives early realms a spending split.
// Colonial resource cards, once per colonial phase (design-setting numbers, labeled on Details; policies from the sources on Details).
const CCARDS = [
  [1602, "c1602", "deliver", "1602: the Dutch East India Company is chartered and claims the right to buy the realm's produce on its own terms. The court must decide how much goes to the company's ships.", ["java", "maluku", "sumatra", "sulawesi"]],
  [1830, "c1830", "deliver", "1830: the Cultivation System asks the villages to grow export crops or give labor for the colonial treasury. The court must decide how much of the harvest goes to the colonial order.", ["java"]],
  [1901, "c1901", "schools", "1901: the Dutch queen's speech names irrigation, education and emigration as the colony's duties. The court must decide whether to press for them."]
];
function colonialCard(kind) {
  const K = KINGDOMS[G.k], clove = K.name === "Ternate & Tidore";
  if (kind === "deliver") return {
    text: null, opts: [
      ["Encourage the deliveries", () => { G.gold += 8; G.unrest = Math.min(100, (G.unrest || 0) + 2); return "The deliveries go out (+8 money); unrest rises (+2)."; }],
      ["Hold back part of the harvest", () => { G.food += 4; G.gold = Math.max(0, G.gold - 3); return "Part of the harvest stays home (+4 food); the court's income falls (-3 money)."; }]]};
  if (kind === "food") return {
    text: "The villages ask whether the fields should feed the villages or the ships.", opts: [
      ["Encourage the village fields", () => { G.food += 6; G.gold = Math.max(0, G.gold - 4); return "The village fields come first (+6 food); the court's income falls (-4 money)."; }],
      ["Favor the export fields", () => { G.gold += 6; G.food = Math.max(0, G.food - 3); return "The export fields come first (+6 money); the stores run thinner (-3 food)."; }]]};
  return {
    text: null, opts: [
      ["Encourage the schools and irrigation", () => { G.tech += 6; G.happy = Math.min(100, G.happy + 2); G.gold = Math.max(0, G.gold - 8); return "Schools and canals are built (+6 tech, +2 happy); the cost falls on the treasury (-8 money)."; }],
      ["Leave it to the colonial office", () => { G.gold += 4; G.happy = Math.max(0, G.happy - 1); return "The colonial office decides (+4 money); the towns feel left out (-1 happy)."; }]]};
}
// Modern budget moments: the split is set only at these regime boundaries, then fixed until the next (design setting, labeled on Details).
const BMOMENTS = [
  [dateT(1950, 8, 17), "b1950", "17 August 1950: the federal states dissolve into the unitary Republic. The young state must decide what to put first."],
  [dateT(1959, 7, 5), "b1959", "5 July 1959: President Sukarno issues a decree returning to the 1945 constitution and begins what he calls Guided Democracy. The state sets its priorities again."],
  [dateT(1966, 3, 11), "b1966", "11 March 1966: President Sukarno signs the Order of Eleventh March, Supersemar, authorizing General Suharto to take the measures needed to restore order. The New Order takes its start from it. Historians debate the circumstances, and the document survives in more than one version. Some writers, Peter Dale Scott among them, argue that Washington had a hand in the events of those years. Historians dispute this. The state sets its priorities again."],
  [dateT(1998, 5, 21), "b1998", "21 May 1998: President Suharto resigns after weeks of student protests and an economic crisis. The Reformasi era begins, and the state sets its priorities again."]
];
const FIXED_BUDGET = {pros: 30, mil: 20, sci: 20, keep: 30};
function budgetNow() {
  if (G.era !== "modern") return FIXED_BUDGET;
  if (!G.budgetM) { G.budget = Object.assign({}, FIXED_BUDGET); G.budgetM = true; }
  return G.budget;
}
const BUDGET_NAMES = {pros: "Prosperity", mil: "Military", sci: "Science", keep: "Kept"};
function randomBudget() {
  // Random start: 20 steps of 5% spread over four shares, none below 10%.
  const b = {pros: 10, mil: 10, sci: 10, keep: 10}, keys = Object.keys(b);
  for (let i = 0; i < 12; i++) b[keys[Math.floor(Math.random() * 4)]] += 5;
  return b;
}
// Every 12 to 20 turns the court's needs move 10 points from one share to another. The change is always announced.
function budgetShift() {
  return "";
  if (!G.on || G.zoom || G.era !== "modern") return "";
  G.budgetIn = (G.budgetIn === undefined ? 12 + Math.floor(Math.random() * 9) : G.budgetIn) - 1;
  if (G.budgetIn > 0) return "";
  G.budgetIn = 12 + Math.floor(Math.random() * 9);
  const B = G.budget, keys = Object.keys(B), from = keys.filter(k => B[k] >= 10);
  if (!from.length) return "";
  const a = from[Math.floor(Math.random() * from.length)], rest = keys.filter(k => k !== a), b = rest[Math.floor(Math.random() * rest.length)];
  B[a] -= 10; B[b] += 10;
  return {up: b, down: a};
}
// Gold target band for the budget: design judgment from each realm's documented emphasis, sources on Details.
function legacyYear(turn) {
  const S = KINGDOMS[G.k].year;
  if (G.era === "colonial") return 1602 + 298 * Math.min(1, G.pressure / 70);
  if (G.era === "war") return 1900 + 45 * Math.min(1, G.warTurns / 24);
  if (G.era === "modern") return 1945 + Math.max(0, turn - (G.indT == null ? turn : G.indT));
  return S + (1602 - S) * Math.min(1, (turn - 1) / 119);
}
const FOCUS = [{a: dateT(1945, 8, 15), b: dateT(1945, 8, 17), step: DAY, title: "15 to 17 August 1945", sober: false,
  notes: [[dateT(1945, 8, 15), "15 Aug 1945: Japan's emperor announces the surrender by radio, at noon Tokyo time."],
          [dateT(1945, 8, 17), "17 Aug 1945: Sukarno and Hatta read the proclamation of independence in Jakarta, at about 10:00 in the morning."]]},
// Sober windows: the clock slows to the day and the note shows plainly, with no map effects. Their notes come from EXT_NOTES.
{a: dateT(1965, 9, 30), b: dateT(1965, 9, 30), step: DAY, title: "30 September 1965", sober: true, notes: []},
{a: dateT(1998, 5, 21), b: dateT(1998, 5, 21), step: DAY, title: "21 May 1998", sober: true, notes: []}];
// Documented dated events from outside the realm. Facts only; sources on the Details page.
const EXT_NOTES = [
  [dateT(1860, 5, 14), "14 May 1860: Multatuli, the pen name of Eduard Douwes Dekker, publishes Max Havelaar, a novel denouncing colonial abuses in the Indies, drawn from his service as Assistant Resident of Lebak; read across Europe, it feeds the critique of colonial rule that leads to the Ethical Policy."],
  [dateT(1901, 9, 17), "17 Sep 1901: Queen Wilhelmina declares the Ethical Policy: the Netherlands accepts a moral obligation to the people of the Indies, promising irrigation, transmigration and education."],
  [dateT(1907, 1, 1), "1907: Cut Nyak Dien, who led the Acehnese resistance after Teuku Umar's fall, arrives in exile at Sumedang in West Java; there, her identity hidden, she teaches the Quran until her death in 1908."],
  [dateT(1911, 1, 1), "1911: Kartini's letters are published as Door Duisternis tot Licht (From Dark Comes Light), seven years after her death; she is the first Indonesian whose opinions are published in Dutch, and the book is read widely in the Indies and the Netherlands."],
  [dateT(1922, 7, 3), "3 Jul 1922: Ki Hajar Dewantara founds the Taman Siswa school in Yogyakarta, opening education to native commoners beyond the aristocracy and the Dutch."],
  [dateT(1926, 11, 12), "12 Nov 1926: the PKI rises in revolt in Batavia, with risings in Banten, Padang and Surabaya; the colonial government puts them down within weeks, outlaws the party in 1927 and exiles the captured leaders to Boven Digul in New Guinea."],
  [dateT(1942, 3, 8), "8 Mar 1942: the Dutch East Indies government surrenders to Japan at Kalijati; the Japanese occupation begins (the campaign ran from 11 Jan to 9 Mar 1942)."],
  [dateT(1945, 8, 16), "16 Aug 1945: youth groups take Sukarno and Hatta to Rengasdengklok to press for an immediate proclamation, so that independence comes as the Indonesians' own act and not as Japan's promised grant; Achmad Subardjo brings them back to Jakarta the same day, and the proclamation follows on 17 August."],
  [dateT(1945, 8, 18), "18 Aug 1945: the Preparatory Committee for Indonesian Independence chooses Sukarno as the Republic's first president and Mohammad Hatta, the proclamation's second signer, as its first vice-president."],
  [dateT(1945, 11, 10), "10 Nov 1945: the Battle of Surabaya, between Indonesian fighters and British forces, reaches its famous day (it ran 27 Oct to 2 Dec 1945). Remembered as Heroes Day."],
  [dateT(1945, 11, 12), "12 Nov 1945: in Yogyakarta the army elects Sudirman, a former schoolteacher and PETA battalion commander, as the Republic's first commander of the armed forces."],
  [dateT(1945, 11, 14), "14 Nov 1945: Sutan Sjahrir, fresh from his pamphlet Our Struggle, is appointed the Republic's first prime minister; at 36 he is the youngest head of government in the world."],
  [dateT(1946, 11, 15), "15 Nov 1946: the Linggadjati Agreement: the Dutch recognise the Republic as holding de facto authority in Java, Madura and Sumatra."],
  [dateT(1947, 7, 21), "21 Jul 1947: the first Dutch military aggression (Operation Product): Dutch forces attack the Republic's territory in Java and Sumatra and take the economically productive areas; the advance halts on 4 August under United Nations and American pressure."],
  [dateT(1948, 12, 19), "19 Dec 1948: the second Dutch military aggression (Operation Kraai): Dutch forces strike again and capture Yogyakarta; the Republic's leaders are taken prisoner, and the struggle carries on as guerrilla war into 1949."],
  [dateT(1948, 1, 17), "17 Jan 1948: the Renville Agreement, a ceasefire brokered by the United Nations, is signed on the USS Renville in Jakarta Bay."],
  [dateT(1949, 5, 7), "7 May 1949: the Roem-Van Roijen Agreement is reached in Jakarta, preparing the way for the transfer of sovereignty."],
  [dateT(1949, 11, 2), "2 Nov 1949: the Round Table Conference in The Hague (23 Aug to 2 Nov 1949) ends with the agreement to transfer sovereignty."],
  [dateT(1965, 9, 30), "30 Sep 1965: a coup attempt in Jakarta is put down; over the following months power passes from Sukarno to Suharto."],
  [dateT(1975, 12, 7), "7 Dec 1975, East Timor: after Portugal's withdrawal and a brief civil war on Timor, Indonesian forces enter Dili; Fretilin had proclaimed the territory's independence on 28 November. Indonesia presents the move as answering East Timorese parties that asked for integration; Fretilin and its supporters call it an invasion."],
  [dateT(1976, 7, 17), "17 Jul 1976, East Timor: the territory becomes Indonesia's 27th province. Indonesia holds it as integration asked for by East Timorese representatives; the United Nations never recognises the act, and the resistance fights on."],
  [dateT(1998, 5, 21), "21 May 1998: amid economic crisis and unrest, Suharto steps down after 32 years; the Reformasi era begins."],
  [dateT(1999, 8, 30), "30 Aug 1999, East Timor: under a United Nations agreement between Indonesia and Portugal, the people vote, and most choose separation over autonomy within Indonesia. Pro-integration militias answer with violence; an international force restores order, and administration passes to the United Nations."],
  [dateT(1999, 10, 20), "20 Oct 1999, Jakarta: the People's Consultative Assembly elects Abdurrahman Wahid - Gus Dur, Nahdlatul Ulama's longtime leader and a champion of democracy and pluralism - as the fourth president, the first time the presidency changes hands through a contested vote in the assembly."],
  [dateT(2002, 5, 20), "20 May 2002, East Timor: the territory becomes independent Timor-Leste, the first new state of the new century."],
  [dateT(2021, 3, 10), "March 2021: reports say Indonesia has offered Biak island as a space launch site to the rocket company SpaceX. A government spokesman says this is not true. Whether any offer was made is not confirmed."],
  [dateT(1998, 9, 1), "~1998: after the 1997 financial crisis, the aircraft maker IPTN is restructured and its proposed N2130 airliner is cancelled."],
  [dateT(1989, 7, 1), "1989: the Palapa B1 and B2P satellites carry 24 transponders each, and half of that capacity, 12 transponders, is rented to other countries."],
  [dateT(2023, 7, 18), "2023: the world's space economy reaches US$570 billion, with commercial revenues above US$445 billion."],
  [dateT(2023, 12, 6), "6 December 2023: Forbes reports that the combined wealth of Indonesia's 50 richest people has risen 40% to a record US$252 billion, helped by new stock listings of energy and mining firms."],
  [dateT(1958, 2, 15), "1958: regional commanders in Sumatra and North Sulawesi rise against the government in Jakarta. The CIA backs them with aircraft and supplies, as the US State Department later acknowledged."],
  [dateT(1965, 2, 23), "23 February 1965: a US interagency memo sets out a covert program to weaken the Communist Party's influence in Indonesia and back non-communist groups."]
];
// Dated shocks (sources on Details; the effects are design settings, unverified).
const SHOCKS = [
  [1257, "1257: the Samalas eruption on Lombok, one of the largest eruptions of the last millennium, buries fields under ash; harvests fail across the region.", g => { g.food = Math.floor(g.food / 2); g.happy = Math.max(0, g.happy - 8); },
   [["Share the stored grain (-5 food)", {food: 5, soft: 1}, g => { g.food = Math.max(0, g.food - 5); g.happy = Math.min(100, g.happy + 3); return "The stored grain is shared (-5 food); the villages eat and hold together (+3 happy)."; }],
    ["Send foragers to the hills (-4 production)", {prod: 4}, g => { g.prod = Math.max(0, g.prod - 4); g.food += 6; return "Foragers comb the hills for roots and game (-4 production); the pots fill again (+6 food)."; }]]],
  [dateT(1815, 4, 10), "10 Apr 1815: Tambora on Sumbawa erupts. Tens of thousands die on Sumbawa, Lombok and Bali, and many more in the famine that follows; the next year is the year without a summer.", g => { g.food = Math.floor(g.food * 0.4); g.happy = Math.max(0, g.happy - 10); },
   [["Open the barns to the coast (-6 food)", {food: 6, soft: 1}, g => { g.food = Math.max(0, g.food - 6); g.happy = Math.min(100, g.happy + 4); return "The barns open for the coast (-6 food); the hungry are fed (+4 happy)."; }],
    ["Move the villages inland (-5 production)", {prod: 5}, g => { g.prod = Math.max(0, g.prod - 5); g.food += 5; return "The villages move inland to safer ground (-5 production); new fields are cleared (+5 food)."; }]]],
  [dateT(1883, 8, 27), "27 Aug 1883: Krakatau tears itself apart in the Sunda Strait; its tsunamis take more than 36,000 lives along the coasts.", g => { g.food = Math.floor(g.food * 0.8); g.happy = Math.max(0, g.happy - 6); },
   [["Build warning drums on the coast (-4 production)", {prod: 4}, g => { g.prod = Math.max(0, g.prod - 4); g.happy = Math.min(100, g.happy + 3); return "Warning drums rise along the coast (-4 production); the people feel watched over (+3 happy)."; }],
    ["Move the harbours upriver (-5 money)", {gold: 5, soft: 2}, g => { g.gold = Math.max(0, g.gold - 5); g.food += 4; return "The harbours move upriver, out of the strait's reach (-5 money); the river trade grows (+4 food)."; }]]],
  [1918, "1918: influenza sweeps the Indies. The usual estimate is about one and a half million dead; some historians argue the true toll was far higher.", g => { g.happy = Math.max(0, g.happy - 8); },
   [["Close the markets for a season (-4 money)", {gold: 4, soft: 2}, g => { g.gold = Math.max(0, g.gold - 4); g.happy = Math.min(100, g.happy + 4); return "The markets close for a season (-4 money); the sickness is kept from the crowds (+4 happy)."; }],
    ["Keep the markets open (-3 happy)", null, g => { g.happy = Math.max(0, g.happy - 3); g.gold += 4; return "The markets stay open and the trade goes on (+4 money); the sickness spreads wider (-3 happy)."; }]]],
  [dateT(1944, 6, 1), "1944-45: under the occupation, famine and forced labour take a terrible toll.", g => { g.food = 0; g.happy = Math.max(0, g.happy - 12); },
   [["Share the stores with the villages (-6 food)", {food: 6, soft: 1}, g => { g.food = Math.max(0, g.food - 6); g.happy = Math.min(100, g.happy + 3); return "The stores are shared with the villages (-6 food); the weakest are carried through (+3 happy)."; }],
    ["Hold the stores for the towns (-3 happy)", null, g => { g.happy = Math.max(0, g.happy - 3); g.prod += 4; return "The stores are held for the towns and the work gangs (-3 happy); the work goes on (+4 production)."; }]]]
];
// Documented places marked on the map once their date passes; no realm of their own.
const MARKS = [
  ["Malacca 1512", [102.25, 2.19], dateT(1512, 1, 1)],
  ["Ternate 1522", [127.38, 0.79], dateT(1522, 1, 1)],
  ["Solor 1566", [123.0, -8.49], dateT(1566, 1, 1)],
  ["Ambon 1605", [128.18, -3.65], dateT(1605, 1, 1)],
  ["Banda 1611", [129.9, -4.52], dateT(1611, 1, 1)],
  ["Batavia 1619", [106.81, -6.13], dateT(1619, 5, 30)],
  ["Lifau 1640", [124.35, -9.23], dateT(1640, 1, 1)],
  ["Kupang 1653", [123.6, -10.18], dateT(1653, 1, 1)],
  ["Manado 1658", [124.84, 1.49], dateT(1658, 1, 1)],
  ["Padang 1663", [100.35, -0.95], dateT(1663, 1, 1)],
  ["Makassar 1667", [119.41, -5.13], dateT(1667, 1, 1)],
  ["Banten 1681", [106.15, -6.03], dateT(1681, 1, 1)],
  ["Bengkulu 1714", [102.26, -3.80], dateT(1714, 1, 1)],
  ["Yogyakarta 1760", [110.37, -7.80], dateT(1760, 1, 1)],
  ["Banjarmasin 1787", [114.59, -3.32], dateT(1787, 1, 1)],
  ["Triton Bay 1828", [133.7, -3.64], dateT(1828, 8, 24)],
  ["Manokwari 1898", [134.06, -0.86], dateT(1898, 11, 8)],
  ["Fakfak 1898", [132.3, -2.93], dateT(1898, 12, 1)],
  ["Merauke 1902", [140.4, -8.5], dateT(1902, 2, 12)],
  ["Hollandia 1910", [140.7, -2.53], dateT(1910, 3, 7)]
];
const SOVEREIGNTY = dateT(1949, 12, 27);
function baseStep() {
  if (G.era === "colonial") return 2.64;
  if (G.era === "war") return 0.25;
  if (G.era === "modern") return 1;
  const S = KINGDOMS[G.k].year;
  return (1602 - S) / 119;
}
function stepNow() {
  const base = baseStep();
  let step = base, zoom = false;
  for (const w of FOCUS) {
    const d = G.t < w.a ? w.a - G.t : G.t > w.b ? G.t - w.b : 0;
    if (d < 1) { zoom = true; step = Math.min(step, d === 0 ? w.step : d < 0.01 ? w.step : Math.max(w.step, d / 2)); }
  }
  return {base: base, step: step, zoom: zoom && step < base};
}
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function frontMove(front, d) { const W = G.war; W.f = W.f || {military: 0, diplomatic: 0, home: 0}; W.f[front] = Math.max(-5, Math.min(5, (W.f[front] || 0) + d)); }
function fateFull() { return Math.max(G.drift, G.alt ? 60 : 0) < 25; }
function whenText(y) {
  const d = y * 365.25;
  if (d < 60) return "in about " + Math.max(1, Math.round(d)) + " days";
  if (d < 700) return "in about " + Math.round(d / 30.44) + " months";
  const r = Math.round(y * 2) / 2; return "in about " + r + (r === 1 ? " year" : " years");
}
function popK() { const t = G.t; return t < 1000 ? 1200 : t < 1500 ? 2000 : t < 1800 ? 3000 : t < 1942 ? 8000 : t < 1950 ? 15000 : 60000; }
function fmtPop(pop) {
  const v = pop * popK();
  if (G.t < 1800) return "~" + (Math.round(v / 500) * 500).toLocaleString("en-US");
  return (v >= 100000 ? Math.round(v / 1000) * 1000 : Math.round(v / 100) * 100).toLocaleString("en-US");
}
// Fair start (design setting, Details): every realm starts with the same treasury per starting settlement.
const START_STOCK_PER_TOWN = 20;
// Early-era upkeep per head (design setting, Details).
