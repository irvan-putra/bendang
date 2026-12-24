// bendang rules core: documented rivals (backlog item 10, Irvan's picks 4 Dec 2026: scope C,
// documented now and simulated considered after the full game layer; all three interactions;
// hollow rings; conflict cards fire on the date alone, a surprise from the fog is fine).
// Rivals live on the record: no free will, no dice, no random timers. All numbers are design
// settings, labeled on the Details page.
// A rival is another realm alive at the game's year: founded at its documented year, gone at its
// documented end. Each rival shows one town, its capital (the game has no per-town founding
// years for other realms, so none are invented).
// Height windows from documented attacks (Irvan, 4 Dec 12:33: "we can estimate the height by
// documented attacks"): first to last documented attack by the realm; a realm with one documented
// attack gets RIVAL_POINT_YEARS from it; realms with none stay at x1.0 (design settings).
// Sources: the game's own realm notes, plus Siege of Batavia 1628-1629 and Battle of the Duyon
// River 1629 (see Details).
const RIVAL_POINT_YEARS = 10;
const RIVAL_HEIGHT = {
  majapahit: [1343, 1377],
  gowa: [1541, 1669],
  "ternate-tidore": [1575, 1606],
  aceh: [1524, 1629],
  singhasari: [1275, 1292],
  bali: [1645, 1645 + RIVAL_POINT_YEARS],
  demak: [1521, 1521 + RIVAL_POINT_YEARS],
  "mataram-sultanate": [1628, 1628 + RIVAL_POINT_YEARS],
};
const RIVAL_HEIGHT_X = 1.25; // trading-call pay at a rival's documented height
const RIVAL_FADE_YEARS = 50; // pay falls over this many years before the documented end
const RIVAL_FADE_MIN = 0.6; // ... down to this factor at the end
function rivalAlive(K2, t) {
  return K2.year <= t && !(K2.end && K2.end.y <= t);
}
// A town shows from its first written mention (SITE_DOC, one source each, "~" years are
// tradition-based) once its realm is alive; the capital shows from the realm's own year.
function rivalTownYear(K2, nm) {
  if (nm === K2.cap) return K2.year;
  const d = SITE_DOC[nm];
  return d == null ? K2.year : Math.max(K2.year, d);
}
function rivalList() {
  if (G.fic || G.era === "modern" || !G.on) return [];
  const out = [],
    seen = new Set();
  for (let i = 0; i < KINGDOMS.length; i++) {
    if (i === G.k) continue;
    const K2 = KINGDOMS[i];
    if (!rivalAlive(K2, G.t)) continue;
    for (const nm of [K2.cap].concat(
      (K2.cities || []).filter((n) => n !== K2.cap),
    )) {
      const hx = nm === K2.cap ? K2.hex : (K2.sites || {})[nm];
      if (typeof hx !== "number" || !HEXES[hx] || seen.has(hx)) continue;
      if (G.t < rivalTownYear(K2, nm)) continue;
      if (G.cities.some((c) => c.hex === hx)) continue;
      seen.add(hx);
      out.push({ realmId: K2.id, name: nm, hex: hx, color: K2.color });
    }
  }
  return out;
}
// Pay factor for a trading call on a town of this realm.
function rivalFactor(K2) {
  if (!K2) return 1;
  const h = RIVAL_HEIGHT[K2.id];
  if (h && G.t >= h[0] && G.t < h[1]) return RIVAL_HEIGHT_X;
  if (K2.end && K2.end.y - G.t < RIVAL_FADE_YEARS && K2.end.y > G.t)
    return (
      RIVAL_FADE_MIN +
      ((1 - RIVAL_FADE_MIN) * (K2.end.y - G.t)) / RIVAL_FADE_YEARS
    );
  return 1;
}
// Documented conflict cards (playable realms only): Majapahit takes Bali in 1343, and the
// attacks found in the realm notes or checked against the sources listed on Details. Realm-ending
// clashes (Majapahit and Palembang 1377, Aceh and Pasai 1524) already play as end events. Costs
// and gains are design settings; the first option is the documented course.
REALM_CARDS.push(
  {
    id: "ba1343",
    realmId: "bali",
    // The first option is the documented course, and Bali's 1383 handover declares its
    // dependency on it, so the card carries the documented index.
    hist: 0,
    y: 1343,
    w: 20,
    kind: "diplomacy",
    text:
      "1343: Majapahit's ships and armies come for Bali. The court at Bedulu must answer " +
      "before they land.",
    opts: [
      {
        label:
          "Receive Majapahit's envoys and take its terms (+5 money, -2 happy)",
        run: () => {
          G.gold += 5;
          G.happy = Math.max(0, G.happy - 2);
          return "The court takes Majapahit's terms (+5 money, -2 happy).";
        },
      },
      {
        label: "Hold the passes (-3 money, -2 strength)",
        gate: { gold: 3 },
        run: () => {
          G.gold = Math.max(0, G.gold - 3);
          G.str = Math.max(0, G.str - 2);
          return "The court holds the passes (-3 money, -2 strength).";
        },
      },
    ],
  },
  {
    id: "go1541",
    realmId: "gowa",
    y: 1541,
    w: 15,
    kind: "diplomacy",
    text:
      "1541: Gowa's ships reach Larantuka on eastern Flores, where the sandalwood is traded. " +
      "The court must decide how to hold the town.",
    opts: [
      {
        label: "Take the town and its sandalwood trade (+6 money, -2 happy)",
        run: () => {
          G.gold += 6;
          G.happy = Math.max(0, G.happy - 2);
          return "Gowa takes Larantuka (+6 money, -2 happy).";
        },
      },
      {
        label:
          "Trade there on agreed terms, without a garrison (+3 money, +1 happy)",
        run: () => {
          G.gold += 3;
          G.happy = Math.min(100, G.happy + 1);
          return "The sandalwood trade runs on agreed terms (+3 money, +1 happy).";
        },
      },
    ],
  },
  {
    id: "go1621",
    realmId: "gowa",
    y: 1616,
    w: 10,
    kind: "diplomacy",
    text:
      "~1620: Gowa's diary records the conquest of Sumbawa, between 1616 and 1626, and not " +
      "without resistance from the sultanate. The court must decide how far to press it.",
    opts: [
      {
        label: "Press the conquest of Sumbawa (+5 money, -2 happy)",
        run: () => {
          G.gold += 5;
          G.happy = Math.max(0, G.happy - 2);
          return "Gowa presses on and holds Sumbawa (+5 money, -2 happy).";
        },
      },
      {
        label:
          "Take Sumbawa's submission and let it keep its court (+2 money, +1 strength)",
        run: () => {
          G.gold += 2;
          G.str = Math.min(100, G.str + 1);
          return "Sumbawa submits and keeps its court (+2 money, +1 strength).";
        },
      },
    ],
  },
  {
    id: "go1641",
    realmId: "gowa",
    y: 1641,
    w: 10,
    kind: "diplomacy",
    text:
      "1641: Gowa's fleet burns Larantuka over the sandalwood trade, the same year Malacca " +
      "falls to the Dutch. The court must decide what the fleet does next.",
    opts: [
      {
        label:
          "Burn the harbor and sail home with its stores (+5 money, -2 happy)",
        run: () => {
          G.gold += 5;
          G.happy = Math.max(0, G.happy - 2);
          return "The fleet burns the harbor and returns (+5 money, -2 happy).";
        },
      },
      {
        label:
          "Call the fleet back to guard the sea lanes (-2 money, +1 strength)",
        gate: { gold: 2 },
        run: () => {
          G.gold = Math.max(0, G.gold - 2);
          G.str = Math.min(100, G.str + 1);
          return "The fleet guards the sea lanes (-2 money, +1 strength).";
        },
      },
    ],
  },
  {
    id: "te1575",
    realmId: "ternate-tidore",
    y: 1575,
    w: 10,
    kind: "diplomacy",
    text:
      "1575: Sultan Babullah's men take the Portuguese fortress on Ternate. The court must " +
      "decide the terms for the Portuguese who remain.",
    opts: [
      {
        label: "Let them withdraw to Tidore and Ambon (-2 money, +2 happy)",
        gate: { gold: 2 },
        run: () => {
          G.gold = Math.max(0, G.gold - 2);
          G.happy = Math.min(100, G.happy + 2);
          return "The Portuguese withdraw (-2 money, +2 happy).";
        },
      },
      {
        label: "Hold the fortress and its stores (+4 money, -2 strength)",
        run: () => {
          G.gold += 4;
          G.str = Math.max(0, G.str - 2);
          return "The fortress and its stores stay with Ternate (+4 money, -2 strength).";
        },
      },
    ],
  },
  {
    id: "te1606",
    realmId: "ternate-tidore",
    y: 1606,
    w: 10,
    kind: "diplomacy",
    text:
      "1606: a Spanish fleet from Manila takes Ternate's fortress and carries Sultan Said " +
      "Berkat into exile. The court must decide whom to turn to.",
    opts: [
      {
        label:
          "Send to the Dutch for help against the fleet (-3 money, +2 strength)",
        gate: { gold: 3 },
        run: () => {
          G.gold = Math.max(0, G.gold - 3);
          G.str = Math.min(100, G.str + 2);
          return "Envoys go to the Dutch (-3 money, +2 strength).";
        },
      },
      {
        label: "Hold the hills and wait (-2 strength, +1 happy)",
        run: () => {
          G.str = Math.max(0, G.str - 2);
          G.happy = Math.min(100, G.happy + 1);
          return "The court holds the hills and waits (-2 strength, +1 happy).";
        },
      },
    ],
  },
  {
    id: "ba1645",
    realmId: "bali",
    y: 1645,
    w: 10,
    kind: "diplomacy",
    text:
      "22 May 1645: Gelgel retakes Selaparang and Langko on Lombok after their rebellion. The " +
      "court must decide how to settle the island.",
    opts: [
      {
        label: "Take both towns back under Bali's rule (+4 money, -2 happy)",
        run: () => {
          G.gold += 4;
          G.happy = Math.max(0, G.happy - 2);
          return "Selaparang and Langko return to Bali's rule (+4 money, -2 happy).";
        },
      },
      {
        label:
          "Leave the towns to their own lords for tribute (+2 money, +1 happy)",
        run: () => {
          G.gold += 2;
          G.happy = Math.min(100, G.happy + 1);
          return "The towns keep their lords and pay tribute (+2 money, +1 happy).";
        },
      },
    ],
  },
  {
    id: "sr1025",
    realmId: "srivijaya",
    y: 1025,
    w: 20,
    kind: "diplomacy",
    text:
      "1025: the Chola king Rajendra I's fleet raids the ports from Palembang to Kedah and " +
      "carries off King Sangrama Vijayatunggavarman. The court must decide what comes first.",
    opts: [
      {
        label: "Rebuild the ports at once (-4 money, +1 strength)",
        gate: { gold: 4 },
        run: () => {
          G.gold = Math.max(0, G.gold - 4);
          G.str = Math.min(100, G.str + 1);
          return "The ports are rebuilt (-4 money, +1 strength).";
        },
      },
      {
        label:
          "Send gifts to the Chola court to ease the strait trade (+1 happy)",
        run: () => {
          G.happy = Math.min(100, G.happy + 1);
          return "Gifts go to the Chola court (+1 happy).";
        },
      },
    ],
  },
  {
    id: "pa1527",
    realmId: "pajajaran",
    y: 1527,
    w: 15,
    kind: "diplomacy",
    text:
      "1527: the campaigns from Banten begin that will run until 1579 against the Sunda " +
      "kingdom. The court at Pakuan must decide how to meet them.",
    opts: [
      {
        label: "Fortify the passes toward Pakuan (-3 money, +2 strength)",
        gate: { gold: 3 },
        run: () => {
          G.gold = Math.max(0, G.gold - 3);
          G.str = Math.min(100, G.str + 2);
          return "The passes are fortified (-3 money, +2 strength).";
        },
      },
      {
        label:
          "Send envoys to the Portuguese at Sunda Kelapa for a treaty (+1 happy)",
        run: () => {
          G.happy = Math.min(100, G.happy + 1);
          return "Envoys go to Sunda Kelapa (+1 happy).";
        },
      },
    ],
  },
);
// News of a documented clash between realms the player does not play (Irvan, 4 Dec 12:51:
// "let's make the cards"): the clash itself runs on the record; the player's court answers it.
// Cards for the playable realms alive in the window; costs and gains are design settings.
function newsCard(id, y, w, text, a, b) {
  for (const K2 of KINGDOMS) {
    if (K2.nostart || K2.year > y || (K2.end && K2.end.y <= y)) continue;
    REALM_CARDS.push({
      id: id + "-" + K2.id.split("-")[0],
      realmId: K2.id,
      y: y,
      w: w,
      kind: "diplomacy",
      text: text,
      opts: [a, b],
    });
  }
}
newsCard(
  "nw1628",
  1628,
  10,
  "1628: word reaches the court that the Mataram Sultanate's army " +
    "has besieged the Company's town of Batavia; the siege lasts " +
    "into 1629. The court must decide " +
    "what it means for the ships.",
  {
    // The envoy is the documented act, so nothing may block it: the row carries no cost and no
    // gate. It sails on the realm's account, which is why the record's envoy costs nothing here
    // (Irvan, 24 December 2026: a documented row has to be takeable on its own card).
    label: "Send an envoy to Batavia to learn the terms of trade (+1 tech)",
    run: () => {
      G.tech += 1;
      return "An envoy goes to Batavia on the realm's account (+1 tech).";
    },
  },
  {
    label: "Keep the ships out of the Java Sea this season (+1 happy)",
    run: () => {
      G.happy = Math.min(100, G.happy + 1);
      return "The ships stay out of the Java Sea (+1 happy).";
    },
  },
);
newsCard(
  "nw1629",
  1629,
  10,
  "1629: word reaches the court that Aceh's great fleet has laid " +
    "siege to Portuguese Malacca from June to December and been turned back. The court must " +
    "decide how to read the straits.",
  {
    // The same treatment as the Batavia envoy, because it is the same card shape: the documented
    // row carries no cost and no gate, and the envoy sails on the realm's account (Irvan,
    // 24 December 2026: a documented row has to be takeable on its own card).
    label: "Send an envoy to Aceh's court to hear its plans (+1 tech)",
    run: () => {
      G.tech += 1;
      return "An envoy goes to Aceh's court on the realm's account (+1 tech).";
    },
  },
  {
    label:
      "Trade quietly with both sides of the straits (+2 money, -1 strength)",
    run: () => {
      G.gold += 2;
      G.str = Math.max(0, G.str - 1);
      return "The court trades quietly with both sides (+2 money, -1 strength).";
    },
  },
);
REALM_CARDS.push({
  id: "sr1275",
  realmId: "srivijaya",
  y: 1275,
  w: 15,
  kind: "diplomacy",
  text:
    "1275: Kertanegara of Singhasari sends the Pamalayu expedition across the strait " +
    "toward Melayu. The court must decide how to receive it.",
  opts: [
    {
      label:
        "Send gifts and envoys to meet the expedition (-3 money, +2 happy)",
      gate: { gold: 3 },
      run: () => {
        G.gold = Math.max(0, G.gold - 3);
        G.happy = Math.min(100, G.happy + 2);
        return "Gifts and envoys go to meet it (-3 money, +2 happy).";
      },
    },
    {
      label: "Strengthen the harbor at Melayu (+1 strength)",
      run: () => {
        G.str = Math.min(100, G.str + 1);
        return "The harbor at Melayu is strengthened (+1 strength).";
      },
    },
  ],
});
// Successors' own cards, reached through the merge handover (cardRealms): Pasai's line becomes
// Aceh in 1524; Srivijaya's becomes Majapahit in 1377 and passes Demak, Pajang and the
// Mataram Sultanate. Singhasari has no line that merges into it, so it has none.
REALM_CARDS.push(
  {
    id: "ac1629",
    realmId: "aceh",
    y: 1629,
    w: 10,
    kind: "diplomacy",
    text:
      "1629: Aceh's great fleet is ready to lay siege to Portuguese Malacca, from June to " +
      "December. The court must decide how hard to press it.",
    opts: [
      {
        label: "Press the siege through the monsoon (-3 money, +2 strength)",
        gate: { gold: 3 },
        run: () => {
          G.gold = Math.max(0, G.gold - 3);
          G.str = Math.min(100, G.str + 2);
          return "The siege is pressed through the monsoon (-3 money, +2 strength).";
        },
      },
      {
        label: "Break off and keep the fleet in the roads (+1 happy)",
        run: () => {
          G.happy = Math.min(100, G.happy + 1);
          return "The fleet stays in the roads (+1 happy).";
        },
      },
    ],
  },
  {
    id: "ms1628",
    realmId: "mataram-sultanate",
    y: 1628,
    w: 10,
    kind: "diplomacy",
    text:
      "1628: Sultan Agung sends the army against Batavia, the Company's town; the campaign " +
      "runs into 1629. The court must decide how to send it.",
    opts: [
      {
        label: "Send the army by land and sea (-3 money, +2 strength)",
        gate: { gold: 3 },
        run: () => {
          G.gold = Math.max(0, G.gold - 3);
          G.str = Math.min(100, G.str + 2);
          return "The army goes by land and sea (-3 money, +2 strength).";
        },
      },
      {
        label: "Keep the army home and send envoys (+1 happy)",
        run: () => {
          G.happy = Math.min(100, G.happy + 1);
          return "Envoys go to Batavia instead (+1 happy).";
        },
      },
    ],
  },
  {
    id: "de1521",
    realmId: "demak",
    y: 1521,
    w: 12,
    kind: "diplomacy",
    text:
      "In 1521 Demak's fleet under Pati Unus sailed against the Portuguese at Malacca. The " +
      "court must decide how to follow it.",
    opts: [
      {
        label: "Fit out a second fleet for the strait (-3 money, +2 strength)",
        gate: { gold: 3 },
        run: () => {
          G.gold = Math.max(0, G.gold - 3);
          G.str = Math.min(100, G.str + 2);
          return "A second fleet is fitted out (-3 money, +2 strength).";
        },
      },
      {
        label: "Turn to the Java ports and their trade (+2 money, -1 strength)",
        run: () => {
          G.gold += 2;
          G.str = Math.max(0, G.str - 1);
          return "The court turns to the Java ports (+2 money, -1 strength).";
        },
      },
    ],
  },
);
