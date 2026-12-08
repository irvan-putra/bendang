// bendang rules core: districts and wonders (modern and fictional eras). Irvan's choices of
// 8 Dec 2026 (Kaji bendang/districts-wonders-review): an Industrial estate and a Campus can
// each be built once per settlement; wonders are cards with a production-plus-money price.
// Prices and effects are his: Industrial estate 300 production + 10 money, +2 production every
// turn; Campus 300 production, +1 tech every 12 turns; wonder 600 production + 10 money, +2 on
// its stock every turn (design settings, labeled on Details). One wonder per 12 turns, six in
// all.
const IND_COST = {prod: 300, gold: 10}, CAM_COST = {prod: 300};
const WON_COST = {prod: 600, gold: 10};
const DIST_WAIT = 12, WONDER_GAP = 12;
// Placeholder names, not documented landmarks (real ones wait for sourced dates).
const WONDERS = [
  {n: "the Grand Hall", k: "happy"}, {n: "the National Observatory", k: "tech"},
  {n: "the Festival Square", k: "happy"}, {n: "the Institute of Science", k: "tech"},
  {n: "the Memorial Garden", k: "happy"}, {n: "the Founders' Gate", k: "happy"}
];
function distLive() { return G.era === "modern" || G.fic; }
function industrialCount() {
  return distLive() ? G.cities.filter(c => c.ind).length : 0;
}
function wonderCount(k) { return (G.wonders || []).filter(w => w.k === k).length; }
function cap1(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
// Per turn effects, called once from endTurn.
function districtTurn() {
  if (!distLive()) return;
  for (const c of G.cities) if (c.cam && G.turn - (c.camT || 0) >= DIST_WAIT) {
    c.camT = G.turn; G.tech = Math.min(100, G.tech + 1);
  }
  const t = wonderCount("tech"), h = wonderCount("happy");
  if (t) G.tech = Math.min(100, G.tech + 2 * t);
  if (h) G.happy = Math.min(100, G.happy + 2 * h);
}
function canPay(x) { return Object.keys(x).every(k => Math.round(G[k] || 0) >= x[k]); }
function payText(x) {
  return Object.keys(x).map(k => x[k] + " " + COST_NAME[k]).join(" and ");
}
function payNow(x) { for (const k in x) G[k] = Math.max(0, G[k] - x[k]); }
function fk() { return G.fic ? " A fictional story, not real history." : ""; }
function districtOffer(kind, c) {
  const nm = kind === "ind" ? "Industrial estate" : "Campus",
    cost = kind === "ind" ? IND_COST : CAM_COST,
    gain = kind === "ind" ? "+2 production every turn" : "+1 tech every 12 turns",
    id = "dist-" + kind + "-" + c.name;
  return {choice: {cid: id, kind: "economy", hist: -1,
    text: "The " + nm + " at " + c.name + " could be built: " + payText(cost) + ". " +
      "While it stands it gives " + gain + ", from " + c.name + "." + fk(),
    opts: [["Build the " + nm + " at " + c.name + " (-" + payText(cost) + ")", () => {
      payNow(cost); c[kind] = 1; if (kind === "cam") c.camT = G.turn;
      return "The " + nm + " at " + c.name + " is built: " + gain + ". The price: " +
        payText(cost) + "." + fk();
    }, cost],
    ["Not now: the " + nm + " at " + c.name + " waits " + DIST_WAIT + " turns", () => {
      (G.dd = G.dd || {})[id] = G.turn + DIST_WAIT;
      return "The " + nm + " at " + c.name + " is put off; the offer comes back in " +
        DIST_WAIT + " turns." + fk();
    }]]}};
}
function wonderOffer(w) {
  const gain = w.k === "happy" ? "+2 happy every turn" : "+2 tech every turn",
    id = "wonder-" + (G.wonders || []).length, at = G.cities[0].name;
  return {choice: {cid: id, kind: "economy", hist: -1,
    text: "A wonder could rise at " + at + ": " + w.n + ", for " + payText(WON_COST) +
      ". While it stands it gives " + gain + ", from the wonder." + fk(),
    opts: [["Raise " + w.n + " at " + at + " (-" + payText(WON_COST) + ")", () => {
      payNow(WON_COST); (G.wonders = G.wonders || []).push({n: w.n, k: w.k, at: at});
      G.lastWonder = G.turn;
      return "Wonder raised: " + w.n + " at " + at + ", " + gain + ". The price: " +
        payText(WON_COST) + "." + fk();
    }, WON_COST],
    ["Not now: " + w.n + " waits " + WONDER_GAP + " turns", () => {
      (G.dd = G.dd || {})[id] = G.turn + WONDER_GAP; G.lastWonder = G.turn;
      return cap1(w.n) + " is put off; the offer comes back in " + WONDER_GAP +
        " turns." + fk();
    }]]}};
}
// One offer at a time, only when the realm can pay it, and not again before its wait is over.
function districtCard() {
  if (!distLive() || !G.cities.length) return null;
  const dd = G.dd || {}, ok = id => (dd[id] || 0) <= G.turn;
  for (const c of G.cities) if (!c.ind && ok("dist-ind-" + c.name) && canPay(IND_COST))
    return districtOffer("ind", c);
  for (const c of G.cities) if (!c.cam && ok("dist-cam-" + c.name) && canPay(CAM_COST))
    return districtOffer("cam", c);
  const won = (G.wonders || []).length,
    gap = G.turn - (G.lastWonder === undefined ? -99 : G.lastWonder);
  if (won < WONDERS.length && gap >= WONDER_GAP && ok("wonder-" + won) && canPay(WON_COST))
    return wonderOffer(WONDERS[won]);
  return null;
}
function districtLines() {
  if (!distLive()) return "";
  const a = [];
  for (const c of G.cities) {
    if (c.ind) a.push("Industrial estate at " + c.name + " (+2 production every turn)");
    if (c.cam) a.push("Campus at " + c.name + " (+1 tech every 12 turns)");
  }
  for (const w of (G.wonders || [])) a.push(cap1(w.n) + " at " + w.at + " (+2 " +
    (w.k === "happy" ? "happy" : "tech") + " every turn)");
  return a.length ? "Districts and wonders: " + a.join("; ") + "." : "";
}
