// bendang rules core: simulation, state: terrain yields, game state, gates, fate tables and
// nudges. Pure move, no behavior change.
const TYIELD = [
  [0, 1, 0],
  [1, 2, 0],
  [1, 2, 0],
  [1, 1, 0],
  [2, 1, 0],
  [2, 1, 1],
  [1, 1, 2],
  [0, 1, 1],
  [1, 0, 1],
  [1, 0, 1],
  [1, 0, 2],
  [3, 0, 1],
];
const G = {
  on: false,
  k: null,
  turn: 1,
  era: "early",
  cities: [],
  units: [],
  food: 0,
  prod: 0,
  gold: 0,
  happy: 60,
  str: 0,
  tech: 0,
  budget: { pros: 40, mil: 20, sci: 20, keep: 20 },
  boons: [],
  cap: null,
  capHost: false,
  split: null,
  fed: null,
  trans: null,
  exp: null,
  expCd: 0,
  builds: { granary: 0, market: 0, fort: 0 },
  lastEv: 0,
  pending: null,
  note: "",
  exNote: "",
};
// The state a game starts from, kept so a new game can be a new game (#110). The first view loads
// a realm's recorded peak state into this same G, and that state carries fields a fresh game does
// not have - what the player had already answered, the colonial crop deliveries, the shocks. A
// start that only cleared the fields somebody remembered left the rest behind, and a realm whose
// peak is late enough to carry them began its own game with them.
const G_START = JSON.parse(JSON.stringify(G));
// The fictional-era meters (fictional story, not real history): Harbors, Orbit, Depots, and
// the Fear and Greed counters, each 0 to 10. G.mon turns the meter line on (the 1950 card).
const METERS = [
  ["mH", "Harbors"],
  ["mO", "Orbit"],
  ["mD", "Depots"],
];
// Depots 6 or more caps Orbit at 6: it cannot rise past 6 (design setting, Irvan 4 Dec).
function meterAdd(k, n) {
  const old = G[k] || 0;
  let v = Math.max(0, Math.min(10, old + n));
  if (k === "mO" && n > 0 && (G.mD || 0) >= 6)
    v = Math.min(v, Math.max(old, 6));
  G[k] = v;
}
// The Depots toll, paid on each term card: 1 money per Depots point above 2, and Orbit -1 at
// Depots 5 or more (design setting, Irvan 4 Dec). Returns the sentence for the result line.
function depotsToll() {
  const d = G.mD || 0;
  if (d <= 2) return "";
  const m = d - 2,
    o = d >= 5 ? 1 : 0;
  G.gold = Math.max(0, G.gold - m);
  if (o) meterAdd("mO", -1);
  return (
    " The stores cost the Treasury (-" +
    m +
    " money" +
    (o ? ", -1 Orbit" : "") +
    ")."
  );
}
function seedApply(s) {
  for (const k in s) meterAdd(k, s[k]);
}
// At 5 or more, Fear feeds Depots and Greed feeds Orbit by +1 on every card answered.
function meterCardBonus() {
  if ((G.fear || 0) >= 5) meterAdd("mD", 1);
  if ((G.greed || 0) >= 5) meterAdd("mO", 1);
}
// Ledger (was Memory): one mark for each documented year where a foreign power acts on the
// realm (1602, 1830, 1901, 1942, 1958, and the February 1965 memo). The count follows the clock
// (design setting,
// Details).
const MARK_YEARS = [1602, 1830, 1901, 1942, 1958, 1965.15];
function markTick() {
  G.marks = MARK_YEARS.filter((y) => G.t >= y).length;
}
// Older saves lack the chapter fields. Reset them before copying a save over a running game.
function restoreGameState(saved) {
  Object.assign(
    G,
    { cap: null, capHost: false, split: null, fed: null, trans: null },
    saved,
  );
  normalizeG();
  // The card the file was waiting on comes back from its id, with the functions its options
  // answer with: a file can carry the id, never a function (bendang #5, the save format switch).
  if (G.pending) G.pending = cardLive(G.pending);
  restoreEntryCard();
}
function normalizeG() {
  if (typeof G.marks !== "number") G.marks = 0;
  for (const k of ["mH", "mO", "mD", "fear", "greed"])
    if (typeof G[k] !== "number") G[k] = 0;
  if (G.mon === undefined) G.mon = false;
  if (typeof G.biak !== "number") {
    G.biak = 0;
    G.biakT = 0;
  }
  if (typeof G.happy !== "number") G.happy = 60;
  if (typeof G.str !== "number") G.str = G.builds && G.builds.fort ? 20 : 0;
  if (typeof G.tech !== "number") G.tech = 0;
  if (!G.budget) G.budget = { pros: 40, mil: 20, sci: 20, keep: 20 };
  if (!Array.isArray(G.boons)) G.boons = [];
  if (!Array.isArray(G.wonders)) G.wonders = [];
  if (!G.dd) G.dd = {};
  if (G.exp === undefined) G.exp = null;
  if (G.ant === undefined) G.ant = null;
  if (typeof G.expCd !== "number") G.expCd = 0;
  if (!G.era) G.era = "early";
  if (G.indT === undefined) G.indT = G.era === "modern" ? G.turn : null;
  if (G.alt === undefined) G.alt = false;
  if (G.fic === undefined) G.fic = false;
  if (typeof G.t !== "number")
    G.t = Math.max(KINGDOMS[G.k].year, legacyYear(G.turn));
  if (typeof G.drift !== "number") G.drift = G.alt ? 60 : 0;
  if (typeof G.dpeak !== "number") G.dpeak = G.drift;
  if (!Array.isArray(G.dlog)) G.dlog = [];
  if (!G.hid) G.hid = { grievance: 10, attn: 0 };
  if (!Array.isArray(G.sailed)) G.sailed = [];
  if (!Array.isArray(G.seen)) G.seen = [];
  if (!Array.isArray(G.seenCards)) G.seenCards = [];
  // What the player answered, and how (#108). A save written before these existed carries none of
  // them, and the reads below treat them as present: repaired here, where every other field a
  // saved game may be missing is repaired, rather than at each read.
  if (!G.picks || typeof G.picks !== "object") G.picks = {};
  if (!G.pickLabel || typeof G.pickLabel !== "object") G.pickLabel = {};
  if (!G.followed || typeof G.followed !== "object") G.followed = {};
  if (!Number.isInteger(G.cueN)) G.cueN = 0;
  if (!Array.isArray(G.dipDone)) G.dipDone = [];
  if (G.realmEnded === undefined) G.realmEnded = false;
  if (G.endDone === undefined) G.endDone = false;
  if (!G.builds) G.builds = { granary: 0, market: 0, fort: 0 };
  if (typeof G.pressure !== "number") G.pressure = 0;
  if (typeof G.outT !== "number") G.outT = -99;
  if (typeof G.unrest !== "number") G.unrest = 0;
  if (G.war === undefined) G.war = null;
  if (typeof G.warTurns !== "number") G.warTurns = 0;
  if (typeof G.support !== "number") G.support = 40;
  loadSavedStrings(G);
}
const STAT_NAME = {
  happy: "happy",
  gold: "Treasury",
  prod: "production",
  food: "food",
  tech: "tech",
  str: "strength",
};
// A button can carry a third item, {stat: minimum}. Below the minimum it is disabled and shows
// the reason. Minimums are design settings (Details).
// Same unit as the buttons: money, food and production limits read in the era's real unit
// (display layer in index.html); other stats stay plain numbers.
function statLim(k, n) {
  if (typeof fmtMoney !== "function") return n;
  return k === "gold"
    ? fmtMoney(n)
    : k === "food"
      ? fmtFood(n)
      : k === "prod"
        ? fmtProd(n)
        : n;
}
// Why an option is disabled: its own gate, and nothing else. No option is carried past its gate
// (Irvan, 24 December 2026: "no exception please", and then "not only Raja Ampat"), so a row that
// cannot be taken is greyed and says what it is short of, the documented row included. The
// documented row is marked, not exempt: where the golden path needs it open, its own numbers make
// it open (tools/golden_gate_check.js walks the nine realms and fails when they do not).
function gateReason(o) {
  const g = o && o[2];
  if (!g) return null;
  if (g.fn) return g.fn();
  if (g.soft !== undefined) return null;
  if (g.any) {
    let ok = false;
    for (const k in g.any) if (Math.round(G[k] || 0) >= g.any[k]) ok = true;
    if (!ok)
      return (
        "Not available: needs " +
        Object.keys(g.any)
          .map((k) => statLim(k, g.any[k]))
          .join(" or ")
      );
    return null;
  }
  for (const k in g)
    if (Math.round(G[k] || 0) < g[k])
      return "Not available: " + STAT_NAME[k] + " below " + statLim(k, g[k]);
  return null;
}
// Soft minimum on an option gate: {gold: N, soft: c}. The button always works; below the
// minimum it says "costs c money more" and takes c extra money (can run into debt, which lowers
// happy next turn). No other effect.
function softShort(o) {
  const g = o && o[2];
  if (!g || g.soft === undefined) return null;
  const sh = [];
  for (const k in g) {
    if (k !== "soft" && Math.round(G[k] || 0) < g[k])
      sh.push(STAT_NAME[k] + " below " + statLim(k, g[k]));
  }
  return sh.length ? { c: g.soft, why: sh.join(" or ") } : null;
}
// A soft option is the only one that runs short: it is never disabled, it says on the button what
// it costs to go ahead anyway, and it takes that extra money when pressed.
function softSuffix(o) {
  const sf = softShort(o);
  return sf ? " (costs " + sf.c + " money more: " + sf.why + ")" : "";
}
// What the realm brings into a new age: the numbers are shown; food and tech convert into a
// small start bonus (design setting, Details).
// The numbers behind the last inheritance line that fired, so the one place that keeps the
// line (G.inhNow) can store them instead of the text (8 Dec 2026).
let INH_LAST = null;
function inheritText(g, f, t, st) {
  const hb = Math.min(3, Math.floor(f / 10)),
    mb = Math.min(3, Math.floor(t / 10));
  return (
    "Inheritance: Treasury " +
    g +
    ", food " +
    f +
    ", tech " +
    t +
    ", strength " +
    st +
    " carry on. Food gives +" +
    hb +
    " happy and tech gives +" +
    mb +
    " money at the start of this age."
  );
}
function inherit(kind) {
  G.inh = G.inh || {};
  if (G.inh[kind]) return "";
  G.inh[kind] = 1;
  const g = Math.round(G.gold),
    f = Math.round(G.food),
    t = Math.round(G.tech),
    st = Math.round(G.str);
  INH_LAST = [g, f, t, st];
  const hb = Math.min(3, Math.floor(f / 10)),
    mb = Math.min(3, Math.floor(t / 10));
  G.happy = Math.min(100, G.happy + hb);
  G.gold += mb;
  return inheritText(g, f, t, st);
}
function resolveWar(win) {
  G.era = win ? "modern" : "colonial";
  G.war = null;
  G.warTurns = 0;
  if (win) {
    G.pressure = 0;
    G.unrest = 0;
    if (!G.boons.includes("Merdeka")) G.boons.push("Merdeka");
    G.happy = Math.min(100, G.happy + 20);
    G.inhNow = inherit("modern");
    if (G.inhNow) G.inhSnap = INH_LAST.slice();
    else delete G.inhSnap;
  } else {
    G.pressure = 40;
    G.unrest = Math.min(100, G.unrest + 20);
    G.str = Math.round(G.str / 2);
  }
  saveGame();
}
function hexLL(h) {
  return [(HEXES[h][0] - WLON[1]) / WLON[0], (HEXES[h][1] - WLON[3]) / WLON[2]];
}
const FATE_FX = {
  deviate: 5,
  follow: -0.5,
  holdingNoTie: 5,
  lossPerSettlement: 4,
  foundOffPeriod: 4,
};
// First written mention per settle site (one source each; ~ years are tradition-based). Used
// only by the fate check in foundCity.
const SITE_DOC = {
  Palembang: 671,
  Melayu: 671,
  Bangka: 686,
  Kedah: 200,
  Chaiya: 775,
  Tambralinga: 775,
  Barus: 900,
  "Muara Takus": 1100,
  "Kota Cina": 1100,
  Medang: 732,
  Tamwlang: 929,
  Watugaluh: 937,
  Wwatan: 990,
  "Hujung Galuh": 1000,
  "Poh Pitu": 732,
  "Muara Kaman": 400,
  "Kutai Lama": 1300,
  Pemarangan: 1300,
  "Tepian Pandan": 1782,
  Samarenda: 1668,
  "Muara Badak": 1806,
  Wilwatikta: 1293,
  Daha: 1042,
  Singhasari: 1222,
  Tumapel: 1222,
  Ganter: 1222,
  Tuban: 1293,
  Gresik: 1350,
  Blambangan: 1365,
  Bedulu: 800,
  Tampaksiring: 962,
  Sembiran: 955,
  Julah: 955,
  Samprangan: 1343,
  Gelgel: 1450,
  Klungkung: 1686,
  Gowa: 1300,
  Tallo: 1450,
  Maros: 1300,
  Bone: 1300,
  Ternate: 1257,
  Tidore: 1257,
  Ambon: 1512,
  Jailolo: 1325,
  Bacan: 1450,
  Waigeo: 1500,
  Misool: 1500,
  Salawati: 1500,
  Batanta: 1500,
  Kofiau: 1582,
  Pasai: 1267,
  // Perlak is dated 840 (1 Muharram 225 H), the founding date the chronicles give: Idharatul Haq fi
  // Mamlakatil Ferlah wal Fasi, Tazkirah Thabakat Jumu Sultan as Salathin, and Silsilah Raja-raja
  // Perlak dan Pasai. It is a chronicle date, not contemporary evidence, which is why the realm's
  // page is built on Pasai's record instead. Wikipedia, "Peureulak Sultanate", dates the sultanate
  // 840-1292 and calls it the first Muslim state in Southeast Asia (Tanasaldy 2012); the Indonesian
  // account of the same chronicles is Kontan, 28 Jan 2023, "Kerajaan Islam Pertama di Indonesia
  // Perlak". Irvan raised it on 23 Dec 2026 (bendang #5).
  Perlak: 840,
  Lamuri: 1292,
  Pedir: 1250,
  Samudra: 1297,
  Pakuan: 1030,
  "Sunda Kelapa": 1513,
  "Banten Girang": 950,
  Cirebon: 1445,
  Pontang: 1513,
  Cikande: 1513,
  Cimanuk: 1513,
  Kutaraja: 1205,
  Daya: 1450,
  Demak: 1478,
  Jepara: 700,
  Semarang: 1547,
  Pajang: 1568,
  "Kota Gede": 1586,
};
// Design setting: founding this many years before a site's first written mention still counts
// as in-period.
const FOUND_MARGIN = 150;
/**
 * Whether a card's premise still holds (Irvan, 24 December 2026: "when player choosing non
 * documented option, the cards still make sense"). A card that states a documented outcome
 * declares what it depends on:
 *
 *   needs: [{ cid: "ba1343", pick: 0 }]   the player took option 0 at card ba1343
 *   needs: "history"                      the run is still on the record at all
 *
 * It reads G.picks, the record the game already keeps of what was picked at each card, so a
 * declared dependency and the game cannot disagree about what happened. A card that only adapts
 * its words to a pick declares `reads` instead and always fires.
 */
function historyHolds(needs) {
  if (needs == null) return true;
  // "record": the player has not taken a single option that was not the documented one. A
  // decision, recorded at the moment of choosing, which no game event can move.
  if (needs === "record") return !G.deviated;
  // "history": the drift meter the Fate line shows. Kept for a card about the timeline as a
  // whole, not for the rows that describe the documented line: game events move that meter.
  if (needs === "history") return fateFull();
  const F = G.followed || {},
    L = G.pickLabel || {};
  return needs.every((n) =>
    n.pick === "documented" ? F[n.cid] === true : L[n.cid] === n.pick,
  );
}
function fateNudge(d, why) {
  G.drift = Math.max(0, Math.min(100, G.drift + d));
  if (why && d > 0) G.dlog.push(why);
}
