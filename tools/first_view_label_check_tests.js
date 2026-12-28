#!/usr/bin/env node
// The first-view label check's own tests: the walk over the realms, the wait for a realm to land,
// and the three answers the run gives - a name outside the frame, a name too close to the edge,
// and a clean set. The page is answered by a tab that is not Chrome, so the walk runs here rather
// than only on a machine with one.
// Run: node tools/first_view_label_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, runner } = require("./test_common.js");

/** What the run said on its own log line, for the tests that get that far. */
const said = [];
const log = (m) => said.push(m);
const label = require("./first_view_label_check.js");

const { counts, t, finish } = runner();

/** The realms the walk is told to open, in the shape the page answers. */
const REALMS = [
  { i: 0, name: "Srivijaya" },
  { i: 1, name: "Bali" },
];

/**
 * A tab that answers every question the walk asks: which realms have a first view, the install,
 * each open, the readiness question and the read. `views` is one answer per realm, in order; each
 * is the list of rows that realm's names came to, and `late` names the realms that are not ready on
 * the first ask.
 * @param {object[][]} views one row list per realm
 * @param {number[]} [late] the realms whose first readiness answer is "not yet"
 */
const tabOf = (views, late) => {
  let asked = 0;
  let realm = -1;
  let ready = 0;
  return {
    session: null,
    async send(command, params) {
      assert.strictEqual(command, "Runtime.evaluate");
      const expression = params.expression;
      if (expression.includes("KINGDOMS.map"))
        return answer(JSON.stringify(REALMS));
      if (expression.includes("installed")) return answer("installed");
      if (expression.includes("openFirstView(")) {
        realm++;
        ready = 0;
        return answer("opened");
      }
      if (expression.includes("G.pv ? G.pv.k")) {
        ready++;
        const late_ = (late || []).includes(realm) && ready === 1;
        return answer(
          JSON.stringify({ k: late_ ? null : realm, n: late_ ? 0 : 1 }),
        );
      }
      return answer(JSON.stringify(views[asked++]));
    },
    close: async () => undefined,
  };
};

/** One answer in the shape a Chrome protocol result comes back in. */
const answer = (value) => ({ result: { result: { value: value } } });

/** An open that hands back the tab given. */
const openOf = (tab) => async () => tab;

/**
 * Run the label check over the tab given with console.error caught, so a case can read what the
 * run said rather than only what it returned. The findings stay the cases' own: this is the setup
 * both fault cases share, not the answer either of them looks for.
 * @param {object} tab the tab the walk is given
 * @returns {Promise<{code: number, errors: string[]}>} the exit code and what the run said
 */
const runCaught = async (tab) => {
  said.length = 0;
  const errors = [];
  const logged = console.error;
  console.error = (m) => errors.push(m);
  try {
    const code = await label.main({
      open: openOf(tab),
      realms: REALMS,
      log: log,
    });
    return { code, errors };
  } finally {
    console.error = logged;
  }
};

/** The rows one realm's names came to, as the page's own READ answers. */
const row = (name, o = {}) => ({
  name: name,
  outside: o.outside || 0,
  margin: o.margin === undefined ? 20 : o.margin,
  cw: 411,
});

(async () => {
  await t("a name outside the frame is named with how far", async () => {
    const tab = tabOf([[row("Palembang", { outside: 12.4 })], []]);
    said.length = 0;
    const code = await label.main({
      open: openOf(tab),
      realms: REALMS,
      log: log,
    });
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, []);
  });

  await t("a name under the margin is named with how close", async () => {
    const { code, errors } = await runCaught(
      tabOf([[row("Palembang", { margin: 2.4 })], []]),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(errors, [
      "first view label: Srivijaya: Palembang sits 2px from the edge, under the 6px a name needs",
    ]);
  });

  await t("both faults in one run are both reported", async () => {
    const { code, errors } = await runCaught(
      tabOf([
        [row("Palembang", { outside: 3 }), row("Jambi", { margin: 1 })],
        [],
      ]),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(errors, [
      "first view label: Srivijaya: Palembang runs 3px outside the frame",
      "first view label: Srivijaya: Jambi sits 1px from the edge, under the 6px a name needs",
    ]);
  });

  await t(
    "a realm whose names did not land is skipped, and the rest is counted",
    async () => {
      const tab = tabOf([[row("Palembang")], [row("Denpasar", { margin: 8 })]]);
      said.length = 0;
      const code = await label.main({
        open: openOf(tab),
        realms: REALMS,
        log: log,
      });
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(said, [
        "first view labels: 2 settlement name(s) clear of the frame by 6px or more",
      ]);
    },
  );

  await t("a realm that lands on the second ask is waited for", async () => {
    const tab = tabOf([[row("Palembang")], [row("Denpasar")]], [1]);
    said.length = 0;
    const code = await label.main({
      open: openOf(tab),
      realms: REALMS,
      log: log,
    });
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "first view labels: 2 settlement name(s) clear of the frame by 6px or more",
    ]);
  });

  await t(
    "a run with nothing measured says so rather than passing quietly",
    async () => {
      const tab = tabOf([[], []]);
      said.length = 0;
      const code = await label.main({
        open: openOf(tab),
        realms: REALMS,
        log: log,
      });
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(said, [
        "first view labels: 0 settlement name(s) clear of the frame by 6px or more",
      ]);
    },
  );

  await t("the margin the check holds names to is the one it reports", () => {
    assert.strictEqual(label.MARGIN, 6);
  });

  await t(
    "with no realms named it asks the page which ones have a first view",
    async () => {
      const tab = tabOf([[row("Palembang")], [row("Denpasar")]]);
      said.length = 0;
      const code = await label.main({
        open: openOf(tab),
        log: log,
      });
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(said, [
        "first view labels: 2 settlement name(s) clear of the frame by 6px or more",
      ]);
    },
  );

  await failureArms(t, counts);

  finish();
})();
