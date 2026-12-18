#!/usr/bin/env node
// Gold-path check for the modern budget punishment: setting the documented split at every
// budget moment must cost nothing; leaving the fixed split must cost happiness where it differs.
//   node tools/budget_check.js
const { play, load } = require("./core_sim.js");
const vm = require("vm");

/**
 * Runs the check over one rules core. Takes the core's two entry points and the logger so a test
 * can hand it a game state where the documented split does cost happiness, which is the case
 * that has to fail.
 * @param {{run: Function, play: Function, log: Function}} o
 */
function main(o) {
  const run = o.run,
    play = o.play,
    log = o.log;
  const realms = run("KINGDOMS.filter(k => !k.nostart).map(k => k.name)");
  const realmIds = JSON.parse(
    run("JSON.stringify(KINGDOMS.filter(k => !k.nostart).map(k => k.id))"),
  );
  let bad = 0;
  for (const name of run("KINGDOMS.map(k => k.id)")) {
    const t = run("BUDGET_HIST[" + JSON.stringify(name) + "]");
    if (!t || t.pros + t.mil + t.sci + t.keep !== 100) {
      log("missing or bad split: " + name);
      bad++;
    }
  }
  realms.forEach((realm, ri) => {
    const has = run("!!BUDGET_HIST[" + JSON.stringify(realmIds[ri]) + "]");
    const row = [realm.padEnd(18), has ? "documented" : "no documented split"];
    for (const policy of ["doc", "first"]) {
      const r = play(realm, 7, policy, 2025, false);
      const G = JSON.parse(r.hash);
      row.push(
        policy +
          " penalty total " +
          (G.penTotal || 0).toFixed(1) +
          ", happy " +
          Math.round(G.happy),
      );
      if (policy === "doc" && (G.penTotal || 0) !== 0) bad++;
    }
    log(row.join(" | "));
  });
  log(
    bad
      ? "FAIL: documented split cost happiness"
      : "OK: documented split costs nothing",
  );
  return bad;
}

/** The command line entry: the check, with the exit code set from what it found. */
function cli(o) {
  const bad = main(o);
  process.exitCode = bad ? 1 : 0;
  return bad;
}

if (require.main === module) {
  const ctx = load(1),
    run = (s) => vm.runInContext(s, ctx);
  cli({ run, play, log: console.log });
}

module.exports = { main, cli };
