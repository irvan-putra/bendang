#!/usr/bin/env node
// The first view check's own tests: a recorded peak state that moved, a card outside the band, a
// peak that is no longer reachable and a state with no peak entry, all handed in rather than found
// in the site's own file. The walk itself is a parameter, so these run in a moment instead of
// replaying nine games. Run: node tools/first_view_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  path = require("path");
const { failureArms, runner } = require("./test_common.js");
const first = require("./first_view_check.js");

const { counts, t, finish } = runner();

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

  await t("a peak state that carries the opening arc is named", () => {
    // The fault that reached main on 28 December 2026, the arc's first day: a peak recorded with
    // the arc played starts every game with the arc already answered, and a state comparison cannot
    // see it because the peak itself was reached that way.
    const rec = clone();
    const st = JSON.parse(rec.state);
    st.arc = { step: 3, auto: false };
    rec.state = JSON.stringify(st);
    assert.deepStrictEqual(
      what({
        peaks: [PEAK],
        views: { [id]: rec },
        replay: () => ({ state: rec.state }),
      }),
      [
        id +
          ': the peak state carries the opening arc ({"step":3,"auto":false}), so a game started from it begins with the arc already answered',
      ],
    );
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

  // A peak is a height, not a slide: the state has to be one everything on view is clear and
  // settled in. Both arms below were added on 27 December 2026, when Pajajaran's drawn peak at
  // 1513 turned out to be seven towns at happiness 3 with the hunger card open on Cimanuk, and
  // the check had nothing to say about it (issue #91).
  const withState = (rec, change) => {
    const st = JSON.parse(rec.state);
    change(st);
    rec.state = JSON.stringify(st);
    return () => ({ state: rec.state });
  };

  await t("a peak with an open loss card is named", () => {
    const rec = clone();
    const replay = withState(rec, (st) => {
      st.lossCard = {
        cid: "loss:hunger:Cimanuk",
        text: "The stores are empty.",
        kind: "people",
        opts: [],
      };
      st.loss = Object.assign({}, st.loss, {
        warn: { cause: "hunger", name: "Cimanuk", armed: true },
      });
    });
    const said = what({ peaks: [PEAK], views: { [id]: rec }, replay });
    assert.match(said[0], /open loss card \(hunger on Cimanuk\)/);
  });

  await t("an open loss card with only a cid is named by its cid", () => {
    const rec = clone();
    const replay = withState(rec, (st) => {
      st.lossCard = {
        cid: "loss:hunger:Cimanuk",
        text: "The stores are empty.",
        kind: "people",
        opts: [],
      };
      st.loss = Object.assign({}, st.loss, { warn: null });
    });
    const said = what({ peaks: [PEAK], views: { [id]: rec }, replay });
    assert.match(said[0], /open loss card \(loss:hunger:Cimanuk\)/);
  });

  await t(
    "an unarmed warning at the peak is allowed, and an armed one is not",
    () => {
      const rec = clone();
      const replay = withState(rec, (st) => {
        st.loss = Object.assign({}, st.loss, {
          warn: { cause: "press", name: "Kutai Lama", armed: false },
        });
      });
      assert.deepStrictEqual(
        what({ peaks: [PEAK], views: { [id]: rec }, replay }),
        [],
      );
      const armed = clone();
      const replay2 = withState(armed, (st) => {
        st.loss = Object.assign({}, st.loss, {
          warn: { cause: "press", name: "Kutai Lama", armed: true },
        });
      });
      assert.match(
        what({ peaks: [PEAK], views: { [id]: armed }, replay: replay2 })[0],
        /open loss card \(press on Kutai Lama\)/,
      );
    },
  );

  await t("a peak under the happiness floor is named", () => {
    const rec = clone();
    const replay = withState(rec, (st) => {
      st.happy = 3;
    });
    const said = what({ peaks: [PEAK], views: { [id]: rec }, replay });
    assert.match(said[0], /happiness 3 at the peak, under the floor of 50/);
  });

  await t("a realm with neither a peak nor a named hold is named", () => {
    const said = what({
      peaks: [],
      views: {},
      realms: ["pajajaran"],
      held: [],
    });
    assert.match(said[0], /neither a recorded peak nor a named hold/);
  });

  await t("a held realm that is played again is named", () => {
    const said = what({
      peaks: [PEAK],
      views: { [id]: clone() },
      held: [{ id, issue: 91, reason: "a balance question" }],
      realms: [],
    });
    assert.match(said[0], /held out of the first view and played/);
  });

  await t("a hold with no issue to end it is named", () => {
    const said = what({
      peaks: [],
      views: {},
      held: [{ id: "pajajaran", reason: "a balance question" }],
      realms: [],
    });
    assert.match(said[0], /no issue number to end it/);
  });

  await t("a hold with a blank reason is named", () => {
    const said = what({
      peaks: [],
      views: {},
      held: [{ id: "pajajaran", issue: 91, reason: "   " }],
      realms: [],
    });
    assert.match(said[0], /no reason/);
  });

  // A peak is refused when the state carries a loss card, and the sentence names the card when the
  // state says what it is. The recorded state is the string a game is started from, so the card is
  // put into that string rather than onto the record.
  await t("a peak carrying an open loss card is refused, named or not", () => {
    const named = clone();
    const namedState = JSON.parse(named.state);
    namedState.lossCard = { cause: "hunger", name: "Gowa" };
    named.state = JSON.stringify(namedState);
    const namedSaid = what({
      peaks: [PEAK],
      views: { [id]: named },
      replay: () => ({ state: named.state }),
    });
    assert.match(namedSaid.join(" | "), /open loss card \(hunger on Gowa\)/);
    const bare = clone();
    const bareState = JSON.parse(bare.state);
    bareState.lossCard = {};
    bare.state = JSON.stringify(bareState);
    const bareSaid = what({
      peaks: [PEAK],
      views: { [id]: bare },
      replay: () => ({ state: bare.state }),
    });
    assert.match(
      bareSaid.join(" | "),
      /open loss card; a peak is a state everything on view is clear/,
    );
  });

  // A state with no loss record at all is a state with nothing on the way out: the peak rule reads
  // it as clear rather than falling over the missing key.
  await t(
    "a peak state with no loss record at all is not refused for one",
    () => {
      const bare = clone();
      const bareState = JSON.parse(bare.state);
      delete bareState.loss;
      bare.state = JSON.stringify(bareState);
      const said = what({
        peaks: [PEAK],
        views: { [id]: bare },
        replay: () => ({ state: bare.state }),
      });
      assert.ok(!said.some((l) => /open loss card/.test(l)), said.join(" | "));
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
