// bendang rules core, part 4 of 4: modern-era deck, event serving and choice handling. Loaded after game.js; no behavior change from the single core.js.
function realmCard(K) {
  if (G.era === "war" || G.era === "modern") return null;
  const c = REALM_CARDS.find(c => c.realm === K.name && G.t >= c.y && G.t < c.y + (c.w || 40) && !(G.dipDone || []).includes(c.id));
  if (!c) return null;
  G.dipDone = (G.dipDone || []).concat(c.id); G.lastEv = G.turn;
  return {choice: {cid: c.id, text: c.text, kind: c.kind || "economy", hist: 0, opts: c.opts.map(o => [o.label, () => o.run(), o.gate])}};
}
// Voyage pay is a fixed figure per voyage (design setting): 0.925 x the middle of the old range, so the average is unchanged and the 15% storm roll is gone.
function voyagePay(v) { return Math.round((v.pay[0] + v.pay[1]) / 2 * 0.925); }
// Dated cards for the war and modern eras with real options (design-setting sizes, labeled on Details). The first option is the documented course.
// Each fires once, in its window, on the listed realm lines (or on all when "realms" is left out).
const CAP_LINE = {
  "Srivijaya": "Srivijaya's heartland lay on the Musi river in South Sumatra, far from the new capital.",
  "Medang": "Medang lay in central Java, on the island the move is meant to relieve.",
  "Pajajaran": "Pajajaran lay in West Java, close to Jakarta, the city the capital leaves.",
  "Bali": "Bali lay east of Java.",
  "Gowa": "Gowa lay in South Sulawesi, across the Makassar Strait, which borders the capital zone to the east.",
  "Ternate & Tidore": "Ternate and Tidore lay in northern Maluku, in the eastern region the government says the move is meant to develop.",
  "Pasai": "Pasai lay on the north coast of Sumatra, in today's Aceh.",
  "Raja Ampat": "The Raja Ampat islands lie off Papua's west tip, in the same eastern region the government says the move is meant to develop.",
  "Kutai": "The old realm of Kutai lay in the same province, and partly in the same regency: the capital zone lies in Kutai Kartanegara and North Penajam Paser, while the Yupa stones stand further up the Mahakam at Muara Kaman, outside it."
};
const MODERN_CARDS = [
  {id: "tsu2004", era: "modern", realms: ["Pasai"], y: 2004.98, w: 3.0, text: "26 Dec 2004: a magnitude 9.1 earthquake off the coast of northern Sumatra sends a tsunami across the Indian Ocean, reaching Aceh's coast.",
   opts: [
    {label: "Open the coast to foreign relief (-3 money)", gate: {gold: 3, soft: 2}, run: () => { G.food = Math.floor(G.food * 0.8); G.happy = Math.max(0, G.happy - 6); G.gold -= 3; G.food += 10; G.happy = Math.min(100, G.happy + 3); return "The coast takes the blow (food x0.8, -6 happy), and the President opens Aceh to international relief: -3 money, +10 food, +3 happy."; }},
    {label: "Rebuild with the realm's own means (-8 production)", gate: {prod: 8}, run: () => { G.food = Math.floor(G.food * 0.8); G.happy = Math.max(0, G.happy - 6); G.prod -= 8; G.happy = Math.min(100, G.happy + 4); G.food += 4; return "The coast takes the blow (food x0.8, -6 happy), and the realm rebuilds alone: -8 production, +4 happy, +4 food."; }}
   ]},
  {id: "hel2005", era: "modern", realms: ["Pasai"], y: 2005.6, w: 3.0,
   text: K => { const p = (G.picks || {}).tsu2004; return "15 Aug 2005: the Government and the Free Aceh Movement sign a memorandum of understanding in Helsinki" + (p === 0 ? ", after a recovery with foreign help" : p === 1 ? ", after a recovery the realm carried by itself" : "") + ". The memorandum ends the armed conflict in Aceh."; },
   opts: [
    {label: "Sign and keep the peace (-4 money)", gate: {gold: 4, soft: 2}, run: () => { G.gold -= 4; G.happy = Math.min(100, G.happy + 6); return "The memorandum is signed and kept: -4 money, +6 happy."; }},
    {label: "Hold out for a better settlement (-4 happy)", run: () => { G.happy = Math.max(0, G.happy - 4); G.gold += 6; return "The court holds out for better terms: -4 happy, +6 money."; }}
   ]},
  {id: "cap2022", era: "modern", y: 2022.0, w: 3.0,
   text: K => "2022: Act 3 of 2022, an Act of Parliament, provides for a new national capital, Nusantara, in East Kalimantan. The government's stated reasons are Jakarta's flood and land-subsidence risk and spreading development beyond Java. " + (CAP_LINE[K.name] || ""),
   opts: [
    {label: "Back the move (-8 production)", gate: {prod: 8}, run: K => { const g = K.name === "Kutai" ? 10 : 8, h = K.region === "java" ? -1 : 4; G.prod -= 8; G.gold += g; G.happy = Math.max(0, Math.min(100, G.happy + h)); return "The realm backs the new capital: -8 production, +" + g + " money, " + (h > 0 ? "+" : "") + h + " happy."; }},
    {label: "Reject the move (-6 money)", gate: {gold: 6, soft: 3}, run: () => { G.gold -= 6; G.food += 6; G.happy = Math.max(0, G.happy - 3); return "The realm keeps its resources at home and its own course: -6 money, +6 food, -3 happy."; }}
   ]},
  {id: "med1991", era: "modern", realms: ["Medang"], y: 1991.95, w: 3.0, text: "1991: UNESCO inscribes Borobudur, the great temple of the realm's own age, on the World Heritage List.",
   opts: [
    {label: "Fund the temple's care (-1 money)", gate: {gold: 1, soft: 1}, run: () => { G.gold -= 1; G.happy = Math.min(100, G.happy + 5); G.tech = Math.min(100, G.tech + 4); return "The temple's stones are studied and cared for (-1 money); the realm walks proud in its own past (+5 happy, +4 tech)."; }},
    {label: "Keep it closed to outsiders (-3 happy)", run: () => { G.happy = Math.max(0, G.happy - 3); G.prod += 4; return "The temple stays closed to outsiders (-3 happy); the hands that would guide visitors work the fields instead (+4 production). A fictional story, not real history."; }}
   ]},
  {id: "bal2012", era: "modern", realms: ["Bali"], y: 2012.5, w: 3.0, text: "2012: UNESCO inscribes the subak water-temple landscape of Bali, the realm's own work, on the World Heritage List.",
   opts: [
    {label: "Back the farmers' associations (-4 production)", gate: {prod: 4}, run: () => { G.prod -= 4; G.happy = Math.min(100, G.happy + 4); G.food += 4; return "The water temples and their associations are kept strong (-4 production); the terraces share the water as always (+4 happy, +4 food)."; }},
    {label: "Keep the water to each village (-2 food)", run: () => { G.food = Math.max(0, G.food - 2); G.gold += 1; return "Each village keeps its own water and sells the surplus (-2 food, +1 money); the shared temples quiet. A fictional story, not real history."; }}
   ]},
  {id: "sri2009", era: "modern", realms: ["Srivijaya"], y: 2009.76, w: 3.0, text: "6 Oct 2009: Indonesia puts the Muarajambi temple compounds on UNESCO's tentative list, a site some scholars suggest as an early centre of Srivijaya.",
   opts: [
    {label: "Support the excavations (-4 money)", gate: {gold: 4, soft: 2}, run: () => { G.gold -= 4; G.tech = Math.min(100, G.tech + 5); G.happy = Math.min(100, G.happy + 2); return "The spades work the old mounds (-4 money); the realm reads its own name in the finds (+5 tech, +2 happy)."; }},
    {label: "Leave the ground to the villages (-2 tech)", run: () => { G.tech = Math.max(0, G.tech - 2); G.food += 4; return "The mounds stay village ground, planted and grazed (-2 tech, +4 food); the past sleeps on. A fictional story, not real history."; }}
   ]},
  {id: "ppu2001", era: "modern", realms: ["Raja Ampat"], y: 2001.85, w: 3.0,
   text: K => "Papua: 2001, Act 21 of 2001, an Act of Parliament, grants the province special autonomy - a larger share of revenues from its own resources, and wider powers of self-government." + ((G.picks || {}).nya1962 === 1 ? " The call for a real say at home finds its documented answer here: not a separate state, but a wide autonomy inside the Republic." : ""),
   opts: [
    {label: "Make the autonomy real (-4 money)", gate: {gold: 4, soft: 2}, run: () => { G.gold -= 4; G.happy = Math.min(100, G.happy + 5); return "The autonomy is funded and worked (-4 money); government sits nearer to its peoples (+5 happy)."; }},
    {label: "Hold the powers at the centre (+4 money)", run: () => { G.gold += 4; G.happy = Math.max(0, G.happy - 3); return "The centre keeps the powers and the revenues close (+4 money); the promised say at home rings hollow (-3 happy). A fictional story, not real history."; }}
   ]},
  {id: "ppu2022", era: "modern", realms: ["Raja Ampat"], y: 2022.55, w: 3.0,
   text: "Papua: 2022, Acts 14, 15, 16 and 29 of 2022, Acts of Parliament, form four new provinces - Central Papua, Highland Papua, South Papua and Southwest Papua - so that government sits closer to its peoples.",
   opts: [
    {label: "Fund the new provinces (-6 money)", gate: {gold: 6, soft: 3}, run: () => { G.gold -= 6; G.happy = Math.min(100, G.happy + 4); return "Offices, staff and services are built up in the new provinces (-6 money); administration moves within reach (+4 happy)."; }},
    {label: "Keep the old map (+3 money)", run: () => { G.gold += 3; G.happy = Math.max(0, G.happy - 2); return "The realm keeps the old wide map and its lower costs (+3 money); distance keeps doing its slow work (-2 happy). A fictional story, not real history."; }}
   ]},
  {id: "raja2023", era: "modern", realms: ["Raja Ampat"], y: 2023.7, w: 3.0, text: "2023: UNESCO names Raja Ampat a Global Geopark, for its reefs and karst islands.",
   opts: [
    {label: "Protect the reefs and karst (-4 production)", gate: {prod: 4}, run: () => { G.prod -= 4; G.happy = Math.min(100, G.happy + 5); G.food += 3; return "Wardens guard the reefs and the karst (-4 production); the fish and the people thrive (+5 happy, +3 food)."; }},
    {label: "Open the islands to more visitors (-3 happy)", run: () => { G.happy = Math.max(0, G.happy - 3); G.gold += 1; return "More visitors land on the islands, and their money stays (+1 money); the quiet coves crowd (-3 happy). A fictional story, not real history."; }}
   ]},
  {id: "ku_today", era: "modern", realms: ["Kutai"], y: 2000.0, w: 3.0, text: "Today the Yupa stones, the realm's own inscriptions, stand at Muara Kaman and in the National Museum.",
   opts: [
    {label: "Fund their care (-2 production)", gate: {prod: 2}, run: () => { G.prod -= 2; G.happy = Math.min(100, G.happy + 5); G.tech = Math.min(100, G.tech + 4); return "The stones are studied and cared for (-2 production); the realm reads its oldest words (+5 happy, +4 tech)."; }},
    {label: "Sell replicas to visitors (-2 tech)", run: () => { G.tech = Math.max(0, G.tech - 2); G.gold += 1; return "Replicas of the stones sell to visitors (+1 money); less is learned from the originals (-2 tech). A fictional story, not real history."; }}
   ]},
  {id: "go_today", era: "modern", realms: ["Gowa"], y: 2000.0, w: 3.0, text: "Today the ruins of Fort Somba Opu, built by Gowa's ninth king in the 16th century, stand in Makassar.",
   opts: [
    {label: "Restore the walls (-4 production)", gate: {prod: 4}, run: () => { G.prod -= 4; G.happy = Math.min(100, G.happy + 5); G.str = Math.min(100, G.str + 3); return "The old walls rise again in the masons' hands (-4 production); the realm stands by its fort (+5 happy, +3 strength)."; }},
    {label: "Quarry the stone for new buildings (-3 happy)", run: () => { G.happy = Math.max(0, G.happy - 3); G.prod += 5; return "The fort's stone goes into new buildings (+5 production); the old walls thin (-3 happy). A fictional story, not real history."; }}
   ]},
  {id: "pa_today", era: "modern", realms: ["Pasai"], y: 2000.0, w: 3.0, text: "Today the tomb of Sultan Malikussaleh, the realm's founder, stands in Aceh Utara.",
   opts: [
    {label: "Tend the tomb (-2 production)", gate: {prod: 2}, run: () => { G.prod -= 2; G.happy = Math.min(100, G.happy + 4); G.tech = Math.min(100, G.tech + 3); return "The tomb is tended and its story taught (-2 production); the realm remembers its founder (+4 happy, +3 tech)."; }},
    {label: "Let the village keep it quietly (-2 happy)", run: () => { G.happy = Math.max(0, G.happy - 2); G.food += 3; return "The village keeps the tomb quietly, and the land around it is farmed (+3 food); the story fades (-2 happy). A fictional story, not real history."; }}
   ]},
  {id: "pj_today", era: "modern", realms: ["Pajajaran"], y: 2000.0, w: 3.0, text: "Today the Batutulis inscription of 1533 stands in Bogor, on the old Pakuan site.",
   opts: [
    {label: "Guard the stone (-2 production)", gate: {prod: 2}, run: () => { G.prod -= 2; G.happy = Math.min(100, G.happy + 4); G.tech = Math.min(100, G.tech + 4); return "The stone is guarded and read (-2 production); the realm keeps its king's words (+4 happy, +4 tech)."; }},
    {label: "Build over the old site (-3 happy)", run: () => { G.happy = Math.max(0, G.happy - 3); G.prod += 5; return "New buildings rise over the old site (+5 production); the stone's ground is lost (-3 happy). A fictional story, not real history."; }}
   ]},
  {id: "tt_today", era: "modern", realms: ["Ternate & Tidore"], y: 2000.0, w: 3.0, text: "Today the Kedaton palace museum of 1813 stands in Ternate.",
   opts: [
    {label: "Keep the palace and its regalia (-2 production)", gate: {prod: 2}, run: () => { G.prod -= 2; G.happy = Math.min(100, G.happy + 5); G.tech = Math.min(100, G.tech + 3); return "The palace and its regalia are kept in order (-2 production); the sultanate's memory stays bright (+5 happy, +3 tech)."; }},
    {label: "Open it to paying visitors (-2 happy)", run: () => { G.happy = Math.max(0, G.happy - 2); G.gold += 1; return "Paying visitors walk the palace halls (+1 money); the quiet of the regalia rooms is lost (-2 happy). A fictional story, not real history."; }}
   ]},
  {id: "conv1945", era: "war", y: 1945.62, w: 3.0, cond: () => G.alt && !G.convDone,
   text: "17 Aug 1945: in Jakarta, Sukarno proclaims Indonesia's independence, and the documented timeline calls the realm back.",
   opts: [
    {label: "Return to the documented timeline (-15 money, -15 production)", gate: {gold: 15, prod: 15, soft: 5}, run: () => { G.gold -= 15; G.prod = Math.max(0, G.prod - 15); G.drift = 40; G.alt = false; G.convDone = true; return "The realm returns to the documented timeline: -15 money, -15 production. What was written comes back into reach."; }},
    {label: "Keep the realm's own course", run: () => { G.str = Math.min(100, G.str + 4); G.happy = Math.max(0, G.happy - 2); G.convDone = true; return "The realm keeps its own course: +4 strength, -2 happy. A fictional story, not real history."; }}
   ]},
  {id: "conv2022", era: "modern", y: 2022.0, w: 3.0, cond: () => G.alt && !G.convDone,
   text: "2022: Act 3 of 2022, an Act of Parliament, provides for a new national capital, Nusantara, and the documented timeline calls the realm back.",
   opts: [
    {label: "Return to the documented timeline (-15 money, -15 production)", gate: {gold: 15, prod: 15, soft: 5}, run: () => { G.gold -= 15; G.prod = Math.max(0, G.prod - 15); G.drift = 40; G.alt = false; G.convDone = true; return "The realm returns to the documented timeline: -15 money, -15 production. What was written comes back into reach."; }},
    {label: "Keep the realm's own course", run: () => { G.str = Math.min(100, G.str + 4); G.happy = Math.max(0, G.happy - 2); G.convDone = true; return "The realm keeps its own course: +4 strength, -2 happy. A fictional story, not real history."; }}
   ]},
  {id: "jg1946", era: "war", realms: ["Medang"], y: 1946.0, w: 1.5, text: "4 Jan 1946: Jakarta is no longer safe for the Republic's leaders. The Sultan of Yogyakarta offers his city as the capital.",
   opts: [
    {label: "Move the capital to Yogyakarta (-6 money)", gate: {gold: 6, soft: 3}, run: () => { G.gold -= 6; G.happy = Math.min(100, G.happy + 6); G.prod += 4; return "The leaders arrive by special train and the Sultan's court shelters the government: -6 money, +6 happy, +4 production."; }},
    {label: "Stay in Jakarta under guard (-4 production)", gate: {prod: 4}, run: () => { G.prod -= 4; G.gold += 6; G.happy = Math.max(0, G.happy - 3); return "The government stays in Jakarta under guard: -4 production, +6 money, -3 happy."; }}
   ]},
  {id: "jg1948", era: "war", realms: ["Medang"], y: 1948.9, w: 1.0,
   text: K => (G.picks || {}).jg1946 === 1
     ? "19 Dec 1948: the Dutch launch a military offensive and take Yogyakarta the next day, while the government sits in Jakarta. The Sultan stays in the city."
     : "19 Dec 1948: the Dutch launch a military offensive and take Yogyakarta the next day. The Sultan stays in the city.",
   opts: K => (G.picks || {}).jg1946 === 1 ? [
    {label: "Send help to the Sultan (-5 money)", gate: {gold: 5, soft: 2}, run: () => { G.gold -= 5; G.happy = Math.min(100, G.happy + 4); return "Help reaches the Sultan's city from Jakarta: -5 money; the realm honours its ally (+4 happy)."; }},
    {label: "Keep the government's guard", run: () => { G.str = Math.min(100, G.str + 2); G.happy = Math.max(0, G.happy - 2); return "The guard stays with the government in Jakarta: +2 strength; the Sultan's city faces the Dutch alone (-2 happy)."; }}
   ] : [
    {label: "Hold the city's government under the Sultan (-5 happy)", run: () => { G.happy = Math.max(0, G.happy - 5); G.gold += 6; return "The court's treasury funds an emergency government under the Sultan: -5 happy, +6 money."; }},
    {label: "Leave with the army to the hills (-6 food)", gate: {food: 6}, run: () => { G.food -= 6; G.happy = Math.min(100, G.happy + 4); G.prod += 3; return "The army and the officials leave for the hills: -6 food, +4 happy, +3 production."; }}
   ]}
];
function modernCard(jt0) {
  if (G.era !== "war" && G.era !== "modern") return null;
  const K = KINGDOMS[G.k];
  const c = MODERN_CARDS.find(c => c.era === G.era && (!c.realms || c.realms.includes(K.name)) && G.t >= c.y && G.t < c.y + (c.w || 1) && G.t >= jt0 && !(G.dipDone || []).includes(c.id) && (!c.cond || c.cond()));
  if (!c) return null;
  G.dipDone = (G.dipDone || []).concat(c.id); G.lastEv = G.turn;
  const ol = typeof c.opts === "function" ? c.opts(K) : c.opts;
  return {choice: {cid: c.id, text: typeof c.text === "function" ? c.text(K) : c.text, kind: "diplomacy", hist: 0, opts: ol.map(o => [o.label, () => o.run(K), o.gate])}};
}
// Fate recovery (approved design settings, Details): 1a player-driven return, 1b Fate-driven return.
function withReturn(ch) {
  if (!ch || ch.hist !== 0) return ch;
  if (G.drift < 15 || G.drift >= 60) return ch;
  if (G.turn - (G.lastReturn === undefined ? -99 : G.lastReturn) < 5) return ch;
  ch.opts.push(["Return to the documented course (-6 money or -6 production)", () => {
    if (G.gold >= 6) G.gold -= 6; else G.prod = Math.max(0, G.prod - 6);
    G.drift = Math.max(0, G.drift - 10); G.lastReturn = G.turn;
    return "The realm turns back toward the documented course, and pays for the turn.";
  }, {any: {gold: 6, prod: 6}}, {noFate: true}]);
  return ch;
}
function fateDue() { return G.drift >= 25 && G.drift < 60 && G.turn - (G.lastFate === undefined ? -99 : G.lastFate) >= 4; }
function fateStirs(kn) {
  (G.seen = G.seen || []).push(kn[1]); G.lastFate = G.turn;
  const tx = noteVariant(kn[1]);
  return {kind: "people", hist: -1, text: tx, opts: [
    ["Let it happen", () => { G.drift = Math.max(0, G.drift - 8); return "It comes to pass as the chronicles say."; }, undefined, {noFate: true}],
    ["Resist it (+3 strength, -3 happy)", () => { G.str = Math.min(100, G.str + 3); G.happy = Math.max(0, G.happy - 3); return "The realm turns it aside and stands alone: +3 strength, -3 happy. A fictional story, not real history."; }, undefined, {noFate: true}]
  ]};
}
function rollEvent() {
  if (G.turn >= 6 && G.turn - G.lastEv >= 1) { const mc = modernCard(KINGDOMS[G.k].joinT || 1928.82); if (mc) return mc; }
  // In the struggle and modern eras the diplomatic queue is crowded (13 cards in the 1960s alone), so its cards may follow one another the next turn; every other event keeps the 3-turn gap.
  const diploEra = G.era === "war" || G.era === "modern";
  if (G.turn < 6 || G.turn - G.lastEv < (diploEra ? 1 : 3)) return null;
  const calm = G.turn - G.lastEv >= 3;
  const jt0 = KINGDOMS[G.k].joinT || 1928.82;
  const dip = (DIPLO_CARDS[G.era] || []).slice().sort((p, q) => p.y - q.y).find(d => G.t >= d.y && G.t < d.y + 6 && !(G.dipDone || []).includes(d.id) && G.t >= jt0);
  for (const d of (DIPLO_CARDS[G.era] || [])) if (G.t >= d.y && (G.t >= d.y + 6 || G.t < jt0) && !(G.dipDone || []).includes(d.id)) G.dipDone = (G.dipDone || []).concat(d.id);
  // A diplomatic card in the last year of its window is the more urgent last chance (one year left, against two for a regional card), so it goes first.
  const dipLast = dip && G.t >= dip.y + 5;
  const rgU = !dipLast && REGIONAL_CARDS.find(c => G.t >= c.y + (c.w || 8) - 2 && G.t < c.y + (c.w || 8) && !(G.dipDone || []).includes(c.id) && (!c.lateJoiners || jt0 > 1945.6));
  if (!dip || rgU) {
    const rg = rgU || REGIONAL_CARDS.find(c => G.t >= c.y && G.t < c.y + (c.w || 8) && !(G.dipDone || []).includes(c.id) && (!c.lateJoiners || jt0 > 1945.6));
    if (rg) {
      G.dipDone = (G.dipDone || []).concat(rg.id);
      const rel = rg.lateJoiners ? "own" : reachOf(rg);
      if (rel !== "skip") {
        G.lastEv = G.turn;
        const nt = typeof rg.note === "function" ? rg.note() : rg.note;
        if (nt || rel === "news") return {note: (rel === "news" ? "News arrives from afar - " : "") + (nt || (typeof rg.text === "function" ? rg.text() : rg.text))};
        return {choice: {
          cid: rg.id,
          text: typeof rg.text === "function" ? rg.text() : rg.text, kind: "diplomacy", hist: 0,
          opts: [
            [rg.yes, () => { G.happy = Math.min(100, Math.max(0, G.happy + (rg.happy || 0))); return typeof rg.result === "function" ? rg.result() : rg.result; }],
            rg.no ? [rg.no, () => { const fx = rg.noFx || {gold: 2, happy: -1}; for (const k in fx) { G[k] = Math.max(0, (k === "happy" || k === "tech" || k === "str") ? Math.min(100, (G[k] || 0) + fx[k]) : (G[k] || 0) + fx[k]); } return rg.noResult; }] :
            ["Keep the envoys' purse at home", () => { G.gold += 2; G.happy = Math.max(0, G.happy - 1); return "The envoys' purse stays in the treasury (+2 money); some feel the chance was lost (-1 happy)."; }]
          ]
        }};
      }
    }
  }
  if (dip) {
    G.dipDone = (G.dipDone || []).concat(dip.id); G.lastEv = G.turn;
    const dg = DIPLO_GATES[dip.id] || {}, sf = dg.soft, short = !!(sf && Math.round(G[sf.k] || 0) < sf.n);
    return {choice: {
      cid: dip.id,
      text: dip.text, kind: "diplomacy", hist: 0,
      opts: [
        [dip.yes + (short ? " (costs " + sf.c + " money more: " + STAT_NAME[sf.k] + " below " + statLim(sf.k, sf.n) + ")" : ""), () => { G.happy = Math.min(100, G.happy + (dip.happy || 0)); G.tech = Math.min(100, G.tech + (dip.tech || 0)); G.gold = Math.max(0, G.gold + (dip.gold || 0)); if (short) { G.gold -= sf.c; return dip.result + " The extra cost is paid (-" + sf.c + " money)."; } return dip.result; }, dg.strict],
        dip.no ? [dip.no, () => { const fx = dip.noFx || {gold: dip.noGold === undefined ? 2 : dip.noGold, happy: dip.noHappy === undefined ? -2 : dip.noHappy}; for (const k in fx) { G[k] = Math.max(0, (k === "happy" || k === "tech" || k === "str") ? Math.min(100, (G[k] || 0) + fx[k]) : (G[k] || 0) + fx[k]); } return dip.noResult; }] :
        ["Keep the envoys' purse at home", () => { G.gold += 2; G.happy = Math.max(0, G.happy - 1); return "The envoys' purse stays in the treasury (+2 money); some feel the chance was lost (-1 happy)."; }]
      ]
    }};
  }
  if (!calm) return null;
  const rc = resistCard();
  if (rc) { G.lastEv = G.turn; return rc; }
  const K = KINGDOMS[G.k];
  if (!G.alt && !G.realmEnded && K.end && G.era !== "modern" && G.t >= K.end.y) {
    G.lastEv = G.turn;
    return {choice: {
      text: K.end.text, kind: "people", hist: 1,
      opts: [
        ["Encourage the realm to hold on", () => { G.dlog.push("The realm held together past its documented end: " + K.name); return "The realm holds together past its documented time." ; }, {str: 10}],
        ["Let the realm's chapter close", () => { G.realmEnded = true; const ni = (G.succN == null ? 0 : G.succN + 1); if (K.succ && K.succ[ni]) { G.succN = ni; return K.succ[ni].text; } G.succN = -2; return "The realm's chapter closes; the people's line carries on."; }]
      ]
    }};
  }
  if (G.era === "colonial" && G.pressure >= 70 && !G.war && G.t >= 1942 && (K.joinT || 1928.82) <= 1945.6) {
    G.lastEv = G.turn;
    return {choice: {
      text: "Colonial pressure is at breaking point. Across the islands the will to resist is alive. Unify and proclaim the struggle?", hist: 0,
      opts: [
        ["Back the proclamation of the struggle", () => { G.era = "war"; G.war = {score: 0, step: 0}; G.warTurns = 0; return "The proclamation rings out. The independence struggle begins. Three struggle fronts decide it: military (the army), diplomatic (envoys and recognition) and home (food and morale)."; }],
        ["Let it wait", () => { G.pressure = Math.max(0, G.pressure - 10); G.unrest = Math.min(100, G.unrest + 8); return "The court waits. The pressure outside eases for now, but the people grow restless."; }]
      ]
    }};
  }
  if (G.era === "war" && G.war) {
    if (G.t - (G.lastEvT || 0) < (G.zoom ? 0.06 : 0.75)) return null;
    G.lastEvT = G.t; G.lastEv = G.turn;
    const steps = [
      {front: "military", text: "Campaign season: commit the army to a decisive battle?", odds: G.str,
       yes: "Back a decisive campaign", no: "Counsel patience"},
      {front: "diplomatic", text: "Envoys seek foreign recognition and supplies.", odds: G.tech + 20,
       yes: "Back the envoys", no: "Counsel self-reliance"},
      {front: "home", text: "The people strain: keep them fed and believing?", odds: G.happy,
       yes: "Encourage sharing the stockpiles", no: "Encourage keeping stocks for the army"}
    ];
    const st = steps[G.war.step % steps.length];
    const finish = () => {
      if (G.war.step < 3) return "";
      const roundWon = G.war.score >= 1;
      if (roundWon) G.war.won = (G.war.won || 0) + 1; else G.war.lost = (G.war.lost || 0) + 1;
      if (roundWon && G.war.sov) { resolveWar(true); return " The round is won: independence at last. The nation stands recognized as Indonesia, and the modern era begins. " + (G.inhNow || ""); }
      G.war.step = 0; G.war.score = 0;
      return " The round closes; the struggle goes on.";
    };
    return {choice: {
      text: "Independence struggle, " + st.front + " front: " + st.text,
      kind: st.front === "military" ? "military" : st.front === "diplomatic" ? "diplomacy" : "people", hist: 0,
      opts: [
        [st.yes, () => { const win = Math.random() * 100 < Math.min(92, 50 + st.odds * 0.4); G.war.score += win ? 1 : -1; frontMove(st.front, win ? 1 : -1); G.war.step++; return (win ? "It goes well." : "It goes badly.") + finish(); }],
        [st.no, () => { G.war.score -= 0.5; frontMove(st.front, -0.5); G.war.step++; return "The front holds back." + finish(); }]
      ]
    }};
  }
  { const rc = realmCard(K); if (rc) return rc; }
  if (K.name === "Pajajaran" && G.era === "early" && G.t >= 1485 && !(G.dipDone || []).includes("paj1485")) {
    G.dipDone = (G.dipDone || []).concat("paj1485"); G.lastEv = G.turn;
    return {choice: {
      text: "The king orders a dam and a lake dug beside Pakuan. The Batutulis stone, set up in 1533, lists them among his works.",
      kind: "economy", hist: 0,
      opts: [
        ["Dig the lake (-" + PAJ_LAKE.prod + " production)", () => { G.prod -= PAJ_LAKE.prod; G.food += PAJ_LAKE.food; G.builds.granary += PAJ_LAKE.granary; return "The dam holds and the lake fills: +" + PAJ_LAKE.food + " food now, and the stores swell for good (+" + 2 * PAJ_LAKE.granary + " food every turn)."; }, {prod: PAJ_LAKE.prod}],
        ["Raise the wall and moat first (-" + PAJ_WALL.prod + " production)", () => { G.prod = Math.max(0, G.prod - PAJ_WALL.prod); G.str = Math.min(100, G.str + PAJ_WALL.str); return "The wall and moat go up around Pakuan (+" + PAJ_WALL.str + " strength). The harvest stays as thin as before."; }]
      ]
    }};
  }
  if (G.era !== "war" && G.era !== "modern" && G.exp == null && !G.units.length) {
    const dv = (VOYAGES[K.name] || []).find(v => v.doc && !(G.docDone || []).includes(v.name));
    if (dv) {
      G.docDone = (G.docDone || []).concat(dv.name);
      const pay = voyagePay(dv);
      G.exp = {type: "trade", name: dv.name, t0: G.t, dueT: G.t + dv.days / 365.25, pay: pay, hypo: false, route: dv.routes && dv.routes[0] ? dv.routes[0].pts : null};
      G.lastEv = G.turn;
      return {note: "History records " + dv.name + ". The ship sails; expected back " + whenText(dv.days / 365.25) + ", +" + pay + " money."};
    }
  }
  if (G.era !== "war" && G.era !== "modern" && G.exp == null && !G.units.length && G.expCd === 0 && G.turn - G.lastEv >= (G.era === "early" ? 14 : 6) && Math.random() < (G.era === "early" ? 0.2 : 0.25)) {
    const settleT = nextTarget(), offT = settleT == null ? nextOffmap() : null;
    const voy = VOYAGES[K.name] || [];
    const opts = [];
    const needProd = () => {
      if (G.prod >= 12) { G.prod -= 12; return true; }
      G.expCd = 2; return false;
    };
    if (settleT) opts.push(["Encourage settlers toward " + settleT, () => {
      if (!needProd()) return "Not enough production stockpiled for the expedition (needs 12). It can wait.";
      const org = KINGDOMS[G.k].caps ? nextSeat() : G.cities[0];
      G.units.push({hex: org.hex, target: settleT});
      return "An expedition set out from " + org.name + " for " + settleT + ", a documented historical site.";
    }, {prod: 12}]);
    else if (offT) opts.push(["Encourage settlers toward " + offT + " overseas", () => {
      if (!needProd()) return "Not enough production stockpiled for the expedition (needs 12). It can wait.";
      G.cities.push({hex: null, name: offT, pop: 1});
      { const st = KINGDOMS[G.k].sites[offT], o0 = HEXES[G.cities[0].hex];
        if (Array.isArray(st) && o0) {
          const tg = ll2xy(st[0], st[1]), km = Math.hypot(tg[0] - o0[0], tg[1] - o0[1]) * 5 * 1.25, tot = km / SPEED.ship;
          ANIMS.push({pts: [[o0[0], o0[1]], tg], vehs: ["ship"], cum: [tot], total: tot});
          G.arr = {xy: tg, pts: [[o0[0], o0[1]], tg], veh: "ship", ttl: 3, until: G.t + 1.5};
        } }
      try { UI.fit(); } catch (_) {}
      if (!Array.isArray(KINGDOMS[G.k].sites[offT])) fateNudge(FATE_FX.holdingNoTie, "A holding with no documented tie: " + offT);
      return "An expedition sailed beyond the map: " + offT + " is now a holding abroad.";
    }, {prod: 12}]);
    for (const v of voy.filter(v => !v.doc)) opts.push(["Encourage " + v.name + "", () => {
      const pay = voyagePay(v);
      G.exp = {type: "trade", name: v.name, t0: G.t, dueT: G.t + v.days / 365.25, pay: pay, hypo: !!v.hypo, route: v.routes && v.routes[0] ? v.routes[0].pts : null};
      if (v.hypo) { G.drift = Math.min(100, G.drift + 60); G.dlog.push("A hypothesized voyage: " + v.name); }
      return "The expedition sails: " + v.name + ". Expected back " + whenText(v.days / 365.25) + ", +" + pay + " money.";
    }]);
    if (opts.length) {
      G.lastEv = G.turn;
      opts.push(["Put the crews to work on the harbor", () => { G.expCd = 10; G.happy = Math.min(100, G.happy + 1); return "The crews repair the harbor instead of sailing: no voyage and no trade for a while, but the town is pleased (+1 happy)."; }]);
      const hypoNote = "";
      return {choice: {
        exp: true, hist: (settleT || offT) ? 0 : voy.findIndex(v => v.doc), expLand: !!settleT, world: worldInfo(K, settleT, offT, voy),
        text: "An expedition could set out. " + (settleT || offT ? "History records a real destination to settle. " : "") + (voy.length ? "Trade and tribute voyages sail out and come back with money after some years." + hypoNote : ""),
        opts: opts
      }};
    }
  }
  if (Math.random() > (G.era === "early" ? 0.07 : 0.05)) return null;
  G.lastEv = G.turn;
  const pool = [
    () => { G.gold += 12; return "A merchant ship docks: +12 money."; },
    () => { G.food += 12; G.happy = Math.min(100, G.happy + 2); return "A kind monsoon: +12 food, and spirits lift."; },
    () => {
      if (G.str >= 15) return "Raiders probe the coast; your soldiers see them off. Nothing lost.";
      const loss = Math.min(Math.round(G.gold), 12); G.gold -= loss;
      G.happy = Math.max(0, G.happy - 4);
      return loss ? "Raiders strike: -" + loss + " money, and the people are shaken. A larger military share would keep them off." : "Raiders find the coffers empty and leave, but the people are shaken.";
    },
    () => { const loss = Math.min(G.food, 10); G.food -= loss; G.happy = Math.max(0, G.happy - 3); return loss ? "Floods spoil the harvest: -" + loss + " food." : "Floods pass; the stores were already empty."; }
  ];
  pool.push({choice: {
    text: "A spice merchant offers his cargo: 10 money for 20 food.",
    opts: [["Buy the spices (-10 money)", () => { G.gold = Math.max(0, G.gold - 10); G.food += 20; return "Bought the spices: -10 money, +20 food."; }, {gold: 10}],
           ["Turn the merchant away", () => { G.gold = Math.max(0, G.gold - 2); G.happy = Math.min(100, G.happy + 1); return "The merchant sails on to another port; his trade and its duties go with him (-2 money), and the town keeps its quiet (+1 happy)."; }]]
  }});
  if (!G.boons.includes("Terraced fields")) pool.push({choice: {
    text: "Farmers ask to terrace the high fields - work now, food forever.",
    opts: [["Back them (-8 production)", () => { G.prod = Math.max(0, G.prod - 8); G.boons.push("Terraced fields"); return "Terraced fields cut into the slopes: +2 food every turn, a lasting boon."; }, {prod: 8}],
           ["Keep the labor for the court", () => { G.happy = Math.max(0, G.happy - 1); G.prod += 4; return "The work crews stay on court projects (+4 production); the farmers grumble (-1 happy)."; }]]
  }});
  if (!G.boons.includes("Harbor dues")) pool.push({choice: {
    text: "Harbor masters propose formal dues on every cargo.",
    opts: [["Enact the dues", () => { G.boons.push("Harbor dues"); G.happy = Math.max(0, G.happy - 3); return "Harbor dues enacted: +2 money every turn; some grumble (-3 happy)."; }],
           ["Keep the harbor free", () => { G.happy = Math.min(100, G.happy + 1); G.gold = Math.max(0, G.gold - 2); return "The harbor stays free; more ships call (+1 happy) but the harbor masters take less (-2 money)."; }]]
  }});
  pool.push({choice: {
    text: "Veterans offer to train village guards.",
    opts: [["Muster them (-8 money)", () => { G.gold = Math.max(0, G.gold - 8); G.str = Math.min(100, G.str + 12); return "Village guards mustered: -8 money, +12 strength."; }, {gold: 8, soft: 3}],
           ["Send the veterans home", () => { G.str = Math.max(0, G.str - 1); G.gold += 2; return "The veterans go home and the pay stays in the treasury (+2 money); some drift to other courts (-1 strength)."; }]]
  }});
  pool.push({choice: {
    text: "A wandering scholar offers to teach at the court.",
    opts: [["Patronize (-10 money)", () => { G.gold = Math.max(0, G.gold - 10); G.tech += 10; G.happy = Math.min(100, G.happy + 2); return "The scholar stays: +10 tech, +2 happy."; }, {gold: 10}],
           ["Send the scholar on", () => { G.tech = Math.max(0, G.tech - 1); G.gold += 3; return "The scholar moves on and the fee stays in the treasury (+3 money); the court's name for learning dims (-1 tech)."; }]]
  }});
  if (G.era === "colonial") {
    pool.push({choice: {
      text: "A chartered company asks for a trading post on the coast.", hist: 0,
      opts: [["Allow it", () => { G.gold += 15; G.pressure = Math.min(100, G.pressure + 8); return "The post opens: +15 money now. The company's hold on the coast grows."; }],
             ["Refuse", () => { G.pressure = Math.min(100, G.pressure + 3); return "Refused."; }, {str: 10, soft: 1}]]
    }});
    pool.push({choice: {
      text: "A one-sided treaty is pressed on the court.", hist: 0,
      opts: [["Sign it", () => { G.gold = Math.max(0, G.gold - 10); G.pressure = Math.min(100, G.pressure + 4); return "Signed under pressure: -10 money."; }],
             ["Tear it up", () => { G.pressure = Math.min(100, G.pressure + 10); G.unrest = Math.min(100, G.unrest + 6); G.happy = Math.min(100, G.happy + 3); return "The treaty is torn up: the people cheer (+3 happy) and unrest rises (+6). The company will remember."; }, {str: 15, soft: 2}]]
    }});
  }
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return typeof pick === "function" ? {note: pick()} : pick;
}
function skipAhead() {
  G.bOpen = false;
  const grew = new Map(); let notes = []; G.shifts = [];
  let n = 0;
  while (n < 200) {
    G.exNote = "";
    const c = endTurn(); n++;
    if (G.exNote) notes.push(G.exNote);
    if (G.policyCard) { const pc = G.policyCard; G.policyCard = null; G.pending = pc; break; }
    if (G.shockCard) { const sc = G.shockCard; G.shockCard = null; G.pending = sc; break; }
    if (G.fateCard) { const fc = G.fateCard; G.fateCard = null; G.pending = fc; break; }
    if (c) for (const g2 of Array.isArray(c) ? c : [c]) grew.set(g2.name, g2.pop);
    if (G.arr && G.arr.ttl === 2) { notes.push(G.note); break; }
    const ev = rollEvent();
    if (ev) {
      if (ev.note) notes.push(ev.note);
      else G.pending = withReturn(ev.choice);
      break;
    }
    if (G.zoom) break;
  }
  const stripT = p => fmtPop(p).replace(/^~/, "");
  const lines = [];
  if (grew.size === 1) { const [nm, pp] = [...grew.entries()][0]; lines.push(nm + " grew to about " + stripT(pp) + " people."); }
  else if (grew.size > 1) {
    const ents = [...grew.entries()], names = ents.map(e => e[0]), nums = ents.map(e => +stripT(e[1]).replace(/[^0-9]/g, ""));
    const lo = Math.min(...nums).toLocaleString("en-US"), hi = Math.max(...nums).toLocaleString("en-US");
    lines.push(names.slice(0, -1).join(", ") + " and " + names[names.length - 1] + " grew to about " + (lo === hi ? lo : lo + " to " + hi) + " people.");
  }
  if (notes.length > 6) notes = notes.slice(notes.length - 6);
  for (const t of notes) lines.push(t);
  const net = {};
  for (const s of (G.shifts || [])) { net[s.up] = (net[s.up] || 0) + 10; net[s.down] = (net[s.down] || 0) - 10; }
  const nz = Object.entries(net).filter(([k, v]) => v);
  if (nz.length) lines.push("The court's needs shifted the budget over these years: net " + nz.map(([k, v]) => BUDGET_NAMES[k] + " " + (v > 0 ? "+" + v : v) + "%").join(", ") + ".");
  else if ((G.shifts || []).length) lines.push("The court's needs shifted the budget back and forth, with no net change.");
  G.note = lines.join(" ") || "Time passes quietly.";
  UI.afterSkip();
}

