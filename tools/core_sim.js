#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// Headless auto-play of bendang using the site rules core (the script files index.html loads,
// in order) only (no browser, no DOM).
// Same seeded RNG and policies as tools/balance_sim.py, so the two can be compared run for run.
//   node tools/core_sim.js run --games 4 --until 1650 --out /tmp/core.json
//   node tools/core_sim.js one Srivijaya 7 first 1650      (prints the per-step trace as JSON)
// Policies: random (any open button, in option order), first, last, doc (first, and set the
// documented budget split at every budget moment).
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { stepTurn } = require("./turn_step.js");
const HTML = fs.readFileSync(
  path.join(__dirname, "..", "site", "index.html"),
  "utf8",
);
// The game page files draw into the DOM; the headless core is the rules scripts only.
const PAGE_ONLY = ["permalink.js", "page-data.js", "page.js"];
const SCRIPTS = [...HTML.matchAll(/<script src="([a-z-]+\.js)"><\/script>/g)]
  .map((m) => m[1])
  .filter((f) => !PAGE_ONLY.includes(f));
const SRC = SCRIPTS.map((f) =>
  fs.readFileSync(path.join(__dirname, "..", "site", f), "utf8"),
).join("\n");

// Load site scripts into ctx: as separate named scripts under COVER, so c8 attributes
// lines to the real files; concatenated otherwise (same behavior, one compile).
function loadFiles(ctx, files) {
  if (process.env.COVER) {
    for (const f of files) {
      const p = path.join(__dirname, "..", "site", f);
      new vm.Script(fs.readFileSync(p, "utf8"), { filename: p }).runInContext(
        ctx,
      );
    }
  } else {
    vm.runInContext(
      files
        .map((f) =>
          fs.readFileSync(path.join(__dirname, "..", "site", f), "utf8"),
        )
        .join("\n"),
      ctx,
    );
  }
}

function load(seed) {
  const ctx = strykerContext({
    console,
    Math: Object.create(Math),
    Date,
    JSON,
    Map,
    Set,
    performance: { now: () => 0 },
  });
  let a = seed >>> 0;
  ctx.Math.random = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  if (process.env.COVER)
    // coverage run: each script as its own named file so c8 attributes lines; page-data.js
    // is pure map and world data (no DOM) and loads too, right where index.html puts it
    loadFiles(ctx, SCRIPTS.concat("page-data.js"));
  else vm.runInContext(SRC, ctx);
  // what-if runs (rebalance proposal)
  if (process.env.CORE_PATCH)
    vm.runInContext(fs.readFileSync(process.env.CORE_PATCH, "utf8"), ctx);
  return ctx;
}
const snapOf = (G) => ({
  t: +G.t.toFixed(1),
  era: G.era,
  gold: Math.round(G.gold),
  food: Math.round(G.food),
  prod: Math.round(G.prod),
  tech: Math.round(G.tech),
  str: Math.round(G.str),
  happy: Math.round(G.happy),
  cities: G.cities.length,
});

