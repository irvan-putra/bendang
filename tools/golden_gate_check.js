#!/usr/bin/env node
// Golden-path walk. The golden-border option of a card (G.pending.hist) is the documented one and
// must never be a disabled or unusable button. This plays seeded games on the rules core, always
// taking the documented option when it is open, and at every card checks that option:
//   real     : disabled by gateReason() with the real stats in that game
//   zero     : disabled when money, food, production, tech and strength are all 0
//   full     : disabled when every meter is high (caps such as "Depots 6 or more")
//   broken   : open, but choose() refuses it, or taking it throws or leaves a meter not finite
// KNOWN below is the list of offenders that already exist today. It is a baseline, not an
// exemption: the check fails when an offender turns up that is not on it, and it fails when an
// entry on it is fixed but not dropped, so the list cannot quietly rot. --update rewrites the
// list in this file. Run: node tools/golden_gate_check.js [--update] [--games 2]
const vm = require("vm"),
  fs = require("fs");
const { load } = require("./core_sim.js");
const KNOWN = [
  "ac1629|0",
  "ba1072|0",
  "bal2012|0",
  "biak1|0",
  "biak2|0",
  "biak3|0",
  "cap2022|0",
  "cn235_1983|0",
  "crisis2040|0",
  "crisis2050|0",
  "crisis2070|0",
  "crisis2080|0",
  "de1521|0",
  "expedition|0",
  "ga1593|0",
  "go_today|0",
  "kartika1964|0",
  "ku_today|0",
  "lapan1963|0",
  "me842|0",
  "me909|0",
  "ms1628|0",
  "n250_1995|0",
  "nw1628-bali|0",
  "nw1628-gowa|0",
  "nw1628-kutai|0",
  "nw1628-raja|0",
  "nw1628-ternate|0",
  "nw1629-bali|0",
  "nw1629-gowa|0",
  "nw1629-kutai|0",
  "nw1629-raja|0",
  "nw1629-ternate|0",
  "pa1297|0",
  "pa1527|0",
  "pa_today|0",
  "palapa1976|0",
  "pj_today|0",
  "ra1500|0",
  "ra1705|0",
  "raja2023|0",
  "sr1025|0",
  "sr1275|0",
  "te1575|0",
  "te1606|0",
  "tt_today|0",
  "tubsat2007|0",
];
const METERS = ["gold", "food", "prod", "tech", "str"];
function walk(games, until, opts) {
  const o = Object.assign(
    { load, runIn: (ctx, src) => vm.runInContext(src, ctx) },
    opts,
  );
  const found = {},
    stats = { games: 0, cards: 0, documented: 0 };
  const note = (key, how, detail) => {
    found[key] = found[key] || { how: {}, detail };
    found[key].how[how] = 1;
  };
  const realms = o.runIn(
    o.load(1),
    "KINGDOMS.filter(k => !k.nostart).map(k => k.name)",
  );
  for (const realm of realms)
    for (let s = 0; s < games; s++) {
      const c = o.load(100 + s),
        run = (x) => o.runIn(c, x);
      run(
        "startGame(KINGDOMS.findIndex(k => k.name === " +
          JSON.stringify(realm) +
          "))",
      );
      stats.games++;
      for (let guard = 0; guard < 30000; guard++) {
        const G = run("G");
        if (G.ended || G.t >= until) break;
        if (G.pending) {
          stats.cards++;
          const h = G.pending.hist,
            p = G.pending;
          const open = [];
          p.opts.forEach((o, i) => {
            if (!run("gateReason(G.pending.opts[" + i + "])")) open.push(i);
          });
          if (!open.length) {
            note((p.cid || "card") + "|no-open-option", "broken", realm);
            break;
          }
          let pick = open[0];
          if (h != null && h >= 0 && p.opts[h]) {
            stats.documented++;
            const key = (p.exp || !p.cid ? "expedition" : p.cid) + "|" + h;
            const label = p.opts[h][0];
            const probe = (v) =>
              run(
                "(() => { const s = {}; for (const k of " +
                  JSON.stringify(METERS) +
                  ") { s[k] = G[k]; G[k] = " +
                  v +
                  "; } if (" +
                  v +
                  " > 0) { G.happy = 100; G.depots = 9; } const r = gateReason(G.pending.opts[" +
                  h +
                  "]); for (const k in s) G[k] = s[k]; return r; })()",
              );
            const real = run("gateReason(G.pending.opts[" + h + "])");
            if (real) note(key, "real", label);
            else {
              pick = h;
              const z = probe(0);
              if (z) note(key, "zero", label);
              const f = probe(500);
              if (f) note(key, "full", label);
            }
          }
          try {
            if (!run("choose(" + pick + ")"))
              note(
                (p.cid || "card") + "|" + pick,
                "broken",
                "choose() refused an open option",
              );
            else
              for (const k of METERS)
                if (!Number.isFinite(run("G." + k)))
                  note(
                    (p.cid || "card") + "|" + pick,
                    "broken",
                    k + " not finite",
                  );
          } catch (e) {
            note(
              (p.cid || "card") + "|" + pick,
              "broken",
              "threw: " + String(e.message).slice(0, 60),
            );
            break;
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
        run("skipAhead()");
      }
    }
  return { found, stats };
}
function check(games = 2, until = 2100, opts) {
  const r = walk(games, until, opts);
  const known = KNOWN;
  const keys = Object.keys(r.found),
    fresh = keys.filter((k) => !known.includes(k));
  const gone = known.filter((k) => !keys.includes(k));
  return { stats: r.stats, found: r.found, keys, known, fresh, gone };
}

/**
 * The command line entry: print the walk, optionally rewrite the KNOWN list in this file, and
 * return the exit code. Takes its file and its printing so a test can run it on a copy.
 * @param {string[]} argv
 * @param {{file?: string, log?: Function, read?: Function, write?: Function, check?: Function}} [opts]
 */
function cli(argv, opts) {
  const o = Object.assign(
    {
      file: __filename,
      log: console.log,
      read: fs.readFileSync,
      write: fs.writeFileSync,
    },
    opts,
  );
  const get = (k, d) => {
    const i = argv.indexOf("--" + k);
    return i < 0 ? d : argv[i + 1];
  };
  const r = (o.check || check)(+get("games", 2), +get("until", 2100), o.walk);
  o.log(
    "walked " +
      r.stats.games +
      " games, " +
      r.stats.cards +
      " cards, " +
      r.stats.documented +
      " with a documented option",
  );
  for (const k of r.keys)
    o.log(
      (r.fresh.includes(k) ? "NEW      " : "expected ") +
        k +
        "  [" +
        Object.keys(r.found[k].how).join(",") +
        "]  " +
        r.found[k].detail,
    );
  if (argv.includes("--update")) {
    const src = o.read(o.file, "utf8"),
      next = src.replace(
        /const KNOWN = \[[\s\S]*?\n\];/,
        "const KNOWN = [\n" +
          r.keys
            .sort()
            .map((k) => "  " + JSON.stringify(k) + ",")
            .join("\n") +
          "\n];",
      );
    o.write(o.file, next);
    o.log("wrote " + r.keys.length + " known offenders into this file");
    return 0;
  }
  for (const k of r.gone)
    o.log("listed but no longer an offender, drop it: " + k);
  o.log(
    r.keys.length +
      " offenders, " +
      r.fresh.length +
      " new, " +
      r.gone.length +
      " listed but gone: " +
      (r.fresh.length || r.gone.length ? "FAIL" : "ok"),
  );
  return r.fresh.length || r.gone.length ? 1 : 0;
}

module.exports = { check, KNOWN, cli, walk };
if (require.main === module) process.exit(cli(process.argv.slice(2)));
