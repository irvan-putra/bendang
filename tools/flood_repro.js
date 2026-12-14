#!/usr/bin/env node
// The reproducer for issue #34: the 3D view's inside-out test plain-fills polygons that hug the
// world-edge ring, and a plain fill of a rim-hugging polygon covers the disc, which is the grey
// ocean the notes describe. It is expected to FAIL until that is fixed: a test that fails for a
// documented reason is a reproducer, not a red gate, so it is deliberately not part of
// `mise run check` or the coverage run. Run it by hand:
//   node tools/flood_repro.js
// It reads the page's own drawing, not the view's internals: the polygon paths the view builds
// are recorded as they are handed to the canvas, and a polygon counts as hugging the rim when
// every point it drew sits at 90% or more of the furthest point drawn in that frame.
const { boot } = require("./page_harness.js");

// The state the flood was reproduced at: the fictional era, the map centred on longitude -180
// latitude -60, mid-morph at stage 0.2.
const STATE = { mph: 0.2, lon: -180, lat: -60 };
// The map's own box, the phone frame the page is drawn for. jsdom reports it as zero, and with no
// box the disc's geometry is NaN.
const W = 411,
  H = 300;

const g = boot("", null, null, undefined, (win) => {
  for (const [name, size] of [
    ["clientWidth", W],
    ["clientHeight", H],
  ])
    Object.defineProperty(win.Element.prototype, name, {
      configurable: true,
      get() {
        return this.id === "map" ? size : 0;
      },
    });
  // Record every point the view puts in a polygon path, and whether the path was ring-filled.
  const Real = win.Path2D;
  win.Path2D = class extends Real {
    constructor() {
      super();
      this.pts = [];
    }
    moveTo(x, y) {
      this.pts.push([x, y]);
      return super.moveTo(x, y);
    }
    lineTo(x, y) {
      this.pts.push([x, y]);
      return super.lineTo(x, y);
    }
  };
});

g.run("G.fic = true");
const view = g.win.bendangView;
if (!view) {
  console.log("no 3D view on the page");
  process.exit(1);
}
view.set("25d");
g.win.__clock.advance(300);

const ctx = g.doc.querySelector("canvas").getContext("2d");
const filled = [];
ctx.fill = (path, rule) => {
  if (path && path.pts && path.pts.length)
    filled.push({ pts: path.pts, ring: rule === "evenodd" });
};
const S = view.state;
S.mph = STATE.mph;
S.glon = STATE.lon;
S.glat = STATE.lat;
view.draw();

const dist = (p) => Math.hypot(p[0] - W / 2, p[1] - H / 2);
let far = 0;
for (const f of filled) for (const p of f.pts) far = Math.max(far, dist(p));
const rim = filled.filter(
  (f) => !f.ring && Math.min(...f.pts.map(dist)) > far * 0.9,
);
g.dom.window.close();

console.log(
  "state: stage " +
    STATE.mph +
    ", anchor " +
    STATE.lon +
    "," +
    STATE.lat +
    ", fictional era",
);
console.log(
  "polygon paths filled: " +
    filled.length +
    ", of them ring-filled: " +
    filled.filter((f) => f.ring).length,
);
console.log(
  "plain-filled polygons that hug the rim: " +
    rim.length +
    " (of " +
    filled.length +
    " drawn, furthest point " +
    Math.round(far) +
    " px from the disc centre)",
);
if (rim.length) {
  console.log(
    "flood: " +
      rim.length +
      " polygons are filled plainly while every point they drew sits on the rim, so each fill",
  );
  console.log(
    "covers the disc. Issue #34. The inside-out test in site/view-3d.js does not catch them.",
  );
  process.exit(1);
}
console.log(
  "no flood at this state: every rim-hugging polygon was ring-filled",
);
