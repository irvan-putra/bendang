// bendang rules core: events, modern deck: modern-era cards and their serving. Pure move, no
// behavior change.
// After a documented merge the player's line carries on under the successor's name (Irvan,
// 4 Dec 12:52: the merge hands over the successor's card pool from the merge year), and on
// down the successor chain as its own documented merges pass (Majapahit, Demak, Pajang,
// Mataram Sultanate).
function cardRealms(K) {
  const out = [K.id];
  if (G.succN != null && G.succN >= 0) {
    let s = (K.succ || [])[G.succN];
    // A successor that is not one of the realms has no id and no cards of its own: the chain
    // stops there.
    while (s && s.id && !out.includes(s.id)) {
      out.push(s.id);
      const K2 = KINGDOMS.find((k) => k.id === s.id),
        nx = K2 && K2.succ && K2.succ[0];
      s = nx && nx.y <= G.t ? nx : null;
    }
  }
  return out;
}
// Direction D (cards audit, Irvan's pick of 4 Dec 2026): a non-documented option that gave a
// gain for nothing now has a named cost, about half the gain, in a paired system (design
// settings, estimates, labeled on Details). The seven "Let the telling spread" documented
// options (+5 support) also cost 2 money (Irvan, 4 Dec: "yes let's break the rules").
// Key: card id | option number. Value: [meter, cost].
const EXTRA_COST = {
  "just0|0": ["gold", 2],
  "just1|0": ["gold", 2],
  "just2|0": ["gold", 2],
  "just3|0": ["gold", 2],
  "justf0|0": ["gold", 2],
  "justf1|0": ["gold", 2],
  "justf2|0": ["gold", 2],
  "ku550|1": ["prod", 2],
  "ra1600|1": ["gold", 2],
  "ra1500|1": ["gold", 2],
  "ba1072|1": ["happy", 2],
  "ga1593|1": ["prod", 3],
  "ga1613|1": ["gold", 2],
  "pa1297|1": ["happy", 2],
  "ku_trib|1": ["prod", 4],
  "ba955|1": ["gold", 2],
  "ra1705|1": ["prod", 4],
  "ra1515|1": ["gold", 2],
  "go1541|1": ["prod", 2],
  "go1621|1": ["happy", 2],
  "ba1645|1": ["prod", 2],
  "sr1025|1": ["gold", 1],
  "pa1527|1": ["gold", 1],
  "nw1628-kutai|1": ["gold", 1],
  "nw1628-bali|1": ["gold", 1],
  "nw1628-gowa|1": ["gold", 1],
  "nw1628-ternate|1": ["gold", 1],
  "nw1628-raja|1": ["gold", 1],
  "sr1275|1": ["gold", 1],
  "ac1629|1": ["gold", 1],
  "ms1628|1": ["gold", 1],
  "intro1950|3": ["prod", 2],
  "term2029|3": ["prod", 2],
  "term2034|3": ["prod", 2],
  "term2039|3": ["prod", 2],
  "term2044|3": ["prod", 2],
  "term2049|3": ["prod", 2],
  "term2054|3": ["prod", 2],
  "term2059|3": ["prod", 2],
  "term2064|3": ["prod", 2],
  "term2069|3": ["prod", 2],
  "term2074|3": ["prod", 2],
  "term2079|3": ["prod", 2],
  "term2084|3": ["prod", 2],
  "term2089|3": ["prod", 2],
  "term2094|3": ["prod", 2],
  "just0|1": ["gold", 1],
  "just1|1": ["gold", 1],
  "just2|1": ["gold", 1],
  "just3|1": ["gold", 1],
  "justf0|1": ["gold", 1],
  "justf1|1": ["gold", 1],
  "justf2|1": ["gold", 1],
};
// Inline cards (Irvan, 4 Dec): -1 money on the plain gains. Design setting.
const INLINE_COST = { nya1962: ["gold", 1], afc1969: ["gold", 1] };
const COST_NAME = {
  happy: "happy",
  food: "food",
  prod: "production",
  gold: "money",
  str: "strength",
  tech: "tech",
};
function extraCost(cid, i, label, fn) {
  const x = EXTRA_COST[cid + "|" + i];
  return x ? costOpt(label, fn, x) : [label, fn];
}
// The diplomacy "yes" options (Irvan, 4 Dec): a plain gain now costs about half of it, in money
// (or in production when the gain is money). Design settings.
function diploCost(dip, ch) {
  const f = Object.assign({}, dip.yesFx || {});
  ["happy", "tech", "gold"].forEach((k) => {
    if (dip[k] !== undefined) f[k] = dip[k];
  });
  const v = Object.keys(f).filter((k) => COST_NAME[k]);
  if (!v.length || v.some((k) => f[k] < 0)) return ch;
  const tot = v.reduce((a, k) => a + f[k], 0),
    m = f.gold ? "prod" : "gold",
    o = ch.choice.opts[0],
    c = costOpt(o[0], o[1], [m, Math.max(1, Math.round(tot / 2))]);
  o[0] = c[0];
  o[1] = c[1];
  return ch;
}
function costOpt(label, fn, x) {
  const t = "-" + x[1] + " " + COST_NAME[x[0]];
  return [
    /\)$/.test(label)
      ? label.slice(0, -1) + ", " + t + ")"
      : label + " (" + t + ")",
    () => {
      const m = G[x[0]];
      G[x[0]] = Math.max(0, m - x[1]);
      return fn() + " The price: " + t + ".";
    },
  ];
}
function realmCard(K) {
  if (G.era === "war" || G.era === "modern") return null;
  const pool = cardRealms(K);
  const c = REALM_CARDS.find(
    (c) =>
      pool.includes(c.realmId) &&
      G.t + 1e-9 >= c.y &&
      G.t < c.y + (c.w || 40) &&
      !(c.boon && G.boons.includes(c.boon)) &&
      !(G.dipDone || []).includes(c.id),
  );
  if (!c) return null;
  G.dipDone = (G.dipDone || []).concat(c.id);
  G.lastEv = G.turn;
  return realmChoiceFrom(c);
}
/**
 * The card a dated realm row builds, from the row alone. Pure on purpose: the rebuild a save
 * needs calls it again with the row its id names, so the part that decides the card is due (the
 * era, the window, the done list) stays in realmCard and nothing here touches the game state.
 * It takes one row of REALM_CARDS, the row whose id the card carries; the row is left untyped
 * here because the type check reads an annotated object as having no fields, which is not what a
 * row of the table is.
 * @returns {{choice: object}} the card, in the shape every served card has
 */
