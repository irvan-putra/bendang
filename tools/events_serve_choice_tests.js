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

  await t(
    "the opening card names the capital when the seat has no name yet",
    () => {
      const run = game();
      const said = run("OPENING_STEPS[0].text({ cities: [] })");
      assert.match(said, /You hold the capital/);
      const named = run(
        "OPENING_STEPS[0].text({ cities: [{ name: 'Palembang' }] })",
      );
      assert.match(named, /You hold Palembang/);
    },
  );

  await t(
    "an opening step whose text is written rather than computed is served",
    () => {
      const run = game();
      run("OPENING_STEPS[0].text = 'A line written down.'");
      run("G.arc = { step: 0, auto: false }; G.turn = 2;");
      const card = run("openingCard()");
      assert.strictEqual(card.choice.text, "A line written down.");
    },
  );

  await t(
    "a documented war option with an empty store is covered by the treasury",
    () => {
      const run = game();
      run(
        "G.era = 'war'; G.war = { step: 0, score: 0, f: {} }; G.food = 0; G.gold = 100; G.happy = 60; G.t = 1947;",
      );
      const choice = run("warChoiceFrom(warSteps()[2])").choice;
      assert.match(choice.opts[0][0], /Encourage sharing the stockpiles/);
      const said = choice.opts[0][1]();
      assert.match(
        said,
        /The stores were short: the treasury covered them/,
        "an empty store is the treasury's problem, not a greyed row",
      );
      assert.ok(run("G.gold") < 100, "the treasury paid for the shortfall");
      assert.strictEqual(
        run("G.food"),
        0,
        "the store stays at nothing rather than going under",
      );
    },
  );

  await t(
    "two voyage rows at the same distance keep the order they were pushed in",
    () => {
      const run = game();
      const pair = run(
        `(() => {
        const list = VOYAGES[KINGDOMS[G.k].id] || [];
        const v = list.filter(
          (x) => !x.doc && x.routes && x.routes[0] && (x.routes[0].pts || []).length,
        )[0];
        if (!v) return null;
        const twin = JSON.parse(JSON.stringify(v));
        twin.name = v.name + " (second ship)";
        list.push(twin);
        G.sailed = [];
        return [v.name, twin.name];
      })()`,
      );
      assert.ok(pair, "a voyage with a route to copy");
      const card = run("expeditionCard()");
      assert.ok(card, "the expedition card is served");
      const labels = card.choice.opts.map((o) => o[0]);
      const first = labels.findIndex((l) => l.includes(pair[0]));
      const second = labels.findIndex((l) => l.includes(pair[1]));
      assert.ok(first >= 0 && second >= 0, "both ships are offered");
      assert.ok(
        first < second,
        "equal distances fall back to the row's own place, so the order does not depend on the sort",
      );
    },
  );

  await failureArms(t, counts);

  finish();
})();
