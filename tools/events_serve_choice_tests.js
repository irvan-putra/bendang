#!/usr/bin/env node
// The two card options in site/events-serve.js that no run ever answered.
//
// The gate read this file at 2197 of 2214 statements, and the 17 it could not see were two
// options: the "Send no envoys" arm of a regional event that carries no "no" option, and the
// "Regroup" arm of the war-regroup card. Both are ordinary card options, and neither was ever
// picked because a random or documented policy answers the first option it is given.
//
// This drives them the way the game does: the rules core is loaded as the page loads it, a realm
// is started, and the option's own function is called. Run: node tools/events_serve_choice_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const vm = require("vm");
const { failureArms, runner } = require("./test_common.js");
const sim = require("./core_sim.js");

const { counts, t, finish } = runner();

/** A started game, with the rules core loaded the way the page loads it. */
const game = () => {
  const ctx = sim.load();
  const run = (code) => vm.runInContext(code, ctx);
  assert.ok(sim.startAt(run, "Srivijaya"), "the realm the walk starts in");
  return run;
};

(async () => {
  await t("a regional event with no 'no' option offers sending none", () => {
    const run = game();
    run("G.gold = 10; G.happy = 40;");
    const choice = run(
      "regionalChoiceFrom({ id: 'test-envoys', text: 'Envoys?', yes: 'Send envoys', result: 'They go.' })",
    ).choice;
    assert.strictEqual(
      choice.opts.length,
      2,
      "one way to send them, one to send none",
    );
    assert.strictEqual(choice.opts[1][0], "Send no envoys");
    const said = choice.opts[1][1]();
    assert.strictEqual(run("G.gold"), 12, "the purse stays in the treasury");
    assert.strictEqual(run("G.happy"), 39, "and one happiness is lost");
    assert.match(said, /purse stays in the treasury/);
  });

  await t("the war-regroup card's Regroup arm heals the thinnest front", () => {
    const run = game();
    run(
      "G.str = 80; G.tech = 20; G.happy = 70; G.war = { regroup: true, regT: 0 }; G.t = 12;",
    );
    const choice = run("warRegroupChoiceFrom()");
    assert.strictEqual(choice.cid, "war-regroup");
    const said = choice.opts[0][1]();
    assert.strictEqual(
      run("G.tech"),
      25,
      "the diplomatic front was the thinnest and gains 5",
    );
    assert.strictEqual(run("G.war.regroup"), false, "the regroup is spent");
    assert.strictEqual(
      run("G.war.regT"),
      12,
      "and stamped with the turn it happened on",
    );
    assert.match(said, /the realm regroups/i);
    assert.match(said, /diplomatic front gains 5/);
  });

  await failureArms(t, counts);

  finish();
})();
