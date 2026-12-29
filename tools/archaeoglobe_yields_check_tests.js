#!/usr/bin/env node
// The ArchaeoGLOBE yields check's own tests: the three ways a row can disagree with the layer, the
// floor a clamped category sits on, and the two answers the run gives. Run:
// node tools/archaeoglobe_yields_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, quiet, runner } = require("./test_common.js");
const yields = require("./archaeoglobe_yields_check.js");

const { counts, t, finish } = runner();

/** One row: the year, the hex, the layer's multiplier there, and the yields on and off. */
const row = (m, on, off) => [1600, 7, m, on, off];

(async () => {
  await t(
    "a hex with no region that earned exactly what it did before is counted",
    () => {
      const r = yields.check([row(1, [5, 5, 5], [5, 5, 5])]);
      assert.deepStrictEqual(r.problems, []);
      assert.deepStrictEqual([r.covered, r.uncovered, r.atFloor], [0, 1, 0]);
    },
  );

  await t("a hex with no region whose yield moved is named", () => {
    const r = yields.check([row(1, [6, 5, 5], [5, 5, 5])]);
    assert.deepStrictEqual(r.problems, [
      "hex 7 at 1600 has no region but its yield moved",
    ]);
  });

  await t(
    "a category above the floor has to be exactly the layer's figure",
    () => {
      const ok = yields.check([row(2, [20, 20, 20], [10, 10, 10])]);
      assert.deepStrictEqual(ok.problems, [], "twice the figure is the figure");
      assert.deepStrictEqual([ok.covered, ok.atFloor], [1, 0]);
      const bad = yields.check([row(2, [21, 20, 20], [10, 10, 10])]);
      assert.deepStrictEqual(bad.problems, [
        "hex 7 at 1600 reads 21, the layer's 2 gives 20",
      ]);
    },
  );

  await t(
    "a category at the floor is only held between the floor and the multiplier",
    () => {
      const held = yields.check([row(2, [1, 1, 1], [1, 1, 1])]);
      assert.deepStrictEqual(held.problems, []);
      assert.strictEqual(
        held.atFloor,
        3,
        "all three categories sat at the floor",
      );
      const under = yields.check([row(2, [0.5, 1, 1], [1, 1, 1])]);
      assert.deepStrictEqual(under.problems, [
        "hex 7 at 1600 is at the floor and reads 0.5, outside 1 to 2",
      ]);
      const over = yields.check([row(2, [2.5, 1, 1], [1, 1, 1])]);
      assert.deepStrictEqual(over.problems, [
        "hex 7 at 1600 is at the floor and reads 2.5, outside 1 to 2",
      ]);
    },
  );

  await t("a multiplier below 1 clamps a category back to the floor", () => {
    const r = yields.check([row(0.5, [1, 1, 1], [1, 1, 1])]);
    assert.deepStrictEqual(r.problems, [], "the product floors at 1");
    // A multiplier below 1 cannot lift a category above the floor, so a row that reads higher
    // than the floor is named.
    const bad = yields.check([row(0.5, [1, 1.5, 1], [1, 1, 1])]);
    // The top of the range a floored category can be lifted to is now read from the tile's own
    // figure, so with the multiplier below 1 that top is the floor itself and the row is named
    // against it (#96).
    assert.deepStrictEqual(bad.problems, [
      "hex 7 at 1600 reads 1.5, the layer's 0.5 gives 1",
    ]);
  });

  await t("the run over the game's own board answers with 0", async () => {
    const { code, said } = await quiet(async () => yields.main({}));
    assert.strictEqual(code, 0);
    assert.match(
      said[said.length - 1],
      /^archaeoglobe yields: [0-9]+ sampled hexes read the layer's multiplier, [0-9]+ read nothing, [0-9]+ categories sat at the floor, over [0-9]+ years$/,
    );
  });

  await t(
    "a run whose rows disagree prints eight and counts them all",
    async () => {
      const rows = [];
      for (let i = 0; i < 12; i++) rows.push(row(1, [6, 5, 5], [5, 5, 5]));
      const { code, said } = await quiet(async () =>
        yields.main({ rows: rows, years: [1600] }),
      );
      assert.strictEqual(code, 1);
      assert.strictEqual(said.length, 9, "eight lines and the count");
      assert.deepStrictEqual(said.slice(0, 2), [
        "hex 7 at 1600 has no region but its yield moved",
        "hex 7 at 1600 has no region but its yield moved",
      ]);
      assert.strictEqual(
        said[8],
        "12 problem(s) with the ArchaeoGLOBE modifier",
      );
    },
  );

  await t("a run over rows that agree says what it counted", async () => {
    const { code, said } = await quiet(async () =>
      yields.main({
        rows: [
          row(1, [5, 5, 5], [5, 5, 5]),
          // The land's modifier is applied 1 + LAND_COMPOUND x (own - 1) times, so a tile giving
          // 10 at a multiplier of 2 takes it ten times: 10 x 2^10 for food and production. Money
          // is the tile's own money and the people's earning separately - the own part is
          // 10 - 0.1 x 10 = 9, which takes it nine times, and the people's is a tenth of the
          // production figure.
          row(2, [10240, 10240, 5632], [10, 10, 10]),
        ],
        years: [1600],
      }),
    );
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "archaeoglobe yields: 1 sampled hexes read the layer's multiplier, 1 read nothing, 0 categories sat at the floor, over 1 years",
    ]);
  });

  await t(
    "a poor tile's money differs with the multiplier, because the floor comes first",
    () => {
      // Hex 28 in 1000 BCE: the tile's own money is 0.8, the floor lifts it to 1, and the
      // multiplier then scales that 1. If the order ever flipped back, this row would read 1 and
      // the check would name it.
      const r = yields.check([
        row(
          1.062,
          [1.622736, 2.8888928571428574, 1.350889285714286],
          [1.528, 2.7202380952380953, 1.2720238095238097],
        ),
      ]);
      assert.deepStrictEqual(r.problems, []);
      const floored = yields.check([
        row(
          1.062,
          [1.622736, 2.8888928571428574, 1],
          [1.528, 2.7202380952380953, 1.2720238095238097],
        ),
      ]);
      assert.deepStrictEqual(floored.problems, [
        "hex 7 at 1600 reads 1, the layer's 1.062 gives 1.350889285714286",
      ]);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
