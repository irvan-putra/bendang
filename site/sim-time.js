// bendang rules core: simulation, time and shocks: calendar, focus windows, dated notes,
// shocks, era pace. Pure move, no behavior change.
// Gold target band for the budget: design judgment from each realm's documented emphasis,
// sources on Details.
function legacyYear(turn) {
  const S = KINGDOMS[G.k].year;
  if (G.era === "colonial") return 1602 + 298 * Math.min(1, G.pressure / 70);
  if (G.era === "war") return 1900 + 45 * Math.min(1, G.warTurns / 24);
  if (G.era === "modern")
    return 1945 + Math.max(0, turn - (G.indT == null ? turn : G.indT));
  return S + (1602 - S) * Math.min(1, (turn - 1) / 119);
}
const FOCUS = [
  {
    a: dateT(1945, 8, 15),
    b: dateT(1945, 8, 17),
    step: DAY,
    title: "15 to 17 August 1945",
    sober: false,
    notes: [
      [
        dateT(1945, 8, 15),
        "15 Aug 1945: Japan's emperor announces the surrender by " +
          "radio, at noon Tokyo time.",
      ],
      [
        dateT(1945, 8, 17),
        "17 Aug 1945: Sukarno and Hatta read the proclamation of " +
          "independence in Jakarta, at about 10:00 in the morning.",
      ],
    ],
  },
  // Sober windows: the clock slows to the day and the note shows plainly, with no map effects.
  // Their notes come from EXT_NOTES.
  {
    a: dateT(1965, 9, 30),
    b: dateT(1965, 9, 30),
    step: DAY,
    title: "30 September 1965",
    sober: true,
    notes: [],
  },
  {
    a: dateT(1998, 5, 21),
    b: dateT(1998, 5, 21),
    step: DAY,
    title: "21 May 1998",
    sober: true,
    notes: [],
  },
];
// Documented dated events from outside the realm. Facts only; sources on the Details page.
const EXT_NOTES = [
  [
    dateT(1860, 5, 14),
    "14 May 1860: Multatuli, the pen name of Eduard Douwes " +
      "Dekker, publishes Max Havelaar, a novel denouncing colonial " +
      "abuses in the Indies, drawn from his service as Assistant " +
      "Resident of Lebak; read across Europe, it feeds the " +
      "critique of colonial rule that leads to the Ethical Policy.",
  ],
  [
    dateT(1901, 9, 17),
    "17 Sep 1901: Queen Wilhelmina declares the Ethical Policy: " +
      "the Netherlands accepts a moral obligation to the people of " +
      "the Indies, promising irrigation, transmigration and " +
      "education.",
  ],
  [
    dateT(1907, 1, 1),
    "1907: Cut Nyak Dien, who led the Acehnese resistance after " +
      "Teuku Umar's fall, arrives in exile at Sumedang in West " +
      "Java; there, her identity hidden, she teaches the Quran " +
      "until her death in 1908.",
  ],
  [
    dateT(1911, 1, 1),
    "1911: Kartini's letters are published as Door Duisternis " +
      "tot Licht (From Dark Comes Light), seven years after her " +
      "death; she is the first Indonesian whose opinions are " +
      "published in Dutch, and the book is read widely in the " +
      "Indies and the Netherlands.",
  ],
  [
    dateT(1922, 7, 3),
    "3 Jul 1922: Ki Hajar Dewantara founds the Taman Siswa " +
      "school in Yogyakarta, opening education to native commoners " +
      "beyond the aristocracy and the Dutch.",
  ],
  [
    dateT(1926, 11, 12),
    "12 Nov 1926: the PKI rises in revolt in Batavia, with " +
      "risings in Banten, Padang and Surabaya; the colonial " +
      "government puts them down within weeks, outlaws the party " +
      "in 1927 and exiles the captured leaders to Boven Digul in " +
      "New Guinea.",
  ],
  [
    dateT(1942, 3, 8),
    "8 Mar 1942: the Dutch East Indies government surrenders to " +
      "Japan at Kalijati; the Japanese occupation begins (the " +
      "campaign ran from 11 Jan to 9 Mar 1942).",
  ],
  [
    dateT(1945, 8, 16),
    "16 Aug 1945: youth groups take Sukarno and Hatta to " +
      "Rengasdengklok to press for an immediate proclamation, so " +
      "that independence comes as the Indonesians' own act and not " +
      "as Japan's promised grant; Achmad Subardjo brings them back " +
      "to Jakarta the same day, and the proclamation follows on 17 " +
      "August.",
  ],
  [
    dateT(1945, 8, 18),
    "18 Aug 1945: the Preparatory Committee for Indonesian " +
      "Independence chooses Sukarno as the Republic's first " +
      "president and Mohammad Hatta, the proclamation's second " +
      "signer, as its first vice-president.",
  ],
  [
    dateT(1945, 11, 10),
    "10 Nov 1945: the Battle of Surabaya, between Indonesian " +
      "fighters and British forces, reaches its famous day (it ran " +
      "27 Oct to 2 Dec 1945). Remembered as Heroes Day.",
  ],
  [
    dateT(1945, 11, 12),
    "12 Nov 1945: in Yogyakarta the army elects Sudirman, a " +
      "former schoolteacher and PETA battalion commander, as the " +
      "Republic's first commander of the armed forces.",
  ],
  [
    dateT(1945, 11, 14),
    "14 Nov 1945: Sutan Sjahrir, fresh from his pamphlet Our " +
      "Struggle, is appointed the Republic's first prime minister; " +
      "at 36 he is the youngest head of government in the world.",
  ],
  [
    dateT(1946, 11, 15),
    "15 Nov 1946: the Linggadjati Agreement: the Dutch recognise " +
      "the Republic as holding de facto authority in Java, Madura " +
      "and Sumatra.",
  ],
  [
    dateT(1947, 7, 21),
    "21 Jul 1947: the first Dutch military aggression (Operation " +
      "Product): Dutch forces attack the Republic's territory in " +
      "Java and Sumatra and take the economically productive " +
      "areas; the advance halts on 4 August under United Nations " +
      "and American pressure.",
  ],
  [
    dateT(1948, 12, 19),
    "19 Dec 1948: the second Dutch military aggression " +
      "(Operation Kraai): Dutch forces strike again and capture " +
      "Yogyakarta; the Republic's leaders are taken prisoner, and " +
      "the struggle carries on as guerrilla war into 1949.",
  ],
  [
    dateT(1948, 1, 17),
    "17 Jan 1948: the Renville Agreement, a ceasefire brokered " +
      "by the United Nations, is signed on the USS Renville in " +
      "Jakarta Bay.",
  ],
  [
    dateT(1949, 5, 7),
    "7 May 1949: the Roem-Van Roijen Agreement is reached in " +
      "Jakarta, preparing the way for the transfer of sovereignty.",
  ],
  [
    dateT(1949, 11, 2),
    "2 Nov 1949: the Round Table Conference in The Hague (23 Aug " +
      "to 2 Nov 1949) ends with the agreement to transfer " +
      "sovereignty.",
  ],
  [
    dateT(1965, 9, 30),
    "30 Sep 1965: a coup attempt in Jakarta is put down; over " +
      "the following months power passes from Sukarno to Suharto.",
  ],
  [
    dateT(1975, 12, 7),
    "7 Dec 1975, East Timor: after Portugal's withdrawal and a " +
      "brief civil war on Timor, Indonesian forces enter Dili; " +
      "Fretilin had proclaimed the territory's independence on 28 " +
      "November. Indonesia presents the move as answering East " +
      "Timorese parties that asked for integration; Fretilin and " +
      "its supporters call it an invasion.",
  ],
  [
    dateT(1976, 7, 17),
    "17 Jul 1976, East Timor: the territory becomes Indonesia's " +
      "27th province. Indonesia holds it as integration asked for " +
      "by East Timorese representatives; the United Nations never " +
      "recognises the act, and the resistance fights on.",
  ],
  [
    dateT(1998, 5, 21),
    "21 May 1998: amid economic crisis and unrest, Suharto steps " +
      "down after 32 years; the Reformasi era begins.",
  ],
  [
    dateT(1999, 8, 30),
    "30 Aug 1999, East Timor: under a United Nations agreement " +
      "between Indonesia and Portugal, the people vote, and most " +
      "choose separation over autonomy within Indonesia. " +
      "Pro-integration militias answer with violence; an " +
      "international force restores order, and administration " +
      "passes to the United Nations.",
  ],
  [
    dateT(1999, 10, 20),
    "20 Oct 1999, Jakarta: the People's Consultative Assembly " +
      "elects Abdurrahman Wahid - Gus Dur, Nahdlatul Ulama's " +
      "longtime leader and a champion of democracy and pluralism - " +
      "as the fourth president, the first time the presidency " +
      "changes hands through a contested vote in the assembly.",
  ],
  [
    dateT(2002, 5, 20),
    "20 May 2002, East Timor: the territory becomes independent " +
      "Timor-Leste, the first new state of the new century.",
  ],
  [
    dateT(2021, 3, 10),
    "March 2021: reports say Indonesia has offered Biak island " +
      "as a space launch site to the rocket company SpaceX. A " +
      "government spokesman says this is not true. Whether any " +
      "offer was made is not confirmed.",
  ],
  [
    dateT(1998, 9, 1),
    "~1998: after the 1997 financial crisis, the aircraft maker " +
      "IPTN is restructured and its proposed N2130 airliner is " +
      "cancelled.",
  ],
  [
    dateT(1989, 7, 1),
    "1989: the Palapa B1 and B2P satellites carry 24 " +
      "transponders each, and half of that capacity, 12 " +
      "transponders, is rented to other countries.",
  ],
  [
    dateT(2023, 7, 18),
    "2023: the world's space economy reaches US$570 billion, " +
      "with commercial revenues above US$445 billion.",
  ],
  [
    dateT(2023, 12, 6),
    "6 December 2023: Forbes reports that the combined wealth of " +
      "Indonesia's 50 richest people has risen 40% to a record " +
      "US$252 billion, helped by new stock listings of energy and " +
      "mining firms.",
  ],
  [
    dateT(1958, 2, 15),
    "1958: regional commanders in Sumatra and North Sulawesi " +
      "rise against the government in Jakarta. The CIA backs them " +
      "with aircraft and supplies, as the US State Department " +
      "later acknowledged.",
  ],
  [
    dateT(1965, 2, 23),
    "23 February 1965: a US interagency memo sets out a covert " +
      "program to weaken the Communist Party's influence in " +
      "Indonesia and back non-communist groups.",
  ],
];
// Dated shocks (sources on Details; the effects are design settings, unverified).
const SHOCKS = [
  [
    1257,
    "1257: the Samalas eruption on Lombok, one of the largest " +
      "eruptions of the last millennium, buries fields under ash; " +
      "harvests fail across the region.",
    (g) => {
      g.food = Math.floor(g.food / 2);
      g.happy = Math.max(0, g.happy - 8);
    },
    [
      [
        "Share the stored grain (-5 food)",
        { food: 5, soft: 1 },
        (g) => {
          g.food = Math.max(0, g.food - 5);
          g.happy = Math.min(100, g.happy + 3);
          return (
            "The stored grain is shared (-5 food); the villages eat and " +
            "hold together (+3 happy)."
          );
        },
      ],
      [
        "Send foragers to the hills (-4 production)",
        { prod: 4 },
        (g) => {
          g.prod = Math.max(0, g.prod - 4);
          g.food += 6;
          return (
            "Foragers comb the hills for roots and game (-4 production); " +
            "the pots fill again (+6 food)."
          );
        },
      ],
    ],
  ],
  [
    dateT(1815, 4, 10),
    "10 Apr 1815: Tambora on Sumbawa erupts. Tens of thousands " +
      "die on Sumbawa, Lombok and Bali, and many more in the " +
      "famine that follows; the next year is the year without a " +
      "summer.",
    (g) => {
      g.food = Math.floor(g.food * 0.4);
      g.happy = Math.max(0, g.happy - 10);
    },
    [
      [
        "Open the barns to the coast (-6 food)",
        { food: 6, soft: 1 },
        (g) => {
          g.food = Math.max(0, g.food - 6);
          g.happy = Math.min(100, g.happy + 4);
          return (
            "The barns open for the coast (-6 food); the hungry are fed " +
            "(+4 happy)."
          );
        },
      ],
      [
        "Move the villages inland (-5 production)",
        { prod: 5 },
        (g) => {
          g.prod = Math.max(0, g.prod - 5);
          g.food += 5;
          return (
            "The villages move inland to safer ground (-5 production); " +
            "new fields are cleared (+5 food)."
          );
        },
      ],
    ],
  ],
  [
    dateT(1883, 8, 27),
    "27 Aug 1883: Krakatau tears itself apart in the Sunda " +
      "Strait; its tsunamis take more than 36,000 lives along the " +
      "coasts.",
    (g) => {
      g.food = Math.floor(g.food * 0.8);
      g.happy = Math.max(0, g.happy - 6);
    },
    [
      [
        "Build warning drums on the coast (-4 production)",
        { prod: 4 },
        (g) => {
          g.prod = Math.max(0, g.prod - 4);
          g.happy = Math.min(100, g.happy + 3);
          return (
            "Warning drums rise along the coast (-4 production); the " +
            "people feel watched over (+3 happy)."
          );
        },
      ],
      [
        "Move the harbors upriver (-5 money)",
        { gold: 5, soft: 2 },
        (g) => {
          g.gold = Math.max(0, g.gold - 5);
          g.food += 4;
          return (
            "The harbors move upriver, out of the strait's reach (-5 " +
            "money); the river trade grows (+4 food)."
          );
        },
      ],
    ],
  ],
  [
    1918,
    "1918: influenza sweeps the Indies. The usual estimate is " +
      "about one and a half million dead; some historians argue " +
      "the true toll was far higher.",
    (g) => {
      g.happy = Math.max(0, g.happy - 8);
    },
    [
      [
        "Close the markets for a season (-4 money)",
        { gold: 4, soft: 2 },
        (g) => {
          g.gold = Math.max(0, g.gold - 4);
          g.happy = Math.min(100, g.happy + 4);
          return (
            "The markets close for a season (-4 money); the sickness is " +
            "kept from the crowds (+4 happy)."
          );
        },
      ],
      [
        "Keep the markets open (-3 happy)",
        null,
        (g) => {
          g.happy = Math.max(0, g.happy - 3);
          g.gold += 4;
          return (
            "The markets stay open and the trade goes on (+4 money); the " +
            "sickness spreads wider (-3 happy)."
          );
        },
      ],
    ],
  ],
  [
    dateT(1944, 6, 1),
    "1944-45: under the occupation, famine and forced labour " +
      "take a terrible toll.",
    (g) => {
      g.food = 0;
      g.happy = Math.max(0, g.happy - 12);
    },
    [
      [
        "Share the stores with the villages (-6 food)",
        { food: 6, soft: 1 },
        (g) => {
          g.food = Math.max(0, g.food - 6);
          g.happy = Math.min(100, g.happy + 3);
          return (
            "The stores are shared with the villages (-6 food); the " +
            "weakest are carried through (+3 happy)."
          );
        },
      ],
      [
        "Hold the stores for the towns (-3 happy)",
        null,
        (g) => {
          g.happy = Math.max(0, g.happy - 3);
          g.prod += 4;
          return (
            "The stores are held for the towns and the work gangs (-3 " +
            "happy); the work goes on (+4 production)."
          );
        },
      ],
    ],
  ],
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
  ["Bengkulu 1714", [102.26, -3.8], dateT(1714, 1, 1)],
  ["Yogyakarta 1760", [110.37, -7.8], dateT(1760, 1, 1)],
  ["Banjarmasin 1787", [114.59, -3.32], dateT(1787, 1, 1)],
  ["Triton Bay 1828", [133.7, -3.64], dateT(1828, 8, 24)],
  ["Manokwari 1898", [134.06, -0.86], dateT(1898, 11, 8)],
  ["Fakfak 1898", [132.3, -2.93], dateT(1898, 12, 1)],
  ["Merauke 1902", [140.4, -8.5], dateT(1902, 2, 12)],
  ["Hollandia 1910", [140.7, -2.53], dateT(1910, 3, 7)],
];
const SOVEREIGNTY = dateT(1949, 12, 27);
function baseStep() {
  if (G.era === "war" || entrySeasonActive()) return 0.25;
  if (G.era === "colonial") return 2.64;
  if (G.era === "modern") return 1;
  const S = KINGDOMS[G.k].year;
  return (1602 - S) / 119;
}
function stepNow() {
  const base = baseStep();
  let step = base,
    zoom = false;
  for (const w of FOCUS) {
    const d = G.t < w.a ? w.a - G.t : G.t > w.b ? G.t - w.b : 0;
    if (d < 1) {
      zoom = true;
      step = Math.min(
        step,
        d === 0 ? w.step : d < 0.01 ? w.step : Math.max(w.step, d / 2),
      );
    }
  }
  // The clock does not step past the realm's own entry date: the struggle, or a political
  // handover, lands on the day the nine-realm table gives, not on whichever turn falls after it
  // (Irvan, 10 Dec 2026).
  const we = WAR_ENTRY.find((r) => r.realmId === KINGDOMS[G.k].id);
  if (we && G.era === "colonial" && !G.war && G.t < we.y && G.t + step > we.y)
    step = we.kind === "armed" ? Math.max(0.06, we.y - G.t) : we.y - G.t;
  // The clock stops on the realm's own sovereignty date too, so the modern era begins on the day
  // the record gives (Irvan, 10 Dec 2026).
  if (splitActive() && G.t < SOVEREIGNTY && G.t + step > SOVEREIGNTY)
    step = SOVEREIGNTY - G.t;
  const sovT = sovereigntyT(KINGDOMS[G.k]);
  if (G.era !== "modern" && G.t < sovT && G.t + step > sovT) {
    const toSovereignty = sovT - G.t;
    step =
      we && we.kind !== "armed" ? toSovereignty : Math.max(0.06, toSovereignty);
  }
  return { base: base, step: step, zoom: zoom && step < base };
}
const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
function frontMove(front, d) {
  const W = G.war;
  W.f = W.f || { military: 0, diplomatic: 0, home: 0 };
  W.f[front] = Math.max(-5, Math.min(5, (W.f[front] || 0) + d));
}
function fateFull() {
  if (G.fic) return false;
  return Math.max(G.drift, G.alt ? 60 : 0) < 25;
}
function whenText(y) {
  const d = y * 365.25;
  if (d < 60) return "in about " + Math.max(1, Math.round(d)) + " days";
  if (d < 700) return "in about " + Math.round(d / 30.44) + " months";
  // Every wait that reaches this line is at least 700 days, so r is never 1 and the count is
  // always plural: the singular arm could not be reached by any input (checked, 15 Dec 2026).
  const r = Math.round(y * 2) / 2;
  return "in about " + r + " years";
}
function popK() {
  const t = G.t;
  return t < 1000
    ? 1200
    : t < 1500
      ? 2000
      : t < 1800
        ? 3000
        : t < 1942
          ? 8000
          : t < 1950
            ? 15000
            : 60000;
}
// people-units are kept as exact fractions; the display rounds up to a whole unit
function fmtPop(pop) {
  const v = Math.ceil(pop - 1e-9) * popK();
  if (G.t < 1800)
    return "~" + (Math.round(v / 500) * 500).toLocaleString("en-US");
  const rounded =
    v >= 100000 ? Math.round(v / 1000) * 1000 : Math.round(v / 100) * 100;
  return rounded.toLocaleString("en-US");
}
// Fair start (design setting, Details): every realm starts with the same treasury per starting
// settlement.
const START_STOCK_PER_TOWN = 20;
// A realm starts with 12 production in store, enough for the founding expedition row (12
// production) to be takeable on the realm's first card. Without it that row was greyed at the
// start of every realm, because production accrues a turn at a time from nothing (Irvan,
// 24 Dec 2026: every option a player cannot take is disabled, the documented one included).
const START_PROD = 12;
// Early-era upkeep per head (design setting, Details).

