#!/usr/bin/env node
// The golden path stays walkable. A card's documented option (G.pending.hist) is the one the
// golden border marks, and the scripted playthrough takes it on every card. Since 24 December 2026
// no option is carried past its own gate ("no exception please", then "not only Raja Ampat"), so
// the documented row is disabled like any other when its stock is short. This check is what keeps
// that from making the walk unwalkable: the documented option has to be one the game can actually
// offer, and where it is not, the fix is the balance or the card's own numbers, never an exception
// in the gate.
//
// This plays seeded games on the rules core, always taking the documented option, and fails when
// any card breaks that:
//   real     : the documented option is greyed by gateReason() with the real stats in that game
//   full     : greyed when every meter is high (caps such as "Depots 6 or more")
//   broken   : open, but choose() refuses it, or taking it throws or leaves a meter not finite
//
// There is no allowlist and no writer: any offender fails the run, and the check has no flag that
// can record one. To see it fail, make a documented option greyed (give a card's documented
// option a gate that can be unmet) and run it:
//   node tools/golden_gate_check.js --games 1
// The card id, its label and the class above are printed, and the exit code is 1.
//
// Run: node tools/golden_gate_check.js [--games N] [--until YEAR]
const vm = require("vm");
const { load } = require("./core_sim.js");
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
          // The row the player taps first is the first row the card draws, which is not the
          // first option the card built: the drawn order is G.pending.order (harbor row, then
          // nearest first). Taking build order here reached for the longest voyage.
          const ord =
            Array.isArray(p.order) && p.order.length === p.opts.length
              ? p.order
              : null;
          let pick = ord ? ord.find((i) => open.includes(i)) : open[0];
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
              // The zero arm stood here: it greyed the documented option with every meter at 0,
              // which proved the 18 Dec promise that no state could grey it. Irvan repealed that
              // promise on 24 Dec 2026 ("no exception please", then "not only Raja Ampat"), and
              // with it the arm: at 0 money a documented option that costs money is greyed by
              // design, so keeping the arm would force every documented option to be free, which
              // he never asked for. The full arm stays, because it is what catches a cap set below
              // what the documented path reaches.
              const f = probe(500);
              if (f) note(key, "full", label);
            }
          }
          const t0 = G.t;
          try {
            if (!run("choose(" + pick + ")"))
              note(
                (p.cid || "card") + "|" + pick,
                "broken",
                "choose() refused an open option",
              );
            else {
              for (const k of METERS)
                if (!Number.isFinite(run("G." + k)))
                  note(
                    (p.cid || "card") + "|" + pick,
                    "broken",
                    k + " not finite",
                  );
            }
          } catch (e) {
            note(
              (p.cid || "card") + "|" + pick,
              "broken",
              "threw: " + String(e.message).slice(0, 60),
            );
            break;
          }
          // The documented join puts the ground it names on the map, once it has been taken. A
          // documented option that opens and can be pressed is not enough: the place the card
          // names has to be there afterwards, or the card is prose (Irvan, 25 December 2026).
          if (
            p.cid === "status:srivijaya680s" &&
            h != null &&
            pick === h &&
            !run('G.cities.some(c => c.name === "Melayu")')
          )
            note(
              "status:srivijaya680s|place-missing",
              "broken",
              "Melayu is not on the map after the documented join",
            );
          // Answering a card never moves the clock by itself: the next thing a player presses is
          // Advance, and Advance is skipAhead(), the button's own handler in site/page.js. The
          // walk presses it, so every clock move here comes from a press a player makes. A modern
          // card that hands over to the next one in the same turn leaves one pending, and then
          // the loop answers that instead.
          if (!run("G.pending") && run("G.t") === t0) run("skipAhead()");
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
        // The game's own Advance button, which is the only thing that moves the clock here: the
        // button's handler in site/page.js runs feel.tick() and then this same skipAhead().
        run("skipAhead()");
      }
    }
  return { found, stats };
}
function check(games = 2, until = 2100, opts) {
  const r = walk(games, until, opts);
  // No allowlist: every offender is a failure, and there is nothing to add one to.
  const keys = Object.keys(r.found);
  return { stats: r.stats, found: r.found, keys };
}

/**
 * The command line entry: print the scripted playthrough and return the exit code. There is no writer and no
 * allowlist, so nothing here can record an offender away.
 * @param {string[]} argv
 * @param {{log?: Function, check?: Function, walk?: object}} [opts]
 */
function cli(argv, opts) {
  const o = Object.assign({ log: console.log }, opts);
  const get = (k, d) => {
    const i = argv.indexOf("--" + k);
    return i < 0 ? d : argv[i + 1];
  };
  const bad = argv.filter(
    (a) =>
      a !== "--games" &&
      a !== "--until" &&
      !/^--(games|until)=/.test(a) &&
      !/^-?\d+$/.test(a),
  );
  if (bad.length) {
    o.log(
      "this check takes only --games and --until; there is no list to update, so " +
        bad.join(" ") +
        " is not an option",
    );
    return 1;
  }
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
      "GREYED   " +
        k +
        "  [" +
        Object.keys(r.found[k].how).join(",") +
        "]  " +
        r.found[k].detail,
    );
  o.log(
    r.keys.length +
      " greyed or unusable documented options: " +
      (r.keys.length ? "FAIL" : "ok"),
  );
  return r.keys.length ? 1 : 0;
}

module.exports = { check, cli, walk };
if (require.main === module) process.exit(cli(process.argv.slice(2)));
