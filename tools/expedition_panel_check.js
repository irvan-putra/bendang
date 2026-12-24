#!/usr/bin/env node
// The travel note's days drawing holds the numbers the game counts (bendang #53).
//
// The note says travel time is real and that the wind changes the days under sail. The panel draws
// that instead of asserting it, and this is the check that the drawing is still the rule: the days
// on each row are compared with the voyage table the game reads, and the two wind factors with what
// windSail() returns, so a typed-in number or a stale drawing fails here rather than sitting on the
// page looking right.
// Run: node tools/expedition_panel_check.js
const fs = require("fs");
const vm = require("vm");
const { load } = require("./core_sim.js");
const { numbers, MARK, PAGE } = require("./build_expedition_panels.js");

const problems = [];
const fail = (what) => problems.push(what);

/** The block between the panel's two markers, or "" when the page has none. */
function block(html, [open, close]) {
  const a = html.indexOf(open),
    b = html.indexOf(close);
  return a < 0 || b < a ? "" : html.slice(a + open.length, b);
}

/** One attribute's value from the panel, as the page has it. */
const attr = (svg, name) => {
  const m = svg.match(new RegExp(name + '="([^"]*)"'));
  return m ? m[1] : "";
};

const list = (s) =>
  s
    .trim()
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);

const html = fs.readFileSync(PAGE, "utf8");
const panel = block(html, MARK.routes);
if (!panel) fail("the routes panel is missing from the travel note");

if (panel) {
  // The days, read again from the game rather than from the builder's own answer.
  const c = load(7);
  const fromGame = vm.runInContext(
    `(VOYAGES.srivijaya || []).filter((v) => v.to && v.days).map((v) => v.days)`,
    c,
  );
  const onPage = list(attr(panel, "data-days"));
  if (fromGame.join(" ") !== onPage.join(" "))
    fail(
      "the panel's days are " +
        onPage.join(" ") +
        ", the voyage table gives " +
        fromGame.join(" "),
    );
  // The two wind factors, read the same way.
  const factors = vm.runInContext(
    `[windSail(4.5 / 12, 1, 1).f, windSail(4.5 / 12, -1, -1).f]`,
    c,
  );
  if (Math.abs(+attr(panel, "data-with") - factors[0]) > 0.001)
    fail(
      "the panel's with-the-wind factor is " +
        attr(panel, "data-with") +
        ", windSail() gives " +
        factors[0],
    );
  if (Math.abs(+attr(panel, "data-against") - factors[1]) > 0.001)
    fail(
      "the panel's against-it factor is " +
        attr(panel, "data-against") +
        ", windSail() gives " +
        factors[1],
    );
  // The drawing is what the builder draws today, so a stale panel cannot pass.
  const fresh = numbers();
  if (!panel.includes('data-with="' + fresh.withWind + '"'))
    fail(
      "the panel was not built by this tool: run tools/build_expedition_panels.js",
    );
}

// The lateness band: every realm's end and grace, and the two constants, read from the game.
const late = block(html, MARK.lateness);
if (!late) fail("the lateness panel is missing from the travel note");
else {
  const c2 = load(7);
  const ends = vm.runInContext(
    `KINGDOMS.filter((k) => k.end && k.end.y).map((k) => k.end.y)`,
    c2,
  );
  const margin = vm.runInContext(`FOUND_MARGIN`, c2);
  const cost = vm.runInContext(`FATE_FX.foundOffPeriod`, c2);
  if (list(attr(late, "data-end")).join(" ") !== ends.join(" "))
    fail(
      "the band's realm ends are " +
        attr(late, "data-end") +
        ", the game's are " +
        ends.join(" "),
    );
  if (
    list(attr(late, "data-grace")).join(" ") !==
    ends.map((y) => y + margin).join(" ")
  )
    fail("the band's grace years are not the realm ends plus " + margin);
  if (+attr(late, "data-margin") !== margin)
    fail(
      "the band's margin is " +
        attr(late, "data-margin") +
        ", the game's is " +
        margin,
    );
  if (+attr(late, "data-cost") !== cost)
    fail(
      "the band's fate cost is " +
        attr(late, "data-cost") +
        ", the game's is " +
        cost,
    );
}

if (problems.length) {
  for (const p of problems) console.error("expedition panel: " + p);
  console.error(problems.length + " problem(s) with the travel note's drawing");
  process.exit(1);
}
console.log(
  "expedition panel: the days are the voyage table's and the wind factors are windSail()'s",
);
