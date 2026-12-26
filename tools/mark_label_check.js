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
  // The map's own svg, not the first one on the page: a first view puts the stat strip's icons
  // into the document ahead of it, and they are 13 pixels wide with a 16-unit box of their own.
  const svg = document.querySelector("#map svg");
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

/**
 * The measurement, over a page the caller opens. The opener is a parameter so a test can hand in a
 * first view of its own instead of starting a browser.
 * @param {{open: Function}} o
 */
async function measure(o) {
  const s = await o.open({ view: VIEW, page: PAGE, settleMs: 400 });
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

/** A first view that carries both faults the check looks for, so the self test has something to
 * catch: a label pushed off the edge, and a mark label naming a settlement already labelled. */
const FAULTY = [
  {
    id: "ternate",
    marks: ["Ternate 1522", "Solor 1566"],
    outside: ["Solor 1566"],
    names: ["Ternate"],
  },
  { id: "bali", marks: ["Bali 900"], outside: [], names: ["Denpasar"] },
];
const FAULTS = [
  'ternate: the mark label "Solor 1566" crosses the edge',
  'ternate: the mark label "Ternate 1522" names a place already labelled',
];

/**
 * A page that answers with a first view the caller wrote, in the shape the measurement reads. The
 * realm list comes first, then one result per realm, which is all the real page is asked for.
 * @param {object[]} answers
 */
const fakePage = (answers) => async () => ({
  session: null,
  async send(method, params) {
    const expression = params.expression;
    const value = expression.startsWith("JSON.stringify(KINGDOMS.map")
      ? JSON.stringify(answers.map((a, i) => [a.id, i, 0]))
      : JSON.stringify(answers[+expression.match(/openFirstView\((\d+)\)/)[1]]);
    return { result: { result: { value } } };
  },
  // A table of answers has nothing to shut down.
  close: async () => undefined,
});

/** The self test: both faults have to come back as findings, and nothing else has to. */
const caught = (r) =>
  r.found.length === FAULTS.length && FAULTS.every((f) => r.found.includes(f));

/**
 * The run: measure, then say what it found. The opener is a parameter so a test can hand in a page
 * of its own, and so can the self test, which runs over a first view that carries both faults.
 * @param {{open?: Function, log?: Function, err?: Function, selfTest?: boolean}} [o]
 */
async function main(o) {
  const opt = Object.assign(
    { log: console.log, err: console.error, selfTest: false },
    o,
  );
  const openPage = opt.open || (opt.selfTest ? fakePage(FAULTY) : open);
  let r;
  try {
    r = await measure({ open: openPage });
  } catch (e) {
    opt.err("mark labels: could not measure: " + e.message);
    return 1;
  }
  if (opt.selfTest) {
    if (!caught(r)) {
      opt.err("mark labels self-test: the fixtures did not catch");
      return 1;
    }
    opt.log(
      "mark labels self-test: a label pushed off the edge and a name a settlement already uses are both caught",
    );
    return 0;
  }
  // A run that found no mark label at all measured nothing, which is not the same as a map with
  // nothing wrong on it: say so as a measurement problem and fail.
  if (!r.marks) {
    opt.err(
      "mark labels: nothing measured: no mark label was found on any of the nine first views. " +
        "That is the page or the harness, not the map.",
    );
    return 1;
  }
  for (const p of r.found) opt.err("FAIL " + p);
  opt.log(
    "mark labels: " +
      r.marks +
      " mark labels over nine first views, " +
      (r.found.length
        ? r.found.length + " problem(s)"
        : "all on the map and none repeating a settlement"),
  );
  return r.found.length ? 1 : 0;
}

module.exports = { repeats, measure, fakePage, caught, main, FAULTY, FAULTS };
if (require.main === module)
  main({ selfTest: process.argv.includes("--self-test") }).then((code) =>
    process.exit(code),
  );
