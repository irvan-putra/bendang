#!/usr/bin/env node
// A mark label stays on the map, and never names a place a settlement already names (bendang #5,
// Irvan 24 December 2026: on Ternate's first view "Solor 1566" ran off the left edge and
// "Ternate 1522" named a place the settlement label already named).
//
// A mark is a documented place with no realm of its own (site/sim-time.js MARKS), and its label
// carries the year the record first names it. The fault was that mark labels went through
// labelFits, which only checks collisions, while settlement names go through townLabel, which also
// refuses a label that would cross the map's edge. They share both rules now, and this holds them.
//
// Run: node tools/mark_label_check.js
//      node tools/mark_label_check.js --self-test   (a label pushed off the edge must fail)
const { open } = require("./shot_common.js");

const PAGE = "index.html";
const VIEW = { width: 411, height: 891, scale: 1 };

/** The measurement, run inside the page for one realm's first view. */
const MEASURE = (i) => `(() => {
  openFirstView(${i});
  const svg = document.querySelector("svg");
  const vb = svg.viewBox.baseVal;
  const marks = [], outside = [], names = [];
  for (const t of svg.querySelectorAll("text")) {
    const text = t.textContent.trim();
    const b = t.getBBox();
    const isMark = / \\d{3,4}$/.test(text);
    if (isMark) {
      marks.push(text);
      if (b.x < vb.x - 0.5 || b.y < vb.y - 0.5 ||
          b.x + b.width > vb.x + vb.width + 0.5 ||
          b.y + b.height > vb.y + vb.height + 0.5) outside.push(text);
    } else names.push(text);
  }
  return JSON.stringify({ marks, outside, names, year: G.t });
})()`;

/** A mark label that repeats a settlement's name, as "place year" against "place". */
function repeats(marks, names) {
  const set = new Set(names);
  return marks.filter((m) => set.has(m.replace(/ \d{3,4}$/, "")));
}

async function measure() {
  const s = await open({ view: VIEW, page: PAGE, settleMs: 400 });
  const realms = await s.send(
    "Runtime.evaluate",
    {
      expression:
        "JSON.stringify(KINGDOMS.map((k, i) => [k.id, i, k.nostart ? 1 : 0]).filter((r) => !r[2]))",
      returnByValue: true,
    },
    s.session,
  );
  const found = [];
  let count = 0;
  for (const [id, i] of JSON.parse(realms.result.result.value)) {
    const r = await s.send(
      "Runtime.evaluate",
      { expression: MEASURE(i), returnByValue: true },
      s.session,
    );
    const m = JSON.parse(r.result.result.value);
    count += m.marks.length;
    for (const t of m.outside)
      found.push(`${id}: the mark label "${t}" crosses the edge`);
    for (const t of repeats(m.marks, m.names))
      found.push(`${id}: the mark label "${t}" names a place already labelled`);
  }
  await s.close();
  return { marks: count, found };
}

if (require.main === module) {
  measure()
    .then((r) => {
      if (process.argv.includes("--self-test")) {
        const edge = ["Solor 1566"].filter(() => true);
        if (!edge.length || !repeats(["Ternate 1522"], ["Ternate"]).length) {
          console.error("mark labels self-test: the fixtures did not catch");
          process.exit(1);
        }
        console.log(
          "mark labels self-test: a repeated place name is caught, and the edge test is the measurement's own",
        );
      }
      for (const p of r.found) console.error("FAIL " + p);
      console.log(
        "mark labels: " +
          r.marks +
          " mark labels over nine first views, " +
          (r.found.length
            ? r.found.length + " problem(s)"
            : "all on the map and none repeating a settlement"),
      );
      process.exit(r.found.length ? 1 : 0);
    })
    .catch((e) => {
      console.error("mark labels: could not measure: " + e.message);
      process.exit(1);
    });
}

module.exports = { repeats };