// Saved games store table text as ids, not strings (8 Dec 2026): history lines, voyage and
// site names, city names and the inheritance line are rebuilt from the tables on load, so a
// save holds only numbers and ids. A text that is not in the tables is kept as it is.
let TEXT_IDS = null;
function textIds() {
  if (TEXT_IDS) return TEXT_IDS;
  const toId = new Map(),
    toText = new Map(),
    add = (t) => {
      if (typeof t !== "string" || !t || toId.has(t)) return;
      toId.set(t, "t" + toText.size);
      toText.set("t" + toText.size, t);
    };
  for (const n of EXT_NOTES) add(n[1]);
  for (const s of SHOCKS) add(s[1]);
  for (const w of FOCUS) for (const n of w.notes) add(n[1]);
  for (const K of KINGDOMS) {
    add(K.name);
    for (const n of K.notes || []) add(n[1]);
    for (const name of Object.keys(K.sites || {})) add(name);
    for (const L of K.late || []) add(L.name);
  }
  for (const list of Object.values(VOYAGES)) for (const v of list) add(v.name);
  TEXT_IDS = { toId, toText };
  return TEXT_IDS;
}
function textToId(t) {
  return textIds().toId.get(t) || t;
}
function idToText(t) {
  return textIds().toText.get(t) || t;
}
// The diary holds six line shapes; each is stored as a tuple of a template key, name ids
// and numbers, and rebuilt with the same words on load.
const DLOG_RX = [
  { rx: /^A decision off the documented course$/, f: () => ["d"] },
  {
    rx: /^A holding with no documented tie: (.*)$/,
    f: (m) => ["h", textToId(m[1])],
  },
  {
    rx: /^(.*) founded in (-?\d+), long before its first written mention \((\d+)\)$/,
    f: (m) => ["f", textToId(m[1]), +m[2], +m[3]],
  },
  {
    rx: /^(.*) founded in (-?\d+), long after the realm's documented end \((\d+)\)$/,
    f: (m) => ["l", textToId(m[1]), +m[2], +m[3]],
  },
  { rx: /^A hypothesized voyage: (.*)$/, f: (m) => ["v", textToId(m[1])] },
  {
    rx: /^The realm held together past its documented end: (.*)$/,
    f: (m) => ["e", textToId(m[1])],
  },
];
function dlogToId(line) {
  for (const { rx, f } of DLOG_RX) {
    const m = rx.exec(line);
    if (!m) continue;
    const tuple = f(m);
    if (
      tuple.every((x) => typeof x !== "string" || x.length <= 2 || x[0] === "t")
    )
      return tuple;
    return line; // a name the tables do not know: keep the whole line
  }
  return line;
}
function dlogToText(x) {
  if (!Array.isArray(x)) return x;
  const k = x[0];
  if (k === "d") return "A decision off the documented course";
  if (k === "h") return "A holding with no documented tie: " + idToText(x[1]);
  if (k === "f")
    return (
      idToText(x[1]) +
      " founded in " +
      x[2] +
      ", long before its first written mention (" +
      x[3] +
      ")"
    );
  if (k === "l")
    return (
      idToText(x[1]) +
      " founded in " +
      x[2] +
      ", long after the realm's documented end (" +
      x[3] +
      ")"
    );
  if (k === "v") return "A hypothesized voyage: " + idToText(x[1]);
  if (k === "e")
    return "The realm held together past its documented end: " + idToText(x[1]);
  return x.join(" ");
}
// The state as it goes into a save: table text as ids, transient notes left out.
function saveStateFor(G) {
  const out = Object.assign({}, G);
  out.seen = (G.seen || []).map(textToId);
  out.dlog = (G.dlog || []).map(dlogToId);
  if (out.exp && out.exp.name)
    out.exp = Object.assign({}, out.exp, { name: textToId(out.exp.name) });
  if (out.lastCall) out.lastCall = textToId(out.lastCall);
  out.cities = (G.cities || []).map((c) =>
    Object.assign({}, c, { name: textToId(c.name) }),
  );
  if (G.inhSnap) delete out.inhNow;
  delete out.exNote;
  delete out.note;
  // A save made before an entry chapter begins is unchanged from earlier saves.
  for (const key of ["cap", "split", "fed", "trans"])
    if (out[key] == null) delete out[key];
  if (!out.capHost) delete out.capHost;
  return out;
}
// And back into memory on load (normalizeG calls this).
function loadSavedStrings(G) {
  if (Array.isArray(G.seen)) G.seen = G.seen.map(idToText);
  if (Array.isArray(G.dlog)) G.dlog = G.dlog.map(dlogToText);
  if (G.exp && G.exp.name) G.exp.name = idToText(G.exp.name);
  if (G.lastCall) G.lastCall = idToText(G.lastCall);
  if (Array.isArray(G.cities))
    for (const c of G.cities) c.name = idToText(c.name);
  if (G.inhSnap)
    G.inhNow = inheritText(
      G.inhSnap[0],
      G.inhSnap[1],
      G.inhSnap[2],
      G.inhSnap[3],
    );
  if (typeof G.exNote !== "string") G.exNote = "";
  if (typeof G.note !== "string") G.note = "";
}
