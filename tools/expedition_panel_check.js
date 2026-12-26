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
const { numbers, MARK, PAGE } = require("./build_expedition_panels.js");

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

/**
 * What the game itself says, read out of its own code: the voyage days the panel draws, the two
 * wind factors, and the lateness band's ends, margin and fate cost. One load answers all of them.
 * @param {Function} [load]
 */
function gameFacts(load) {
  const c = (load || require("./core_sim.js").load)(7);
  const read = (src) => vm.runInContext(src, c);
  return {
    days: read(
      `(VOYAGES.srivijaya || []).filter((v) => v.to && v.days).map((v) => v.days)`,
    ),
    factors: read(`[windSail(4.5 / 12, 1, 1).f, windSail(4.5 / 12, -1, -1).f]`),
    ends: read(`KINGDOMS.filter((k) => k.end && k.end.y).map((k) => k.end.y)`),
    margin: read(`FOUND_MARGIN`),
    cost: read(`FATE_FX.foundOffPeriod`),
  };
}

/**
 * The check itself. The page and what the game says are parameters, so a test can hand in a panel
 * with one number moved instead of rebuilding the note.
 * @param {{html?: string, game?: object, fresh?: object}} [o]
 */
function check(o) {
  const html = (o && o.html) || fs.readFileSync(PAGE, "utf8");
  const game = (o && o.game) || gameFacts();
  const fresh = (o && o.fresh) || numbers();
  const problems = [];
  const fail = (what) => problems.push(what);

  const panel = block(html, MARK.routes);
  if (!panel) fail("the routes panel is missing from the travel note");

  if (panel) {
    // The days, read again from the game rather than from the builder's own answer.
    const onPage = list(attr(panel, "data-days"));
    if (game.days.join(" ") !== onPage.join(" "))
      fail(
        "the panel's days are " +
          onPage.join(" ") +
          ", the voyage table gives " +
          game.days.join(" "),
      );
    // The two wind factors, read the same way.
    if (Math.abs(+attr(panel, "data-with") - game.factors[0]) > 0.001)
      fail(
        "the panel's with-the-wind factor is " +
          attr(panel, "data-with") +
          ", windSail() gives " +
          game.factors[0],
      );
    if (Math.abs(+attr(panel, "data-against") - game.factors[1]) > 0.001)
      fail(
        "the panel's against-it factor is " +
          attr(panel, "data-against") +
          ", windSail() gives " +
          game.factors[1],
      );
    // The drawing is what the builder draws today, so a stale panel cannot pass.
    if (!panel.includes('data-with="' + fresh.withWind + '"'))
      fail(
        "the panel was not built by this tool: run tools/build_expedition_panels.js",
      );
  }

  // The lateness band: every realm's end and grace, and the two constants, read from the game.
  const late = block(html, MARK.lateness);
  if (!late) fail("the lateness panel is missing from the travel note");
  else {
    if (list(attr(late, "data-end")).join(" ") !== game.ends.join(" "))
      fail(
        "the band's realm ends are " +
          attr(late, "data-end") +
          ", the game's are " +
          game.ends.join(" "),
      );
    if (
      list(attr(late, "data-grace")).join(" ") !==
      game.ends.map((y) => y + game.margin).join(" ")
    )
      fail("the band's grace years are not the realm ends plus " + game.margin);
    if (+attr(late, "data-margin") !== game.margin)
      fail(
        "the band's margin is " +
          attr(late, "data-margin") +
          ", the game's is " +
          game.margin,
      );
    if (+attr(late, "data-cost") !== game.cost)
      fail(
        "the band's fate cost is " +
          attr(late, "data-cost") +
          ", the game's is " +
          game.cost,
      );
  }
  return problems;
}

/** What the run prints, and the exit code it ends with. */
function report(problems, err = console.error, log = console.log) {
  if (problems.length) {
    for (const p of problems) err("expedition panel: " + p);
    err(problems.length + " problem(s) with the travel note's drawing");
    return 1;
  }
  log(
    "expedition panel: the days are the voyage table's and the wind factors are windSail()'s",
  );
  return 0;
}

module.exports = { block, attr, list, gameFacts, check, report, MARK };
if (require.main === module) process.exit(report(check()));
