#!/usr/bin/env node
// The first view check's own tests: a recorded peak state that moved, a card outside the band, a
// peak that is no longer reachable and a state with no peak entry, all handed in rather than found
// in the site's own file. The walk itself is a parameter, so these run in a moment instead of
// replaying nine games. Run: node tools/first_view_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  path = require("path");
const { failureArms } = require("./test_common.js");
const first = require("./first_view_check.js");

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

// One realm's real record, which the cases below break one thing at a time.
const views = first.recorded(path.join(__dirname, ".."));
const id = Object.keys(views)[0];
const PEAK = { id, realm: "Kutai", year: views[id].year, peak: views[id].peak };
const clone = () => JSON.parse(JSON.stringify(views[id]));
/** A walk that reaches exactly the state that was recorded, which is the honest case. */
const reaches = () => ({ state: views[id].state });

const what = (o) => first.check(Object.assign({ replay: reaches }, o));

(async () => {
  await t("a recorded state the walk still reaches has nothing to say", () => {
    assert.deepStrictEqual(
      what({ peaks: [PEAK], views: { [id]: clone() } }),
      [],
    );
  });

  await t("a realm with no recorded state is named", () => {
    assert.deepStrictEqual(what({ peaks: [PEAK], views: {} }), [
      id + ": no recorded peak state",
    ]);
  });

  await t("a state recorded before its own peak is named", () => {
    const rec = clone();
    rec.peak = rec.year + 10;
    assert.match(
      what({ peaks: [PEAK], views: { [id]: rec } })[0],
      /before the peak/,
    );
  });

  await t("a card outside the word band is named, both ways", () => {
    const short = clone();
    short.card = "Kutai. You are the unknown factor.";
    assert.match(
      what({ peaks: [PEAK], views: { [id]: short } })[0],
      /outside the 60 to 90 band/,
    );
    const long = clone();
    long.card = (long.card + " ").repeat(40) + "You are the unknown factor.";
    assert.match(
      what({ peaks: [PEAK], views: { [id]: long } })[0],
      /outside the 60 to 90 band/,
    );
  });

  await t("a card that lost its closing line is named", () => {
    const rec = clone();
    rec.card = rec.card.replace(
      "You are the unknown factor.",
      "And so it goes.",
    );
    assert.deepStrictEqual(what({ peaks: [PEAK], views: { [id]: rec } }), [
      id + ": the card does not end with the line the shape ends with",
    ]);
  });

  await t("a record with no card at all is held to both card rules", () => {
    const rec = clone();
    delete rec.card;
    const found = what({ peaks: [PEAK], views: { [id]: rec } });
    assert.strictEqual(found.length, 2);
    assert.match(found[0], /0 words, outside the 60 to 90 band/);
    assert.match(found[1], /does not end with the line/);
  });

  await t("a peak under the settlements floor is named", () => {
    const rec = clone();
    const st = JSON.parse(rec.state);
    st.cities = st.cities.slice(0, 2);
    rec.state = JSON.stringify(st);
    assert.match(
      what({
        peaks: [PEAK],
        views: { [id]: rec },
        replay: () => ({ state: rec.state }),
      })[0],
      /2 settlements at the peak, under the mid-game floor of 5/,
    );
  });

  await t("a peak under the treasury floor is named", () => {
    const rec = clone();
    const st = JSON.parse(rec.state);
    st.gold = 12;
    rec.state = JSON.stringify(st);
    assert.match(
      what({
        peaks: [PEAK],
        views: { [id]: rec },
        replay: () => ({ state: rec.state }),
      })[0],
      /12 treasury at the peak, under the mid-game floor of 50/,
    );
  });

  await t("a walk that cannot reach the peak says so", () => {
    assert.deepStrictEqual(
      what({
        peaks: [PEAK],
        views: { [id]: clone() },
        replay: () => {
          throw new Error("the year was never reached");
        },
      }),
      [
        id +
          ": normal play no longer reaches the peak: the year was never reached",
      ],
    );
  });

  await t("a walk that reaches a different state is named", () => {
    assert.match(
      what({
        peaks: [PEAK],
        views: { [id]: clone() },
        replay: () => ({ state: '{"cities":[]}' }),
      })[0],
      /no longer the recorded one/,
    );
  });

  await t("a recorded state with no peak entry is named", () => {
    assert.deepStrictEqual(what({ peaks: [], views: { [id]: clone() } }), [
      id + ": a recorded peak state with no peak entry",
    ]);
  });

  await t(
    "the report names each problem and exits one, or says it holds",
    () => {
      const said = [];
      const log = console.log,
        err = console.error;
      console.log = (m) => said.push(m);
      console.error = (m) => said.push(m);
      try {
        assert.strictEqual(first.report(["x: a problem"], [PEAK]), 1);
        assert.deepStrictEqual(said, ["first view: x: a problem"]);
        said.length = 0;
        assert.strictEqual(first.report([], [PEAK]), 0);
        assert.deepStrictEqual(said, [
          "first view: 1 peak state(s) still reachable by normal play",
        ]);
      } finally {
        console.log = log;
        console.error = err;
      }
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
