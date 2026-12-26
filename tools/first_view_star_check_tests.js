#!/usr/bin/env node
// The first view star check's own tests: a page that answers with stars that fit, one whose star
// does not, one where the drawing code stops measuring, and both answers of the self test, all
// without a browser. Run: node tools/first_view_star_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms } = require("./test_common.js");
const star = require("./first_view_star_check.js");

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

const reply = (v) => ({ result: { result: { value: JSON.stringify(v) } } });

/**
 * A page that answers the four questions the check asks: the realm names, the raw glyph, the
 * stubbed phone metrics, and one measurement per first view.
 */
const page = (o) => async () => {
  let at = 0;
  return {
    session: null,
    async send(method, params) {
      const expr = params.expression;
      if (expr.startsWith("JSON.stringify(KINGDOMS"))
        return reply(o.realms || ["Kutai", "Bali"]);
      if (expr.includes('ctx.font = "700 9px'))
        return reply(o.raw || { w: 8, h: 8 });
      if (expr.includes("ctx.measureText = (t)"))
        return reply(o.stubbed || { w: 8, h: 8, ring: 6 });
      if (expr.includes("openFirstView("))
        return reply(
          o.holdings
            ? o.holdings[at++]
            : [{ name: "Kutai", w: 7, h: 7, ring: 6 }],
        );
      throw new Error("unexpected question: " + expr.slice(0, 40));
    },
    // A table of answers has nothing to shut down.
    close: async () => undefined,
  };
};

/** Run something that prints, and collect what it said instead of showing it. */
const quiet = async (fn) => {
  const said = [];
  const log = console.log;
  console.log = (m) => said.push(m);
  try {
    return { code: await fn(), said };
  } finally {
    console.log = log;
  }
};

(async () => {
  await t("every star that fits its ring passes and is counted", async () => {
    const { code, said } = await quiet(() => star.main({ open: page({}) }));
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "every holding's star fits its ring on all 2 first views (2 holdings measured)",
    ]);
  });

  await t("the verbose run prints every measurement", async () => {
    const { code, said } = await quiet(() =>
      star.main({ open: page({}), verbose: true }),
    );
    assert.strictEqual(code, 0);
    assert.strictEqual(said[0], "Kutai Kutai 7x7 in r6\nBali Kutai 7x7 in r6");
    assert.match(said[1], /^every holding's star fits/);
  });

  await t("a star that does not fit its ring is named", async () => {
    const { code, said } = await quiet(() =>
      star.main({
        open: page({
          holdings: [[{ name: "Kutai", w: 9, h: 7, ring: 6 }], []],
        }),
      }),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      "a holding's star does not fit its ring: Kutai Kutai 9x7",
    ]);
  });

  await t(
    "the phone's metrics failing means the drawing code stopped measuring",
    async () => {
      const { code, said } = await quiet(() =>
        star.main({ open: page({ stubbed: { w: 10.52, h: 10.52, ring: 6 } }) }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "with the phone's metrics the star box is 10.52x10.52 in a ring of 6, which does not fit: the drawing code is not measuring",
      ]);
    },
  );

  await t(
    "the self test says when the runner's font fits on its own",
    async () => {
      const { code, said } = await quiet(() =>
        star.main({ open: page({}), selfTest: true }),
      );
      assert.strictEqual(code, 0);
      assert.deepStrictEqual(said, [
        "self-test: the raw 9px star is 8.00x8.00 against a ring of 6 (inner square 8.4), so measuring is not needed on this font: the check proves nothing here",
      ]);
    },
  );

  await t(
    "the self test says when measuring is what makes it fit",
    async () => {
      const { code, said } = await quiet(() =>
        star.main({ open: page({ raw: { w: 10, h: 10 } }), selfTest: true }),
      );
      assert.strictEqual(code, 0);
      assert.match(said[0], /so measuring is what makes it fit$/);
    },
  );

  await t("the page refuses a question it was not written for", async () => {
    const s = await page({})();
    await assert.rejects(
      () => s.send("Runtime.evaluate", { expression: "something else" }),
      /unexpected question/,
    );
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