function noteSets() {
  const sets = [];
  for (const n of EXT_NOTES) sets.push(["ext", n[0], n[1]]);
  for (const s of SHOCKS) sets.push(["shock", s[0], s[1]]);
  for (const w of FOCUS) for (const n of w.notes) sets.push(["focus:" + w.title, n[0], n[1]]);
  for (const k of KINGDOMS) for (const n of (k.notes || [])) sets.push(["realm:" + k.name, n[0], n[1]]);
  return sets;
}
function selfTest() {
  const out = {version: UI.version, generatedAt: new Date().toISOString(), static: [], dynamic: [], ok: true};
  const sets = noteSets();
  const re = /^~?(?:(\d{1,2}) ([A-Z][a-z]{2,8}) |[A-Z][a-z]+ )?(\d{3,4})\b/;
  for (const st of sets) {
    const mm = st[2].match(re);
    if (!mm) {
      const dec = st[2].match(/(?<!\d)(\d{4})s\b/);
      if (dec && Math.abs(+dec[1] + 5 - st[1]) <= 6) continue;
      out.static.push({src: st[0], issue: "no leading year", text: st[2].slice(0, 80)});
      continue;
    }
    const yr = +mm[3];
    if (Math.abs(yr - st[1]) > 1) { out.static.push({src: st[0], issue: "year mismatch", stated: yr, dateT: +st[1].toFixed(2), text: st[2].slice(0, 80)}); continue; }
    if (mm[1]) {
      const mi = MON.indexOf(mm[2]);
      if (mi >= 0) {
        const tt = dateT(yr, mi + 1, +mm[1]);
        if (Math.abs(tt - st[1]) > 0.01) out.static.push({src: st[0], issue: "date mismatch", stated: mm[1] + " " + mm[2] + " " + yr, dateT: +st[1].toFixed(3), text: st[2].slice(0, 80)});
      }
    }
  }
  for (const mk of MARKS) {
    const my = mk[0].match(/(\d{3,4})$/);
    if (my && Math.abs(+my[1] - mk[2]) > 1) out.static.push({src: "mark:" + mk[0], issue: "year mismatch", stated: +my[1], dateT: +mk[2].toFixed(2), text: mk[0]});
  }
  for (let i = 0; i < KINGDOMS.length; i++) {
    const k = KINGDOMS[i];
    if (k.nostart) continue;
    const rec = {realm: k.name, start: k.year, ok: true, issues: []};
    try {
      startGame(i);
      const seenBefore = {};
      let n = 0, guard = 0;
      while (G.on && !G.realmEnded && G.t < 2027 && n < 3000) {
        const t0 = G.t;
        endTurn();
        n++;
        if (G.t < t0) { rec.ok = false; rec.issues.push("clock moved backward: " + t0.toFixed(4) + " -> " + G.t.toFixed(4)); break; }
        if (G.t === t0) { guard++; if (guard > 5) { rec.ok = false; rec.issues.push("clock stalled at " + G.t.toFixed(4)); break; } } else guard = 0;
        for (const s of (G.seen || [])) {
          if (seenBefore[s]) continue;
          seenBefore[s] = 1;
          for (const st of sets) {
            if (st[2] === s && G.t < st[1] - 0.001) { rec.ok = false; rec.issues.push("note fired early at " + G.t.toFixed(3) + " < " + st[1].toFixed(3) + ": " + s.slice(0, 60)); }
          }
        }
        if (G.policyCard) { G.policyCard = null; G.pending = null; }
      }
      rec.turns = n; rec.endT = +G.t.toFixed(2);
      if (G.on && !G.realmEnded && !(G.t >= 2026)) { rec.ok = false; rec.issues.push("stopped at " + G.t.toFixed(2) + " after " + n + " turns"); }
    } catch (e) {
      rec.ok = false; rec.issues.push("exception: " + (e && e.message));
    }
    out.dynamic.push(rec);
  }
  try { endGame(); } catch (_) {}
  out.ok = out.static.length === 0 && out.dynamic.every(r => r.ok);
  return out;
}
function subjectOf(pend) {
  if (pend.subject) return pend.subject;
  const t = pend.text || "";
  const T = [[/spice merchant/i, "The spice merchant"], [/Farmers/, "The farmers"], [/Harbor masters/, "The harbor masters"], [/Veterans/, "The veterans"], [/scholar/i, "The scholar"], [/chartered company/i, "The company"], [/treaty/i, "The court's people"], [/proclaim the struggle/i, "The islands"], [/front/i, "The people at the front"], [/expedition/i, "The sailors and settlers"]];
  for (const [re, name] of T) if (re.test(t)) return name;
  return "The people";
}
function memoryCue(pend) {
  let S = subjectOf(pend); S = S.charAt(0).toUpperCase() + S.slice(1);
  const lower = S.charAt(0).toLowerCase() + S.slice(1);
  const forms = [S + " will remember this.", "This will not be forgotten by " + lower + ".", S + " took note.", S + " will carry this memory."];
  G.cueN = (G.cueN || 0) + 1;
  return forms[G.cueN % forms.length];
}
// Options whose money size is an estimate, not a documented figure (Irvan's picks on the Kaji estimates review, 3 Dec 2026). Their outcome line ends with "(estimate)".
const ESTIMATE_OPTS = {"bal2012": [1], "hel2005": [0, 1], "cap2022": [1], "un1950": [1], "bandung1955": [1], "nam1961": [1], "asean1967": [0, 1], "cn235_1983": [1], "fil1967": [0, 1], "palapa1976": [1], "un1965": [0], "ppu2001": [0, 1], "ppu2022": [0, 1], "raja2023": [1], "ku_today": [1], "tt_today": [1], "konfrontasi": [1], "nya1962": [1], "afc1969": [1], "linggadjati": [1], "jg1946": [0, 1], "jg1948": [0]};
function estMark(s) { const k = " A fictional story, not real history.", j = s.indexOf(k); return j >= 0 ? s.slice(0, j) + " (estimate)" + s.slice(j) : s + " (estimate)"; }
function choose(i) {
  const pend = G.pending, o = pend && pend.opts[i];
  if (!o || gateReason(o)) return false;
  const sf = softShort(o);
  if (pend && pend.cid) (G.picks = G.picks || {})[pend.cid] = i;
  if (pend && !pend.exp && pend.hist != null && pend.hist >= 0 && !(o[3] && o[3].noFate)) fateNudge(pend.hist === i ? FATE_FX.follow : FATE_FX.deviate, "A decision off the documented course");
  G.note = o[1](); if (sf) { G.gold -= sf.c; const x = " The extra cost is paid (-" + sf.c + " money).", fk = " A fictional story, not real history.", j = G.note.indexOf(fk); G.note = j >= 0 ? G.note.slice(0, j) + x + G.note.slice(j) : G.note + x; } if (pend.cid && (ESTIMATE_OPTS[pend.cid] || []).includes(i)) G.note = estMark(G.note); G.note += " " + memoryCue(pend); G.pending = null;
  // A dated modern-era card whose documented year has already come arrives right after the one just answered, without the clock advancing, so clustered years (2022-2023) are not pushed one year per card past their documented time (Irvan, 3 Dec 2026).
  if (pend.cid && (G.era === "modern" || G.era === "war") && MODERN_CARDS.some(c => c.id === pend.cid)) {
    const mc = modernCard(KINGDOMS[G.k].joinT || 1928.82);
    if (mc) G.pending = withReturn(mc.choice);
  }
  return true;
}
