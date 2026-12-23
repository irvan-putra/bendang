#!/usr/bin/env node
// Every voyage's money and stores, derived from the run itself (Irvan, 23 Dec 2026: "pay from
// days and distance, stake and food line scaled to days"). One place holds the divisors, so a
// figure is changed here and nowhere else.
//   node tools/voyage_scale.js            print the table
//   node tools/voyage_scale.js --apply    write the figures into site/sim-routes.js
const fs = require("fs"),
  path = require("path");
const { load } = require("./core_sim.js");

// The scale. A voyage pays for the time it takes and the water it covers; the stores it carries
// and the line its people must stay above are the same two numbers divided down by its days.
const S = {
  payDay: 8, // a day's pay
  payKm: 3000, // a kilometre's pay
  payMax: 90, // the cap, so no long run out-pays the Marege' voyage
  stakeFoodDay: 24, // one food aboard for every 24 days out
  stakeProdDay: 96, // one production of gear for every 96 days out
  lineDay: 48, // the food line the realm must hold while the ships are away
};
// The Marege' run is the industry Irvan picked (24 Dec 2026): the first run of the season pays
// the table's top, the repeats pay what the scale gives, the stake is light and there is no line
// to fall below, because a fleet that reprovisions at Selayar, Flores, Alor and Kisar does not
// lose the voyage to a bad season.
const MAREGE = "a trepang voyage to Marege', the northern Australian coast";
const OVERRIDE = { [MAREGE]: { firstPay: 100, noLine: true } };
const R = (n) => Math.round(n);

function scale(days, km) {
  return {
    pay: Math.min(S.payMax, R(days / S.payDay + km / S.payKm)),
    food: R(days / S.stakeFoodDay),
    prod: R(days / S.stakeProdDay),
    line: R(days / S.lineDay),
  };
}

const c = load(7);
const vm = require("vm");
const rows = vm.runInContext(
  `(() => {
    const byId = {};
    for (const K of KINGDOMS) byId[K.id] = K;
    const out = [];
    for (const realm of Object.keys(VOYAGES)) {
      const K = byId[realm];
      const home = K ? K.sites[K.cities[0]] : null;
      const o = home == null ? null : (typeof home === "number" ? HEXES[home] : ll2xy(home[0], home[1]));
      for (const v of VOYAGES[realm]) {
        const p = v.to && o ? ll2xy(v.to[1], v.to[2]) : null;
        out.push({
          realm: realm,
          name: v.name,
          days: v.days || 0,
          km: p ? Math.round(Math.hypot(p[0] - o[0], p[1] - o[1]) * 6.25) : 0,
          doc: !!v.doc,
          hypo: !!v.hypo,
        });
      }
    }
    return out;
  })()`,
  c,
);

for (const r of rows) Object.assign(r, scale(r.days, r.km));

const json = process.argv.includes("--json");
if (json) {
  console.log(JSON.stringify(rows, null, 1));
  process.exit(0);
}
console.log(
  ["realm", "days", "km", "pay", "food", "prod", "line", "name"]
    .map((h, i) => h.padEnd([13, 5, 6, 4, 5, 5, 5, 0][i]))
    .join(" "),
);
for (const r of rows)
  console.log(
    [
      r.realm.padEnd(13),
      String(r.days).padStart(5),
      String(r.km).padStart(6),
      String(r.pay).padStart(4),
      String(r.food).padStart(5),
      String(r.prod).padStart(5),
      String(r.line).padStart(5),
      (r.doc ? "doc " : r.hypo ? "hypo " : "     ") + r.name,
    ].join(" "),
  );
console.log(rows.length + " voyages; top pay " + Math.max(...rows.map((r) => r.pay)));
