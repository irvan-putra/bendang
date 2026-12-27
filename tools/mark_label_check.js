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
// A realm's first view can be centuries before the first mark is due, so it draws no mark label at
// all and there is nothing on it for these rules to hold. The check therefore measures two more
// views as well, a realm's own map drawn at a year the marks are due on it, and it keeps the rule
// that a run finding no mark label anywhere is a measurement problem rather than a clean map
// (Irvan, 27 December 2026: whether a first view should show the marks the record names is his
// call, and it does not hold the gate either way).
//
// Run: node tools/mark_label_check.js
//      node tools/mark_label_check.js --self-test   (a label pushed off the edge must fail)
const { open } = require("./shot_common.js");

const PAGE = "index.html";
const VIEW = { width: 411, height: 891, scale: 1 };

/**
 * The views where the marks are due and a label is drawn, which is where this check has subjects.
 * A first view never draws one: it shows no mark at all, ring or label (Irvan, 27 December 2026:
 * "why do we want non settlement city label in first view map, it is too confusing"), so these
 * are maps a player has explored rather than the picture that opens a realm. Each is a realm and a
 * year, read from the marks the record dates.
 */
const MARK_VIEWS = [
  { id: "srivijaya", year: 1520 },
  { id: "pajajaran", year: 1620 },
];

/**
 * The measurement, run inside the page for one view: a realm's first view, or its map at a year
 * when the marks are due.
 * @param {number} i the realm's index in KINGDOMS
 * @param {number} [year] the year to draw the realm's map at, instead of its first view
 */
const MEASURE = (i, year) => `(() => {
  openFirstView(${i});${year ? "\n  // A map the player has explored, not the first view: the first-view marker is what keeps the\n  // marks off that picture, so it is cleared before the map is drawn at the year.\n  G.pv = false;\n  G.t = " + year + ";\n  drawGame();" : ""}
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
  const list = JSON.parse(realms.result.result.value);
  const seen = [];
  const look = async (i, where, year) => {
    const r = await s.send(
      "Runtime.evaluate",
      { expression: MEASURE(i, year), returnByValue: true },
      s.session,
    );
    const m = JSON.parse(r.result.result.value);
    count += m.marks.length;
    seen.push(where);
    for (const t of m.outside)
      found.push(`${where}: the mark label "${t}" crosses the edge`);
    for (const t of repeats(m.marks, m.names))
      found.push(
        `${where}: the mark label "${t}" names a place already labelled`,
      );
  };
  for (const [id, i] of list) await look(i, id);
  for (const v of MARK_VIEWS) {
    const row = list.find(([id]) => id === v.id);
    if (!row) throw new Error("no realm " + v.id + " to draw the marks on");
    await look(row[1], v.id + " at " + v.year, v.year);
  }
  await s.close();
  return { marks: count, found, views: seen.length };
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
  // The two realms the marks are drawn on, clean, so the faults planted above stay the only ones.
  { id: "srivijaya", marks: [], outside: [], names: [] },
  { id: "pajajaran", marks: [], outside: [], names: [] },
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
      "mark labels: nothing measured: no mark label was found on any of the " +
        r.views +
        " views drawn, first views and the views where the marks are due. " +
        "That is the page or the harness, not the map.",
    );
    return 1;
  }
  for (const p of r.found) opt.err("FAIL " + p);
  opt.log(
    "mark labels: " +
      r.marks +
      " mark labels over " +
      r.views +
      " views, " +
      (r.found.length
        ? r.found.length + " problem(s)"
        : "all on the map and none repeating a settlement"),
  );
  return r.found.length ? 1 : 0;
}

module.exports = {
  repeats,
  measure,
  fakePage,
  caught,
  main,
  MARK_VIEWS,
  FAULTY,
  FAULTS,
};
if (require.main === module)
  main({ selfTest: process.argv.includes("--self-test") }).then((code) =>
    process.exit(code),
  );
