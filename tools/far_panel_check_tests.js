#!/usr/bin/env node
// The far panel check's own tests: a drawing with one figure moved, a floor line left behind, and
// each panel missing, handed in as text rather than read from the note. Run:
// node tools/far_panel_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms } = require("./test_common.js");
const far = require("./far_panel_check.js");
const builder = require("./build_far_panels.js");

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

// The game's own numbers, and the drawing built from them, so each case below moves one figure.
const N = builder.numbers();
const FLOOR_Y = builder.floorLineY(N);
const yields = (over) => {
  const a = Object.assign(
    {
      floor: N.floor.join(" "),
      food: N.range[0].join(" "),
      production: N.range[1].join(" "),
      money: N.range[2].join(" "),
      noland: N.noLand.join(" "),
    },
    over,
  );
  const lines = FLOOR_Y.map(
    (v) => `<line x1="0" y1="${Math.round(v)}" stroke-dasharray="2 2" />`,
  ).join("");
  return (
    far.MARK.yields[0] +
    '<svg data-floor="' +
    a.floor +
    '" data-range-f="' +
    a.food +
    '" data-range-p="' +
    a.production +
    '" data-range-m="' +
    a.money +
    '" data-noland="' +
    a.noland +
    '">' +
    lines +
    "</svg>" +
    far.MARK.yields[1]
  );
};
const merge = (over) => {
  const a = Object.assign({ one: N.one.join(" "), two: N.two.join(" ") }, over);
  return (
    far.MARK.merge[0] +
    '<svg data-merge-one="' +
    a.one +
    '" data-merge-two="' +
    a.two +
    '"></svg>' +
    far.MARK.merge[1]
  );
};
const page = (y = {}, m = {}) => yields(y) + merge(m);
const check = (html, o) => far.check(Object.assign({ html }, o));

(async () => {
  await t("a drawing that is the game's own numbers has nothing to say", () => {
    assert.deepStrictEqual(check(page()), []);
  });

  await t(
    "a missing yields panel and a missing merging panel are named",
    () => {
      assert.deepStrictEqual(check(merge()), [
        "the yields panel is missing from the note",
      ]);
      assert.deepStrictEqual(check(yields()), [
        "the merging panel is missing from the note",
      ]);
    },
  );

  await t("a floor that moved is named", () => {
    assert.match(
      check(page({ floor: "1 1 2" }))[0],
      /the panel's floor is 1 1 2, the game's floor is 1 1 1/,
    );
  });

  await t("a range that moved is named, for each resource", () => {
    assert.match(
      check(page({ food: "1 4" }))[0],
      /the panel's food range is 1–4, the land tiles give 1–3/,
    );
    assert.match(
      check(page({ production: "1 4" }))[0],
      /the panel's production range is 1–4/,
    );
    assert.match(
      check(page({ money: "1 9" }))[0],
      /the panel's money range is 1–9/,
    );
  });

  await t("a no-land figure that moved is named", () => {
    assert.match(
      check(page({ noland: "0 0 0" }))[0],
      /the panel puts a no-land settlement at 0 0 0, the game gives it 1 1 1/,
    );
  });

  await t("a floor line left at an old height is named", () => {
    const html = yields().replace(/y1="\d+"/, 'y1="99"');
    assert.match(
      check(html)[0],
      /the floor line is drawn at 99, \d+, \d+, the floor's values sit at/,
    );
  });

  await t("a floor line with no height at all is named", () => {
    const html = yields().replace(/y1="\d+"/, 'y2="5"');
    assert.match(check(html)[0], /the floor line is drawn at NaN/);
  });

  await t("a merged yield that moved is named", () => {
    assert.match(
      check(page({}, { one: "9 9 9" }))[0],
      /the panel's one-settlement yields are 9 9 9, the game gives/,
    );
    assert.match(
      check(page({}, { two: "9 9 9" }))[0],
      /the panel's two-settlement yields are 9 9 9, the game gives/,
    );
  });

  await t(
    "a block is the text between its markers, and an attribute may be absent",
    () => {
      assert.strictEqual(far.block("a[x]b[y]c", ["[x]", "[y]"]), "b");
      assert.strictEqual(far.block("nothing", ["[x]", "[y]"]), "");
      assert.strictEqual(far.block("[y]b[x]", ["[x]", "[y]"]), "");
      assert.strictEqual(far.attr("<svg></svg>", "data-x"), "");
      assert.deepStrictEqual(far.list(" 1  2 "), [1, 2]);
    },
  );

  await t(
    "two lists are the same only when every figure is close enough",
    () => {
      assert.ok(far.sameNumbers([1, 2], [1.01, 2.01]));
      assert.ok(!far.sameNumbers([1, 2], [1, 2.1]));
      assert.ok(!far.sameNumbers([1], [1, 2]));
    },
  );

  await t(
    "the report names each problem and exits one, or says it holds",
    () => {
      const said = [];
      assert.strictEqual(
        far.report(["a problem"], (m) => said.push(m)),
        1,
      );
      assert.deepStrictEqual(said, [
        "a problem",
        "1 problem(s) with the note's drawings",
      ]);
      said.length = 0;
      assert.strictEqual(
        far.report([], (m) => said.push(m)),
        0,
      );
      assert.deepStrictEqual(said, [
        "far panels: the floor, the ranges, the no-land numbers and the merged yields are the game's own",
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
