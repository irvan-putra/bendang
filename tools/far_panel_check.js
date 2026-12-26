#!/usr/bin/env node
// The far-settlement note's two drawings hold the numbers the game measures (bendang #52).
//
// The note explains the no-land rule in prose: a settlement on a tile with no land earns the
// minimum of all tiles in each resource, and merging keeps both settlements' yields. The two
// panels draw that instead of asserting it, and this is the check that the drawing is still the
// rule: every figure in it is compared with the game's own yields(), the floor line included, so a
// typed-in number or a stale drawing fails here rather than sitting on the page looking right.
// Run: node tools/far_panel_check.js
const fs = require("fs");
const { numbers, floorLineY, MARK, PAGE } = require("./build_far_panels.js");

/** The block between a panel's two markers, or "" when the page has none. */
function block(html, [open, close]) {
  const a = html.indexOf(open),
    b = html.indexOf(close);
  return a < 0 || b < a ? "" : html.slice(a + open.length, b);
}

/** One attribute's value from a panel, as the page has it. */
const attr = (svg, name) => {
  const m = svg.match(new RegExp(name + '="([^"]*)"'));
  return m ? m[1] : "";
};

/** Two lists of numbers, compared as the reader sees them. */
const sameNumbers = (a, b) =>
  a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.05);

const list = (s) => s.trim().split(/\s+/).filter(Boolean).map(Number);

/**
 * The check itself. The page and the game's own numbers are parameters, so a test can hand in a
 * panel with one figure moved instead of rebuilding the note.
 * @param {{html?: string, n?: object, floorY?: number[]}} [o]
 */
function check(o) {
  const html = (o && o.html) || fs.readFileSync(PAGE, "utf8");
  const n = (o && o.n) || numbers();
  const floorY = (o && o.floorY) || floorLineY(n);
  const problems = [];
  const fail = (what) => problems.push(what);

  // Panel one: the land tiles' ranges, the floor at the bottom of each, and a settlement with no
  // land on that floor.
  const y = block(html, MARK.yields);
  if (!y) fail("the yields panel is missing from the note");
  else {
    if (!sameNumbers(list(attr(y, "data-floor")), n.floor))
      fail(
        "the panel's floor is " +
          attr(y, "data-floor") +
          ", the game's floor is " +
          n.floor.join(" "),
      );
    for (const [k, name] of [
      [0, "food"],
      [1, "production"],
      [2, "money"],
    ]) {
      const drawn = list(attr(y, "data-range-" + name[0]));
      if (!sameNumbers(drawn, n.range[k]))
        fail(
          "the panel's " +
            name +
            " range is " +
            drawn.join("–") +
            ", the land tiles give " +
            n.range[k].join("–"),
        );
    }
    if (!sameNumbers(list(attr(y, "data-noland")), n.noLand))
      fail(
        "the panel puts a no-land settlement at " +
          attr(y, "data-noland") +
          ", the game gives it " +
          n.noLand.join(" "),
      );
    // The floor is drawn, not only written: each column's dashed line sits at the y the floor's
    // value maps to, so a line left behind at an old value fails even when the attribute is right.
    // The markup is read with [^>] rather than line by line, because the page is
    // prettier-formatted and a single element's attributes can sit on separate lines.
    const want = floorY.map((v) => Math.round(v));
    const drawn = [...y.matchAll(/<line[^>]*stroke-dasharray[^>]*>/g)].map(
      (m) => {
        const v = m[0].match(/y1="([\d.]+)"/);
        return v ? Math.round(Number(v[1])) : NaN;
      },
    );
    if (drawn.length !== want.length || !sameNumbers(drawn, want))
      fail(
        "the floor line is drawn at " +
          drawn.join(", ") +
          ", the floor's values sit at " +
          want.join(", "),
      );
  }

  // Panel two: two settlements on one tile, both keeping their yield.
  const m = block(html, MARK.merge);
  if (!m) fail("the merging panel is missing from the note");
  else {
    if (!sameNumbers(list(attr(m, "data-merge-one")), n.one))
      fail(
        "the panel's one-settlement yields are " +
          attr(m, "data-merge-one") +
          ", the game gives " +
          n.one.join(" "),
      );
    if (!sameNumbers(list(attr(m, "data-merge-two")), n.two))
      fail(
        "the panel's two-settlement yields are " +
          attr(m, "data-merge-two") +
          ", the game gives " +
          n.two.join(" "),
      );
  }
  return problems;
}

/** What the run prints, and the exit code it ends with. */
function report(problems, log = console.log) {
  for (const p of problems) log(p);
  log(
    problems.length
      ? problems.length + " problem(s) with the note's drawings"
      : "far panels: the floor, the ranges, the no-land numbers and the merged yields are the game's own",
  );
  return problems.length ? 1 : 0;
}

module.exports = { block, attr, sameNumbers, list, check, report, MARK };
if (require.main === module) process.exit(report(check()));
