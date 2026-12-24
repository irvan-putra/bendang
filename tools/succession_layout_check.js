#!/usr/bin/env node
// The succession map's layout, measured rather than eyeballed: no caption may sit on another, no
// arrow may pass through a caption, and no two boxes may overlap (bendang #5, Irvan 24 December
// 2026: a caption ran into its own arrow and an elbow passed close to another column).
//
// The page is opened in headless Chrome at a phone's size, and the browser's own geometry is read:
// every <text> bbox, every <rect>, and points sampled along every <path> with getPointAtLength, so
// a line that crosses a caption is caught wherever it crosses it rather than by its bounding box.
//
// Run: node tools/succession_layout_check.js
//      node tools/succession_layout_check.js --self-test   (a caption moved onto an arrow must fail)
const path = require("path");
const { open } = require("./shot_common.js");

const PAGE = "notes/cards-realms-events/index.html";
const VIEW = { width: 411, height: 891, scale: 1 };

/** The measurement, run inside the page. */
const MEASURE = `(() => {
  const svg = document.querySelector('svg[aria-label="Schematic of realm successions"]');
  if (!svg) return JSON.stringify({ error: "no diagram" });
  const out = { texts: [], rects: [], paths: [], errors: [] };
  const box = (b) => ({ x: b.x, y: b.y, w: b.width, h: b.height });
  for (const t of svg.querySelectorAll("text")) {
    const b = t.getBBox();
    out.texts.push({ label: t.textContent, ...box(b) });
  }
  for (const r of svg.querySelectorAll("rect")) out.rects.push(box(r.getBBox()));
  for (const p of svg.querySelectorAll("path")) {
    if (p.closest("marker")) continue;
    const len = p.getTotalLength();
    const pts = [];
    const n = Math.max(2, Math.ceil(len / 3));
    for (let i = 0; i <= n; i++) {
      const pt = p.getPointAtLength((i / n) * len);
      pts.push({ x: pt.x, y: pt.y });
    }
    out.paths.push({ d: p.getAttribute("d"), pts: pts });
  }
  return JSON.stringify(out);
})()`;

function overlaps(a, b) {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

/** Every problem the measurement shows, as short lines. */
function problems(m) {
  const out = [];
  const texts = m.texts;
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++)
      if (overlaps(texts[i], texts[j]))
        out.push(`caption "${texts[i].label}" overlaps "${texts[j].label}"`);
  for (let i = 0; i < m.rects.length; i++)
    for (let j = i + 1; j < m.rects.length; j++)
      if (overlaps(m.rects[i], m.rects[j])) out.push(`two boxes overlap`);
  for (const p of m.paths)
    for (const t of texts)
      for (const pt of p.pts)
        if (
          pt.x > t.x - 1 &&
          pt.x < t.x + t.w + 1 &&
          pt.y > t.y - 1 &&
          pt.y < t.y + t.h + 1
        ) {
          out.push(`the arrow "${p.d}" passes through "${t.label}"`);
          break;
        }
  return out;
}

async function measure() {
  const s = await open({ view: VIEW, page: PAGE, settleMs: 200 });
  const r = await s.send(
    "Runtime.evaluate",
    { expression: MEASURE, returnByValue: true },
    s.session,
  );
  await s.close();
  return JSON.parse(r.result.result.value);
}

if (require.main === module) {
  measure()
    .then((m) => {
      if (m.error) {
        console.error("succession layout: " + m.error);
        process.exit(1);
      }
      const found = problems(m);
      if (process.argv.includes("--self-test")) {
        // The failure path: move a caption onto an arrow and require the check to say so.
        const moved = JSON.parse(JSON.stringify(m));
        const cap = moved.texts.find((t) => t.label.includes("1568"));
        const arrow = moved.paths.find((p) => p.pts.length > 1);
        if (!cap || !arrow) {
          console.error("succession layout self-test: nothing to move");
          process.exit(1);
        }
        const pt = arrow.pts[Math.floor(arrow.pts.length / 2)];
        cap.x = pt.x - cap.w / 2;
        cap.y = pt.y - cap.h / 2;
        const broken = problems(moved);
        if (!broken.some((p) => p.includes("passes through"))) {
          console.error(
            "succession layout self-test: a caption on an arrow was not reported",
          );
          process.exit(1);
        }
        console.log(
          "succession layout self-test: a caption moved onto an arrow is caught",
        );
      }
      for (const p of found) console.error("FAIL " + p);
      console.log(
        "succession layout: " +
          m.texts.length +
          " captions, " +
          m.rects.length +
          " boxes, " +
          m.paths.length +
          " arrows, " +
          (found.length ? found.length + " overlap(s)" : "none overlap"),
      );
      process.exit(found.length ? 1 : 0);
    })
    .catch((e) => {
      console.error("succession layout: could not measure: " + e.message);
      process.exit(1);
    });
}

module.exports = { problems, overlaps };
