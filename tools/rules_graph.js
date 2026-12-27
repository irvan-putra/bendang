const { load } = require("./core_sim.js");
const vm = require("vm");

/** What the walk asks the game through: a real loaded core, or a stand-in a test hands in. */
function runtime(ctx) {
  return { ctx: ctx, run: (s) => vm.runInContext(s, ctx) };
}

function toCard(rt, tries = 400) {
  let g = 0;
  while (g++ < tries) {
    const G = rt.run("G");
    if (G.t >= 2023) return null;
    if (G.pending)
      return rt.run(
        "(()=>{const r=[];G.pending.opts.forEach((x,i)=>{if(!gateReason(x))r.push(i)});return r})()",
      );
    if (G.era === "early" || G.era === "colonial") {
      if (
        rt.run(
          "(()=>{if(expeditionState())return false;const ec=expeditionCard();if(!ec)return false;G.pending=withReturn(ec.choice);return true})()",
        )
      )
        continue;
    }
    rt.run("skipAhead()");
  }
  return null;
}
const DROP =
  "new Set(['dlog','note','exNote','fog','seen','seenCards','tl','hid','arr','look','pv','pending'])";
const KEY = (rt) =>
  rt.run(`JSON.stringify(G,(k,v)=>(${DROP}).has(k)?undefined:v)`);
const KEYR = (rt) =>
  rt.run(
    `JSON.stringify(G,(k,v)=>(${DROP}).has(k)?undefined:(typeof v==="number"?Math.round(v):v))`,
  );
const SNAP = (rt) =>
  rt.run(
    "JSON.stringify(G,(k,v)=>(k==='look'||k==='pv'||k==='pending')?undefined:v)",
  );
const REST = (rt, s) => {
  rt.ctx.__s = s;
  rt.run(
    "(()=>{const o=JSON.parse(__s);for(const k of Object.keys(G))delete G[k];Object.assign(G,o)})()",
  );
};
const INFO = (rt) =>
  rt.run(
    "({t:+G.t.toFixed(2),era:G.era,tech:+G.tech.toFixed(2),gold:Math.round(G.gold),food:Math.round(G.food),prod:Math.round(G.prod),happy:Math.round(G.happy),str:Math.round(G.str),id:(G.pending&&G.pending.cid)||null,txt:G.pending?G.pending.text.slice(0,60):null})",
  );
function expand(rt, nd, tries) {
  const out = [];
  for (const i of nd.opts) {
    REST(rt, nd.snap);
    // A snapshot is JSON, so a card still pending when it was taken comes back without the
    // functions its options run. The card is served again instead: its id goes back into the
    // done list as not done, and the server hands the same card back.
    if (nd.pend)
      rt.run(
        "G.dipDone = (G.dipDone || []).filter(function (x) { return x !== " +
          JSON.stringify(nd.pend) +
          "; })",
      );
    toCard(rt);
    rt.run("choose(" + i + ")");
    const snap = SNAP(rt);
    const o2 = toCard(rt, tries);
    if (o2 === null) {
      out.push({ i, end: true, info: INFO(rt), snap });
      continue;
    }
    out.push({
      i,
      snap,
      opts: o2,
      info: INFO(rt),
      k: KEY(rt),
      kr: KEYR(rt),
      pend: rt.run("(G.pending || {}).cid || null"),
    });
  }
  return out;
}
function main(argv, handed) {
  const MAXD = +argv[0] || 20,
    EXD = +argv[1] || 9,
    BEAM = +argv[2] || 200,
    TL = +argv[3] || 85000,
    TRIES = +argv[4] || 400;
  // A test hands in a game that answers for itself; a run loads the real one.
  const rt = handed || runtime(load(11));
  const run = rt.run;
  const t0 = Date.now();
  const REALM = run("KINGDOMS.findIndex(k=>k.name==='Srivijaya')");
  run("startGame(" + REALM + ")");
  const rootSnap = SNAP(rt);
  let open = toCard(rt);
  const root = {
    id: 0,
    d: 0,
    info: INFO(rt),
    snap: rootSnap,
    opts: open,
    pend: run("(G.pending || {}).cid || null"),
  };
  const nodes = [root],
    edges = [];
  let level = [root];
  const stats = [];
  // exhaustive with merging
  let nid = 1;
  for (let d = 1; d <= EXD; d++) {
    const seen = new Map(),
      seenR = new Set();
    let raw = 0,
      next = [];
    for (const nd of level) {
      REST(rt, nd.snap);
      toCard(rt);
      const ch = expand(rt, nd, TRIES);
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
      REST(rt, nd.snap);
      toCard(rt);
      for (const x of expand(rt, nd, TRIES)) {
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
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { main, toCard, expand, runtime };
