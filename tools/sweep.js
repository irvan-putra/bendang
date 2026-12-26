#!/usr/bin/env node
// Large seeded sweep of the rules core (no browser). Many realms x policies x seeds, to 2200.
//   node tools/sweep.js --shard 0 --of 2 --games 60 --out /tmp/sw0.json
// Records, per run: ending reached (or not), stuck state (no open button), invariant breaks
// (non-finite or out-of-range meters), exceptions, and whether the step guard ran out.
const fs = require("fs"),
  vm = require("vm");
const { load, startAt, runner } = require("./core_sim.js");
function costOf(lab) {
  const m = /\(-(\d+) money/.exec(lab);
  return m ? +m[1] : 0;
}
function pick(policy, open, opts, rnd, hist) {
  if (policy === "strict")
    return hist != null && hist >= 0 && open.includes(hist) ? hist : open[0];
  if (policy === "first" || policy === "doc") return open[0];
  if (policy === "last") return open[open.length - 1];
  if (policy === "random") return open[Math.floor(rnd() * open.length)];
  if (policy === "mix70f")
    return rnd() < 0.7 ? open[0] : open[Math.floor(rnd() * open.length)];
  if (policy === "mix70l")
    return rnd() < 0.7
      ? open[open.length - 1]
      : open[Math.floor(rnd() * open.length)];
  const cs = open.map((i) => costOf(opts[i][0]));
  const best = policy === "cheap" ? Math.min(...cs) : Math.max(...cs);
  return open[cs.indexOf(best)];
}
function inv(G) {
  for (const k of ["gold", "food", "prod", "tech", "str", "happy"])
    if (!Number.isFinite(G[k])) return k + " not finite";
  if (G.happy < -1e-9 || G.happy > 100 + 1e-9)
    return "happy out of range " + G.happy;
  if (G.str < -1e-9 || G.str > 100 + 1e-9) return "str out of range " + G.str;
  if (G.food < -1e-9) return "food negative " + G.food;
  for (const c of G.cities || [])
    if (!Number.isFinite(c.pop) || c.pop < 0) return "city pop bad " + c.pop;
  return null;
}
// opts.run answers the scripts and opts.random draws the picks, so a test can script a run and
// reach the endings a real game only reaches by chance.
function play(realm, seed, policy, opts) {
  const until = opts && opts.until ? opts.until : 2200;
  const { run, random } = runner(seed, opts);
  if (!startAt(run, realm)) throw new Error("no realm " + realm);
  const out = { realm, seed, policy, cards: 0 };
  let guard = 0;
  try {
    while (guard++ < 30000) {
      const G = run("G");
      if (!out.inv) {
        const v = inv(G);
        if (v) {
          out.inv = v;
          out.invT = +G.t.toFixed(1);
        }
      }
      if (G.ended) {
        out.ended = G.ended;
        break;
      }
      if (G.t >= until) break;
      if (G.pending) {
        out.cards++;
        const opts = G.pending.opts,
          open = [];
        opts.forEach((o, i) => {
          if (!run("gateReason(G.pending.opts[" + i + "])")) open.push(i);
        });
        if (!open.length) {
          out.stuck = {
            t: +G.t.toFixed(1),
            gold: Math.round(G.gold),
            text: String(G.pending.text || "").slice(0, 60),
          };
          break;
        }
        const tBefore = G.t;
        run("choose(" + pick(policy, open, opts, random, G.pending.hist) + ")");
        // A pick that leaves the clock where it was is answered the way a player answers it: with
        // the game's own Advance, and only when no card and no budget bar are open, so Advance
        // never skips a card nobody answered or locks a split a player is setting. Without it a
        // card the realm can reopen at the same year (the expedition card, whose first open row is
        // a row that refuses for want of stores) is served again and again and this loop runs to
        // its guard instead of finishing the game. The count is kept per run, so a row that
        // changes nothing is visible in the sweep rather than silently stepped over.
        if (!G.pending && !G.bOpen && G.t === tBefore) {
          out.noMove = (out.noMove || 0) + 1;
          run("skipAhead()");
        }
        continue;
      }
      if (G.era === "early" || G.era === "colonial") {
        const opened = run(
          "(()=>{ if (expeditionState()) return false; const ec = expeditionCard(); " +
            "if (!ec) return false; G.pending = withReturn(ec.choice); return " +
            "true; })()",
        );
        if (opened) continue;
      }
      if (policy === "doc")
        run(
          "if (G.bOpen && budgetDoc()) G.budget = Object.assign({}, budgetDoc())",
        );
      run("skipAhead()");
    }
    if (guard >= 30000) out.guardOut = true;
  } catch (e) {
    out.err = String(e && e.message).slice(0, 120);
  }
  const G = run("G");
  out.t = +G.t.toFixed(1);
  out.era = G.era;
  out.fic = !!G.fic;
  out.cities = G.cities.length;
  return out;
}
/**
 * The sweep as a program: the arguments, then the realms, policies and seeds they name. The loader
 * and the play are arguments too, so a test can hand in a realm list and a run of its own and read
 * the jobs the arguments make.
 * @param {string[]} argv the command line, without the interpreter and the script
 * @param {{load?: Function, play?: Function, log?: Function}} [o]
 */
function cli(argv, o) {
  const deps = Object.assign({ load, play, log: console.log }, o);
  const get = (k, d) => {
    const i = argv.indexOf("--" + k);
    return i < 0 ? d : argv[i + 1];
  };
  const shard = +get("shard", 0),
    of = +get("of", 1),
    games = +get("games", 20),
    until = +get("until", 2200);
  const seed0 = +get("seed0", 5000),
    outp = get("out", "/tmp/sweep.json");
  const POL = get(
    "policy",
    "first,last,random,mix70f,mix70l,cheap,rich,doc,strict",
  ).split(",");
  const ctx = deps.load(1);
  const realms = vm.runInContext(
    "KINGDOMS.filter(k => !k.nostart).map(k => k.name)",
    ctx,
  );
  const jobs = [];
  for (const r of realms)
    for (const p of POL)
      for (let s = 0; s < games; s++) jobs.push([r, seed0 + s, p]);
  const mine = jobs.filter((_, i) => i % of === shard),
    res = [],
    t0 = Date.now();
  for (const j of mine) res.push(deps.play(j[0], j[1], j[2], { until }));
  fs.writeFileSync(outp, JSON.stringify(res));
  deps.log(
    shard +
      ": " +
      res.length +
      " runs in " +
      ((Date.now() - t0) / 1000).toFixed(0) +
      " s",
  );
  return res;
}

module.exports = { play, pick, inv, costOf, cli };
if (require.main === module) cli(process.argv.slice(2));
