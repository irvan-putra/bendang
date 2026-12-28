#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The border layers (#43, #51): that every year the view can show resolves to a window, that every
// polity sits inside the box it was clipped to, that each row carries a span and rings a canvas can
// draw, that the file says which source release and file hash it came from, and that the world file
// carries the same source as the Indonesia one, so the game map and Realms over time cannot drift
// apart.
//   node tools/borders_check.js [site dir]
//
// The site directory is an argument, defaulting to this repository's site/: the checks are a
// function of the files they read, so each of their refusals is driven from a fixture in
// tools/build_tools_tests.js rather than only by breaking the committed layers.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const SITE = path.join(__dirname, "..", "site");

/**
 * Read a site directory's three files and check them.
 * @param {string} site the directory holding data-borders.js, data-borders-world.js and
 *   view-realms.js
 * @returns {{name: string, ok: boolean, detail: string}[]} one result per check
 */
function check(site) {
  const ctx = { console };
  ctx.globalThis = ctx;
  strykerContext(ctx);
  new vm.Script(fs.readFileSync(path.join(site, "data-borders.js"), "utf8"), {
    filename: "data-borders.js",
  }).runInContext(ctx);
  const B = ctx.BORDERS;
  new vm.Script(
    fs.readFileSync(path.join(site, "data-borders-world.js"), "utf8"),
    {
      filename: "data-borders-world.js",
    },
  ).runInContext(ctx);
  const W = ctx.BORDERS_WORLD;
  const view = strykerContext({});
  new vm.Script(fs.readFileSync(path.join(site, "view-realms.js"), "utf8"), {
    filename: "view-realms.js",
  }).runInContext(view);
  // the view's own span, read out of the page rather than restated here
  const FROM = vm.runInContext("REALM_VIEW_FROM", view),
    TO = vm.runInContext("REALM_VIEW_TO", view);

  const res = [];
  const add = (name, ok, detail) => res.push({ name, ok, detail });

  // The world file: same source, same release, same hash, and a box that covers the world.
  add(
    "the world file comes from the same pinned source as the Indonesia one",
    W &&
      W.release === B.release &&
      W.sha256 === B.sha256 &&
      W.from === B.from &&
      W.to === B.to,
    W
      ? W.release + ", sha256 " + String(W.sha256).slice(0, 12) + "..."
      : "not loaded",
  );
  add(
    "the world file's box covers the whole world and its rows sit inside it",
    !!W &&
      W.box[0] <= -179 &&
      W.box[2] >= 179 &&
      W.polities.every((p) =>
        p[3].every((r) =>
          r.every(
            (pt) =>
              pt[0] >= W.box[0] - 0.01 &&
              pt[0] <= W.box[2] + 0.01 &&
              pt[1] >= W.box[1] - 0.01 &&
              pt[1] <= W.box[3] + 0.01,
          ),
        ),
      ),
    W
      ? W.polities.length + " polities, box " + JSON.stringify(W.box)
      : "not loaded",
  );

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

  return res;
}

/**
 * Print the results and say whether the run failed.
 * @param {{name: string, ok: boolean, detail: string}[]} res one result per check
 * @param {Function} log where to print
 * @returns {number} how many checks failed
 */
function report(res, log = console.log) {
  let bad = 0;
  for (const c of res) {
    log((c.ok ? "ok   " : "FAIL ") + c.name + " :: " + c.detail);
    if (!c.ok) bad++;
  }
  return bad;
}

if (require.main === module) {
  const site = process.argv[2] || SITE;
  process.exit(report(check(site)) ? 1 : 0);
}

module.exports = { check, report };
