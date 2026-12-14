#!/usr/bin/env node
// Side by side: do the shipped 3D view (site/view-3d.js) and the staged fork
// (site/view-3d-next.js) agree about which polygons are inside-out? The verdict is observable in
// what gets drawn: a polygon judged inside-out is filled even-odd against the world-edge ring,
// every other polygon is filled plainly, and the fork adds a third outcome, a speck at the
// antipode that is not drawn at all. So each case is recorded as the sequence of fill rules the
// disc draw produced, and two views agree when their sequences are the same length and the same
// rules in the same order.
//
//   node tools/view_detector_sweep.js            the sampled pass, small enough for CI
//   node tools/view_detector_sweep.js --full     every anchor in the grid, off CI
//   node tools/view_detector_sweep.js --verbose  print every disagreement, not just the count
//
// Exit 1 on any disagreement, and on any case where one view drew nothing at all: an empty
// recording means the page never reached the disc, which would make agreement meaningless.
const { boot } = require("./page_harness.js");

const FULL = process.argv.includes("--full");
const VERBOSE = process.argv.includes("--verbose");

// The anchors the disc can be centred on. The page's own state carries the anchor as S.glon and
// S.glat, which is what the fork's containment test reads, so the grid is over those.
// The morph stage: the disc's polygon loop only draws while the view is on its way from the globe
// to the flat map (S.mph below 1), and the stage decides how far the unroll has gone, which is
// what the inside-out decision depends on. 1 is the settled board, where the polygons are not
// drawn at all.
const MPH = FULL
  ? [0.2, 0.3, 0.35, 0.4, 0.5, 0.6, 0.75, 0.9]
  : [0.3, 0.5, 0.75];
const LON = [];
const LAT = [];
const lonStep = FULL ? 5 : 30;
const latStep = FULL ? 10 : 30;
for (let lon = -180; lon < 180; lon += lonStep) LON.push(lon);
for (let lat = -80; lat <= 80; lat += latStep) LAT.push(lat);

/**
 * The map's own measured box, which jsdom reports as zero: with no box the disc's radius is zero
 * and every value the inside-out decision reads is NaN, so the decision can never fire and a sweep
 * would compare nothing. The same numbers the harness uses elsewhere: the phone frame the page is
 * drawn for, 411 by 300.
 */
function box(win) {
  for (const [name, size] of [
    ["clientWidth", 411],
    ["clientHeight", 300],
  ])
    Object.defineProperty(win.Element.prototype, name, {
      configurable: true,
      get() {
        return this.id === "map" ? size : 0;
      },
    });
}

/** One page, with the fill calls on its canvas recorded from now on. */
function page(fork) {
  const g = boot("", null, null, undefined, (win) => {
    box(win);
    if (fork) win.__view3dNext = true;
  });
  // The disc only draws for the fictional era: isGlobe() reads G.fic.
  g.run("G.fic = true");
  const canvas = g.doc.querySelector("canvas");
  if (!canvas) throw new Error("no canvas on the page");
  const ctx = canvas.getContext("2d");
  const fills = [];
  // The fake context hands back a function for any name it does not hold, so assigning fill here
  // is what the page will call.
  ctx.fill = (path, rule) => {
    fills.push(rule === "evenodd" ? "ring" : "plain");
  };
  // The disc only draws in the 2.5D mode, and the morph into it runs on the page's own clock, so
  // the page is put there once and the clock is run on until the disc has settled.
  if (g.win.bendangView) {
    g.win.bendangView.set("25d");
    g.win.__clock.advance(5000);
  }
  return {
    g,
    fills,
    view: () => g.win.bendangView,
    which: () => g.win.bendangView && g.win.bendangView.mode(),
    settle(ms) {
      g.win.__clock.advance(ms);
    },
    close() {
      g.dom.window.close();
    },
  };
}

/** The fill rules one view draws for one anchor, or an error string when it cannot be driven. */
function record(p, lon, lat, mph) {
  const v = p.view();
  if (!v) return { error: "the page has no 3D view" };
  const S = v.state;
  S.mph = mph;
  S.glon = lon;
  S.glat = lat;
  p.fills.length = 0;
  v.draw();
  return { fills: p.fills.slice() };
}

const shipped = page(false);
const fork = page(true);
// The fork only loads when the page asks for it; if the seam did not fire, every case below would
// compare the shipped view against itself.
if (!fork.g.doc.querySelector("canvas")) {
  console.log(
    "the fork's page has no canvas: the seam did not load view-3d-next.js",
  );
  process.exit(1);
}

const rings = (fills) => fills.filter((f) => f === "ring").length;
let cases = 0;
const disagreements = [];
const ringTotal = { shipped: 0, fork: 0 };
let empties = 0;
for (const lon of LON) {
  for (const lat of LAT) {
    for (const mph of MPH) {
      cases++;
      const a = record(shipped, lon, lat, mph);
      const b = record(fork, lon, lat, mph);
      if (a.error || b.error) {
        disagreements.push({ lon, lat, mph, why: a.error || b.error });
        continue;
      }
      if (!a.fills.length || !b.fills.length) {
        empties++;
        continue;
      }
      ringTotal.shipped += rings(a.fills);
      ringTotal.fork += rings(b.fills);
      if (a.fills.length !== b.fills.length) {
        disagreements.push({
          lon,
          lat,
          mph,
          why:
            "different number of polygons drawn: shipped " +
            a.fills.length +
            ", fork " +
            b.fills.length,
        });
        continue;
      }
      for (let i = 0; i < a.fills.length; i++)
        if (a.fills[i] !== b.fills[i]) {
          disagreements.push({
            lon,
            lat,
            why:
              "polygon " +
              i +
              ": shipped " +
              a.fills[i] +
              ", fork " +
              b.fills[i],
          });
          break;
        }
    }
  }
}
shipped.close();
fork.close();

// A sweep where neither view ever judged a polygon inside-out has compared nothing: the branch
// under test never ran. That is reported as a failure, not as agreement.
console.log(
  "inside-out polygons drawn: shipped " +
    ringTotal.shipped +
    ", fork " +
    ringTotal.fork,
);
console.log(
  (FULL ? "full" : "sampled") +
    " sweep: " +
    cases +
    " anchors, " +
    disagreements.length +
    " disagreements, " +
    empties +
    " anchors where a view drew nothing",
);
if (VERBOSE)
  for (const d of disagreements)
    console.log("  " + d.lon + "," + d.lat + ": " + d.why);
if (!ringTotal.shipped && !ringTotal.fork) {
  console.log(
    "vacuous: neither view judged a single polygon inside-out, so nothing was compared",
  );
  process.exit(1);
}
if (disagreements.length || empties) process.exit(1);
