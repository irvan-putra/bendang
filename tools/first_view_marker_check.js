#!/usr/bin/env node
// Every settlement's star sits inside its circle, at the first view of every realm (bendang #5,
// Irvan 24 December 2026: some stars sat outside their circles at the first view).
//
// Why it can happen at all: the circle and the star are drawn from two numbers, the circle's
// radius and the star's font size, and a browser measures a glyph's ink differently from the size
// it was asked for. A star whose ink box is bigger than the circle it was centred in pokes out,
// and nothing on the page says so. So this reads both from the browser and compares them.
//
// The page is opened at Irvan's phone size, the first view of each of the nine realms is opened the
// way the picker opens it, and for every settlement marker the circle's centre and radius are read
// with the star's ink box. A star whose ink box leaves the circle, or whose centre is not the
// circle's centre, is reported with the realm and the settlement's name.
//
// The layer is the page's own `gameLayer`, read from the binding the page draws into. Until 27
// December 2026 this asked the document for an element with that id, and the layer is an SVG group
// made with createElementNS that carries no id, so the check found nothing on every realm, reported
// "no map layer" nine times and never measured a single star while its own tests passed. A run that
// measures no star at all now fails, so that cannot read as a clean map again.
//
// Run: node tools/first_view_marker_check.js
//      node tools/first_view_marker_check.js --self-test   (a star pushed out must fail)
const shot = require("./shot_common.js");

const PAGE = "index.html";
const VIEW = { width: 411, height: 891, scale: 1 };

/** The measurement, run inside the page for one realm. */
const MEASURE = (i) => `(() => {
  openFirstView(${i});
  // The layer is the page's own, read from the binding the page draws into, which is how the page
  // harness reaches it too. It is an SVG group and it carries no id, so it is not in the document's
  // id table (27 December 2026).
  const layer = typeof gameLayer === "undefined" ? null : gameLayer;
  if (!layer || !layer.isConnected) return JSON.stringify({ error: "no map layer" });
  const marks = [];
  const kids = Array.from(layer.children);
  for (let n = 0; n < kids.length; n++) {
    const el = kids[n];
    if (el.tagName !== "circle") continue;
    // The star is the text drawn straight after its circle, and it is the only text a settlement
    // carries: the name comes later and is not a star.
    let star = null;
    for (let m = n + 1; m < kids.length && m < n + 4; m++) {
      const t = kids[m];
      if (t.tagName === "text" && t.textContent.trim() === "\\u2605") { star = t; break; }
      if (t.tagName === "circle") break;
    }
    if (!star) continue;
    const cx = Number(el.getAttribute("cx")), cy = Number(el.getAttribute("cy"));
    const r = Number(el.getAttribute("r"));
    const b = star.getBBox();
    marks.push({
      cx, cy, r,
      sx: b.x + b.width / 2, sy: b.y + b.height / 2,
      hw: b.width / 2, hh: b.height / 2,
    });
  }
  return JSON.stringify({ marks });
})()`;

/** What is wrong with one marker, as short lines. */
function markerProblems(marks) {
  const out = [];
  for (const m of marks) {
    // The star's ink box is a rectangle around the circle's centre: its corner is the furthest
    // point of the star from that centre, so that corner inside the circle means all of it is.
    const corner = Math.hypot(m.hw, m.hh);
    if (corner > m.r)
      out.push(
        `a star of ${corner.toFixed(2)} reaches past its circle of ${m.r.toFixed(2)}`,
      );
    const off = Math.hypot(m.sx - m.cx, m.sy - m.cy);
    if (off > 0.01)
      out.push(`a star's centre is ${off.toFixed(2)} from its circle's centre`);
  }
  return out;
}

/**
 * Measure every realm's first view. `open` is the tab the measurement runs in, so a test can answer
 * the page's questions itself instead of starting Chrome.
 * @param {{open?: Function}} [o]
 */
async function measure(o = {}) {
  const open = o.open || shot.open;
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
  const list = JSON.parse(realms.result.result.value);
  const found = [];
  let total = 0;
  for (const [id, i] of list) {
    const r = await s.send(
      "Runtime.evaluate",
      { expression: MEASURE(i), returnByValue: true },
      s.session,
    );
    const m = JSON.parse(r.result.result.value);
    if (m.error) {
      found.push(`${id}: ${m.error}`);
      continue;
    }
    total += m.marks.length;
    for (const p of markerProblems(m.marks)) found.push(`${id}: ${p}`);
  }
  await s.close();
  return { realms: list.length, marks: total, found };
}

/**
 * The two plants the self test makes: a star whose ink box leaves its circle, and a star whose
 * centre is off the circle's. `problems` is the check they are handed to, so a test can hand in a
 * check that has stopped catching them and watch the self test say so.
 * @param {Function} [problems]
 * @returns {number} the exit code: 0 when both were caught
 */
function selfTest(problems = markerProblems) {
  const broken = problems([{ cx: 0, cy: 0, r: 6, sx: 0, sy: 0, hw: 5, hh: 5 }]);
  if (!broken.some((p) => p.includes("reaches past"))) {
    console.error(
      "first view markers self-test: a star outside its circle was not reported",
    );
    return 1;
  }
  const moved = problems([{ cx: 0, cy: 0, r: 20, sx: 3, sy: 0, hw: 2, hh: 2 }]);
  if (!moved.some((p) => p.includes("centre"))) {
    console.error(
      "first view markers self-test: a star off its circle's centre was not reported",
    );
    return 1;
  }
  console.log(
    "first view markers self-test: a star outside, and a star off centre, are both caught",
  );
  return 0;
}

// A run that measured no star at all is a measurement problem rather than a clean map: nine realms
// with nothing in them reads as a pass over nothing, which is how this check reported success while
// it was measuring nothing.
const NO_STARS =
  "no settlement star was measured at all, so there was no map to check";

/** What one measurement says, and the exit code that goes with it. */
function report(r) {
  const found = r.marks ? r.found : r.found.concat(NO_STARS);
  for (const p of found) console.error("FAIL " + p);
  console.log(
    "first view markers: " +
      r.marks +
      " settlement stars over " +
      r.realms +
      " realms, " +
      (found.length
        ? found.length + " problem(s)"
        : "every star inside its circle"),
  );
  return found.length ? 1 : 0;
}

/**
 * The run: measure the page, make the self test's plants when asked, and say what was found.
 * @param {{selfTest?: boolean, open?: Function, problems?: Function}} [o]
 * @returns {Promise<number>} the exit code
 */
async function main(o = {}) {
  try {
    const r = await measure(o);
    if (o.selfTest) {
      const planted = selfTest(o.problems);
      if (planted) return planted;
    }
    return report(r);
  } catch (e) {
    console.error("first view markers: could not measure: " + e.message);
    return 1;
  }
}

if (require.main === module)
  main({ selfTest: process.argv.includes("--self-test") }).then((c) =>
    process.exit(c),
  );

module.exports = { MEASURE, markerProblems, measure, report, selfTest, main };
