#!/usr/bin/env node
// Every settlement's name stays inside the first view's frame.
//
// The first view draws each realm at its own scale, and the canvas places names with
// `placeLabel()` in site/view-3d.js. A name pulled hard against the edge is a name the next
// change to a realm's spread will push off the screen, and nothing measured it until now: the
// marker and star checks measure the settlements, not their words (bendang, 27 December 2026,
// where Cimanuk's name sat two pixels from the right edge of Pajajaran's first view).
//
// This opens every first view, records every name the canvas draws with the box it was drawn in,
// and fails when a settlement's name sits outside the canvas or closer to its edge than the
// margin below. Run: node tools/first_view_label_check.js
const { open } = require("./shot_common.js");

const PAGE = "index.html";
const VIEW = { width: 411, height: 891, scale: 1 };
// The clearance a name needs from the frame. Two pixels is what the clamp leaves, and two pixels
// is what the next wider realm loses; six is a letter's worth at the smallest font the labels use.
const MARGIN = 6;

// Installed once, before any first view opens: every name the canvas draws is recorded with the
// box it was drawn in, so the check reads what was painted rather than what a placement function
// would have returned.
const INSTALL = `(() => {
  const cv = document.querySelector("canvas");
  const ctx = cv.getContext("2d");
  window.__names = [];
  if (!ctx.__patched) {
    const orig = ctx.fillText.bind(ctx);
    ctx.fillText = function (t, x, y) {
      const m = ctx.measureText(String(t));
      window.__names.push({
        t: String(t),
        left: x - m.width / 2,
        right: x + m.width / 2,
        top: y - m.actualBoundingBoxAscent,
        bottom: y + m.actualBoundingBoxDescent,
        cw: cv.clientWidth,
        ch: cv.clientHeight,
      });
      return orig.apply(ctx, arguments);
    };
    ctx.__patched = true;
  }
  return "installed";
})()`;

// What the names of the realm now on screen came to, measured against the canvas they were drawn
// on. Only the realm's own settlements are read, so a name left from the last draw is not counted.
const READ = `(() => {
  const names = G.cities.map((c) => String(c.name));
  const seen = {};
  const out = [];
  for (const d of window.__names || []) {
    if (!names.includes(d.t) || seen[d.t]) continue;
    seen[d.t] = 1;
    out.push({
      name: d.t,
      outside: Math.max(0, -d.left, d.right - d.cw, -d.top, d.bottom - d.ch),
      margin: Math.min(d.left, d.cw - d.right, d.top, d.ch - d.bottom),
      cw: d.cw,
    });
  }
  window.__names = [];
  return JSON.stringify(out);
})()`;

const OPEN = (i) =>
  `(() => { window.__names = []; openFirstView(${i}); return "opened"; })()`;

/**
 * The run: every first view's settlement names measured against its frame. The opener, the log and
 * the realms are arguments, so a test can hand in a page that answers instead of starting Chrome.
 * @param {{open?: Function, log?: Function, realms?: string[], margin?: number}} [o]
 */
async function main(o) {
  const opt = Object.assign({ log: console.log, margin: MARGIN }, o);
  const s = await (opt.open || open)({
    view: VIEW,
    page: PAGE,
    settleMs: 400,
  });
  const ev = async (expression) => {
    const r = await s.send(
      "Runtime.evaluate",
      { expression, returnByValue: true },
      s.session,
    );
    return r.result.result.value;
  };
  // The index is the game's own: `openFirstView()` takes a position in KINGDOMS, and the realms a
  // player can start are a subset of it, so the check carries the index with the name.
  const realms =
    opt.realms ||
    JSON.parse(
      await ev(
        "JSON.stringify(KINGDOMS.map((k, i) => ({ i: i, name: k.name, nostart: !!k.nostart })).filter((x) => !x.nostart))",
      ),
    );
  const problems = [];
  let measured = 0;
  await ev(INSTALL);
  for (const realm of realms) {
    const i = realm.i;
    await ev(OPEN(i));
    // The first view loads its state and draws after it, so the check waits for the realm on
    // screen to be the realm it asked for rather than for a fixed delay: a name read before the
    // state landed would be the previous realm's.
    for (let wait = 0; wait < 20; wait++) {
      const ready = await ev(
        "JSON.stringify({ k: G.pv ? G.pv.k : null, n: (window.__names||[]).length })",
      );
      const st = JSON.parse(ready);
      if (st.k === i && st.n > 0) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const rows = JSON.parse(await ev(READ));
    if (!rows.length) continue;
    measured += rows.length;
    for (const r of rows) {
      if (r.outside > 0)
        problems.push(
          realm.name +
            ": " +
            r.name +
            " runs " +
            Math.round(r.outside) +
            "px outside the frame",
        );
      else if (r.margin < opt.margin)
        problems.push(
          realm.name +
            ": " +
            r.name +
            " sits " +
            Math.round(r.margin) +
            "px from the edge, under the " +
            opt.margin +
            "px a name needs",
        );
    }
  }
  await s.close();
  if (problems.length) {
    for (const p of problems) console.error("first view label: " + p);
    return 1;
  }
  opt.log(
    "first view labels: " +
      measured +
      " settlement name(s) clear of the frame by " +
      opt.margin +
      "px or more",
  );
  return 0;
}

module.exports = { MARGIN, main };
if (require.main === module) main().then((code) => (process.exitCode = code));
