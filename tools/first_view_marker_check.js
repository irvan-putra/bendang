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
// Run: node tools/first_view_marker_check.js
//      node tools/first_view_marker_check.js --self-test   (a star pushed out must fail)
const { open } = require("./shot_common.js");

const PAGE = "index.html";
const VIEW = { width: 411, height: 891, scale: 1 };

/** The measurement, run inside the page for one realm. */
const MEASURE = (i) => `(() => {
  openFirstView(${i});
  const layer = document.getElementById("gameLayer");
  if (!layer) return JSON.stringify({ error: "no map layer" });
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

if (require.main === module) {
  measure()
    .then((r) => {
      if (process.argv.includes("--self-test")) {
        const broken = markerProblems([
          { cx: 0, cy: 0, r: 6, sx: 0, sy: 0, hw: 5, hh: 5 },
        ]);
        if (!broken.some((p) => p.includes("reaches past"))) {
          console.error(
            "first view markers self-test: a star outside its circle was not reported",
          );
          process.exit(1);
        }
        const moved = markerProblems([
          { cx: 0, cy: 0, r: 20, sx: 3, sy: 0, hw: 2, hh: 2 },
        ]);
        if (!moved.some((p) => p.includes("centre"))) {
          console.error(
            "first view markers self-test: a star off its circle's centre was not reported",
          );
          process.exit(1);
        }
        console.log(
          "first view markers self-test: a star outside, and a star off centre, are both caught",
        );
      }
      for (const p of r.found) console.error("FAIL " + p);
      console.log(
        "first view markers: " +
          r.marks +
          " settlement stars over " +
          r.realms +
          " realms, " +
          (r.found.length
            ? r.found.length + " problem(s)"
            : "every star inside its circle"),
      );
      process.exit(r.found.length ? 1 : 0);
    })
    .catch((e) => {
      console.error("first view markers: could not measure: " + e.message);
      process.exit(1);
    });
}

module.exports = { markerProblems };
