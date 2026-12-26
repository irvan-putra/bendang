#!/usr/bin/env node
// The expedition panel check's own tests: a panel with one number moved, a panel that is missing
// and a panel the builder did not draw, handed in as text rather than read from the travel note.
// Run: node tools/expedition_panel_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms } = require("./test_common.js");
const panel = require("./expedition_panel_check.js");

const counts = { pass: 0, fail: 0 };
// One test's outcome: nothing when it held, or the reason it did not. A value rather than a branch
// inside the runner, so the runner's own failure line can be driven by a test that throws.
const why = async (fn) => {
  try {
    await fn();
    return "";
  } catch (e) {
    return (e && e.message) || "it threw";
  }
};
const t = async (name, fn) => {
  const reason = await why(fn);
  if (reason) {
    counts.fail++;
    console.log("FAIL " + name + ": " + reason);
  } else {
    counts.pass++;
    console.log("ok   " + name);
  }
};

/** What the game says, in the shape the check reads it. */
const GAME = {
  days: [365, 30],
  factors: [0.85, 1.25],
  ends: [1377, 1042],
  margin: 150,
  cost: 4,
};
/** What the builder draws today. */
const FRESH = { withWind: 0.85 };

const routes = (a) =>
  '<!-- panel:routes:start --><div data-days="' +
  a.days +
  '" data-with="' +
  a.with +
  '" data-against="' +
  a.against +
  '"></div><!-- panel:routes:end -->';
const lateness = (a) =>
  '<!-- panel:lateness:start --><div data-end="' +
  a.ends +
  '" data-grace="' +
  a.grace +
  '" data-margin="' +
  a.margin +
  '" data-cost="' +
  a.cost +
  '"></div><!-- panel:lateness:end -->';
const GOOD_ROUTES = { days: "365 30", with: "0.85", against: "1.25" };
const GOOD_LATE = {
  ends: "1377 1042",
  grace: "1527 1192",
  margin: "150",
  cost: "4",
};
const page = (r = {}, l = {}) =>
  routes(Object.assign({}, GOOD_ROUTES, r)) +
  lateness(Object.assign({}, GOOD_LATE, l));
const check = (html, o) =>
  panel.check(Object.assign({ html, game: GAME, fresh: FRESH }, o));

(async () => {
  await t("a panel that is the game's own numbers has nothing to say", () => {
    assert.deepStrictEqual(check(page()), []);
  });

  await t("a missing routes panel is named", () => {
    assert.deepStrictEqual(check(lateness(GOOD_LATE)), [
      "the routes panel is missing from the travel note",
    ]);
  });

  await t("a missing lateness panel is named", () => {
    assert.deepStrictEqual(check(routes(GOOD_ROUTES)), [
      "the lateness panel is missing from the travel note",
    ]);
  });

  await t("a day that moved is named", () => {
    assert.match(
      check(page({ days: "365 31" }))[0],
      /the panel's days are 365 31, the voyage table gives 365 30/,
    );
  });

  await t("a wind factor that moved is named, both ways", () => {
    assert.match(
      check(page({ with: "0.9" }))[0],
      /with-the-wind factor is 0.9, windSail\(\) gives 0.85/,
    );
    assert.match(
      check(page({ against: "1.5" }))[0],
      /against-it factor is 1.5, windSail\(\) gives 1.25/,
    );
  });

  await t("a panel the builder did not draw is named", () => {
    assert.deepStrictEqual(check(page(), { fresh: { withWind: 0.9 } }), [
      "the panel was not built by this tool: run tools/build_expedition_panels.js",
    ]);
  });

  await t("a lateness number that moved is named", () => {
    assert.match(
      check(page({}, { ends: "1377 1043" }))[0],
      /the band's realm ends are 1377 1043, the game's are 1377 1042/,
    );
    assert.match(
      check(page({}, { grace: "1527 1193" }))[0],
      /the band's grace years are not the realm ends plus 150/,
    );
    assert.match(
      check(page({}, { margin: "151" }))[0],
      /the band's margin is 151, the game's is 150/,
    );
    assert.match(
      check(page({}, { cost: "5" }))[0],
      /the band's fate cost is 5, the game's is 4/,
    );
  });

  await t("a block is the text between its markers, or nothing", () => {
    assert.strictEqual(
      panel.block("a[start]b[end]c", ["[start]", "[end]"]),
      "b",
    );
    assert.strictEqual(
      panel.block("no markers here", ["[start]", "[end]"]),
      "",
    );
    // A close that comes before the open is not a block either.
    assert.strictEqual(panel.block("[end]b[start]", ["[start]", "[end]"]), "");
  });

  await t(
    "an attribute that is not there reads empty, and a list of nothing is empty",
    () => {
      assert.strictEqual(panel.attr('<div data-x="1"></div>', "data-y"), "");
      assert.deepStrictEqual(panel.list("  "), []);
      assert.deepStrictEqual(panel.list("1, 2  3"), [1, 2, 3]);
    },
  );

  await t(
    "the report names each problem and exits one, or says it holds",
    () => {
      const said = [];
      const err = (m) => said.push(m),
        log = (m) => said.push(m);
      assert.strictEqual(panel.report(["a problem"], err, log), 1);
      assert.deepStrictEqual(said, [
        "expedition panel: a problem",
        "1 problem(s) with the travel note's drawing",
      ]);
      said.length = 0;
      assert.strictEqual(panel.report([], err, log), 0);
      assert.deepStrictEqual(said, [
        "expedition panel: the days are the voyage table's and the wind factors are windSail()'s",
      ]);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
