// bendang rules core, part 3 of 4: turn loop and the card decks through the realm era. Loaded after sim.js; no behavior change from the single core.js.
let UPKEEP_EARLY = 0.15;
// Start terrain (design setting, Details): the starting towns take the class of their documented setting instead of the modern land-cover map.
const START_CLASS = {"Pasai": "k", "Kutai": "i", "Srivijaya": "k", "Pajajaran": "b", "Medang": "f", "Bali": "f", "Gowa": "k", "Ternate & Tidore": "c", "Raja Ampat": "k"};
function cityCls(c) { return (c.cls ? c.cls : TERRAIN[c.hex]).charCodeAt(0) - 97; }
function startGame(i) {
  G.on = true; G.arr = null; G.k = i; G.turn = 1;
  const KI = KINGDOMS[i], caps = KI.caps || [KI.cap];
  G.cities = caps.map(nm => { const st = KI.sites[nm]; return {hex: (Array.isArray(st) || st == null ? KI.hex : st), name: nm, pop: 1, cls: START_CLASS[KI.name]}; });
  G.units = []; G.seatN = null;
  G.food = 0; G.prod = 0; G.gold = START_STOCK_PER_TOWN * G.cities.length;
  G.builds = {granary: 0, market: 0, fort: 0}; G.lastEv = 0; G.docDone = []; G.dipDone = []; G.realmEnded = false; G.pending = null; G.note = "";
  G.era = "early"; G.happy = 60; G.str = 0; G.tech = 0; G.inh = {}; G.inhNow = "";
  G.alt = false; G.succN = null; G.t = KINGDOMS[i].year; G.drift = 0; G.dpeak = 0; G.dlog = []; G.hid = {grievance: 10, attn: 0}; G.zoom = false; G.seen = []; G.seenCards = []; G.indT = null; G.picks = {}; G.budget = {pros: 25, mil: 25, sci: 25, keep: 25}; G.budgetIn = 12 + Math.floor(Math.random() * 9); G.boons = []; G.exp = null; G.expCd = 0; G.famPlan = false; G.famPlanOffered = false; G.policyCard = null;
  G.pressure = 0; G.unrest = 0; G.war = null; G.warTurns = 0; G.support = 40;
  UI.started();
}
function saveGame() {
  try { if (G.on) localStorage.setItem("bendang-save", JSON.stringify(G)); } catch (_) {}
}
function endGame() {
  G.on = false; G.pending = null;
  try { localStorage.removeItem("bendang-save"); } catch (_) {}
  UI.ended();
}
function unitPlace(u) {
  const el = Math.min(u.total, Math.max(0, (G.t - u.t0) * 365.25));
  let k = 0; while (k < u.cum.length - 1 && u.cum[k] <= el) k++;
  const t1 = u.cum[k], t0 = k ? u.cum[k - 1] : 0, f = t1 > t0 ? Math.min(1, (el - t0) / (t1 - t0)) : 0;
  const A = HEXES[u.path[k]], B = HEXES[u.path[k + 1]];
  u.x = A[0] + (B[0] - A[0]) * f; u.y = A[1] + (B[1] - A[1]) * f;
  u.hex = f < 0.5 ? u.path[k] : u.path[k + 1]; u.veh = u.vehs[Math.min(k, u.vehs.length - 1)];
}
function foundCity(u) {
  if (u.path && u.path.length > 1 && u.cum) ANIMS.push({pts: u.path.map(h => [HEXES[h][0], HEXES[h][1]]), vehs: u.vehs.slice(), cum: u.cum.slice(), total: u.total});
  if (G.cities.length > 0) { // the arrival founding is exempt: it is the game's given, not a player choice
    const y0 = SITE_DOC[u.target];
    if (y0 && G.t < y0 - FOUND_MARGIN) fateNudge(FATE_FX.foundOffPeriod, u.target + " founded in " + Math.floor(G.t) + ", long before its first written mention (" + y0 + ")");
  }
  G.cities.push({hex: u.hex, name: u.target, pop: 1});
  G.units.splice(G.units.indexOf(u), 1);
  G.arr = {hex: u.hex, veh: (u.vehs && u.vehs.length ? u.vehs[u.vehs.length - 1] : "horse"), pts: (u.path && u.path.length > 1) ? u.path.map(h => [HEXES[h][0], HEXES[h][1]]) : null, ttl: 2, until: G.t + 1.5};
  try { UI.ensure(); } catch (_) {}
  G.note = u.target + " founded at its historical site. Its terrain feeds the stockpile every turn.";
}
// Consistency with chosen options (Details): later notes and cards adapt to the option the player picked, keyed by G.picks (card id to option number).
function noteVariant(t) {
  const P = G.picks || {};
  if (t === "27 Dec 1949: sovereignty is transferred, and Yogyakarta's years as the Republic's capital end." && P.jg1946 === 1)
    return "In documented history Yogyakarta is the capital until 27 Dec 1949. Here the government stayed in Jakarta.";
  if (t === "2024: the new capital's zone opens to the government." && P.cap2022 === 1)
    return "In documented history the new capital's zone opens to the government in 2024. Here the new capital is not built; the zone stays forest.";
  return t;
}
function noteSkip(t) {
  const P = G.picks || {};
  if (t === "2024: the new capital's zone opens to the government." && P.cap2022 === undefined) return true;
  return false;
}
function endTurn() {
  if (G.era === "modern" && G.indT == null) G.indT = G.turn;
  const y = yields();
  G.food += y[0]; G.prod += y[1];
  const eat = eatNow(), fed = G.food >= eat;
  if (fed) G.food -= eat; else G.food = 0;
  const m = y[2], B = budgetNow();
  const sk = sinksNow();
  G.gold += m * B.keep / 100 - sk.up - sk.tribute;
  if (G.gold < 0) { G.happy = Math.max(0, G.happy - Math.min(3, -G.gold * 0.5)); G.gold = 0; }
  G.str = Math.min(100, Math.max(0, G.str + m * B.mil / 100 * 0.3 - G.str * 0.02));
  G.tech += m * B.sci / 100 * 0.3;
  G.tech = Math.max(Math.min(G.tech, 20), G.tech * 0.99);
  let dh = m * B.pros / 100 * 0.3 - G.str * 0.01;
  dh += fed ? 0.5 : -3;
  G.happy = Math.min(100, Math.max(0, G.happy + dh));
  if (G.expCd > 0) G.expCd--;
  if (G.arr) { G.arr.ttl = (G.arr.ttl == null ? 2 : G.arr.ttl) - 1; if (G.arr.ttl <= 0 && G.t >= (G.arr.until || 0)) G.arr = null; }
  const sn = stepNow(), t0 = G.t;
  G.t += sn.step; G.zoom = sn.zoom;
  for (const n of EXT_NOTES) if (t0 < n[0] && G.t >= n[0] && !(G.seen || []).includes(n[1])) { (G.seen = G.seen || []).push(n[1]); G.exNote = (G.exNote ? G.exNote + " " : "") + n[1]; }
  for (const L of (KINGDOMS[G.k].late || [])) if (t0 < L.y && G.t >= L.y && !G.cities.some(c => c.name === L.name)) { const st = KINGDOMS[G.k].sites[L.name]; G.cities.push({hex: (Array.isArray(st) || st == null ? KINGDOMS[G.k].hex : st), name: L.name, pop: 1}); G.exNote = (G.exNote ? G.exNote + " " : "") + L.text; }
  for (const s of SHOCKS) if (t0 < s[0] && G.t >= s[0] && !(G.seen || []).includes(s[1])) { (G.seen = G.seen || []).push(s[1]); s[2](G); if (!s[3]) G.exNote = (G.exNote ? G.exNote + " " : "") + s[1]; if (s[3]) G.shockCard = {text: s[1], kind: "people", hist: -1, opts: s[3].map(o => [o[0], () => o[2](G), o[1] || undefined])}; }
  if (G.era === "colonial" && !G.policyCard) {
    const rgn = KINGDOMS[G.k].region;
    const dueC = CCARDS.filter(c => G.t >= c[0] && !(G.ccDone || []).includes(c[1]));
    G.ccDone = (G.ccDone || []).concat(dueC.map(x => x[1]));
    const c = dueC.filter(x => !x[4] || x[4].includes(rgn)).pop();
    if (c) {
      const cl = KINGDOMS[G.k].name === "Ternate & Tidore", card = colonialCard(c[2]);
      card.text = cl && c[2] === "deliver" ? c[3].replace("the realm's produce", "the clove harvest").replace("how much goes to the company's ships", "how many cloves go to the company's ships") : c[3];
      if (c[2] === "deliver") G.ccFood = true;
      G.policyCard = card;
    } else if (G.ccFood) { G.ccFood = false; G.policyCard = colonialCard("food"); }
  }
  if (G.era === "modern" && !G.policyCard) {
    const due = BMOMENTS.filter(b => G.t >= b[0] && !(G.bmDone || []).includes(b[1]));
    if (due.length) {
      const b = due[due.length - 1]; G.bmDone = (G.bmDone || []).concat(due.map(x => x[1]));
      G.policyCard = {text: b[2], opts: [["Set the priorities", () => { G.bOpen = true; return "The ministers lay out the choices: set the split below, then advance."; }]]};
    }
  }
  if (G.era === "modern" && t0 < 1970 && G.t >= 1970 && !G.famPlanOffered) { G.famPlanOffered = true; G.policyCard = {
    text: "29 Jun 1970: by presidential decree the government forms the National Family Planning Coordinating Board. Through the 1970s its program spreads across the islands, urging smaller families.",
    opts: [["Encourage the program", () => { G.famPlan = true; G.happy = Math.min(100, G.happy + 2); return "The program takes root: families grow smaller and mothers stay healthier. Towns grow more slowly." }],
           ["Leave families to decide", () => { G.happy = Math.max(0, G.happy - 3); G.food += 3; return "The program goes on without the court's push: the towns keep growing and the stores swell (+3 food), but they crowd (-3 happy)."; }]]
  }; }
  for (const w of FOCUS) for (const n of w.notes) if (t0 < n[0] && G.t >= n[0] && !(G.seen || []).includes(n[1])) { (G.seen = G.seen || []).push(n[1]); G.exNote = (G.exNote ? G.exNote + " " : "") + n[1]; }
  for (const n of (KINGDOMS[G.k].notes || [])) if (t0 < n[0] && G.t >= n[0] && !(G.seen || []).includes(n[1]) && !noteSkip(n[1])) { if (!G.fateCard && fateDue()) { G.fateCard = fateStirs(n); continue; } (G.seen = G.seen || []).push(n[1]); G.exNote = (G.exNote ? G.exNote + " " : "") + noteVariant(n[1]); }
  { const SC = KINGDOMS[G.k].succ || []; const ni = (G.succN == null ? -1 : G.succN) + 1; const nxt = SC[ni]; if (nxt && G.t >= nxt.y && (G.succN != null || nxt.mid)) { G.succN = ni; G.exNote = (G.exNote ? G.exNote + " " : "") + nxt.text; } }
  G.turn++;
  { const bs = budgetShift(); if (bs) (G.shifts = G.shifts || []).push(bs); }
  const H = G.hid;
  H.grievance = Math.min(100, Math.max(0, H.grievance + (G.happy < 40 ? 0.4 : 0) + (G.era === "colonial" ? G.pressure / 300 : 0) + 0.05 * (G.hid.passed || 0) - (G.happy > 60 ? 0.2 : 0)));
  H.attn = Math.min(100, Math.max(0, H.attn + G.tech / 400 + (G.exp ? 0.05 : 0) + (G.era === "colonial" ? 0.1 : 0) - 0.05));
  if (H.grievance > 60) G.unrest = Math.min(100, G.unrest + 1.5);
  if (G.era === "colonial" && G.pressure > 85 && H.grievance > 30) G.unrest = Math.min(100, G.unrest + 1.5);
  G.dpeak = Math.max(G.dpeak || 0, G.drift);
  if (G.drift >= 60) G.alt = true;
  else if (G.drift > 0) G.drift = Math.max(0, G.drift - 0.15);
  if (G.era === "early" && G.t >= 1602) {
    G.era = "colonial";
    G.exNote = (G.exNote ? G.exNote + " " : "") + "The colonial age reaches the islands: chartered companies, envoys and treaties. Pressure will rise until the realm answers it. " + inherit("colonial");
  }
  if (G.era === "colonial") G.pressure = Math.min(100, G.pressure + 1 + (G.hid.attn > 50 ? 0.5 : 0));
  if (G.unrest > 0) G.unrest = Math.max(0, G.unrest - 1);
  if (G.era === "war") {
    G.happy = Math.max(0, G.happy - 0.5);
    G.warTurns += sn.step / 0.25;
  }
  if (G.era === "war" && G.war && !G.war.sov && t0 < SOVEREIGNTY && G.t >= SOVEREIGNTY) {
    G.war.sov = true;
    const won = (G.war.won || 0), lost = (G.war.lost || 0);
    if (won >= lost) { resolveWar(true); G.exNote = (G.exNote ? G.exNote + " " : "") + "27 Dec 1949: the Netherlands transfers sovereignty. Here too the struggle has carried the nation: independent Indonesia is recognized, and the modern era begins. " + (G.inhNow || ""); G.era = "modern"; }
    else { G.drift = Math.min(100, G.drift + 60); G.exNote = (G.exNote ? G.exNote + " " : "") + "27 Dec 1949: in documented history the Netherlands transfers sovereignty today. Here the struggle has not carried the realm, so the struggle goes on in another timeline."; }
  }
  { const K0 = KINGDOMS[G.k], jt = K0.joinT;
    if (G.era === "colonial" && jt && G.t >= jt) { G.era = "modern"; if (G.indT == null) G.indT = G.turn; G.exNote = (G.exNote ? G.exNote + " " : "") + K0.joinNote + " " + inherit("modern"); }
    else if (G.era === "colonial" && G.t >= 1950 && (!jt || jt <= 1950)) { G.era = "modern"; G.exNote = (G.exNote ? G.exNote + " " : "") + "The modern era begins; independence has come through the long struggle of the islands. " + inherit("modern"); } }
  if (G.exp && G.exp.dueT == null) G.exp.dueT = G.t + Math.max(0, (G.exp.due || G.turn) - G.turn) * baseStep();
  if (G.exp && G.t >= G.exp.dueT) {
    const e = G.exp; G.exp = null; G.expCd = 8;
    G.gold += e.pay; G.happy = Math.min(100, G.happy + 2);
    G.exNote = (G.exNote ? G.exNote + " " : "") + "The expedition returned as expected: +" + e.pay + " money.";
  }
  const founded = [];
  for (const u of [...G.units]) {
    if (!u.path) planUnit(u);
    const el = (G.t - u.t0) * 365.25;
    if (el >= u.total) { u.hex = u.path[u.path.length - 1]; founded.push(u.target); foundCity(u); continue; }
    unitPlace(u);
  }
  if (fed && G.happy >= 25 && G.unrest < 70) {
    // Realms with twin seats (caps) grow the smaller town first; when the stores also cover the
    // next town's need and it would not pass the town that just grew, both grow in the same turn,
    // so neither seat visibly comes before the other.
    const cs = KINGDOMS[G.k].caps ? [...G.cities].sort((a, b) => a.pop - b.pop || G.cities.indexOf(a) - G.cities.indexOf(b)) : G.cities;
    const grown = [];
    for (const c of cs) {
      const cap = capOf(c);
      if (c.pop >= cap) continue;
      let need = (6 + 4 * c.pop) * (1 + c.pop / cap);
      if (G.famPlan) need *= 1.6;
      if (G.happy > 60) need = Math.max(4, need - 2);
      if (G.food < need) { if (KINGDOMS[G.k].caps) break; else continue; }
      if (grown.length && c.pop + 1 > grown[0].pop) break;
      G.food -= need; c.pop++; grown.push(c);
      if (!KINGDOMS[G.k].caps) return c;
    }
    if (grown.length) return grown;
  }
  return null;
}
// Colonial resistance cards. Facts are from the sources listed on the Details page; the effects (FX) are design settings, unverified.
const RESIST = [
  {id: "padri", regions: ["sumatra"], hist: 1, y0: 1803, y1: 1837, name: "Padri War", where: "the Minangkabau highlands",
   text: "Minangkabau, West Sumatra, about 1803: pilgrims returning from Mecca press for stricter Islamic practice. The pilgrims' movement clashes with the Adat leaders. At first the Padri conflict is inside Minangkabau, not yet a war against outside rule.",
   outcome: "Documented: in 1821 some Adat leaders asked the Dutch for help, and the conflict became a war against Dutch rule. The stronghold at Bonjol fell on 16 August 1837 after a long siege, and Imam Bonjol was exiled (Cianjur, Ambon, Manado)."},
  {id: "pattimura", regions: ["maluku"], hist: 0, y0: 1817, y1: 1817, name: "Pattimura and the Saparua rising", where: "Saparua and the Ambon islands",
   text: "Maluku, 1817: forced labour, land taxes and the destruction of spice trees weigh on Ambon and the Lease islands, and former British-service soldiers were pressed into the colonial army. Thomas Matulessy, called Pattimura, is chosen war leader on 9 May.",
   outcome: "Documented: the attack on Fort Duurstede on Saparua came on 15 May 1817. Matulessy was arrested on 12 November 1817 and hanged with four others at Fort Nieuw Victoria, Ambon, on 16 December 1817. He was named a national hero in 1973, a later official recognition."},
  {id: "bu", regions: ["java"], hist: 1, y0: 1908, y1: 1908, name: "Budi Utomo", where: "the new society",
   text: "Java, 20 May 1908: Budi Utomo, an early native nationalist society, is founded in the Dutch East Indies.",
   outcome: "Documented: Budi Utomo was dissolved on 25 December 1935 and succeeded by Parindra."},
  {id: "ip", regions: ["java"], hist: 1, y0: 1912, y1: 1912, name: "Indische Partij", where: "the new party",
   text: "25 December 1912: Ernest Douwes Dekker, Tjipto Mangoenkoesoemo and Soewardi Soerjaningrat found the Indische Partij, a political party for the Indies.",
   outcome: "Documented: the Indische Partij was dissolved in 1913."},
  {id: "yp", regions: ["java", "sumatra", "sulawesi"], hist: 0, y0: 1928, y1: 1928, name: "Youth Pledge", where: "the youth congress",
   text: "28 October 1928: the Second Youth Congress ends with the Youth Pledge, which defined the identity of Indonesians.",
   outcome: "Documented: the Youth Pledge is remembered as a main milestone of the independence movement. From here the line of rulers carries the name Indonesia."},
  {id: "java", regions: ["java"], hist: 0, y0: 1825, y1: 1830, name: "Java War", where: "Central and East Java",
   text: "Central Java, July 1825: Prince Diponegoro leads a rising across Central and East Java against Dutch rule and the court's ties to it.",
   outcome: "Documented: the Java War ran from 20 July 1825 to 28 March 1830. Diponegoro was arrested at Magelang during talks under a flag of truce, and exiled to Sulawesi. Losses were very heavy, and sources give widely different figures."},
  {id: "aceh", regions: ["sumatra"], hist: 0, y0: 1873, y1: 1904, name: "Aceh War", where: "Aceh",
   text: "Northern Sumatra, 1873: after talks between Aceh and the United States in Singapore, the Netherlands sends two expeditions against the Sultanate of Aceh.",
   outcome: "Documented: the palace was seized in 1873 and the war ran until 1904. The main resistance leaders capitulated in 1903, and Aceh was annexed into the Dutch East Indies. Casualties were heavy on both sides, civilians among them."}
];
// design settings (unverified): effect of each nudge on hidden factors
const RESIST_FX = {
  help: {cost: 8, support: 4, grievance: -3, attn: 3, pressure: 0},
  talk: {cost: 0, support: 0, grievance: -1, attn: 0, pressure: -2, happy: 1},
  pass: {cost: 0, support: -2, grievance: 4, attn: 0, pressure: 2}
};
const REGION_LINKS = {sumatra: ["java", "kalimantan"], java: ["sumatra", "kalimantan", "bali", "sulawesi", "maluku"], kalimantan: ["sumatra", "java", "sulawesi"], bali: ["java", "nusa-tenggara"], sulawesi: ["java", "kalimantan", "maluku", "nusa-tenggara"], maluku: ["sulawesi", "papua", "java", "nusa-tenggara"], papua: ["maluku"], "nusa-tenggara": ["bali", "sulawesi", "maluku"]};
function reachOf(c) {
  const reg = KINGDOMS[G.k].region, own = c.only ? [c.only] : (c.regions || []);
  if (!own.length) return "own";
  if (own.includes(reg)) return "own";
  if (own.some(r => (REGION_LINKS[reg] || []).includes(r))) return "news";
  return "skip";
}
const REGIONAL_CARDS = [
  {id: "proc1945", y: 1945.62, w: 3, lateJoiners: true, note: "News arrives from afar - 17 August 1945: independence is proclaimed in Jakarta. The struggle runs four more years; its reach into these islands comes later, on their own documented path."},
  {id: "ng1949", y: 1949.99, only: "papua", note: "Papua: 27 December 1949, the Netherlands transfers sovereignty over the Indies, but Netherlands New Guinea stays separate, its status left to later talks; these islands remain under Dutch administration."},
  {id: "nya1962", y: 1962.62, w: 12, only: "papua", text: "Papua: 15 August 1962, the Netherlands and Indonesia sign the New York Agreement at the United Nations; a UN Temporary Executive Authority will administer Western New Guinea (Papua) until administration passes to Indonesia on 1 May 1963.",
   yes: "Encourage the transfer", result: "The agreement holds; the transfer of administration is set for 1 May 1963.", happy: 1,
   no: "Press the claim by mobilising", noFx: {gold: -4, str: 4, happy: -2}, noResult: "The realm presses its claim by mobilising, on the lines of the People's Triple Command proclaimed on 19 December 1961 (-4 money, +4 strength); the long stand-off wears on the people (-2 happy). What the region will ask for, once inside the Republic, is a real say at home. A fictional story, not real history."},
  {id: "unty1963", y: 1963.33, w: 20, only: "papua", // wide window: the diplo queue is near-continuous in the modern era, so this note lands late, on the accepted pattern
   note: () => "Papua: 1 May 1963, the UN Temporary Executive Authority hands administration of Western New Guinea (Papua) to Indonesia, as the New York Agreement provides." + ((G.picks || {}).nya1962 === 1 ? " The claim pressed by mobilising is remembered in the region: what its peoples ask is a real say at home, inside the Republic." : "")},
  {id: "afc1969", y: 1969.55, only: "papua",
   text: () => ((G.picks || {}).nya1962 === 1 ? "In documented history, Papua: July" : "Papua: July") + "-August 1969, the Act of Free Choice is held; the representatives of Western New Guinea (Papua), about a thousand chosen for the process, vote for integration with Indonesia, and the UN takes note of the result. Historians note the process as contested." + ((G.picks || {}).nya1962 === 1 ? " The claim pressed in 1962 stays open, as a call for a real say at home." : ""),
   yes: "Encourage the process",
   result: () => "Integration is confirmed; historians continue to note the process as contested." + ((G.picks || {}).nya1962 === 1 ? " The call for a real say at home waits for a later answer." : ""),
   happy: 1,
   no: "Ask for a wider vote", noFx: {gold: -3, happy: 3}, noResult: "The realm asks that every village be asked, not a chosen few (-3 money); the request heartens the people (+3 happy). A fictional story, not real history."},
  {id: "konfrontasi", y: 1963.04, regions: ["kalimantan"], text: "January 1963: Indonesia declares Konfrontasi, confrontation, against the new federation of Malaysia, and Borneo becomes the front line. Raids and clashes run along the border until the Bangkok talks end the confrontation in August 1966.",
   yes: "Encourage support for the borderlands", result: "The borderlands endure; the confrontation runs to August 1966.", happy: -2,
   no: "Seek talks early", noFx: {gold: -2, happy: 3, prod: -1}, noResult: "The realm seeks talks with the federation early (-2 money, -1 production); the borderlands breathe (+3 happy). A fictional story, not real history."}
];
function resistCard() {
  if (G.era !== "colonial" || G.war) return null;
  const c = RESIST.find(r => G.t >= r.y0 && G.t <= r.y1 + 30 && !G.seenCards.includes(r.id));
  if (!c) return null;
  G.seenCards.push(c.id);
  const rel = reachOf(c);
  if (rel === "skip") return null;
  if (rel === "news") return {note: "News arrives from afar - " + c.name + ": " + c.text + " " + c.outcome};
  const fx = (k, extra) => {
    const f = RESIST_FX[k], H = G.hid;
    G.gold = Math.max(0, G.gold - f.cost); G.support = Math.max(0, Math.min(100, G.support + f.support));
    H.grievance = Math.max(0, Math.min(100, H.grievance + f.grievance)); H.attn = Math.min(100, H.attn + f.attn);
    if (k === "pass") G.hid.passed = Math.min(6, (G.hid.passed || 0) + 1);
    G.pressure = Math.max(0, Math.min(100, G.pressure + f.pressure)); if (f.happy) G.happy = Math.min(100, G.happy + f.happy);
    return c.outcome + (extra || "");
  };
  return {choice: {
    text: c.name + ". " + c.text, subject: c.where, hist: c.hist != null ? c.hist : -1,
    opts: [
      ["Encourage support for " + c.where, () => fx("help", G.gold >= 0 ? " You send supplies and shelter for the people affected (-" + RESIST_FX.help.cost + " money)." : "")],
      ["Encourage talks and petitions", () => fx("talk")],
      ["Keep the supplies for your own granaries", () => fx("pass")]
    ]
  }};
}
// Modern gates (design settings, Details). strict: the button is disabled below the minimum. soft: the button works, and says it costs c more money below the minimum (money comes out of the Treasury and can run into debt, which lowers happy next turn).
const DIPLO_GATES = {
  lapan1963: {strict: {gold: 1}}, kartika1964: {strict: {gold: 1}}, palapa1976: {strict: {gold: 2}}, cn235_1983: {strict: {gold: 1}}, n250_1995: {strict: {gold: 4}}, tubsat2007: {strict: {gold: 1}}, vote2004: {strict: {happy: 30}},
  un1950: {soft: {k: "gold", n: 2, c: 2}}, bandung1955: {soft: {k: "gold", n: 2, c: 2}}, nam1961: {soft: {k: "happy", n: 30, c: 2}}, fil1967: {soft: {k: "happy", n: 30, c: 2}}, un1966: {soft: {k: "gold", n: 2, c: 3}}, asean1967: {soft: {k: "gold", n: 2, c: 2}},
  b2p1990: {soft: {k: "gold", n: 3, c: 3}}, telkom2020: {soft: {k: "gold", n: 3, c: 3}}, vote2014: {soft: {k: "gold", n: 3, c: 3}}
};
const DIPLO_CARDS = {
  war: [
    {id: "linggadjati", y: 1947.23, text: "25 March 1947: the Linggadjati talks close with an agreement; the Netherlands recognizes the Republic's authority over Java, Madura and Sumatra on paper, while its forces hold much of the ground.",
     yes: "Encourage the talks", result: "The agreement is signed; for a season the struggle shifts to the conference table.", happy: 2,
     no: "Hold the army ready instead", noFx: {gold: -3, str: 4, happy: -2}, noResult: "The talks go without the realm; the army holds ready (-3 money, +4 strength); some feel the chance was lost (-2 happy). A fictional story, not real history."},
    {id: "renville", y: 1948.04, text: "17 January 1948: the Renville agreement is signed aboard the USS Renville; the ceasefire line leaves the Republic a narrow hold, and the struggle goes on.",
     yes: "Encourage the ceasefire talks", result: "The ceasefire holds for now; the struggle goes on around it.", happy: 2,
     no: "Keep the units behind the lines", noFx: {food: -4, str: 3, happy: 2}, noResult: "The units stay behind the lines, fed from the stores (-4 food, +3 strength); the ranks hold firm (+2 happy). A fictional story, not real history."}
  ],
  modern: [
    {id: "un1950", y: 1950.74, text: "28 September 1950: Indonesia takes its seat at the United Nations, the sixtieth member, less than a year into recognized independence.",
     yes: "Encourage the envoys", result: "The envoys take the seat; the nation speaks for itself in the world's assembly.", happy: 3, tech: 3,
     no: "Build the regional case first", noFx: {gold: -1, tech: 3, happy: 2}, noResult: "The seat waits; the envoys build the case among the neighbours first (-1 money, +3 tech); the region listens (+2 happy). A fictional story, not real history."},
    {id: "bandung1955", y: 1955.29, text: "18 April 1955: the Asian-African Conference opens in Bandung; twenty-nine newly independent nations meet to speak for themselves.",
     yes: "Encourage the conference", result: "Bandung hosts the conference; the nation's standing among nations rises.", happy: 3, tech: 4,
     no: "Host a small meeting of the sponsors at home", noFx: {gold: -1, happy: 2, tech: 2}, noResult: "A small meeting of the sponsors gathers at home instead (-1 money, +2 happy); the planning teaches the envoys much (+2 tech). A fictional story, not real history."},
    {id: "lapan1963", y: dateT(1963, 11, 27), text: "27 November 1963: a presidential decree founds the National Aeronautics and Space Institute, LAPAN, to study flight and the sky.",
     yes: "Encourage the new institute", result: "The institute opens its doors; the nation begins to study the sky.", happy: 1, tech: 3,
     no: "Keep the funds for the granaries", noFx: {food: 6, tech: -2}, noResult: "The funds stay in the granaries (+6 food); the sky must wait (-2 tech)."},
    {id: "kartika1964", y: dateT(1964, 8, 14), text: "14 August 1964: the first sounding rocket built in Indonesia, Kartika I, is launched from Pameungpeuk in West Java.",
     yes: "Encourage the rocket workshops", result: "The workshops at Bandung and Pameungpeuk keep building; the nation sends its own rocket up.", happy: 1, tech: 3,
     no: "Keep the workshops to the air force", noFx: {str: 3, tech: -2}, noResult: "The air force keeps the workshops (+3 strength); the schools lose the project (-2 tech)."},
    {id: "palapa1976", y: dateT(1976, 7, 9), text: "9 July 1976: the satellite Palapa A1, Indonesia's first, is launched from Florida; Indonesia becomes the first developing country to run its own domestic satellite system.",
     yes: "Encourage the satellite crews", result: "The crews learn the new craft; the islands are tied together by a signal from above.", happy: 2, tech: 3,
     no: "Keep the lines to the telegraph", noFx: {gold: 4, tech: -2}, noResult: "The old telegraph lines keep the trade (+4 money); the far islands stay quiet (-2 tech)."},
    {id: "fil1967", y: dateT(1967, 1, 10), text: "10 January 1967: the Foreign Investment Law, Law No. 1 of 1967, is enacted, opening the economy to foreign capital. Later that year, creditor and donor governments, the Netherlands, Japan and the United States among them, form the Inter-Governmental Group on Indonesia to coordinate aid.",
     yes: "Encourage the foreign investors", result: "The investors arrive and the donors pledge aid (+3 money, +2 tech); some feel the fields are no longer their own (-1 happy).", gold: 3, tech: 2, happy: -1,
     no: "Keep the mines and plantations at home", noResult: "The mines and plantations stay at home (+2 happy); the Treasury goes without the foreign capital (-2 money).", noGold: -2, noHappy: 2},
    {id: "cn235_1983", y: dateT(1983, 11, 11), text: "11 November 1983: the CN-235 transport, built jointly by IPTN in Indonesia and CASA in Spain, makes its first flight.",
     yes: "Encourage the joint workshops", result: "The workshops at Bandung keep building; the nation's aircraft take to the air beside a partner's.", happy: 1, tech: 3,
     no: "Keep the hangars to imported aircraft", noFx: {gold: 2, tech: -2}, noResult: "Imported aircraft fill the hangars (+2 money); the workshops lose the work (-2 tech)."},
    {id: "n250_1995", y: dateT(1995, 8, 10), text: "10 August 1995: the N-250, a turboprop airliner designed in Indonesia, makes its first flight at Bandung.",
     yes: "Encourage the aircraft workshops", result: "The N-250 climbs out over Bandung; the nation's own airliner is in the air.", happy: 1, tech: 3,
     no: "Keep the airfields to the old fleet", noFx: {gold: 3, tech: -3}, noResult: "The old fleet keeps the airfields (+3 money); the workshops lose heart (-3 tech)."},
    {id: "tubsat2007", y: dateT(2007, 1, 10), text: "10 January 2007: the Indonesian satellite LAPAN-TUBSAT is launched into orbit from India aboard an Indian rocket, with three other satellites.",
     yes: "Encourage the satellite workshops", result: "The satellite circles the Earth; the nation has a craft of its own in orbit.", happy: 1, tech: 3,
     no: "Keep the satellite funds for the ministries", noFx: {gold: 1, tech: -2}, noResult: "The ministries keep the funds (+1 money); the workshops wait (-2 tech)."},
    {id: "b2p1990", y: dateT(1990, 12, 5), text: "1990: the Palapa B2P satellite, launched in 1987 at a cost of Rp 48 billion, has already earned the Rp 16 billion revenue it was expected to; on 5 December Thailand's Samart Telecoms signs a five-year lease on part of its capacity.",
     yes: "Encourage the satellite lease crews", result: "The lease is signed and the satellite pays its way (+2 money, +1 tech).", gold: 2, tech: 1,
     no: "Keep the capacity for home lines", noResult: "The capacity stays for home lines (+1 happy); the lease money goes elsewhere (-2 money).", noGold: -2, noHappy: 1},
    {id: "telkom2020", y: dateT(2020, 10, 1), text: "2020: Telkom reports satellite revenue of Rp 600 billion in the first nine months of the year.",
     yes: "Encourage the satellite lease crews", result: "The satellites keep earning (+2 money, +1 tech).", gold: 2, tech: 1,
     no: "Keep the satellite funds for the ministries", noResult: "The ministries keep the funds (+1 happy); the satellites earn less (-2 money).", noGold: -2, noHappy: 1},
    {id: "vote2004", y: dateT(2004, 7, 5), text: "5 July and 20 September 2004: Indonesians elect their president directly for the first time. No pair wins a majority in the first round; in the runoff Susilo Bambang Yudhoyono defeats President Megawati Sukarnoputri.",
     yes: "Encourage the new voters' rolls", result: "The rolls are drawn up; for the first time the whole nation votes for its president.", happy: 3, tech: 2,
     no: "Keep the old assembly vote", noFx: {gold: 3, happy: -3}, noResult: "The old assembly keeps the choice (+3 money); many feel shut out of it (-3 happy)."},
    {id: "vote2014", y: dateT(2014, 7, 9), text: "9 July 2014: Indonesians vote for a president; the sitting president is barred by the constitution from a third term.",
     yes: "Encourage the voters' turnout", result: "The polling stations fill; the nation votes again.", happy: 2, tech: 2,
     no: "Keep the budget for the ministries", noFx: {gold: 2, happy: -4}, noResult: "The ministries keep the funds (+2 money); the polling stations stand thin (-4 happy)."},
    {id: "nam1961", y: dateT(1961, 9, 1), text: "1 September 1961: the first Non-Aligned Movement summit opens in Belgrade; twenty-five states attend, Indonesia's President Sukarno among them, to stand outside the two blocs of the Cold War.",
     yes: "Encourage the non-aligned path", result: "The envoys sign on; the nation takes its place among the states that stand between the two blocs.", happy: 3, tech: 3,
     no: "Court both blocs for aid", noFx: {happy: -3, gold: 3}, noResult: "The envoys court both blocs at once, and aid arrives from each (+3 money); many find the game unworthy (-3 happy). A fictional story, not real history."},
    {id: "un1965", y: dateT(1965, 1, 20), text: "20 January 1965: Indonesia announces its withdrawal from the United Nations, after Malaysia is elected to the Security Council.",
     yes: "Encourage the withdrawal", result: "The letter goes to the Secretary-General; the nation steps out of the assembly.", happy: 2, gold: -2,
     no: "Keep the seat at the assembly", noResult: "The seat stays filled; the dues are paid (-1 money) and the envoys keep their voice (+1 happy).", noGold: -1, noHappy: 1},
    {id: "un1966", y: dateT(1966, 9, 19), text: "19 September 1966: Indonesia announces that it will resume full cooperation with the United Nations.",
     yes: "Encourage the return", result: "The telegram goes out; the nation takes its seat in the assembly again.", happy: 2, tech: 2,
     no: "Keep away from the assembly", noFx: {gold: 1, happy: -3}, noResult: "The seat stays empty (+1 money saved in dues); the nation stays outside the hall (-3 happy)."},
    {id: "asean1967", y: 1967.6, text: "8 August 1967: Indonesia signs the ASEAN Declaration in Bangkok with Malaya, the Philippines, Singapore and Thailand, a standing regional association.",
     yes: "Encourage the association", result: "The association is founded; regional ties deepen.", happy: 2, gold: 4,
     no: "Open talks with the neighbours' rivals first", noFx: {happy: -2, gold: 2}, noResult: "The realm talks with the neighbours' rivals first, and trade follows (+2 money); the neighbours cool (-2 happy). A fictional story, not real history."}
  ]
};
// Pajajaran lake card (design-setting sizes, labeled on Details).
const PAJ_LAKE = {prod: 8, food: 10, granary: 1}, PAJ_WALL = {prod: 6, str: 3};
// Dated realm cards (design-setting sizes, labeled on Details). Each fires once, in its window, for its realm only.
const REALM_CARDS = [
  {id: "ku550", realm: "Kutai", y: 550, w: 150, kind: "economy",
   text: "Along the Mahakam come resin, rattan, aloeswood and gold from the uplands.",
   opts: [
    {label: "Open the river landing to the upland traders (-1 happy)", run: () => { G.gold += 8; G.happy = Math.max(0, G.happy - 1); return "The landing is opened: +8 money; the strangers crowd the bank (-1 happy)."; }},
    {label: "Keep the landing for the villages' own boats", run: () => { G.food += 4; return "The landing stays with the villages: +4 food, no money."; }}
   ]},

  {id: "ra1600", realm: "Raja Ampat", y: 1600, w: 150, kind: "economy",
   text: "Traders from Gorom and Seram Laut cruise the islands for ambergris, birds of paradise and spices.",
   opts: [
    {label: "Welcome them to the harbours (-1 happy)", run: () => { G.gold += 10; G.happy = Math.max(0, G.happy - 1); return "The traders are welcomed: +10 money; the harbours are crowded (-1 happy)."; }},
    {label: "Keep the harbours to the chiefs' own boats", run: () => { G.happy = Math.min(100, G.happy + 3); return "The harbours stay with the chiefs: +3 happy, no money."; }}
   ]},

  {id: "ra1500", realm: "Raja Ampat", y: 1500, w: 50, kind: "economy",
   text: "The rajas send tribute to the sultan of Tidore. Some chiefs see it as a way to open exchange rather than as a mark of rank.",
   opts: [
    {label: "Send the tribute (-5 food)", run: () => { G.food = Math.max(0, G.food - 5); G.gold += 8; return "The tribute goes to Tidore: -5 food, +8 money."; }, gate: {food: 5}},
    {label: "Hold it back for the feasts", run: () => { G.happy = Math.min(100, G.happy + 3); return "The tribute stays for the feasts: +3 happy, no money."; }}
   ]},

  {id: "me842", realm: "Medang", y: 842, w: 48, kind: "economy",
   text: "An inscription of 842 records tax-free land granted to pay for a sanctuary and keep it in repair. Great temples are rising across Central Java.",
   opts: [
    {label: "Grant the land (-6 production)", run: () => { G.prod -= 6; G.happy = Math.min(100, G.happy + 4); return "The land is granted: -6 production, +4 happy."; }, gate: {prod: 6}},
    {label: "Give a smaller grant (-2 production)", run: () => { G.prod = Math.max(0, G.prod - 2); G.happy = Math.min(100, G.happy + 1); return "A smaller grant: -2 production, +1 happy."; }}
   ]},

  {id: "ba1072", realm: "Bali", y: 1072, w: 60, kind: "economy",
   text: "The word subak is first named in the Pandak Bandung inscription of 1072: the farmers' own association that shares the irrigation water.",
   opts: [
    {label: "Back the farmers' associations (-4 production)", run: () => { G.prod -= 4; G.food += 8; return "The associations share the water: -4 production, +8 food."; }, gate: {prod: 4}},
    {label: "Leave the water to each village", run: () => { G.prod += 4; return "Each village keeps its own water: +4 production, no food."; }}
   ]},

  {id: "ga1593", realm: "Gowa", y: 1593, w: 47, kind: "economy",
   text: "Karaeng Matoaya, first minister of Gowa from 1593 to 1637, develops the kingdom's rice production for export.",
   opts: [
    {label: "Send the rice to market (-6 food)", run: () => { G.food = Math.max(0, G.food - 6); G.gold += 10; return "The rice goes to market: -6 food, +10 money."; }, gate: {food: 6}},
    {label: "Keep the harvest in the barns", run: () => { G.food += 6; return "The harvest stays home: +6 food, no money."; }}
   ]},

  {id: "ga1613", realm: "Gowa", y: 1613, w: 56, kind: "economy",
   text: "Makassar is kept as a free and secure port for foreign merchants, and ships from many shores come to trade.",
   opts: [
    {label: "Keep the port open to all (-1 happy)", run: () => { G.gold += 12; G.happy = Math.max(0, G.happy - 1); return "The port stays open: +12 money; the crowded quays strain the town (-1 happy)."; }},
    {label: "Favor the local traders first", run: () => { G.happy = Math.min(100, G.happy + 3); return "Local traders come first: +3 happy, no money."; }}
   ]},

  {id: "pa1297", realm: "Pasai", y: 1297, w: 48, kind: "economy",
   text: "The sultan, Muhammad Malik al-Zahir (1297 to 1326), has gold dirhams struck in his name. They are regarded as the oldest gold coins of an Islamic kingdom in Southeast Asia.",
   opts: [
    {label: "Strike the gold coins (-4 production)", run: () => { G.prod -= 4; G.gold += 10; return "The gold dirhams are struck: +10 money."; }, gate: {prod: 4}},
    {label: "Keep trading with ingots and barter", run: () => { G.prod += 4; return "Trade goes on by ingot and barter: +4 production, no money."; }}
   ]},

  {id: "pa1345", realm: "Pasai", y: 1345, w: 60, kind: "economy",
   text: "In 1345 the Moroccan traveller Ibn Battuta stays about two weeks in Samudera as the guest of the sultan, al-Malik al-Zahir, and writes of his piety.",
   opts: [
    {label: "Host him at court (-5 food)", run: () => { G.food = Math.max(0, G.food - 5); G.happy = Math.min(100, G.happy + 3); return "The guest is feasted at court: -5 food, +3 happy."; }, gate: {food: 5, soft: 1}},
    {label: "Give him a short stay (-2 food)", run: () => { G.food = Math.max(0, G.food - 2); G.happy = Math.min(100, G.happy + 1); return "A short stay: -2 food, +1 happy."; }}
   ]},

  {id: "ku_cattle", realm: "Kutai", y: 500, w: 400, kind: "economy",
   text: "A Yupa stone records that Mulawarman gave 20,000 cattle to the brahmins at the sacred ground of Waprakeswara, and the pillar was set up to mark the gift.",
   opts: [
    {label: "Give the cattle (-10 food)", run: () => { G.food = Math.max(0, G.food - 10); G.happy = Math.min(100, G.happy + 3); return "The herds go to the brahmins: -10 food, +3 happy."; }, gate: {food: 10, soft: 1}},
    {label: "Give a tenth of the herd (-2 food)", run: () => { G.food = Math.max(0, G.food - 2); G.happy = Math.min(100, G.happy + 1); return "A tenth of the herd goes: -2 food, +1 happy."; }}
   ]},

  {id: "ku_trib", realm: "Kutai", y: 400, w: 120, kind: "economy",
   text: "The Yupa stones, from the later 4th century, say that Mulawarman, grandson of Kudungga, defeated other kings in battle and made them tributaries. Their gifts begin to arrive.",
   opts: [
    {label: "Send the war-boats upriver to collect (-6 production)", run: () => { G.prod = Math.max(0, G.prod - 6); G.gold += 12; G.happy = Math.max(0, G.happy - 2); return "The boats bring back the tribute: +12 money; the crews are long away (-2 happy)."; }, gate: {prod: 6, soft: 1}},
    {label: "Accept what each chief offers in kind", run: () => { G.food += 6; G.happy = Math.min(100, G.happy + 1); return "The chiefs send what they have: +6 food, +1 happy, no money."; }}
   ]},

  {id: "ba955", realm: "Bali", y: 955, w: 40, kind: "economy",
   text: "955: a copper-plate charter from the north coast names the merchant guild banigrama in a port village with an international market. The guild's ships ask for a landing place and a share of the harbour.",
   opts: [
    {label: "Welcome the guild's ships (-1 happy)", run: () => { G.gold += 10; G.happy = Math.max(0, G.happy - 1); return "The guild's ships land: +10 money from the harbour; the village market is crowded (-1 happy)."; }},
    {label: "Hold the harbour for the villages' own trade", run: () => { G.happy = Math.min(100, G.happy + 3); return "The harbour stays with the villages: +3 happy, no money."; }}
   ]},

  {id: "me909", realm: "Medang", y: 909, w: 15, kind: "economy",
   text: "909: a copper-plate charter of King Balitung names the roads from the inner villages down to the river ports as the king's care, so that merchants from far shores can trade without robbers on the way.",
   opts: [
    {label: "Guard the trade roads (-6 production)", run: () => { G.prod -= 6; G.gold += 12; return "Guards and rest-houses line the roads: +12 money from the merchants' dues."; }, gate: {prod: 6}},
    {label: "Leave the roads to the villages", run: () => { G.prod += 4; G.happy = Math.max(0, G.happy - 1); return "The villages keep their own roads: +4 production, but the merchants thin out (-1 happy), no money."; }}
   ]},

  {id: "ra1705", realm: "Raja Ampat", y: 1705, w: 40, kind: "economy",
   text: "1705: the king of Salawati, one of the strongest of the Four Kings, is noted leading a tribute-gathering expedition for the sultan of Tidore along the Papuan coast, as far as Cenderawasih Bay.",
   opts: [
    {label: "Send the fleet (-6 production)", run: () => { G.prod -= 6; G.gold += 15; G.happy = Math.max(0, G.happy - 2); return "The fleet gathers tribute along the coast: +15 money; the crews are long away (-2 happy)."; }, gate: {prod: 6}},
    {label: "Keep the boats at home", run: () => { G.food += 6; G.happy = Math.min(100, G.happy + 1); return "The boats fish and carry goods at home: +6 food, +1 happy, no money."; }}
   ]},

  {id: "ra1515", realm: "Raja Ampat", y: 1512, w: 40,
   text: "Plumes of the birds of paradise from the Papuan coast reach the traders of Melaka; the Portuguese writer Tomé Pires notes the trade in his Suma Oriental (written 1512 to 1515). The chiefs can send a cargo through Tidore's network.",
   opts: [
    {label: "Send the plumes (-1 happy)", run: () => { G.gold += 10; G.happy = Math.max(0, G.happy - 1); return "The cargo goes out through Tidore's network: +10 money; the chiefs' feasts go without (-1 happy)."; }},
    {label: "Keep them for the chiefs' feasts", run: () => { G.happy = Math.min(100, G.happy + 3); return "The plumes stay for the chiefs' feasts: +3 happy, no money."; }}
   ]},

];
