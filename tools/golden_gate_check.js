#!/usr/bin/env node
// Golden-path walk. The golden-border option of a card (G.pending.hist) is the documented one and
// must never be a disabled or unusable button. This plays seeded games on the rules core, always
// taking the documented option when it is open, and at every card checks that option:
//   real     : disabled by gateReason() with the real stats in that game
//   zero     : disabled when money, food, production, tech and strength are all 0
//   full     : disabled when every meter is high (caps such as "Depots 6 or more")
//   broken   : open, but choose() refuses it, or taking it throws or leaves a meter not finite
// tools/golden_known.json is only the list of offenders expected today (printed as "expected"
// in the
// report). It is not an exemption: the check FAILS while any offender exists. Run: node
// tools/golden_gate_check.js [--update] [--games 2]
const vm = require("vm"),
  fs = require("fs"),
  path = require("path");
const { load } = require("./core_sim.js");
const KNOWN = path.join(__dirname, "golden_known.json");
const METERS = ["gold", "food", "prod", "tech", "str"];
function walk(games, until) {
  const found = {},
    stats = { games: 0, cards: 0, documented: 0 };
  const note = (key, how, detail) => {
    found[key] = found[key] || { how: {}, detail };
    found[key].how[how] = 1;
  };
  const realms = vm.runInContext(
    "KINGDOMS.filter(k => !k.nostart).map(k => k.name)",
    load(1),
  );
  for (const realm of realms)
    for (let s = 0; s < games; s++) {
      const c = load(100 + s),
        run = (x) => vm.runInContext(x, c);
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
function check(games = 2, until = 2100) {
  const r = walk(games, until);
  let known = [];
  try {
    known = JSON.parse(fs.readFileSync(KNOWN, "utf8"));
  } catch (_) {}
  const keys = Object.keys(r.found),
    fresh = keys.filter((k) => !known.includes(k));
  const gone = known.filter((k) => !keys.includes(k));
  return { stats: r.stats, found: r.found, keys, known, fresh, gone };
}
module.exports = { check, KNOWN };
if (require.main === module) {
  const get = (k, d) => {
    const i = process.argv.indexOf("--" + k);
    return i < 0 ? d : process.argv[i + 1];
  };
  const r = check(+get("games", 2), +get("until", 2100));
  console.log(
    "walked " +
      r.stats.games +
      " games, " +
      r.stats.cards +
      " cards, " +
      r.stats.documented +
      " with a documented option",
  );
  for (const k of r.keys)
    console.log(
      (r.fresh.includes(k) ? "NEW      " : "expected ") +
        k +
        "  [" +
        Object.keys(r.found[k].how).join(",") +
        "]  " +
        r.found[k].detail,
    );
  if (process.argv.includes("--update")) {
    fs.writeFileSync(KNOWN, JSON.stringify(r.keys.sort(), null, 1) + "\n");
    console.log("wrote " + r.keys.length + " known offenders");
    process.exit(0);
  }
  console.log(
    r.keys.length +
      " offenders (" +
      r.fresh.length +
      " not on the expected list)" +
      (r.keys.length ? ": FAIL" : ": ok"),
  );
  process.exit(r.keys.length ? 1 : 0);
}