function realmChoiceFrom(c) {
  return {
    choice: {
      cid: c.id,
      text: c.text,
      kind: c.kind || "economy",
      hist: 0,
      opts: c.opts.map((o, i) =>
        extraCost(c.id, i, o.label, () => o.run()).concat([o.gate]),
      ),
    },
  };
}
// Dated cards for the war and modern eras with real options (design-setting sizes, labeled on
// Details). The first option is the documented course.
// Each fires once, in its window, on its realms (or on all when realms is left out).
const CAP_LINE = {
  srivijaya:
    "Srivijaya's heartland lay on the Musi river in South " +
    "Sumatra, far from the new capital.",
  medang:
    "Medang lay in central Java, on the island the move is meant to relieve.",
  pajajaran:
    "Pajajaran lay in West Java, close to Jakarta, the city the capital leaves.",
  bali: "Bali lay east of Java.",
  gowa:
    "Gowa lay in South Sulawesi, across the Makassar Strait, " +
    "which borders the capital zone to the east.",
  "ternate-tidore":
    "Ternate and Tidore lay in northern Maluku, in the eastern " +
    "region the government says the move is meant to develop.",
  perlak: "Perlak lay on the north coast of Sumatra, in today's Aceh.",
  "raja-ampat":
    "The Raja Ampat islands lie off Papua's west tip, in the " +
    "same eastern region the government says the move is meant " +
    "to develop.",
  kutai:
    "The old realm of Kutai lay in the same province, and partly " +
    "in the same regency: the capital zone lies in Kutai " +
    "Kartanegara and North Penajam Paser, while the Yupa stones " +
    "stand further up the Mahakam at Muara Kaman, outside it.",
};
// Applies one intro or term pick: meters, Treasury, tech, happy, food. Fictional era text.
function introPick(m, gold, tech, happy, food, lead) {
  G.mon = true;
  seedApply(m);
  G.gold = Math.max(0, G.gold + gold);
  G.tech = Math.max(0, Math.min(techCeil(), G.tech + tech));
  G.happy = Math.max(0, Math.min(100, G.happy + happy));
  G.food = Math.max(0, G.food + food);
  const parts = [];
  for (const [k, n] of METERS)
    if (m[k]) parts.push((m[k] > 0 ? "+" : "") + m[k] + " " + n);
  if (gold) parts.push((gold > 0 ? "+" : "") + gold + " money");
  if (tech) parts.push((tech > 0 ? "+" : "") + tech + " tech");
  if (happy) parts.push((happy > 0 ? "+" : "") + happy + " happy");
  if (food) parts.push((food > 0 ? "+" : "") + food + " food");
  return (
    lead + " (" + parts.join(", ") + "). A fictional story, not real history."
  );
}
/** @type {any[]} */
const MODERN_CARDS = [
  {
    id: "tsu2004",
    era: "modern",
    realms: ["Perlak"],
    y: 2004.98,
    w: 3.0,
    text:
      "26 Dec 2004: a magnitude 9.1 earthquake off the coast of " +
      "northern Sumatra sends a tsunami across the Indian Ocean, " +
      "reaching Aceh's coast.",
    opts: [
      {
        label: "Open the coast to foreign relief (-3 money)",
        gate: { gold: 3, soft: 2 },
        run: () => {
          G.food = Math.floor(G.food * 0.8);
          G.happy = Math.max(0, G.happy - 6);
          G.gold -= 3;
          G.food += 10;
          G.happy = Math.min(100, G.happy + 3);
          return (
            "The coast takes the blow (food x0.8, -6 happy), and the " +
            "President opens Aceh to international relief: -3 money, +10 " +
            "food, +3 happy."
          );
        },
      },
      {
        label: "Rebuild with the realm's own means (-8 production)",
        gate: { prod: 8 },
        run: () => {
          G.food = Math.floor(G.food * 0.8);
          G.happy = Math.max(0, G.happy - 6);
          G.prod -= 8;
          G.happy = Math.min(100, G.happy + 4);
          G.food += 4;
          return (
            "The coast takes the blow (food x0.8, -6 happy), and the " +
            "realm rebuilds alone: -8 production, +4 happy, +4 food."
          );
        },
      },
    ],
  },
  {
    id: "hel2005",
    // Adapts its words to the pick; it fires either way, so it needs nothing.
    reads: ["tsu2004"],
    era: "modern",
    realms: ["Perlak"],
    y: 2005.6,
    w: 3.0,
    text: (K) => {
      const p = (G.picks || {}).tsu2004;
      return (
        "15 Aug 2005: the Government and the Free Aceh Movement sign " +
        "a memorandum of understanding in Helsinki" +
        (p === 0
          ? ", after a recovery with foreign help"
          : p === 1
            ? ", after a recovery the realm carried by itself"
            : "") +
        ". The memorandum ends the armed conflict in Aceh."
      );
    },
    opts: [
      {
        label: "Sign and keep the peace (-4 money)",
        gate: { gold: 4, soft: 2 },
        run: () => {
          G.gold -= 4;
          G.happy = Math.min(100, G.happy + 6);
          return "The memorandum is signed and kept: -4 money, +6 happy.";
        },
      },
      {
        label: "Hold out for a better settlement (-4 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 4);
          G.gold += 6;
          return "The court holds out for better terms: -4 happy, +6 money.";
        },
      },
    ],
  },
  {
    id: "cap2022",
    era: "modern",
    y: 2022.0,
    w: 3.0,
    text: (K) =>
      "2022: Act 3 of 2022, an Act of Parliament, provides for a " +
      "new national capital, Nusantara, in East Kalimantan. The " +
      "government's stated reasons are Jakarta's flood and " +
      "land-subsidence risk and spreading development beyond Java. " +
      (CAP_LINE[K.id] || ""),
    opts: [
      {
        label: "Back the move (-8 production)",
        gate: { prod: 8 },
        run: (K) => {
          const g = K.id === "kutai" ? 10 : 8,
            h = K.region === "java" ? -1 : 4;
          G.prod -= 8;
          G.gold += g;
          G.happy = Math.max(0, Math.min(100, G.happy + h));
          return (
            "The realm backs the new capital: -8 production, +" +
            g +
            " money, " +
            (h > 0 ? "+" : "") +
            h +
            " happy."
          );
        },
      },
      {
        label: "Reject the move (-6 money)",
        gate: { gold: 6, soft: 3 },
        run: () => {
          G.gold -= 6;
          G.food += 6;
          G.happy = Math.max(0, G.happy - 3);
          return (
            "The realm keeps its resources at home and its own course: " +
            "-6 money, +6 food, -3 happy."
          );
        },
      },
    ],
  },
  // The fictional meters begin here (26 Jul 1950, KNIL dissolved). Fictional story, not real
  // history. A realm that joins later gets the card at its join date.
  {
    id: "intro1950",
    era: "modern",
    y: 1950.56,
    w: 120,
    text: () =>
      "26 July 1950: the colonial army, the KNIL, is dissolved; part of its men join " +
      "the federal army, others leave the service. Fictional story, not real history: from here " +
      "the unknown factor looks ahead in three directions. Harbors: the ships and the trade. " +
      "Orbit: the schools and the sky. Depots: the stores kept against a ledger left unpaid.",
    opts: [
      {
        label: "Fill the Harbors (+2 money, -1 tech)",
        run: () =>
          introPick(
            { mH: 2 },
            2,
            -1,
            0,
            0,
            "The ships and the trade come first",
          ),
      },
      {
        label: "Reach for the Orbit (+2 tech, -2 money)",
        gate: { gold: 2 },
        run: () =>
          introPick(
            { mO: 2 },
            -2,
            2,
            0,
            0,
            "The schools and the sky come first",
          ),
      },
      {
        label: "Stock the Depots (-2 money, -1 happy)",
        gate: { gold: 2 },
        run: () =>
          introPick(
            { mD: 2 },
            -2,
            0,
            -1,
            0,
            "The stores are filled against the ledger",
          ),
      },
      {
        label: "Keep to the villages (+2 happy, +2 food)",
        run: () =>
          introPick({}, 0, 0, 2, 2, "The villages come first; no meter moves"),
      },
    ],
  },
  // The line between real history and the fictional story (Irvan, 3 Dec: cutoff 31 Dec 2023).
  {
    id: "fic2024",
    era: "modern",
    y: 2024.0,
    w: 300,
    text: () =>
      "The documented record ends here. What follows is a fictional story, not real " +
      "history.",
    opts: [
      {
        label: "Step into the story",
        run: () => {
          G.fic = true;
          G.drift = 0;
          return (
            "The documented record ends. The fictional era begins: a fictional story, not real " +
            "history."
          );
        },
      },
    ],
  },
  // Documented diplomatic missions east (Irvan, 6 Dec 2026: "want, but is that it?" -
  // the full documented set, each with its source on Details). All fire on every realm,
  // all inside the 31 Dec 2023 cutoff. Effect sizes are design settings.
  {
    id: "dip1986",
    era: "modern",
    y: 1986.75,
    w: 3.0,
    text:
      "October 1986: in Port Moresby, a treaty of mutual respect, friendship and " +
      "cooperation is signed with Papua New Guinea: the border questions go to the table, " +
      "not to arms.",
    opts: [
      {
        label: "Sign and honor the treaty (-2 money)",
        gate: { gold: 2, soft: 1 },
        run: () => {
          G.gold -= 2;
          G.happy = Math.min(100, G.happy + 4);
          return (
            "The treaty is signed in Port Moresby (-2 money); the eastern border quiets " +
            "and the neighbors trade (+4 happy)."
          );
        },
      },
      {
        label: "Keep the border question open (-3 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 3);
          G.gold += 3;
          return (
            "The treaty is left unsigned (-3 happy); the envoys stay home and the money " +
            "stays in the chest (+3 money). A fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "dip2002",
    era: "modern",
    y: 2002.62,
    w: 3.0,
    text:
      "August 2002: an embassy opens in Suva, Fiji, the realm's first in the South " +
      "Pacific, to grow trade and technical ties across the Pacific.",
    opts: [
      {
        label: "Open the embassy in Suva (-2 money)",
        gate: { gold: 2, soft: 1 },
        run: () => {
          G.gold -= 2;
          G.happy = Math.min(100, G.happy + 3);
          G.tech = Math.min(techCeil(), G.tech + 2);
          return (
            "The embassy opens in Suva (-2 money); the Pacific ties bring training and " +
            "trade (+3 happy, +2 tech)."
          );
        },
      },
      {
        label: "Leave the work to the far embassies (-2 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 2);
          G.gold += 2;
          return (
            "The islands stay handled from afar (-2 happy); the money stays home " +
            "(+2 money). A fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "dip2015",
    era: "modern",
    y: 2015.45,
    w: 3.0,
    text:
      "June 2015: at the Melanesian Spearhead Group summit in Honiara, the realm is " +
      "accepted as an associate member, speaking for its ~13 million Melanesian people.",
    opts: [
      {
        label: "Take the Melanesian seat (-2 money)",
        gate: { gold: 2, soft: 1 },
        run: () => {
          G.gold -= 2;
          G.happy = Math.min(100, G.happy + 4);
          return (
            "The realm takes its seat in Honiara (-2 money); the eastern peoples see " +
            "themselves heard (+4 happy)."
          );
        },
      },
      {
        label: "Stay outside the group (-3 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 3);
          G.gold += 3;
          return (
            "The seat stays empty (-3 happy); the dues are saved (+3 money). A fictional " +
            "story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "dip2019",
    era: "modern",
    y: 2019.53,
    w: 3.0,
    text:
      "July 2019: at the Pacific Exposition in Auckland, the realm signs its first " +
      "cooperation agreements with Niue and the Cook Islands.",
    opts: [
      {
        label: "Fly the delegation to Auckland (-2 money)",
        gate: { gold: 2, soft: 1 },
        run: () => {
          G.gold -= 2;
          G.gold += 4;
          return (
            "The delegation signs in Auckland (-2 money); the Pacific trade comes home " +
            "with it (+4 money)."
          );
        },
      },
      {
        label: "Send regrets instead (-2 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 2);
          G.gold += 2;
          return (
            "The exposition goes on without the realm (-2 happy); the fares are saved " +
            "(+2 money). A fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "med1991",
    era: "modern",
    realms: ["Medang"],
    y: 1991.95,
    w: 3.0,
    text:
      "1991: UNESCO inscribes Borobudur, the great temple of the " +
      "realm's own age, on the World Heritage List.",
    opts: [
      {
        label: "Fund the temple's care (-1 money)",
        gate: { gold: 1, soft: 1 },
        run: () => {
          G.gold -= 1;
          G.happy = Math.min(100, G.happy + 5);
          G.tech = Math.min(techCeil(), G.tech + 4);
          return (
            "The temple's stones are studied and cared for (-1 money); " +
            "the realm walks proud in its own past (+5 happy, +4 tech)."
          );
        },
      },
      {
        label: "Keep it closed to outsiders (-3 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 3);
          G.prod += 4;
          return (
            "The temple stays closed to outsiders (-3 happy); the hands " +
            "that would guide visitors work the fields instead (+4 " +
            "production). A fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "bal2012",
    era: "modern",
    realms: ["Bali"],
    y: 2012.5,
    w: 3.0,
    text:
      "2012: UNESCO inscribes the subak water-temple landscape of " +
      "Bali, the realm's own work, on the World Heritage List.",
    opts: [
      {
        label: "Back the farmers' associations (-4 production)",
        gate: { prod: 4 },
        run: () => {
          G.prod -= 4;
          G.happy = Math.min(100, G.happy + 4);
          G.food += 4;
          return (
            "The water temples and their associations are kept strong " +
            "(-4 production); the terraces share the water as always (+4 " +
            "happy, +4 food)."
          );
        },
      },
      {
        label: "Keep the water to each village (-2 food)",
        run: () => {
          G.food = Math.max(0, G.food - 2);
          G.gold += 1;
          return (
            "Each village keeps its own water and sells the surplus (-2 " +
            "food, +1 money); the shared temples quiet. A fictional " +
            "story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "sri2009",
    era: "modern",
    realms: ["Srivijaya"],
    y: 2009.76,
    w: 3.0,
    text:
      "6 Oct 2009: Indonesia puts the Muarajambi temple compounds " +
      "on UNESCO's tentative list, a site some scholars suggest as " +
      "an early centre of Srivijaya.",
    opts: [
      {
        label: "Support the excavations (-4 money)",
        gate: { gold: 4, soft: 2 },
        run: () => {
          G.gold -= 4;
          G.tech = Math.min(techCeil(), G.tech + 5);
          G.happy = Math.min(100, G.happy + 2);
          return (
            "The spades work the old mounds (-4 money); the realm reads " +
            "its own name in the finds (+5 tech, +2 happy)."
          );
        },
      },
      {
        label: "Leave the ground to the villages (-2 tech)",
        run: () => {
          G.tech = Math.max(0, G.tech - 2);
          G.food += 4;
          return (
            "The mounds stay village ground, planted and grazed (-2 " +
            "tech, +4 food); the past sleeps on. A fictional story, not " +
            "real history."
          );
        },
      },
    ],
  },
  {
    id: "ppu2001",
    // Adapts its words to the pick; it fires either way, so it needs nothing.
    reads: ["nya1962"],
    era: "modern",
    realms: ["Raja Ampat"],
    y: 2001.85,
    w: 3.0,
    text: (K) =>
      "Papua: 2001, Act 21 of 2001, an Act of Parliament, grants " +
      "the province special autonomy - a larger share of revenues " +
      "from its own resources, and wider powers of self-government." +
      ((G.picks || {}).nya1962 === 1
        ? " The call for a real say at home finds its documented " +
          "answer here: not a separate state, but a wide autonomy " +
          "inside the Republic."
        : ""),
    opts: [
      {
        label: "Make the autonomy real (-4 money)",
        gate: { gold: 4, soft: 2 },
        run: () => {
          G.gold -= 4;
          G.happy = Math.min(100, G.happy + 5);
          return (
            "The autonomy is funded and worked (-4 money); government " +
            "sits nearer to its peoples (+5 happy)."
          );
        },
      },
      {
        label: "Hold the powers at the centre (+4 money)",
        run: () => {
          G.gold += 4;
          G.happy = Math.max(0, G.happy - 3);
          return (
            "The centre keeps the powers and the revenues close (+4 " +
            "money); the promised say at home rings hollow (-3 happy). A " +
            "fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "ppu2022",
    era: "modern",
    realms: ["Raja Ampat"],
    y: 2022.55,
    w: 3.0,
    text:
      "Papua: 2022, Acts 14, 15, 16 and 29 of 2022, Acts of " +
      "Parliament, form four new provinces - Central Papua, " +
      "Highland Papua, South Papua and Southwest Papua - so that " +
      "government sits closer to its peoples.",
    opts: [
      {
        label: "Fund the new provinces (-6 money)",
        gate: { gold: 6, soft: 3 },
        run: () => {
          G.gold -= 6;
          G.happy = Math.min(100, G.happy + 4);
          return (
            "Offices, staff and services are built up in the new " +
            "provinces (-6 money); administration moves within reach (+4 " +
            "happy)."
          );
        },
      },
      {
        label: "Keep the old map (+3 money)",
        run: () => {
          G.gold += 3;
          G.happy = Math.max(0, G.happy - 2);
          return (
            "The realm keeps the old wide map and its lower costs (+3 " +
            "money); distance keeps doing its slow work (-2 happy). A " +
            "fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "raja2023",
    era: "modern",
    realms: ["Raja Ampat"],
    y: 2023.7,
    w: 3.0,
    text:
      "2023: UNESCO names Raja Ampat a Global Geopark, for its " +
      "reefs and karst islands.",
    opts: [
      {
        label: "Protect the reefs and karst (-4 production)",
        gate: { prod: 4 },
        run: () => {
          G.prod -= 4;
          G.happy = Math.min(100, G.happy + 5);
          G.food += 3;
          return (
            "Wardens guard the reefs and the karst (-4 production); the " +
            "fish and the people thrive (+5 happy, +3 food)."
          );
        },
      },
      {
        label: "Open the islands to more visitors (-3 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 3);
          G.gold += 1;
          return (
            "More visitors land on the islands, and their money stays " +
            "(+1 money); the quiet coves crowd (-3 happy). A fictional " +
            "story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "ku_today",
    era: "modern",
    realms: ["Kutai"],
    y: 2000.0,
    w: 3.0,
    text:
      "Today the Yupa stones, the realm's own inscriptions, stand " +
      "at Muara Kaman and in the National Museum.",
    opts: [
      {
        label: "Fund their care (-2 production)",
        gate: { prod: 2 },
        run: () => {
          G.prod -= 2;
          G.happy = Math.min(100, G.happy + 5);
          G.tech = Math.min(techCeil(), G.tech + 4);
          return (
            "The stones are studied and cared for (-2 production); the " +
            "realm reads its oldest words (+5 happy, +4 tech)."
          );
        },
      },
      {
        label: "Sell replicas to visitors (-2 tech)",
        run: () => {
          G.tech = Math.max(0, G.tech - 2);
          G.gold += 1;
          return (
            "Replicas of the stones sell to visitors (+1 money); less is " +
            "learned from the originals (-2 tech). A fictional story, " +
            "not real history."
          );
        },
      },
    ],
  },
  {
    id: "go_today",
    era: "modern",
    realms: ["Gowa"],
    y: 2000.0,
    w: 3.0,
    text:
      "Today the ruins of Fort Somba Opu, built by Gowa's ninth " +
      "king in the 16th century, stand in Makassar.",
    opts: [
      {
        label: "Restore the walls (-4 production)",
        gate: { prod: 4 },
        run: () => {
          G.prod -= 4;
          G.happy = Math.min(100, G.happy + 5);
          G.str = Math.min(100, G.str + 3);
          return (
            "The old walls rise again in the masons' hands (-4 " +
            "production); the realm stands by its fort (+5 happy, +3 " +
            "strength)."
          );
        },
      },
      {
        label: "Quarry the stone for new buildings (-3 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 3);
          G.prod += 5;
          return (
            "The fort's stone goes into new buildings (+5 production); " +
            "the old walls thin (-3 happy). A fictional story, not real " +
            "history."
          );
        },
      },
    ],
  },
  {
    id: "pa_today",
    era: "modern",
    realms: ["Perlak"],
    y: 2000.0,
    w: 3.0,
    text:
      "Today the tomb of Sultan Malikussaleh, the realm's founder, " +
      "stands in Aceh Utara.",
    opts: [
      {
        label: "Tend the tomb (-2 production)",
        gate: { prod: 2 },
        run: () => {
          G.prod -= 2;
          G.happy = Math.min(100, G.happy + 4);
          G.tech = Math.min(techCeil(), G.tech + 3);
          return (
            "The tomb is tended and its story taught (-2 production); " +
            "the realm remembers its founder (+4 happy, +3 tech)."
          );
        },
      },
      {
        label: "Let the village keep it quietly (-2 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 2);
          G.food += 3;
          return (
            "The village keeps the tomb quietly, and the land around it " +
            "is farmed (+3 food); the story fades (-2 happy). A " +
            "fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "pj_today",
    era: "modern",
    realms: ["Pajajaran"],
    y: 2000.0,
    w: 3.0,
    text:
      "Today the Batutulis inscription of 1533 stands in Bogor, on " +
      "the old Pakuan site.",
    opts: [
      {
        label: "Guard the stone (-2 production)",
        gate: { prod: 2 },
        run: () => {
          G.prod -= 2;
          G.happy = Math.min(100, G.happy + 4);
          G.tech = Math.min(techCeil(), G.tech + 4);
          return (
            "The stone is guarded and read (-2 production); the realm " +
            "keeps its king's words (+4 happy, +4 tech)."
          );
        },
      },
      {
        label: "Build over the old site (-3 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 3);
          G.prod += 5;
          return (
            "New buildings rise over the old site (+5 production); the " +
            "stone's ground is lost (-3 happy). A fictional story, not " +
            "real history."
          );
        },
      },
    ],
  },
  {
    id: "tt_today",
    era: "modern",
    realms: ["Ternate & Tidore"],
    y: 2000.0,
    w: 3.0,
    text: "Today the Kedaton palace museum of 1813 stands in Ternate.",
    opts: [
      {
        label: "Keep the palace and its regalia (-2 production)",
        gate: { prod: 2 },
        run: () => {
          G.prod -= 2;
          G.happy = Math.min(100, G.happy + 5);
          G.tech = Math.min(techCeil(), G.tech + 3);
          return (
            "The palace and its regalia are kept in order (-2 " +
            "production); the sultanate's memory stays bright (+5 happy, " +
            "+3 tech)."
          );
        },
      },
      {
        label: "Open it to paying visitors (-2 happy)",
        run: () => {
          G.happy = Math.max(0, G.happy - 2);
          G.gold += 1;
          return (
            "Paying visitors walk the palace halls (+1 money); the quiet " +
            "of the regalia rooms is lost (-2 happy). A fictional story, " +
            "not real history."
          );
        },
      },
    ],
  },
  {
    id: "conv1945",
    era: "war",
    y: 1945.62,
    w: 3.0,
    cond: () => G.alt && !G.convDone,
    text:
      "17 Aug 1945: in Jakarta, Sukarno proclaims Indonesia's " +
      "independence, and the documented timeline calls the realm " +
      "back.",
    opts: [
      {
        label: "Return to the documented timeline (-15 money, -15 production)",
        gate: { gold: 15, prod: 15, soft: 5 },
        run: () => {
          G.gold -= 15;
          G.prod = Math.max(0, G.prod - 15);
          G.drift = 40;
          G.alt = false;
          G.convDone = true;
          return (
            "The realm returns to the documented timeline: -15 money, " +
            "-15 production. What was written comes back into reach."
          );
        },
      },
      {
        label: "Keep the realm's own course",
        run: () => {
          G.str = Math.min(100, G.str + 4);
          G.happy = Math.max(0, G.happy - 2);
          G.convDone = true;
          return (
            "The realm keeps its own course: +4 strength, -2 happy. A " +
            "fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "conv2022",
    era: "modern",
    y: 2022.0,
    w: 3.0,
    cond: () => G.alt && !G.convDone,
    text:
      "2022: Act 3 of 2022, an Act of Parliament, provides for a " +
      "new national capital, Nusantara, and the documented " +
      "timeline calls the realm back.",
    opts: [
      {
        label: "Return to the documented timeline (-15 money, -15 production)",
        gate: { gold: 15, prod: 15, soft: 5 },
        run: () => {
          G.gold -= 15;
          G.prod = Math.max(0, G.prod - 15);
          G.drift = 40;
          G.alt = false;
          G.convDone = true;
          return (
            "The realm returns to the documented timeline: -15 money, " +
            "-15 production. What was written comes back into reach."
          );
        },
      },
      {
        label: "Keep the realm's own course",
        run: () => {
          G.str = Math.min(100, G.str + 4);
          G.happy = Math.max(0, G.happy - 2);
          G.convDone = true;
          return (
            "The realm keeps its own course: +4 strength, -2 happy. A " +
            "fictional story, not real history."
          );
        },
      },
    ],
  },
  {
    id: "jg1946",
    era: "war",
    realms: ["Medang"],
    y: 1946.0,
    w: 1.5,
    text:
      "4 Jan 1946: Jakarta is no longer safe for the Republic's " +
      "leaders. The Sultan of Yogyakarta offers his city as the " +
      "capital.",
    opts: [
      {
        label: "Move the capital to Yogyakarta (-6 money)",
        gate: { gold: 6, soft: 3 },
        run: () => {
          G.gold -= 6;
          G.happy = Math.min(100, G.happy + 6);
          G.prod += 4;
          return (
            "The leaders arrive by special train and the Sultan's court " +
            "shelters the government: -6 money, +6 happy, +4 production."
          );
        },
      },
      {
        label: "Stay in Jakarta under guard (-4 production)",
        gate: { prod: 4 },
        run: () => {
          G.prod -= 4;
          G.gold += 6;
          G.happy = Math.max(0, G.happy - 3);
          return (
            "The government stays in Jakarta under guard: -4 production, " +
            "+6 money, -3 happy."
          );
        },
      },
    ],
  },
  {
    id: "jg1948",
    // Adapts its words to the pick; it fires either way, so it needs nothing.
    reads: ["jg1946"],
    era: "war",
    realms: ["Medang"],
    y: 1948.9,
    w: 1.0,
    text: (K) =>
      (G.picks || {}).jg1946 === 1
        ? "19 Dec 1948: the Dutch launch a military offensive and take " +
          "Yogyakarta the next day, while the government sits in " +
          "Jakarta. The Sultan stays in the city."
        : "19 Dec 1948: the Dutch launch a military offensive and take " +
          "Yogyakarta the next day. The Sultan stays in the city.",
    opts: (K) =>
      (G.picks || {}).jg1946 === 1
        ? [
            {
              label: "Send help to the Sultan (-5 money)",
              gate: { gold: 5, soft: 2 },
              run: () => {
                G.gold -= 5;
                G.happy = Math.min(100, G.happy + 4);
                return (
                  "Help reaches the Sultan's city from Jakarta: -5 money; the " +
                  "realm honours its ally (+4 happy)."
                );
              },
            },
            {
              label: "Keep the government's guard",
              run: () => {
                G.str = Math.min(100, G.str + 2);
                G.happy = Math.max(0, G.happy - 2);
                return (
                  "The guard stays with the government in Jakarta: +2 " +
                  "strength; the Sultan's city faces the Dutch alone (-2 " +
                  "happy)."
                );
              },
            },
          ]
        : [
            {
              label: "Hold the city's government under the Sultan (-5 happy)",
              run: () => {
                G.happy = Math.max(0, G.happy - 5);
                G.gold += 6;
                return (
                  "The court's treasury funds an emergency government under " +
                  "the Sultan: -5 happy, +6 money."
                );
              },
            },
            {
              label: "Leave with the army to the hills (-6 food)",
              gate: { food: 6 },
              run: () => {
                G.food -= 6;
                G.happy = Math.min(100, G.happy + 4);
                G.prod += 3;
                return (
                  "The army and the officials leave for the hills: -6 food, +4 " +
                  "happy, +3 production."
                );
              },
            },
          ],
  },
];
// Fictional era cards (fictional story, not real history): a term card every 5 years from
// 2029, a crisis card every 10, the three Biak cards, no president named (Details).
const FIC_END = " A fictional story, not real history.";
function ficYear(y) {
  return "~" + Math.round(y) + " common era.";
}
function termOpts() {
  const o = [
    {
      label: "Fill the Harbors (+2 Harbors, +2 money, -1 tech)",
      run: () =>
        introPick({ mH: 2 }, 2, -1, 0, 0, "The ships and the trade come first"),
    },
    {
      label: "Reach for the Orbit (+2 Orbit, +2 tech, -2 money)",
      gate: { gold: 2 },
      run: () =>
        introPick({ mO: 2 }, -2, 2, 0, 0, "The schools and the sky come first"),
    },
    {
      label: "Stock the Depots (+2 Depots, -2 money, -1 happy)",
      gate: { gold: 2 },
      run: () =>
        introPick(
          { mD: 2 },
          -2,
          0,
          -1,
          0,
          "The stores are filled against the ledger",
        ),
    },
    {
      label: "Keep to the villages (+2 happy, +2 food)",
      run: () =>
        introPick({}, 0, 0, 2, 2, "The villages come first; no meter moves"),
    },
  ];
  if ((G.mD || 0) >= 3)
    o.push({
      label:
        "Open the stores to the villages (-1 Depots, +1 happy, " + "-2 money)",
      gate: { gold: 2 },
      run: () =>
        introPick({ mD: -1 }, -2, 0, 1, 0, "The stores open to the villages"),
    });
  if ((G.fear || 0) >= 5)
    o.push({
      label: "Keep a share back for the barracks (+3 Depots, " + "-3 money)",
      gate: { gold: 3 },
      run: () =>
        introPick(
          { mD: 3 },
          -3,
          0,
          0,
          0,
          "A share is kept back for the barracks",
        ),
    });
  if ((G.greed || 0) >= 5)
    o.push({
      label: "Fund the space launch yards (+3 Orbit, -3 money)",
      gate: { gold: 3 },
      run: () =>
        introPick({ mO: 3 }, -3, 0, 0, 0, "The space launch yards are funded"),
    });
  return o;
}
const FIC_CRISES = [
  {
    text: "A storm season closes the strait ports for weeks. The ships wait.",
    opts: [
      {
        label:
          "Open the reserve stores to the waiting crews (-2 food, +1 Harbors)",
        run: () =>
          introPick(
            { mH: 1 },
            0,
            0,
            0,
            -2,
            "The reserve stores feed the waiting crews",
          ),
      },
      {
        label: "Let the ships wait it out (-2 money)",
        gate: { gold: 2 },
        run: () => introPick({}, -2, 0, 0, 0, "The ships wait out the storms"),
      },
    ],
  },
  {
    text: "A generation of students fills every school hall, and the labs ask for more.",
    // The documented row is the one the realm can always take. "Build the new labs" adds Orbit,
    // and Depots at 6 or more cap Orbit at 6 (design setting, 4 Dec 2026), so with full depots that
    // row is a no-op and greyed; the documented path reaches Depots 10, so it is greyed for good.
    // The row keeps its gate and its reason, and the free row carries the border (Irvan,
    // 24 December 2026: a documented option must be one the realm can take).
    opts: [
      {
        label: "Share the halls in shifts (+1 tech, -1 happy)",
        run: () => introPick({}, 0, 1, -1, 0, "The halls run in shifts"),
      },
      {
        label: "Build the new labs (-2 money, +1 Orbit)",
        gate: {
          fn: () =>
            gD() >= 6
              ? "Not available: Depots 6 or more"
              : gateReason([0, 0, { gold: 2 }]),
        },
        run: () => introPick({ mO: 1 }, -2, 0, 0, 0, "The new labs open"),
      },
    ],
  },
  {
    text: "The depots stand full, and the neighbors across the water ask what they are for.",
    opts: [
      {
        label: "Keep them full (+1 Depots, -1 money)",
        gate: { gold: 1 },
        run: () => introPick({ mD: 1 }, -1, 0, 0, 0, "The depots stay full"),
      },
      {
        label: "Open them to the villages (+2 food, -1 Depots)",
        run: () =>
          introPick({ mD: -1 }, 0, 0, 0, 2, "The depots open to the villages"),
      },
    ],
  },
];
for (let y = 2029; y <= 2094; y += 5) {
  MODERN_CARDS.push({
    id: "term" + y,
    era: "modern",
    y: y,
    w: 5,
    cond: () => G.fic,
    text: () =>
      ficYear(y) +
      " A new president's term begins. The harbors, the schools and the " +
      "stores all ask for the Treasury." +
      FIC_END,
    opts: termOpts,
  });
}
for (let y = 2030, n = 0; y <= 2090; y += 10, n++) {
  const c = FIC_CRISES[n % FIC_CRISES.length];
  MODERN_CARDS.push({
    id: "crisis" + y,
    era: "modern",
    y: y,
    w: 10,
    cond: () => G.fic,
    text: () => ficYear(y) + " " + c.text + FIC_END,
    opts: c.opts.map((o) => ({
      label: o.label,
      gate: o.gate,
      run: () => o.run(),
    })),
  });
}
// Biak (fictional project): three linked cards. The next one needs the last one funded or
// answered, five years apart, and the Orbit meter above a floor (design settings).
function biakOK(step, floor) {
  return (
    G.fic &&
    (G.biak || 0) === step &&
    (G.t - (G.biakT || 0) >= 5 || step === 0) &&
    (G.mO || 0) >= floor
  );
}
function biakDone(n) {
  G.biak = n;
  G.biakT = G.t;
}
MODERN_CARDS.push(
  {
    id: "biak1",
    era: "modern",
    y: 2030,
    w: 70,
    cond: () => biakOK(0, 3),
    text: () =>
      ficYear(G.t) +
      " Biak (fictional project): a site near the equator, on an " +
      "island at the eastern end of the Republic, is chosen for a launch yard." +
      FIC_END,
    opts: [
      {
        label: "Fund the equatorial yard (+2 Orbit, -3 money)",
        gate: { gold: 3 },
        run: () => {
          biakDone(1);
          return introPick(
            { mO: 2 },
            -3,
            0,
            0,
            0,
            "The equatorial yard is funded",
          );
        },
      },
      {
        label: "Keep the funds for the ministries (+2 money, -1 tech)",
        run: () => {
          biakDone(-1);
          return introPick(
            {},
            2,
            -1,
            0,
            0,
            "The funds stay with the ministries",
          );
        },
      },
    ],
  },
  {
    id: "biak2",
    era: "modern",
    y: 2035,
    w: 65,
    cond: () => biakOK(1, 4),
    text: () =>
      ficYear(G.t) +
      " Biak (fictional project): the first gantry stands near the " +
      "equator. The island's councils ask for a share of the yard's jobs and revenue." +
      FIC_END,
    opts: [
      {
        label: "Share the yard with the island (+1 Orbit, +2 happy, -2 money)",
        gate: { gold: 2 },
        run: () => {
          biakDone(2);
          return introPick(
            { mO: 1 },
            -2,
            0,
            2,
            0,
            "The yard is shared with the island",
          );
        },
      },
      {
        label: "Keep the yard to the capital (+2 Orbit, -2 happy)",
        run: () => {
          biakDone(2);
          return introPick(
            { mO: 2 },
            0,
            0,
            -2,
            0,
            "The yard stays with the capital",
          );
        },
      },
    ],
  },
  {
    id: "biak3",
    era: "modern",
    y: 2040,
    w: 60,
    cond: () => biakOK(2, 6),
    text: () =>
      ficYear(G.t) +
      " Biak (fictional project): the yard's first crewed ship stands " +
      "on the pad." +
      FIC_END,
    opts: [
      {
        label: "Light the engines (+3 Orbit, -2 money)",
        gate: { gold: 2 },
        run: () => {
          biakDone(3);
          return introPick({ mO: 3 }, -2, 0, 0, 0, "The engines light");
        },
      },
      {
        label: "Hold the ship at the pad (+2 tech, -1 Orbit)",
        run: () => {
          biakDone(3);
          return introPick(
            { mO: -1 },
            0,
            2,
            0,
            0,
            "The ship is held at the pad",
          );
        },
      },
    ],
  },
);

// Endings at 2100 (fictional story, not real history): the player picks among the open ones,
// and Fading shows only when nothing else is. All thresholds and texts are design settings.
const ENDING_TXT = {
  talks:
    "After years of rounds that neither side could close, the envoys sit down and the " +
    "realm's place is set at the table. The long game ends with a signature.",
  space:
    "The engines light at the equatorial yard, and the long ledger is closed unpaid. The " +
    "Republic looks up, and no one is asked to pay.",
  terms:
    "The Republic sits down and sets its own terms, in trade, in the councils of nations " +
    "and among its neighbors. The long game ends with a signature.",
  sea:
    "The harbors stay open and the ships keep coming. The Republic ends the long game as a " +
    "crossroads of the seas, as it began.",
  garden:
    "The harbors are quiet, but the villages are fed and content. The long game ends in a " +
    "garden at the edge of the sea.",
  fade:
    "The harbors empty, the Treasury runs thin and the villages thin out with it. The long " +
    "game fades, without a bang.",
  arch:
    "Every documented claim of the archipelago is held, from the first charter to the " +
    "last harbor. The long game ends with the islands under one flag.",
  invade:
    "The Reserve moves. In the last year of the long game the depots open and the " +
    "Republic's ships put out to sea against the foreign powers. The ledger the unknown factor " +
    "has carried since the first deliveries is called due. Whether it ends in victory or ruin is " +
    "not told here, only that the nation chose it.",
};
function endGate(rules) {
  return {
    fn: () => {
      for (const [name, get, min, max] of rules) {
        const v = get();
        if (min !== undefined && v < min)
          return "Not available: " + name + " below " + min;
        if (max !== undefined && v > max)
          return "Not available: " + name + " above " + max;
      }
      return null;
    },
  };
}
const gH = () => G.mH || 0,
  gO = () => G.mO || 0,
  gD = () => G.mD || 0,
  gF = () => G.fear || 0,
  gG = () => G.greed || 0,
  gM = () => G.marks || 0;
// Below these floors a people cannot be settled: three endings close (Irvan, 4 Dec).
const FLOOR = [
  ["Happy", () => Math.round(G.happy), 30],
  ["Food", () => Math.round(G.food), 1],
];
const END_GATES = {
  invade: endGate([
    ["Depots", gD, 7],
    ["Fear", gF, 5],
    ["Ledger", gM, 5],
  ]),
  space: endGate([
    ["Orbit", gO, 8],
    ["Depots", gD, undefined, 2],
    ["Greed", gG, 5],
    ...FLOOR,
  ]),
  terms: endGate([["Harbors", gH, 6], ["Ledger", gM, 3], ...FLOOR]),
  sea: endGate([["Harbors", gH, 4], ...FLOOR]),
  garden: endGate([
    ["Harbors", gH, undefined, 3],
    ["Happy", () => Math.round(G.happy), 50],
    ["Food", () => Math.round(G.food), 3],
  ]),
  arch: {
    fn: () => {
      const cs = claimList();
      return cs.length && cs.every(claimHeld)
        ? null
        : "Not available: documented claims " + "remain unheld";
    },
  },
};
function endingOpen(k) {
  return !END_GATES[k].fn();
}
function endStats() {
  return (
    "Harbors " +
    gH() +
    ", Orbit " +
    gO() +
    ", Depots " +
    gD() +
    ", Fear " +
    gF() +
    ", Greed " +
    gG() +
    ", Ledger " +
    gM() +
    ", Treasury " +
    Math.round(G.gold) +
    " money."
  );
}
function finishEnding(k, extra) {
  G.ended = k;
  G.endStage = null;
  return (extra || "") + ENDING_TXT[k] + FIC_END + " The long game ends here.";
}
function endingOpts() {
  const any = ["invade", "space", "terms", "sea", "garden", "arch"].some(
    endingOpen,
  );
  if (!any)
    return [
      { label: "Let the long game fade", run: () => finishEnding("fade") },
    ];
  return [
    {
      label: "Let the Reserve move",
      gate: END_GATES.invade,
      run: () => {
        G.endStage = "invade";
        return "The depots wait for a word." + FIC_END;
      },
    },
    {
      label: "Light the engines",
      gate: END_GATES.space,
      run: () => finishEnding("space"),
    },
    {
      label: "Settle the terms",
      gate: END_GATES.terms,
      run: () => finishEnding("terms"),
    },
    {
      label: "Keep the crossroads open",
      gate: END_GATES.sea,
      run: () => finishEnding("sea"),
    },
    {
      label: "Tend the garden",
      gate: END_GATES.garden,
      run: () => finishEnding("garden"),
    },
    {
      label: "One archipelago",
      gate: END_GATES.arch,
      run: () => finishEnding("arch"),
    },
  ];
}
MODERN_CARDS.push(
  {
    id: "end2100",
    era: "modern",
    y: 2100,
    w: 200,
    cond: () => G.fic && G.endStage !== "invade",
    text: () =>
      ficYear(2100) +
      " The long game ends. " +
      endStats() +
      " Choose how it ends." +
      FIC_END,
    opts: endingOpts,
  },
  {
    id: "endInvade",
    era: "modern",
    y: 2100,
    w: 200,
    cond: () => G.fic && G.endStage === "invade",
    text: () => FIC_END.trim() + " " + ENDING_TXT.invade,
    opts: () => [
      {
        label: "Open the depots",
        run: () => finishEnding("invade", "The depots open. "),
      },
      {
        label: "Close the ledger",
        run: () => {
          G.endStage = null;
          G.dipDone = (G.dipDone || []).filter(
            (x) => x !== "end2100" && x !== "endInvade",
          );
          return "The ledger stays closed for now." + FIC_END;
        },
      },
    ],
  },
);

// Defeat: ten turns in a row below both floors ends the long game early (Irvan, 10 Dec
// 2026), fictional era only so the real history carries no fail state. Warning four turns in.
const FADE_TURNS = 10;
const FADE_WARN = 6;
function fadeTick() {
  if (!G.fic || G.ended || stepNow().zoom) return;
  G.floorT = G.happy < 30 && G.food < 1 ? (G.floorT || 0) + 1 : 0;
  if (G.floorT >= FADE_TURNS) {
    G.floorT = 0;
    finishEnding(
      "fade",
      "The stores stay empty and the long game ends before its time. ",
    );
  }
}
MODERN_CARDS.push({
  id: "fadeWarn",
  era: "modern",
  y: 2024,
  w: 300,
  cond: () => G.fic && (G.floorT || 0) >= FADE_WARN,
  text: () =>
    "The stores are thin and the villages are thinning with them. If nothing changes, the " +
    "long game will not go much further.",
  opts: [
    {
      label: "Open the reserves (-8 money, +6 food)",
      gate: { gold: 8 },
      run: () => {
        G.gold -= 8;
        G.food += 6;
        return "The reserves open and the kitchens fill for a while.";
      },
    },
    {
      label: "Ration what is left (-4 happiness, +3 food)",
      run: () => {
        G.happy = Math.max(0, G.happy - 4);
        G.food += 3;
        return "The villages go on short rations.";
      },
    },
  ],
});
function modernCard(jt0) {
  if (G.era !== "war" && G.era !== "modern") return null;
  const K = KINGDOMS[G.k];
  const c = MODERN_CARDS.find(
    (c) =>
      c.era === G.era &&
      (!c.realms || c.realms.includes(K.name)) &&
      !(G.fic && c.y < 2024) &&
      G.t >= c.y &&
      G.t < c.y + c.w &&
      G.t >= jt0 &&
      !(G.dipDone || []).includes(c.id) &&
      (!c.cond || c.cond()),
  );
  if (!c) return null;
  G.dipDone = (G.dipDone || []).concat(c.id);
  G.lastEv = G.turn;
  return { choice: modernCardFrom(c) };
}
// One modern card, built from its row. The draw path calls this and so does the save rebuild in
// site/cards.js, so a card saved mid-question comes back the same card (bendang #5).
function modernCardFrom(c) {
  const K = KINGDOMS[G.k];
  const ol = typeof c.opts === "function" ? c.opts(K) : c.opts;
  return {
    cid: c.id,
    text: typeof c.text === "function" ? c.text(K) : c.text,
    kind: "diplomacy",
    hist: 0,
    opts: ol.map((o, i) =>
      extraCost(c.id, i, o.label, () => o.run(K)).concat([o.gate]),
    ),
  };
}
// Fate recovery (approved design settings, Details): 1a player-driven return, 1b Fate-driven
// return.
function withReturn(ch) {
  if (!ch || ch.hist !== 0 || ch.noReturn || G.fic || ch.cid === "fic2024")
    return ch;
  if (G.drift < 15 || G.drift >= 60) return ch;
  if (G.turn - (G.lastReturn === undefined ? -99 : G.lastReturn) < 5) return ch;
  ch.opts.push([
    "Return to the documented course (-6 money or -6 production)",
    () => {
      if (G.gold >= 6) G.gold -= 6;
      else G.prod = Math.max(0, G.prod - 6);
      G.drift = Math.max(0, G.drift - 10);
      G.lastReturn = G.turn;
      return "The realm turns back toward the documented course, and pays for the turn.";
    },
    { any: { gold: 6, prod: 6 } },
    { noFate: true },
  ]);
  return ch;
}
