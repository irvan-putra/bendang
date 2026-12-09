#!/usr/bin/env node
// Gold-path check for the modern budget punishment: setting the documented split at every
// budget moment must cost nothing; leaving the fixed split must cost happiness where it differs.
//   node tools/budget_check.js
const { play, load } = require("./core_sim.js");
const vm = require("vm");
const ctx = load(1),
  run = (s) => vm.runInContext(s, ctx);
const realms = run("KINGDOMS.filter(k => !k.nostart).map(k => k.name)");
let bad = 0;
for (const name of run("KINGDOMS.map(k => k.name)")) {
  const t = run("BUDGET_HIST[" + JSON.stringify(name) + "]");
  if (!t || t.pros + t.mil + t.sci + t.keep !== 100) {
    console.log("missing or bad split: " + name);
    bad++;
  }
}
for (const realm of realms) {
  const has = run("!!BUDGET_HIST[" + JSON.stringify(realm) + "]");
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
  console.log(row.join(" | "));
}
console.log(
  bad
    ? "FAIL: documented split cost happiness"
    : "OK: documented split costs nothing",
);
process.exit(bad ? 1 : 0);