// Start a realm in the loaded scripts. One place, so every tool that plays a game finds the realm
// and starts it the same way; false when the name is not a realm, and then no game was started.
function startAt(run, realm) {
  const idx = run(
    "KINGDOMS.findIndex(k => k.name === " + JSON.stringify(realm) + ")",
  );
  if (idx < 0) return false;
  run("startGame(" + idx + ")");
  return true;
}
// The pair a play loop asks the scripts through: opts can hand its own run and random, so a test
// can answer the scripts instead of a real realm and every way a game can end can be reached on
// purpose; otherwise the rules core is loaded fresh at this seed.
function runner(seed, opts) {
  if (opts && opts.run) return { run: opts.run, random: opts.random };
  const c = load(seed);
  return {
    run: (s) => vm.runInContext(s, c),
    random: () => c.Math.random(),
  };
}
function play(realm, seed, policy, until, trace, opts) {
  const { run, random } = runner(seed, opts);
  if (!startAt(run, realm)) return { error: "no realm " + realm };
  // The page saves as soon as the game starts (gameBar calls saveGame, which stamps the format
  // number). Stamp it here too, so the final state has the same keys in the same order.
  run("G.sv = SAVE_FORMAT");
  const out = {
    realm,
    seed,
    policy,
    snaps: {},
    gates: {},
    cards: 0,
    steps: [],
  };
  const marks = process.env.MARKS
    ? process.env.MARKS.split(",").map(Number)
    : [1602, 1950, 2023];
  // FAR_AT=<turn> founds one settlement on a tile with no land for the realm at that turn, so the
  // no-land yield can be measured against a walk without it (site/notes/far-settlement-rules, Z4).
  const farAt = +(process.env.FAR_AT || 0);
  let guard = 0;
  while (guard++ < 12000) {
    const G = run("G"),
      t = G.t;
    if (farAt && !out.far && t >= farAt) {
      out.far = run(
        "(()=>{ for (let i = WR.n0; i < WR.count; i++) if (!WR.yieldOf(i)) return i; return -1; })()",
      );
      if (out.far > 0)
        run(
          "G.cities.push({ hex: null, tile: " +
            out.far +
            ", name: 'Ice camp', pop: 1 })",
        );
    }
    for (const m of marks)
      if (t >= m && !out.snaps[m]) out.snaps[m] = snapOf(G);
    if (t >= until) break;
    if (G.pending) {
      out.cards++;
      {
        const cid = G.pending.cid || "",
          // Antarctic station counts
          A = (out.ant = out.ant || {
            offers: 0,
            sailed: 0,
            reports: 0,
            lost: 0,
            firstT: null,
          });
        if (/^ant_offer/.test(cid)) A.offers++;
        else if (/^ant_rep/.test(cid)) A.reports++;
        else if (/^ant_lost/.test(cid)) A.lost++;
      }
      const opts = G.pending.opts,
        open = [];
      if (process.env.LABELS)
        (out.labels = out.labels || []).push(
          (G.pending.cid || "") + " :: " + opts.map((o) => o[0]).join(" | "),
        );
      opts.forEach((o, i) => {
        const dis = !!run("gateReason(G.pending.opts[" + i + "])");
        const lab = opts[i][0],
          soft = /costs \d+ more money/.test(lab);
        if (opts[i][2] || soft) {
          const key = lab.replace(/\s*\(.*$/, ""),
            g = (out.gates[key] = out.gates[key] || {
              offered: 0,
              disabled: 0,
              soft: 0,
            });
          g.offered++;
          if (dis) g.disabled++;
          if (soft) g.soft++;
        }
        if (!dis) open.push(i);
      });
      if (!open.length) {
        out.stuck = snapOf(G);
        break;
      }
      // The far-founding policy (#7): take a far shore or a shore with no land when the card
      // offers one, and the documented option otherwise. "faroff" is the same policy with the far
      // option never taken, so the two arms differ in that choice alone.
      const farOpen = open.filter((i) =>
        /^Encourage settlers (across the sea|onto)/.test(opts[i][0]),
      );
      // Both arms step into the fictional era, which is the only era where a shore beyond the
      // realm can be sailed to; the far arm also takes the far shore when one is offered, and the
      // faroff arm never does. That single choice is the difference between them.
      const ficOpen = open.filter((i) =>
        /^Step into the story/.test(opts[i][0]),
      );
      let i;
      if (policy === "far" || policy === "faroff") {
        // At most one far founding a decade: a policy that took every offer founded 176 towns in
        // one game and took 73 seconds, which is neither a plausible player nor a measurement.
        const lastFar = out.lastFarT == null ? -99 : out.lastFarT,
          nonFar = open.filter((x) => farOpen.indexOf(x) < 0);
        if (ficOpen.length) i = ficOpen[0];
        else if (policy === "far" && farOpen.length && G.t - lastFar >= 10) {
          i = farOpen[0];
          out.lastFarT = G.t;
        } else i = nonFar.length ? nonFar[0] : open[0];
        if (i === farOpen[0]) out.farFounded = (out.farFounded || 0) + 1;
      } else if (policy === "first" || policy === "doc") i = open[0];
      else if (policy === "last") i = open[open.length - 1];
      else i = open[Math.floor(random() * open.length)];
      if (/^ant_offer/.test(G.pending.cid || "") && i === 0) {
        out.ant.sailed++;
        if (out.ant.firstT == null) out.ant.firstT = +G.t.toFixed(1);
      }
      run("choose(" + i + ")");
      if (trace) out.steps.push(i);
      // A pick that leaves the clock where it was is answered the way a player answers it: with the
      // game's own Advance. Without this, a card the realm can reopen at the same year (the
      // expedition card, whose first open row is a row that refuses for want of stores) is served
      // again and again and the clock never moves: Perlak sat at 1839.6 for the whole 12000-step
      // guard, which is why the coverage slice ran past every time limit. The count is kept, so a
      // row that changes nothing is still visible in the measurement rather than silently stepped
      // over, and the press is only made when no card is open and no budget bar is open, because
      // Advance must never skip a card a player has not answered or lock a split a player is
      // setting: pressing it with the bar open is what made the documented arm pay the penalty the
      // documented split is supposed to avoid.
      // G is the live game object, so its own fields answer this without another script: the
      // checker tests pin the exact sequence the sim asks for, and a new question there is a
      // change to what is measured, not just to how it is measured.
      stepTurn({
        run,
        answered: t,
        barBlocksAdvance: true,
        onNoMove: () => {
          out.noMove = (out.noMove || 0) + 1;
        },
      });
      continue;
    }
    // The page shows the expedition button in the early and colonial eras and again in the
    // fictional era, which is the only one where the world map is drawn (#7); the sim follows it.
    // Only an Advance is a step: an expedition that opened a card starts the loop again, as it did
    // when this was a `continue`, and the trace says nothing about it.
    if (
      stepTurn({
        run,
        expeditionEra: () => G.era === "early" || G.era === "colonial" || G.fic,
        doc: policy === "doc",
      }) === "advance" &&
      trace
    )
      out.steps.push("a" + G.t.toFixed(3));
  }
  out.final = snapOf(run("G"));
  out.hash = run(
    "JSON.stringify(G, (k, v) => (k === 'look' || k === 'pv') ? undefined : v)",
  );
  return out;
}
module.exports = { main, play, load, loadFiles, startAt, runner };

function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === "one") {
    const [realm, seed, policy, until] = rest;
    const r = play(realm, +seed, policy, +until, true);
    console.log(JSON.stringify(r));
  } else if (cmd === "run") {
    const get = (k, d) => {
      const i = rest.indexOf("--" + k);
      return i < 0 ? d : rest[i + 1];
    };
    const games = +get("games", 4),
      until = +get("until", 1650),
      outp = get("out", "/tmp/core.json"),
      seed0 = +get("seed0", 1000);
    const only = get("realm", null),
      pols = get("policy", "random,first,last").split(",");
    const ctx = load(1),
      realms = vm
        .runInContext("KINGDOMS.filter(k => !k.nostart).map(k => k.name)", ctx)
        .filter((r) => !only || only.split(",").includes(r));
    const res = [],
      t0 = Date.now();
    for (const realm of realms)
      for (const policy of pols)
        for (let s = 0; s < games; s++) {
          const r = play(realm, seed0 + s, policy, until, false);
          delete r.steps;
          delete r.hash;
          res.push(r);
        }
    fs.writeFileSync(outp, JSON.stringify(res));
    console.log(
      res.length +
        " games in " +
        ((Date.now() - t0) / 1000).toFixed(1) +
        " s -> " +
        outp,
    );
  }
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
