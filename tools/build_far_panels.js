#!/usr/bin/env node
// The two drawings on the far-settlement note (bendang #52).
//
// The note explains one rule three ways in prose: a settlement on a tile with no land earns the
// minimum of all tiles in each resource, that floor comes from the same table every other tile's
// yield comes from, and merging keeps both settlements' yields. A reader has to hold the land
// tiles' ranges in their head to see where the floor comes from, so the note now draws it: the
// ranges as bars, the floor as the line at the bottom of each, a no-land settlement's three
// numbers on that line, and a second panel for two settlements on one tile.
//
// Every number is measured through the game's own yields(), the same call the rule itself goes
// through, so the picture cannot drift from the rule: run the tool and the drawing follows.
// tools/far_panel_check.js fails when the page's drawing is not what this tool draws.
// Run: node tools/build_far_panels.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const prettier = require("prettier");
const { load } = require("./core_sim.js");

const PAGE = path.join(
  __dirname,
  "..",
  "site",
  "notes",
  "how-the-game-plays",
  "index.html",
);
const MARK = {
  yields: ["<!-- panel:yields:start -->", "<!-- panel:yields:end -->"],
  merge: ["<!-- panel:merge:start -->", "<!-- panel:merge:end -->"],
};
const RES = [
  ["f", "food"],
  ["p", "production"],
  ["m", "money"],
];

/** The number as a reader sees it: whole when it is whole, one decimal otherwise. */
const num = (v) => (Math.round(v * 10) / 10).toString();

/** Everything both panels draw, measured through the game's yields(). */
function numbers() {
  const c = load(7);
  const run = (s) => vm.runInContext(s, c);
  return run(`(() => {
    const one = (cities) => {
      G.cities = cities;
      G.builds = { granary: 0, market: 0, fort: 0 };
      G.boons = [];
      G.ant = null;
      return yields();
    };
    const town = (tile, name) => ({ hex: null, tile: tile, name: name, pop: 1 });
    const W = WYIELD, n0 = WYIELD_N0, n = WR.count;
    const rng = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]];
    let land = 0, closed = 0, noLand = null, landTile = null;
    for (let i = n0; i < n; i++) {
      const closedTile = W.substr((i - n0) * 3, 3).charAt(0) === "-";
      const y = one([town(i, "x")]);
      if (closedTile) {
        closed++;
        if (!noLand) noLand = y.slice();
      } else {
        land++;
        for (let k = 0; k < 3; k++) {
          rng[k][0] = Math.min(rng[k][0], y[k]);
          rng[k][1] = Math.max(rng[k][1], y[k]);
        }
        if (landTile === null) landTile = i;
      }
    }
    return {
      land: land,
      closed: closed,
      range: rng,
      floor: WR.yieldFloor().slice(),
      noLand: noLand,
      one: one([town(landTile, "x")]),
      two: one([town(landTile, "x"), town(landTile, "y")]),
    };
  })()`);
}

const W = 340;
const INK = "#26332e";
const ACCENT = "#176b60";
const FLOOR = "#b4553f";

/** A horizontal rule with its value, used for both panels' scale. */
const tick = (x0, x1, y, value) =>
  `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="#d7dcd9" stroke-width="1" />` +
  `<text x="${x0 - 6}" y="${y + 4}" font-size="9" fill="#55635e" text-anchor="end">${num(value)}</text>`;

/** The y each column's floor line is drawn at, from the same scale the drawing uses. */
function floorLineY(n) {
  const top = 16,
    base = 150,
    px = (v) => base - (v / 3.2) * (base - top);
  return n.floor.map((v) => Math.round(px(v) * 100) / 100);
}

/** The land tiles' ranges, the floor at the bottom of each, and a no-land settlement on it. */
function svgYields(n) {
  const top = 16,
    base = 150,
    px = (v) => base - (v / 3.2) * (base - top);
  const cols = [90, 180, 270];
  let s =
    `<figure style="margin:16px 0">` +
    `<svg viewBox="0 0 ${W} 210" width="100%" role="img" aria-labelledby="p-yields-t" ` +
    `data-floor="${n.floor.map(num).join(" ")}" ` +
    n.range
      .map((r, k) => `data-range-${RES[k][0]}="${num(r[0])} ${num(r[1])}" `)
      .join("") +
    `data-noland="${n.noLand.map(num).join(" ")}">` +
    `<title id="p-yields-t">The land tiles' yields, the floor at the bottom of each, and a settlement with no land on that floor</title>`;
  for (const v of [0, 1, 2, 3]) s += tick(46, W - 6, px(v), v);
  RES.forEach(([key, label], k) => {
    const x = cols[k],
      [lo, hi] = n.range[k];
    s +=
      `<rect x="${x - 17}" y="${px(hi)}" width="34" height="${px(lo) - px(hi)}" ` +
      `fill="${ACCENT}" fill-opacity="0.16" stroke="${ACCENT}" stroke-width="1" />`;
    s +=
      `<line x1="${x - 22}" y1="${px(n.floor[k])}" x2="${x + 22}" y2="${px(n.floor[k])}" ` +
      `stroke="${FLOOR}" stroke-width="2" stroke-dasharray="5 3" />`;
    s +=
      `<circle cx="${x}" cy="${px(n.noLand[k])}" r="4" fill="${FLOOR}" />` +
      `<text x="${x}" y="${px(hi) - 6}" font-size="10" fill="${INK}" text-anchor="middle">${num(hi)}</text>` +
      `<text x="${x}" y="170" font-size="11" fill="${INK}" text-anchor="middle">${label}</text>`;
  });
  s +=
    `<text x="${W / 2}" y="192" font-size="10" fill="#55635e" text-anchor="middle">` +
    `The dashed line is the floor, ${n.floor.map(num).join(" / ")}.</text>` +
    `</svg><figcaption style="font-size:11px;color:#55635e;margin-top:6px">` +
    `The floor is the bottom of every land tile's range, and a settlement with no land ` +
    `(the dot) earns exactly it. Measured from the same table the game reads: ` +
    `${n.land.toLocaleString("en-US")} land tiles, ${n.closed.toLocaleString("en-US")} with no land.` +
    `</figcaption></figure>`;
  return s;
}

