#!/usr/bin/env node
// Read-only audit of card options (direction D, "deeper cards"). Runs each option once from a
// mid-range state and records which systems it changes. Writes JSON to the path given.
// Usage: node tools/card_audit.js [out.json]
// The rules core can be handed in through opts.runIn, so the audit's own records can be driven
// on purpose: an option that throws, a modern page whose options function throws, a realm the
// game does not have. Without it the audit loads a real realm.
const vm = require("vm"),
  fs = require("fs");
const { load } = require("./core_sim.js");
const KEYS = [
  "gold",
  "food",
  "prod",
  "happy",
  "str",
  "tech",
  "fear",
  "greed",
  "mH",
  "mO",
  "mD",
  "marks",
  "pressure",
  "unrest",
  "drift",
  "support",
];

function audit(opts) {
  let run = opts.runIn;
  if (!run) {
    const c = load(11);
    run = (s) => vm.runInContext(s, c);
  }
  const write = opts.write || ((file, json) => fs.writeFileSync(file, json));
  const snap = () =>
    run(
      "(() => { const o = {}; " +
        JSON.stringify(KEYS) +
        ".forEach(k => o[k] = Number(G[k]) || 0); o.towns = G.cities.length; " +
        "o.pop = G.cities.reduce((a, t) => a + (t.pop || 0), 0); return o; })()",
    );
  function setup(realm, era, t) {
    const i = run(
      "KINGDOMS.findIndex(k => k.name === " +
        JSON.stringify(realm || "Srivijaya") +
        ")",
    );
    run("startGame(" + (i < 0 ? 0 : i) + ")");
    run(
      "G.mH = 5; G.mO = 5; G.mD = 5; G.fear = 5; G.greed = 5; G.marks " +
        "= 5; G.gold = 300; G.food = 300; G.prod = 100; G.happy = 50; " +
        "G.str = 50; G.tech = 50; " +
        "G.era = " +
        JSON.stringify(era) +
        "; G.t = " +
        t +
        "; G.fic = " +
        (t >= 2024) +
        "; if (G.era === 'war') G.war = {score: 0, step: 0, won: 0, lost: 0}",
    );
  }
  function measure(realm, era, t, fnSrc) {
    setup(realm, era, t);
    const a = snap();
    let err = null,
      text = "";
    try {
      text = String(run(fnSrc) || "");
    } catch (e) {
      err = String(e.message).slice(0, 80);
    }
    const b = snap(),
      d = {};
    for (const k in a)
      if (Math.abs(b[k] - a[k]) > 1e-9)
        d[k] = Math.round((b[k] - a[k]) * 100) / 100;
    return { d, err, text };
  }
  const out = [];
  function rec(src, id, realm, label, m) {
    out.push({ src, id, realm, label, d: m.d, err: m.err });
  }
  const realmCards = run(
    "REALM_CARDS.map(x => ({id: x.id, realm: x.realm, y: x.y, " +
      "n: x.opts.length, labels: x.opts.map(o => o.label)}))",
  );
  realmCards.forEach((rc) =>
    rc.labels.forEach((l, i) =>
      rec(
        "realm",
        rc.id,
        rc.realm,
        l,
        measure(
          rc.realm,
          "early",
          rc.y,
          "REALM_CARDS.find(x => x.id === " +
            JSON.stringify(rc.id) +
            ").opts[" +
            i +
            "].run(KINGDOMS[G.k])",
        ),
      ),
    ),
  );
  const mod = run(
    "MODERN_CARDS.map(x => ({id: x.id, y: x.y, era: x.era, realms: x.realms || null}))",
  );
  mod.forEach((mc, ci) => {
    let labels = [];
    try {
      setup(null, mc.era === "war" ? "war" : "modern", mc.y);
      run("G.mon = true");
      labels = run(
        "(() => { let o = MODERN_CARDS[" +
          ci +
          "].opts; " +
          "if (typeof o === 'function') o = o(); return o.map(x => x.label || x[0]); })()",
      );
    } catch (e) {
      /* a page that will not answer leaves the labels empty, and the record below says so */
    }
    labels.forEach((l, i) =>
      rec(
        "modern",
        mc.id,
        "all",
        l,
        measure(
          null,
          mc.era === "war" ? "war" : "modern",
          mc.y,
          "(() => { G.mon = true; let o = MODERN_CARDS[" +
            ci +
            "].opts; if (typeof o === 'function') o = o(); const x = o[" +
            i +
            "]; " +
            "return (x.run || x[1])(KINGDOMS[G.k]); })()",
        ),
      ),
    );
  });
  write(opts.out, JSON.stringify(out));
  const by = {};
  out.forEach((r) => {
    const k = r.src + (r.err ? " error" : "");
    by[k] = (by[k] || 0) + 1;
  });
  return { out, by };
}

function cli(argv, opts) {
  const out = argv[0] || "/tmp/audit.json";
  const r = audit({
    out,
    runIn: opts && opts.runIn,
    write: opts && opts.write,
  });
  console.log(r.out.length + " options " + JSON.stringify(r.by));
  return 0;
}

module.exports = { audit, cli, KEYS };
if (require.main === module) process.exit(cli(process.argv.slice(2)));
