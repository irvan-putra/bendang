#!/usr/bin/env node
// Every voyage's money and stores, derived from the run itself (Irvan, 23 Dec 2026: "pay from
// days and distance, stake and food line scaled to days"). One place holds the divisors, so a
// figure is changed here and nowhere else.
//   node tools/voyage_scale.js            print the table
//   node tools/voyage_scale.js --json     the same rows as JSON, for a reader that is not a person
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
// The Marege' run is the industry Irvan picked (24 Dec 2026) and its own data says so: flat 100 a
// run, gated to 1750, light stake, no line to fall below. The scale below is what every other
// voyage pays and carries, and the one this run would carry if it were not the table's top.
const R = (n) => Math.round(n);

function scale(days, km) {
  return {
    pay: Math.min(S.payMax, R(days / S.payDay + km / S.payKm)),
    food: R(days / S.stakeFoodDay),
    prod: R(days / S.stakeProdDay),
    line: R(days / S.lineDay),
  };
}

const vm = require("vm");

/**
 * Every voyage in the site's own tables, with the days and the distance it is paid for. The context
 * is the site's data as core_sim loads it; a test hands in a smaller one of its own.
 * @param {object} c the site's context
 */
function voyages(c) {
  return vm.runInContext(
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
}

/** The table as lines: the header, one line a voyage, and the line the run ends on. */
function table(rows) {
  const out = [
    ["realm", "days", "km", "pay", "food", "prod", "line", "name"]
      .map((h, i) => h.padEnd([13, 5, 6, 4, 5, 5, 5, 0][i]))
      .join(" "),
  ];
  for (const r of rows)
    out.push(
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
  out.push(
    rows.length + " voyages; top pay " + Math.max(...rows.map((r) => r.pay)),
  );
  return out;
}

/**
 * Print the table, or the same rows as JSON. `c` is the context to read the voyages from, so a test
 * can hand in its own; the run reads the site's.
 * @param {{c?: object, json?: boolean}} o
 * @returns {number} the exit code
 */
function main(o) {
  const rows = voyages(o.c || load(7));
  for (const r of rows) Object.assign(r, scale(r.days, r.km));
  if (o.json) {
    console.log(JSON.stringify(rows, null, 1));
    return 0;
  }
  for (const l of table(rows)) console.log(l);
  return 0;
}

if (require.main === module) main({ json: process.argv.includes("--json") });

module.exports = { S, scale, voyages, table, main };
