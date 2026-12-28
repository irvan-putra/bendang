#!/usr/bin/env node
// The opening arc's guard holds fifteen rules, and each one has its own sentence for the day it
// fails. A rule whose sentence has never been printed is a rule nobody has seen work: the guard
// read 129 of 187 statements because every one of those sentences was unread.
//
// So this runs the guard once per planted fault - OPENING_ARC_BREAK names the one thing to break -
// and holds it to the sentence it should say, then once with no fault to see it pass. The words are
// the guard's own: if a rule is rewritten, the sentence here changes with it or this test fails.
//
// Run: node tools/opening_arc_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const path = require("path");
const { spawnSync } = require("child_process");
const { runner } = require("./test_common.js");

const { t, finish } = runner();

/** The guard, with one thing broken or with nothing broken. */
const guard = (brk) => {
  const env = Object.assign({}, process.env);
  delete env.OPENING_ARC_BREAK;
  if (brk) env.OPENING_ARC_BREAK = brk;
  return spawnSync(
    process.execPath,
    [path.join(__dirname, "opening_arc_check.js")],
    { encoding: "utf8", env, timeout: 120000 },
  );
};

/** Each fault, and the sentence the guard has to answer it with. */
const CASES = [
  ["few-cards", "served 9 opening cards, expected 10"],
  ["wrong-cid", "card 1 has cid opening:99, expected opening:0"],
  ["wrong-turn", "card 1 was served on turn 5, expected turn 2"],
  ["no-text", "card 1 has no text"],
  ["one-option", "card 1 offers 1 options, expected the documented and skip"],
  ["no-label", "card 1 has no documented option label"],
  ["no-granary", "the opening never raised the granary: builds.granary is 0"],
  [
    "no-build",
    "the opening never built anything: no first build turn recorded",
  ],
  ["arc-short", "the arc stopped at step 9 of 10"],
  [
    "skip-served",
    "the skipping run should serve the card it skips and no more, it served 2",
  ],
  [
    "skip-step",
    "the skipping run reached step 11 of the arc, the answering run 10",
  ],
  [
    "skip-done",
    "the arc ends on turn 11 when answered and turn 12 when skipped",
  ],
  [
    "skip-build",
    "the first build lands on turn 3 when answered and turn 4 when skipped",
  ],
  ["skip-granary", "granaries: 1 when answered, 2 when skipped"],
  [
    "skip-clock",
    "after the same play the clock reads turn 50 when answered and turn 51 when skipped",
  ],
];

(async () => {
  await t("every rule of the arc's guard names its own fault", () => {
    for (const [brk, said] of CASES) {
      const r = guard(brk);
      assert.strictEqual(
        r.status,
        1,
        brk + ": the guard has to fail on a broken arc",
      );
      assert.ok(
        r.stderr.includes(said),
        brk + ": expected " + JSON.stringify(said) + ", got " + r.stderr,
      );
    }
  });

  await t("an arc that is not broken passes, and says what it saw", () => {
    const r = guard(null);
    assert.strictEqual(r.status, 0, r.stderr.slice(-600));
    assert.match(r.stdout, /10 cards on turns 2 to 11/);
    assert.match(r.stdout, /first build on turn 3/);
    assert.match(r.stdout, /skip path identical/);
  });

  await t("a fault is planted in one walk only, never in both", () => {
    // The skip-side faults touch the skipping walk alone: a guard that broke both walks the same
    // way would pass its own comparison rules and prove nothing.
    const r = guard("skip-step");
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /the answering run 10/);
    assert.doesNotMatch(r.stderr, /answered run served/);
  });

  finish();
})();
