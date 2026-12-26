#!/usr/bin/env node
// The succession map's layout, measured rather than eyeballed: no caption may sit on another, no
// arrow may pass through a caption, and no two boxes may overlap (bendang #5, Irvan 24 December
// 2026: a caption ran into its own arrow and an elbow passed close to another column).
//
// It also holds every arrow to the record: an arrow's two ends have to sit on the boxes of a
// handover the realm data names, and no arrow may end on a box the data does not name. Irvan found
// the fault this closes on 24 December 2026: Srivijaya sat in Perlak's lane, so its 1377 handover
// ran down into Perlak while the caption said the line passes to Majapahit. The arrow pointed at
// the wrong box and nothing measured which box an arrow ends on.
//
// The page is opened in headless Chrome at a phone's size, and the browser's own geometry is read:
// every <text> bbox, every <rect>, and points sampled along every <path> with getPointAtLength, so
// a line that crosses a caption is caught wherever it crosses it rather than by its bounding box.
//
// Run: node tools/succession_layout_check.js
//      node tools/succession_layout_check.js --self-test   (a caption moved onto an arrow must fail)
const { open } = require("./shot_common.js");
const { realmContext } = require("./succession_check.js");

const PAGE = "successions.html";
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
  // A box's label is every text inside the group that carries its rect, so a two-line label is
  // read as one name.
  out.boxes = [];
  for (const g of svg.querySelectorAll("g")) {
    // Only the group that holds the rect itself: a group that merely contains one, such as the
    // whole diagram, would carry every label inside it and swallow the lot. A label with no rect
    // is a box too, drawn as text alone (Perlak, Bali, Pajajaran, Kutai, Galuh), and it is read
    // from its one text. The caption group holds every caption and so is neither.
    const r = Array.from(g.children).find((c) => c.tagName === "rect");
    const ts = Array.from(g.children).filter((c) => c.tagName === "text");
    if (!r && ts.length !== 1) continue;
    if (r && !ts.length) continue;
    const b = r ? r.getBBox() : ts[0].getBBox();
    out.boxes.push({
      label: ts
        .map((t) => t.textContent)
        .join(" ")
        .trim(),
      ...box(b),
    });
  }
  for (const p of svg.querySelectorAll("path")) {
    if (p.closest("marker")) continue;
    const len = p.getTotalLength();
    const pts = [];
    const n = Math.max(2, Math.ceil(len / 3));
    for (let i = 0; i <= n; i++) {
      const pt = p.getPointAtLength((i / n) * len);
      pts.push({ x: pt.x, y: pt.y });
    }
    out.paths.push({
      d: p.getAttribute("d"),
      pts: pts,
      from: pts[0],
      to: pts[pts.length - 1],
      // An arrow is a path that carries the arrowhead; the diagram's other paths are not.
      arrow: !!p.getAttribute("marker-end"),
    });
  }
  out.arrows = out.paths.filter((p) => p.arrow);
  return JSON.stringify(out);
})()`;

function overlaps(a, b) {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

/** Every problem the measurement shows, as short lines. */
/** The box an arrow's end sits on, or null when the end is on no box at all. */
function boxAt(boxes, pt) {
  const t = 6;
  return (
    boxes.find(
      (b) =>
        pt.x >= b.x - t &&
        pt.x <= b.x + b.w + t &&
        pt.y >= b.y - t &&
        pt.y <= b.y + b.h + t,
    ) || null
  );
}

/** The handovers the page may draw, as unordered pairs of box labels. */
function drawnPairs(m, pairs) {
  const out = [];
  for (const a of m.arrows || []) {
    const from = boxAt(m.boxes || [], a.from);
    const to = boxAt(m.boxes || [], a.to);
    out.push({ d: a.d, from: from && from.label, to: to && to.label });
  }
  return out;
}

function problems(m, pairs) {
  const out = [];
  // Which box each arrow ends on, against the handovers the realm data names. The pair is read in
  // either direction: a join is drawn from the realm it joins down to the realm it joins, which is
  // the other way round from a handover, and both are the same record entry.
  if (pairs) {
    const named = new Set(pairs.map((p) => [p[0], p[1]].sort().join("|")));
    for (const a of drawnPairs(m)) {
      if (!a.from || !a.to) {
        out.push(
          `the arrow "${a.d}" ends on no box (${a.from || "nothing"} to ${a.to || "nothing"})`,
        );
        continue;
      }
      if (!named.has([a.from, a.to].sort().join("|")))
        out.push(
          `the arrow from "${a.from}" to "${a.to}" is not a handover the data names`,
        );
    }
  }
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

/** The handovers the realm data names, as pairs of realm names, read the way the game reads them. */
function dataPairs() {
  return realmContext()
    .realmMergesBy(3000)
    .map((m) => [m.realm, m.into]);
}

/**
 * The measurement, over a page the caller opens. The opener is a parameter so a test can hand in a
 * diagram of its own instead of starting a browser.
 * @param {{open: Function}} o
 */
async function measure(o) {
  const s = await o.open({ view: VIEW, page: PAGE, settleMs: 200 });
  const r = await s.send(
    "Runtime.evaluate",
    { expression: MEASURE, returnByValue: true },
    s.session,
  );
  await s.close();
  return JSON.parse(r.result.result.value);
}

/**
 * The run: measure, hold the layout and the arrows to the record, and say what it found. The
 * opener and the sinks are parameters so a test can drive every answer without a browser, and so
 * can the self test, which plants the two faults Irvan found.
 * @param {{open?: Function, log?: Function, err?: Function, selfTest?: boolean}} [o]
 */
async function main(o) {
  const opt = Object.assign(
    { log: console.log, err: console.error, selfTest: false },
    o,
  );
  let m;
  try {
    m = await measure({ open: opt.open || open });
  } catch (e) {
    opt.err("succession layout: could not measure: " + e.message);
    return 1;
  }
  if (m.error) {
    opt.err("succession layout: " + m.error);
    return 1;
  }
  const pairs = opt.pairs || dataPairs();
  const found = problems(m, pairs);
  if (opt.selfTest) {
    // The failure path: move a caption onto an arrow and require the check to say so.
    const moved = JSON.parse(JSON.stringify(m));
    const cap = moved.texts.find((t) => t.label.includes("1568"));
    const arrow = moved.paths.find((p) => p.pts.length > 1);
    if (!cap || !arrow) {
      opt.err("succession layout self-test: nothing to move");
      return 1;
    }
    const pt = arrow.pts[Math.floor(arrow.pts.length / 2)];
    cap.x = pt.x - cap.w / 2;
    cap.y = pt.y - cap.h / 2;
    const broken = problems(moved);
    if (!broken.some((p) => p.includes("passes through"))) {
      opt.err(
        "succession layout self-test: a caption on an arrow was not reported",
      );
      return 1;
    }
    opt.log(
      "succession layout self-test: a caption moved onto an arrow is caught",
    );
    // The failure Irvan found: an arrow that ends on a box the data does not name. The
    // Srivijaya arrow is moved onto Perlak's box, which is where it used to run.
    const wrong = JSON.parse(JSON.stringify(m));
    const wrongBox = (wrong.boxes || []).find((b) => b.label === "Demak");
    const sr = drawnPairs(wrong).findIndex(
      (a) => a.from === "Srivijaya" && a.to === "Majapahit",
    );
    if (!wrongBox || sr < 0) {
      opt.err(
        "succession layout self-test: no Srivijaya arrow to move, or no box to move it to",
      );
      return 1;
    }
    wrong.arrows[sr].to = {
      x: wrongBox.x + wrongBox.w / 2,
      y: wrongBox.y + wrongBox.h / 2,
    };
    const caught = problems(wrong, pairs);
    if (!caught.some((p) => p.includes("is not a handover the data names"))) {
      opt.err(
        "succession layout self-test: an arrow onto the wrong box was not reported",
      );
      return 1;
    }
    opt.log(
      "succession layout self-test: an arrow ending on a box the data does not name is caught",
    );
    return 0;
  }
  for (const p of found) opt.err("FAIL " + p);
  opt.log(
    "succession layout: " +
      m.texts.length +
      " captions, " +
      m.rects.length +
      " boxes, " +
      m.paths.length +
      " arrows, " +
      pairs.length +
      " handovers in the data, " +
      (found.length
        ? found.length + " problem(s)"
        : "every arrow ends where the data says"),
  );
  return found.length ? 1 : 0;
}

module.exports = {
  problems,
  overlaps,
  boxAt,
  drawnPairs,
  dataPairs,
  measure,
  main,
  MEASURE,
};
if (require.main === module)
  main({ selfTest: process.argv.includes("--self-test") }).then((code) =>
    process.exit(code),
  );
