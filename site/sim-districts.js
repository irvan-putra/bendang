// bendang rules core: districts and wonders (modern and fictional eras). Irvan's choices of
// 8 Dec 2026 (the districts-wonders note): an Industrial estate and a Campus can
// each be built once per settlement; wonders are cards with a production-plus-money price.
// Prices and effects are his: Industrial estate 300 production + 10 money, +2 production every
// turn; Campus 300 production, +1 tech every 12 turns; wonder 600 production + 10 money, +2 on
// its stock every turn (design settings, labeled on Details). One wonder per 12 turns, no limit;
// every wonder and landmark now gives +2 happy (Irvan, 8 Dec 2026).
const IND_COST = { prod: 300, gold: 10 },
  CAM_COST = { prod: 300 };
const WON_COST = { prod: 600, gold: 10 };
const DIST_WAIT = 12,
  WONDER_GAP = 12;
// Wonder types, used after the real landmarks (Irvan, 8 Dec 2026: N1 no limit, P1 typed wonders
// at settlements with no landmark). Every wonder and landmark gives +2 happy every turn.
const WTYPES = [
  "Grand Hall",
  "Observatory",
  "Festival Square",
  "Institute of Science",
  "Memorial Garden",
  "Founders' Gate",
];
const ORD = [
  "",
  "second ",
  "third ",
  "fourth ",
  "fifth ",
  "sixth ",
  "seventh ",
  "eighth ",
  "ninth ",
  "tenth ",
];
// Real landmarks, offered only at a settlement the realm holds and that truly has them. The
// year is not shown on the card (Irvan: undated ones go live, date hidden). Sources and
// status: the wonder-landmarks note. fo: built by a foreign power, so not told in
// the fictional era. The Magelang and Yogyakarta area: the player picks the settlement and the
// name then stays there for the game.
const AREA = ["Medang", "Poh Pitu", "Tamwlang", "Wwatan", "Kota Gede"];
const LANDMARKS = [
  { id: "borobudur", n: "Borobudur", at: AREA },
  { id: "prambanan", n: "Prambanan", at: AREA },
  { id: "yupa", n: "the Yupa stones", at: ["Muara Kaman"] },
  { id: "batutulis", n: "the Batutulis inscription", at: ["Pakuan"] },
  { id: "baiturrahman", n: "the Baiturrahman Grand Mosque", at: ["Kutaraja"] },
  { id: "somba", n: "Fort Somba Opu", at: ["Gowa"] },
  { id: "tolukko", n: "Fort Tolukko", at: ["Ternate"], fo: 1 },
  { id: "kastela", n: "Fort Kastela", at: ["Ternate"], fo: 1 },
  { id: "oranje", n: "Fort Oranje", at: ["Ternate"], fo: 1 },
  { id: "malikussaleh", n: "the tomb of Sultan Malikussaleh", at: ["Pasai"] },
  { id: "empul", n: "Pura Tirta Empul", at: ["Tampaksiring"] },
  { id: "gajah", n: "Goa Gajah", at: ["Bedulu"] },
  { id: "demak", n: "the Demak Great Mosque", at: ["Demak"] },
  { id: "kasepuhan", n: "Keraton Kasepuhan", at: ["Cirebon"] },
  { id: "singosari", n: "Candi Singosari", at: ["Singhasari"] },
  { id: "trowulan", n: "the Trowulan site", at: ["Wilwatikta"] },
  {
    id: "kotagede",
    n: "the Kotagede royal cemetery and mosque",
    at: ["Kota Gede"],
  },
  { id: "jambi", n: "the Muaro Jambi temple compound", at: ["Melayu"] },
  { id: "takus", n: "the Muara Takus temple compound", at: ["Muara Takus"] },
  { id: "chaiya", n: "Phra Borommathat Chaiya", at: ["Chaiya"] },
  { id: "bujang", n: "the Bujang Valley temples", at: ["Kedah"] },
];
function distLive() {
  return G.era === "modern" || G.fic;
}
function industrialCount() {
  return distLive() ? G.cities.filter((c) => c.ind).length : 0;
}
function wonderCount(k) {
  return (G.wonders || []).filter((w) => w.k === k).length;
}
function cap1(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
// Per turn effects, called once from endTurn.
function districtTurn() {
  if (!distLive()) return;
  for (const c of G.cities)
    if (c.cam && G.turn - (c.camT || 0) >= DIST_WAIT) {
      c.camT = G.turn;
      G.tech = Math.min(techCeil(), G.tech + 1);
    }
  const t = wonderCount("tech"),
    h = wonderCount("happy");
  if (t) G.tech = Math.min(techCeil(), G.tech + 2 * t);
  if (h) G.happy = Math.min(100, G.happy + 2 * h);
}
function canPay(x) {
  return Object.keys(x).every((k) => Math.round(G[k] || 0) >= x[k]);
}
function payText(x) {
  return Object.keys(x)
    .map((k) => x[k] + " " + COST_NAME[k])
    .join(" and ");
}
function payNow(x) {
  for (const k in x) G[k] = Math.max(0, G[k] - x[k]);
}
function fk() {
  return G.fic ? " A fictional story, not real history." : "";
}
function districtOffer(kind, c) {
  const nm = kind === "ind" ? "Industrial estate" : "Campus",
    cost = kind === "ind" ? IND_COST : CAM_COST,
    gain =
      kind === "ind" ? "+2 production every turn" : "+1 tech every 12 turns",
    id = "dist-" + kind + "-" + c.name;
  return {
    choice: {
      cid: id,
      kind: "economy",
      hist: -1,
      text:
        "The " +
        nm +
        " at " +
        c.name +
        " could be built: " +
        payText(cost) +
        ". " +
        "While it stands it gives " +
        gain +
        ", from " +
        c.name +
        "." +
        fk(),
      opts: [
        [
          "Build the " + nm + " at " + c.name + " (-" + payText(cost) + ")",
          () => {
            payNow(cost);
            c[kind] = 1;
            if (kind === "cam") c.camT = G.turn;
            return (
              "The " +
              nm +
              " at " +
              c.name +
              " is built: " +
              gain +
              ". The price: " +
              payText(cost) +
              "." +
              fk()
            );
          },
          cost,
        ],
        [
          "Not now: the " +
            nm +
            " at " +
            c.name +
            " waits " +
            DIST_WAIT +
            " turns",
          () => {
            (G.dd = G.dd || {})[id] = G.turn + DIST_WAIT;
            return (
              "The " +
              nm +
              " at " +
              c.name +
              " is put off; the offer comes back in " +
              DIST_WAIT +
              " turns." +
              fk()
            );
          },
        ],
      ],
    },
  };
}
const WON_GAIN = "+2 happy every turn";
function wonderRaise(nm, at, lm) {
  return () => {
    payNow(WON_COST);
    (G.wonders = G.wonders || []).push({ n: nm, k: "happy", at: at, lm: lm });
    G.lastWonder = G.turn;
    return (
      "Wonder raised: " +
      nm +
      " at " +
      at +
      ", " +
      WON_GAIN +
      ". The price: " +
      payText(WON_COST) +
      "." +
      fk()
    );
  };
}
function wonderOffer(pl) {
  const id = pl.id,
    wait = [
      "Not now: the offer for " +
        (pl.lm ? pl.lm.n : pl.nm) +
        " waits " +
        WONDER_GAP +
        " turns",
      () => {
        (G.dd = G.dd || {})[id] = G.turn + WONDER_GAP;
        G.lastWonder = G.turn;
        return (
          "The offer for " +
          (pl.lm ? pl.lm.n : pl.nm) +
          " is put off; it comes back in " +
          WONDER_GAP +
          " turns." +
          fk()
        );
      },
    ];
  if (pl.lm) {
    const many = pl.sites.length > 1;
    return {
      choice: {
        cid: id,
        kind: "economy",
        hist: -1,
        text:
          cap1(pl.lm.n) +
          " could rise " +
          (many
            ? "in one of your towns in the Magelang " +
              "and Yogyakarta area. You pick which one; the name then stays there for this game"
            : "at " + pl.sites[0]) +
          ": " +
          payText(WON_COST) +
          ". While it stands it gives " +
          WON_GAIN +
          ", from the wonder." +
          fk(),
        opts: pl.sites
          .map((s) => [
            "Raise " + pl.lm.n + " at " + s + " (-" + payText(WON_COST) + ")",
            wonderRaise(pl.lm.n, s, pl.lm.id),
            WON_COST,
          ])
          .concat([wait]),
      },
    };
  }
  return {
    choice: {
      cid: id,
      kind: "economy",
      hist: -1,
      text:
        "A wonder could rise at " +
        pl.at +
        ": " +
        pl.nm +
        ", for " +
        payText(WON_COST) +
        ". While it stands it gives " +
        WON_GAIN +
        ", from the wonder." +
        fk(),
      opts: [
        [
          "Raise " + pl.nm + " at " + pl.at + " (-" + payText(WON_COST) + ")",
          wonderRaise(pl.nm, pl.at),
          WON_COST,
        ],
        wait,
      ],
    },
  };
}
// The next wonder: a real landmark the realm can reach comes first, then typed wonders named by
// type, settlement and count, with no limit.
function wonderPlan(ok) {
  const raised = (id) => (G.wonders || []).some((w) => w.lm === id);
  for (const lm of LANDMARKS) {
    if (raised(lm.id) || (lm.fo && G.fic)) continue;
    const sites = lm.at.filter((s) => G.cities.some((c) => c.name === s));
    if (sites.length && ok("wonder-" + lm.id))
      return { id: "wonder-" + lm.id, lm: lm, sites: sites };
  }
  const cnt = (c) => (G.wonders || []).filter((w) => w.at === c.name).length;
  let best = G.cities[0];
  for (const c of G.cities) if (cnt(c) < cnt(best)) best = c;
  const n = cnt(best),
    id = "wonder-" + best.name + "-" + n;
  if (!ok(id)) return null;
  const ord =
    n >= WTYPES.length ? ORD[Math.floor(n / WTYPES.length)] || "later " : "";
  return {
    id: id,
    at: best.name,
    nm: "the " + ord + WTYPES[n % WTYPES.length] + " of " + best.name,
  };
}
// One offer at a time, only when the realm can pay it, and not again before its wait is over.
function districtCard() {
  if (!distLive() || !G.cities.length) return null;
  const dd = G.dd || {},
    ok = (id) => (dd[id] || 0) <= G.turn;
  for (const c of G.cities)
    if (!c.ind && ok("dist-ind-" + c.name) && canPay(IND_COST))
      return districtOffer("ind", c);
  for (const c of G.cities)
    if (!c.cam && ok("dist-cam-" + c.name) && canPay(CAM_COST))
      return districtOffer("cam", c);
  const gap = G.turn - (G.lastWonder === undefined ? -99 : G.lastWonder);
  if (gap >= WONDER_GAP && canPay(WON_COST)) {
    const pl = wonderPlan(ok);
    if (pl) return wonderOffer(pl);
  }
  return null;
}
function districtLines() {
  if (!distLive()) return "";
  const a = [];
  for (const c of G.cities) {
    if (c.ind)
      a.push("Industrial estate at " + c.name + " (+2 production every turn)");
    if (c.cam) a.push("Campus at " + c.name + " (+1 tech every 12 turns)");
  }
  for (const w of G.wonders || [])
    a.push(
      cap1(w.n) +
        " at " +
        w.at +
        " (+2 " +
        (w.k === "happy" ? "happy" : "tech") +
        " every turn)",
    );
  return a.length ? "Districts and wonders: " + a.join("; ") + "." : "";
}
