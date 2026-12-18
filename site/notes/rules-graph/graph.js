const { load } = require("../../../tools/core_sim.js");
const vm = require("vm");
const MAXD = +process.argv[2] || 20,
  EXD = +process.argv[3] || 9,
  BEAM = +process.argv[4] || 200,
  TL = +process.argv[5] || 85000,
  TRIES = +process.argv[6] || 400;
const c = load(11),
  run = (s) => vm.runInContext(s, c);
const t0 = Date.now();
const REALM = run("KINGDOMS.findIndex(k=>k.name==='Srivijaya')");
function toCard(tries = 400) {
  let g = 0;
  while (g++ < tries) {
    const G = run("G");
    if (G.t >= 2023) return null;
    if (G.pending)
      return run(
        "(()=>{const r=[];G.pending.opts.forEach((x,i)=>{if(!gateReason(x))r.push(i)});return r})()",
      );
    if (G.era === "early" || G.era === "colonial") {
      if (
        run(
          "(()=>{if(expeditionState())return false;const ec=expeditionCard();if(!ec)return false;G.pending=withReturn(ec.choice);return true})()",
        )
      )
        continue;
    }
    run("skipAhead()");
  }
  return null;
}
const DROP =
  "new Set(['dlog','note','exNote','fog','seen','seenCards','tl','hid','arr','look','pv','pending'])";
const KEY = () => run(`JSON.stringify(G,(k,v)=>(${DROP}).has(k)?undefined:v)`);
const KEYR = () =>
  run(
    `JSON.stringify(G,(k,v)=>(${DROP}).has(k)?undefined:(typeof v==="number"?Math.round(v):v))`,
  );
const SNAP = () =>
  run(
    "JSON.stringify(G,(k,v)=>(k==='look'||k==='pv'||k==='pending')?undefined:v)",
  );
const REST = (s) => {
  c.__s = s;
  run(
    "(()=>{const o=JSON.parse(__s);for(const k of Object.keys(G))delete G[k];Object.assign(G,o)})()",
  );
};
const INFO = () =>
  run(
    "({t:+G.t.toFixed(2),era:G.era,tech:+G.tech.toFixed(2),gold:Math.round(G.gold),food:Math.round(G.food),prod:Math.round(G.prod),happy:Math.round(G.happy),str:Math.round(G.str),id:(G.pending&&G.pending.cid)||null,txt:G.pending?G.pending.text.slice(0,60):null})",
  );
run("startGame(" + REALM + ")");
const rootSnap = SNAP();
let open = toCard();
const root = {
  id: 0,
  d: 0,
  info: INFO(),
  snap: rootSnap,
  opts: open,
  pend: run("(G.pending || {}).cid || null"),
};
const nodes = [root],
  edges = [];
let level = [root];
const stats = [];
function expand(nd, wantEdges) {
  const out = [];
  for (const i of nd.opts) {
    REST(nd.snap);
    // A snapshot is JSON, so a card still pending when it was taken comes back without the
    // functions its options run. The card is served again instead: its id goes back into the
    // done list as not done, and the server hands the same card back.
    if (nd.pend)
      run(
        "G.dipDone = (G.dipDone || []).filter(function (x) { return x !== " +
          JSON.stringify(nd.pend) +
          "; })",
      );
    toCard();
    run("choose(" + i + ")");
    const snap = SNAP();
    const o2 = toCard(TRIES);
    if (o2 === null) {
      out.push({ i, end: true, info: INFO(), snap });
      continue;
    }
    out.push({
      i,
      snap,
      opts: o2,
      info: INFO(),
      k: KEY(),
      kr: KEYR(),
      pend: run("(G.pending || {}).cid || null"),
    });
  }
  return out;
}
// exhaustive with merging
let nid = 1;
for (let d = 1; d <= EXD; d++) {
  const seen = new Map(),
    seenR = new Set();
  let raw = 0,
    next = [];
  for (const nd of level) {
    REST(nd.snap);
    toCard();
    const ch = expand(nd);
    for (const x of ch) {
      raw++;
      // An option that ends the game has no card to walk on from: it is counted and dropped.
      if (!x.end) {
        seenR.add(x.kr);
        let m = seen.get(x.k);
        if (!m) {
          m = {
            id: nid++,
            d,
            info: x.info,
            snap: x.snap,
            opts: x.opts,
            k: x.k,
            pend: x.pend,
          };
          seen.set(x.k, m);
          next.push(m);
          nodes.push(m);
        }
        edges.push([nd.id, m.id, x.i]);
      }
    }
  }
  level = next;
  stats.push({
    depth: d,
    raw,
    distinct: next.length,
    roundedDistinct: seenR.size,
    sec: +((Date.now() - t0) / 1000).toFixed(1),
  });
  console.log(JSON.stringify(stats[stats.length - 1]));
  if (Date.now() - t0 > TL * 0.6) {
    console.log("time stop exhaustive at", d);
    break;
  }
}
const exDepth = stats.length;
const exact = {
  depth: exDepth,
  maxTech: Math.max(...level.map((n) => n.info.tech)),
  minTech: Math.min(...level.map((n) => n.info.tech)),
  maxGold: Math.max(...level.map((n) => n.info.gold)),
  minGold: Math.min(...level.map((n) => n.info.gold)),
};
console.log("exact", JSON.stringify(exact));
// beam from exact-level, keyed on tech then gold
const out = {
  stats,
  exact,
  edges,
  nodes: nodes.map((n) => ({ id: n.id, d: n.d, info: n.info })),
  beam: [],
};
let bl = level
  .slice()
  .sort((a, b) => b.info.tech - a.info.tech || b.info.gold - a.info.gold)
  .slice(0, BEAM);
for (let d = exDepth + 1; d <= MAXD && Date.now() - t0 < TL; d++) {
  const seen = new Map();
  let raw = 0;
  for (const nd of bl) {
    REST(nd.snap);
    toCard();
    for (const x of expand(nd)) {
      raw++;
      if (x.end) continue;
      if (!seen.has(x.k))
        seen.set(x.k, {
          info: x.info,
          snap: x.snap,
          opts: x.opts,
          pend: x.pend,
        });
    }
  }
  let all = [...seen.values()];
  all.sort((a, b) => b.info.tech - a.info.tech || b.info.gold - a.info.gold);
  out.beam.push({
    depth: d,
    raw,
    distinct: all.length,
    kept: Math.min(BEAM, all.length),
    bestTech: all[0] && all[0].info.tech,
    bestGold: Math.max(...all.map((n) => n.info.gold)),
    t: all[0] && all[0].info.t,
    sec: +((Date.now() - t0) / 1000).toFixed(1),
  });
  console.log(JSON.stringify(out.beam[out.beam.length - 1]));
  bl = all.slice(0, BEAM);
}
const fs = require("fs"),
  path = require("path"),
  OUT =
    process.env.BENDANG_GRAPH_OUT ||
    path.join(require("os").tmpdir(), "bendang-graph");
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "graph.json"), JSON.stringify(out));
console.log("done", ((Date.now() - t0) / 1000).toFixed(0) + "s");