/** Two settlements on one tile: both keep their yield, so the tile's income doubles. */
function svgMerge(n) {
  const base = 120,
    px = (v) => base - (v / 5.4) * (base - 16);
  const groups = [
    ["one settlement", n.one, 90],
    ["two on one tile", n.two, 250],
  ];
  let s =
    `<figure style="margin:16px 0">` +
    `<svg viewBox="0 0 ${W} 170" width="100%" role="img" aria-labelledby="p-merge-t" ` +
    `data-merge-one="${n.one.map(num).join(" ")}" data-merge-two="${n.two.map(num).join(" ")}">` +
    `<title id="p-merge-t">One settlement on a tile and two on the same tile, both keeping their yield</title>`;
  for (const v of [0, 2, 4]) s += tick(30, W - 6, px(v), v);
  for (const [label, vals, cx] of groups) {
    vals.forEach((v, k) => {
      const x = cx - 40 + k * 40;
      s +=
        `<rect x="${x - 12}" y="${px(v)}" width="24" height="${base - px(v)}" ` +
        `fill="${ACCENT}" fill-opacity="0.18" stroke="${ACCENT}" stroke-width="1" />` +
        `<text x="${x}" y="${px(v) - 5}" font-size="10" fill="${INK}" text-anchor="middle">${num(v)}</text>`;
    });
    s += `<text x="${cx}" y="146" font-size="11" fill="${INK}" text-anchor="middle">${label}</text>`;
  }
  s +=
    `<text x="${W / 2}" y="163" font-size="10" fill="#55635e" text-anchor="middle">` +
    `Food, production and money.</text>` +
    `</svg><figcaption style="font-size:11px;color:#55635e;margin-top:6px">` +
    `Both settlements keep their yield, so the tile earns twice. Measured on one tile ` +
    `through the game's own yields().</figcaption></figure>`;
  return s;
}

/**
 * What went wrong, as one line: an error's own message, or the value itself when whatever was
 * thrown carries none.
 */
const reason = (e) => String(e && e.message ? e.message : e);

/**
 * The page with both panels replaced by what the game measures now. The numbers are an argument, so
 * a test can hand in its own and read what the drawing comes out as.
 */
function build(html, n) {
  const measured = n || numbers();
  const put = (src, [open, close], svg) => {
    const a = src.indexOf(open),
      b = src.indexOf(close);
    if (a < 0 || b < a)
      throw new Error("the page has no " + open + " ... " + close + " block");
    return src.slice(0, a + open.length) + "\n" + svg + "\n" + src.slice(b);
  };
  return put(
    put(html, MARK.yields, svgYields(measured)),
    MARK.merge,
    svgMerge(measured),
  );
}

/**
 * The run: both drawings rebuilt from the game's own yields(), written over the page when they
 * differ from what is there. The page, the destination and the numbers are arguments, so a test can
 * hand in a page of its own and read what comes out.
 * @param {{page?: string, out?: string, n?: object, log?: Function, err?: Function}} [o]
 */
async function main(o) {
  const opt = Object.assign(
    { page: PAGE, log: console.log, err: console.error },
    o,
  );
  try {
    const before = fs.readFileSync(opt.page, "utf8");
    const n = opt.n || numbers();
    // Formatted through prettier here rather than by hand, so the file the generator writes is the
    // file `npm run format` expects: without this the drawing is written unformatted, the page it
    // ships on is committed formatted, and the two never match, so the tool rewrites the page on
    // every run and its "already what the game measures" answer can never be given.
    const after = await prettier.format(build(before, n), {
      filepath: opt.page,
    });
    if (after === before) {
      opt.log("far panels: already what the game measures");
      return 0;
    }
    fs.writeFileSync(opt.out || opt.page, after);
    opt.log(
      "far panels: written, floor " +
        n.floor.map(num).join(" / ") +
        ", land ranges " +
        n.range.map((r) => num(r[0]) + "-" + num(r[1])).join(", ") +
        ", no land " +
        n.noLand.map(num).join(" / "),
    );
    return 0;
  } catch (e) {
    opt.err("far panels: " + reason(e));
    return 1;
  }
}

module.exports = {
  numbers,
  num,
  tick,
  reason,
  floorLineY,
  svgYields,
  svgMerge,
  build,
  main,
  MARK,
  PAGE,
};

if (require.main === module)
  main().then((code) => {
    process.exitCode = code;
  });
