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
    assert.deepStrictEqual(bad.problems, [
      "hex 7 at 1600 is at the floor and reads 1.5, outside 1 to 0.5",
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
          row(2, [20, 20, 20], [10, 10, 10]),
        ],
        years: [1600],
      }),
    );
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "archaeoglobe yields: 1 sampled hexes read the layer's multiplier, 1 read nothing, 0 categories sat at the floor, over 1 years",
    ]);
  });

  await t("money at the floor of 1 is untouched by the modifier", () => {
    // The rule since people earn from their land: money is a floor of 1 plus what the land
    // earns. A settlement with no earned surplus keeps its 1 whatever the land's multiplier is.
    const r = yields.check([row(2, [20, 20, 1], [10, 10, 1])]);
    assert.deepStrictEqual(r.problems, [], "the floor is not the multiplier's");
    const moved = yields.check([row(2, [20, 20, 2], [10, 10, 1])]);
    assert.deepStrictEqual(moved.problems, [
      "hex 7 at 1600 reads 2 in money, the layer's 2 leaves a settlement earning nothing above the floor at 1",
    ]);
  });

  await t(
    "money above the floor scales only its earned surplus when the tile's own money was clamped",
    () => {
      // 1.062 is the layer's figure at hex 28 in 1000 BCE: the tile's own money is under the
      // floor, so the figure reads 1 + 0.2720238095238097 x 1.062.
      const r = yields.check([
        row(
          1.062,
          [1.622736, 2.8888928571428574, 1.2888892857142857],
          [1.528, 2.7202380952380953, 1.2720238095238097],
        ),
      ]);
      assert.deepStrictEqual(r.problems, []);
      const whole = yields.check([
        row(
          1.062,
          [1.622736, 2.8888928571428574, 1.350889285714286],
          [1.528, 2.7202380952380953, 1.2720238095238097],
        ),
      ]);
      assert.deepStrictEqual(
        whole.problems,
        [],
        "the unclamped shape is legal too",
      );
      const bad = yields.check([
        row(
          1.062,
          [1.622736, 2.8888928571428574, 1.3],
          [1.528, 2.7202380952380953, 1.2720238095238097],
        ),
      ]);
      assert.strictEqual(bad.problems.length, 1);
      assert.match(bad.problems[0], /reads 1\.3 in money/);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
