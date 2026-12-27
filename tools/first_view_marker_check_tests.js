#!/usr/bin/env node
// The first-view marker check's own tests: the arithmetic that decides a star is outside its circle,
// the walk over the realms, and the three ways the run answers. The page is answered by a tab that
// is not Chrome, so the walk and both of its arms run here rather than only on a machine with one.
// Run: node tools/first_view_marker_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, quiet, runner } = require("./test_common.js");
const mark = require("./first_view_marker_check.js");

const { counts, t, finish } = runner();

/** A star inside its circle and centred on it. */
const inside = { cx: 10, cy: 10, r: 6, sx: 10, sy: 10, hw: 2, hh: 2 };

/**
 * A tab that answers the two questions the walk asks: which realms have a first view, and what the
 * markers of one of them measured. `views` is one answer per realm, in order, in the shape the
 * page's own script answers in.
 * @param {Array<{marks?: object[], error?: string}>} views
 */
const tabOf = (views) => {
  let asked = 0;
  return {
    session: null,
    async send(command, params) {
      assert.strictEqual(command, "Runtime.evaluate");
      const expression = params.expression;
      const answer = expression.includes("KINGDOMS.map")
        ? [
            ["srivijaya", 0],
            ["bali", 1],
          ]
        : views[asked++];
      return { result: { result: { value: JSON.stringify(answer) } } };
    },
    close: async () => undefined,
  };
};

/** An open that hands back the tab given, and remembers the options it was asked for. */
const openOf = (tab, asked) => async (o) => {
  asked.push(o);
  return tab;
};

(async () => {
  await t("a star inside its circle and on its centre is no problem", () => {
    assert.deepStrictEqual(mark.markerProblems([inside]), []);
  });

  await t("a star whose ink reaches past its circle is named", () => {
    const problems = mark.markerProblems([{ ...inside, hw: 5, hh: 5 }]);
    assert.strictEqual(problems.length, 1);
    assert.match(
      problems[0],
      /^a star of 7\.07 reaches past its circle of 6\.00$/,
    );
  });

  await t("a star off its circle's centre is named, in hundredths", () => {
    const problems = mark.markerProblems([{ ...inside, sx: 13, sy: 14 }]);
    assert.deepStrictEqual(problems, [
      "a star's centre is 5.00 from its circle's centre",
    ]);
  });

  await t("both faults on one star are both named", () => {
    const problems = mark.markerProblems([
      { cx: 0, cy: 0, r: 6, sx: 3, sy: 4, hw: 5, hh: 5 },
    ]);
    assert.strictEqual(problems.length, 2);
  });

  await t(
    "the walk opens the page at the phone size, and counts what it saw",
    async () => {
      const asked = [];
      const r = await mark.measure({
        open: openOf(
          tabOf([{ marks: [inside] }, { marks: [inside, inside] }]),
          asked,
        ),
      });
      assert.deepStrictEqual(asked, [
        {
          view: { width: 411, height: 891, scale: 1 },
          page: "index.html",
          settleMs: 400,
        },
      ]);
      assert.deepStrictEqual(r, { realms: 2, marks: 3, found: [] });
    },
  );

  await t(
    "a realm whose layer is missing is named rather than counted",
    async () => {
      const r = await mark.measure({
        open: openOf(
          tabOf([
            { error: "no map layer" },
            { marks: [{ ...inside, hw: 9, hh: 9 }] },
          ]),
          [],
        ),
      });
      assert.strictEqual(r.marks, 1);
      assert.deepStrictEqual(r.found, [
        "srivijaya: no map layer",
        "bali: a star of 12.73 reaches past its circle of 6.00",
      ]);
    },
  );

  await t(
    "a clean measurement says every star is inside its circle",
    async () => {
      const { code, said } = await quiet(() =>
        mark.main({
          open: openOf(tabOf([{ marks: [inside] }, { marks: [inside] }]), []),
        }),
      );
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(said, [
        "first view markers: 2 settlement stars over 2 realms, every star inside its circle",
      ]);
    },
  );

  await t(
    "a star outside its circle fails the run and is named on stderr",
    async () => {
      const { code, said } = await quiet(() =>
        mark.main({
          open: openOf(
            tabOf([
              { marks: [{ ...inside, hw: 9, hh: 9 }] },
              { marks: [inside] },
            ]),
            [],
          ),
        }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "FAIL srivijaya: a star of 12.73 reaches past its circle of 6.00",
        "first view markers: 2 settlement stars over 2 realms, 1 problem(s)",
      ]);
    },
  );

  await t("the self test catches both of its own plants", async () => {
    const { code, said } = await quiet(() => mark.selfTest());
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "first view markers self-test: a star outside, and a star off centre, are both caught",
    ]);
  });

  await t(
    "a self test whose check stopped catching the outside star says so",
    async () => {
      const { code, said } = await quiet(() =>
        mark.selfTest(() => [
          "a star's centre is 1.00 from its circle's centre",
        ]),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "first view markers self-test: a star outside its circle was not reported",
      ]);
    },
  );

  await t(
    "a self test whose check stopped catching the off-centre star says so",
    async () => {
      const { code, said } = await quiet(() =>
        mark.selfTest(() => ["a star of 9.00 reaches past its circle of 6.00"]),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "first view markers self-test: a star off its circle's centre was not reported",
      ]);
    },
  );

  await t(
    "asked for the self test, the run plants both faults and still reports",
    async () => {
      const { code, said } = await quiet(() =>
        mark.main({
          open: openOf(tabOf([{ marks: [inside] }, { marks: [inside] }]), []),
          selfTest: true,
        }),
      );
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(said, [
        "first view markers self-test: a star outside, and a star off centre, are both caught",
        "first view markers: 2 settlement stars over 2 realms, every star inside its circle",
      ]);
    },
  );

  await t(
    "a self test that catches nothing fails the run before the report",
    async () => {
      const { code, said } = await quiet(() =>
        mark.main({
          open: openOf(tabOf([{ marks: [inside] }, { marks: [inside] }]), []),
          selfTest: true,
          problems: () => [],
        }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "first view markers self-test: a star outside its circle was not reported",
      ]);
    },
  );

  await t(
    "a run that measured no star at all fails rather than reading as a clean map",
    async () => {
      const { code, said } = await quiet(() =>
        mark.main({ open: openOf(tabOf([{ marks: [] }, { marks: [] }]), []) }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "FAIL no settlement star was measured at all, so there was no map to check",
        "first view markers: 0 settlement stars over 2 realms, 1 problem(s)",
      ]);
    },
  );

  // The fault this check shipped with: it asked the document for an element with the layer's name,
  // and the page's layer is an SVG group with no id, so the measurement found nothing on every
  // realm and the check passed over nothing. The expression it sends is the thing that was wrong,
  // so the expression is what this holds.
  await t(
    "the measurement asks the page's own layer, not an element with that id",
    () => {
      const expression = mark.MEASURE(0);
      assert.match(expression, /typeof gameLayer/);
      assert.ok(!expression.includes("getElementById"));
    },
  );

  await t(
    "a page that cannot be measured is a failure with a reason",
    async () => {
      const { code, said } = await quiet(() =>
        mark.main({
          open: async () => {
            throw new Error("no browser here");
          },
        }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "first view markers: could not measure: no browser here",
      ]);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
