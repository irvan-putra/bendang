#!/usr/bin/env node
// The border layer behind Realms over time (#43): that every year the view can show resolves to a
// window, that every polity sits inside the box it was clipped to, that each row carries a span and
// rings a canvas can draw, and that the file says which source release and file hash it came from.
//   node tools/borders_check.js
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const SITE = path.join(__dirname, "..", "site");
const ctx = { console };
ctx.globalThis = ctx;
vm.createContext(ctx);
new vm.Script(fs.readFileSync(path.join(SITE, "data-borders.js"), "utf8"), {
  filename: "data-borders.js",
}).runInContext(ctx);
const B = ctx.BORDERS;
const view = vm.createContext({});
new vm.Script(fs.readFileSync(path.join(SITE, "view-realms.js"), "utf8"), {
  filename: "view-realms.js",
}).runInContext(view);
// the view's own span, read out of the page rather than restated here
const FROM = vm.runInContext("REALM_VIEW_FROM", view),
  TO = vm.runInContext("REALM_VIEW_TO", view);

const res = [];
const add = (name, ok, detail) => res.push({ name, ok, detail });

const windows = B.windows || [];
let uncovered = [];
let w = 0;
for (let y = FROM; y <= TO; y++) {
  while (w < windows.length && windows[w][1] < y) w++;
  if (!windows[w] || windows[w][0] > y) uncovered.push(y);
}
add(
  "every year the view can show resolves to a window",
  uncovered.length === 0,
  uncovered.length
    ? uncovered.length + " years uncovered, first " + uncovered[0]
    : windows.length + " windows cover " + FROM + " to " + TO,
);

const [x0, y0, x1, y1] = B.box || [0, 0, 0, 0];
let outside = 0,
  badSpan = 0,
  badRing = 0,
  verts = 0;
for (const p of B.polities || []) {
  if (p[1] < FROM || p[2] > TO || p[1] > p[2]) badSpan++;
  if (!Array.isArray(p[3]) || !p[3].length) badRing++;
  for (const ring of p[3] || []) {
    if (!Array.isArray(ring) || ring.length < 3) badRing++;
    for (const pt of ring) {
      verts++;
      if (pt[0] < x0 || pt[0] > x1 || pt[1] < y0 || pt[1] > y1) outside++;
    }
  }
}
add(
  "every polity sits inside the box it was clipped to",
  outside === 0,
  outside + " points outside " + JSON.stringify(B.box) + " of " + verts,
);
add(
  "every row carries a span inside the view's years and rings a canvas can draw",
  badSpan === 0 && badRing === 0,
  badSpan +
    " bad spans, " +
    badRing +
    " bad rings, " +
    (B.polities || []).length +
    " polities",
);
add(
  "the file says which source release and file hash it came from",
  typeof B.release === "string" &&
    B.release.length > 2 &&
    /^[a-f0-9]{64}$/.test(B.sha256 || "") &&
    typeof B.doi === "string" &&
    typeof B.built === "string",
  B.source +
    " " +
    B.release +
    ", sha256 " +
    String(B.sha256).slice(0, 12) +
    "..., built " +
    B.built,
);

let bad = 0;
for (const c of res) {
  console.log((c.ok ? "ok   " : "FAIL ") + c.name + " :: " + c.detail);
  if (!c.ok) bad++;
}
process.exit(bad ? 1 : 0);
