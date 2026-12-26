#!/usr/bin/env node
// The expedition gate check's own tests: a card whose voyage row carries no gate, one that stays
// pressable while short, one greyed with stores enough, and the self test's planted row, all
// answered by a page the test carries instead of a browser. Run:
// node tools/expedition_gate_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms } = require("./test_common.js");
const gate = require("./expedition_gate_check.js");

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

/** A voyage row, which is the row the check holds to the gate. */
const VOYAGE = {
  label: "Encourage a voyage to the Spice Islands aboard a ship",
  gated: true,
  why: "needs 40 food",
  documented: false,
  hasGate: true,
};
const OTHER = {
  label: "Send the fleet home",
  gated: false,
  why: "",
  documented: false,
  hasGate: false,
};
// The check shortens a row's label to 40 characters in what it says, so the tests cut it the same
// way rather than repeating the cut by hand.
const CUT = VOYAGE.label.slice(0, 40);
const LOW = { rows: [VOYAGE, OTHER], hist: -1 };
const HIGH = { rows: [Object.assign({}, VOYAGE, { gated: false })], hist: -1 };

/** A page that answers the two measurements in turn, in the shape the check reads. */
const page = (answers) => async () => {
  let at = 0;
  return {
    session: null,
    async send() {
      const a = answers[Math.min(at++, answers.length - 1)];
      return { result: { result: { value: JSON.stringify(a) } } };
    },
    // A table of answers has nothing to shut down.
    close: async () => undefined,
  };
};

/** Run something that prints, and collect what it said instead of showing it. */
const quiet = async (fn) => {
  const said = [];
  const log = console.log,
    err = console.error;
  console.log = (m) => said.push(m);
  console.error = (m) => said.push(m);
  try {
    return { code: await fn(), said };
  } finally {
    console.log = log;
    console.error = err;
  }
};

(async () => {
  await t(
    "a card whose short voyage rows are greyed has nothing to say",
    () => {
      assert.deepStrictEqual(gate.problems(LOW, HIGH), []);
    },
  );

  await t("a card with no voyage row offered is named", () => {
    assert.deepStrictEqual(gate.problems({ rows: [OTHER], hist: -1 }, HIGH), [
      "no voyage row was offered with stores too low",
    ]);
  });

  await t("a voyage row with no gate at all is named", () => {
    const low = {
      rows: [Object.assign({}, VOYAGE, { hasGate: false, gated: false })],
      hist: -1,
    };
    assert.deepStrictEqual(gate.problems(low, HIGH), [
      `the voyage row "${CUT}" carries no gate`,
    ]);
  });

  await t("a voyage row that can be pressed while short is named", () => {
    const low = {
      rows: [Object.assign({}, VOYAGE, { gated: false })],
      hist: -1,
    };
    assert.deepStrictEqual(gate.problems(low, HIGH), [
      `the voyage row "${CUT}" can be pressed while its stores are short`,
    ]);
  });

  await t("a voyage row greyed with stores enough is named", () => {
    assert.deepStrictEqual(gate.problems(LOW, { rows: [VOYAGE], hist: -1 }), [
      `the voyage row "${CUT}" is disabled with stores enough to sail`,
    ]);
  });

  await t("the documented row is held to the gate like any other", () => {
    const low = {
      rows: [
        OTHER,
        Object.assign({}, VOYAGE, { gated: false, documented: true }),
      ],
      hist: 1,
    };
    assert.deepStrictEqual(gate.problems(low, HIGH), [
      `the voyage row "${CUT}" can be pressed while its stores are short`,
      `the documented row "${CUT}" can be pressed while its stores are short`,
    ]);
  });

  await t("the measurement reads the low card and the high one", async () => {
    const r = await gate.measure({ open: page([LOW, HIGH]) });
    assert.deepStrictEqual(r.found, []);
    assert.strictEqual(r.low.rows.length, 2);
    assert.strictEqual(r.high.rows.length, 1);
  });

  await t(
    "a page with no expedition card is an error, not a pass",
    async () => {
      const r = await gate.measure({
        open: page([{ error: "no expedition card" }, HIGH]),
      });
      assert.deepStrictEqual(r, { error: "no expedition card", found: [] });
    },
  );

  await t(
    "a card that could not be built with stores enough is an error too",
    async () => {
      const r = await gate.measure({
        open: page([LOW, { error: "no expedition card" }]),
      });
      assert.deepStrictEqual(r, { error: "no expedition card", found: [] });
    },
  );

  await t(
    "the run names a row that is pressable while short and exits one",
    async () => {
      const low = {
        rows: [Object.assign({}, VOYAGE, { gated: false })],
        hist: -1,
      };
      const { code, said } = await quiet(() =>
        gate.main({ open: page([low, HIGH]) }),
      );
      assert.strictEqual(code, 1);
      assert.strictEqual(
        said[0],
        `FAIL the voyage row "${CUT}" can be pressed while its stores are short`,
      );
      assert.strictEqual(
        said[1],
        "expedition gate: 1 voyage rows with stores too low, 1 with stores enough, 1 problem(s)",
      );
    },
  );

  await t("the run passes a card whose short rows are greyed", async () => {
    const { code, said } = await quiet(() =>
      gate.main({ open: page([LOW, HIGH]) }),
    );
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "expedition gate: 1 voyage rows with stores too low, 1 with stores enough, every short row is disabled and says what it needs",
    ]);
  });

  await t("a page that will not open says so instead of throwing", async () => {
    const { code, said } = await quiet(() =>
      gate.main({
        open: async () => {
          throw new Error("no browser here");
        },
      }),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      "expedition gate: could not measure: no browser here",
    ]);
  });

  await t("the run reports a card that could not be built", async () => {
    const { code, said } = await quiet(() =>
      gate.main({ open: page([{ error: "no expedition card" }, HIGH]) }),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, ["expedition gate: no expedition card"]);
  });

  await t("the self test catches the row it plants", async () => {
    const { code, said } = await quiet(() =>
      gate.main({ selfTest: true, open: page([LOW, HIGH]) }),
    );
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "expedition gate self-test: a voyage row that can be pressed while short is caught",
    ]);
  });

  await t(
    "the self test says so when there is no row to plant on",
    async () => {
      const { code, said } = await quiet(() =>
        gate.main({
          selfTest: true,
          open: page([{ rows: [OTHER], hist: -1 }, HIGH]),
        }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "expedition gate self-test: no voyage row to plant on",
      ]);
    },
  );

  await t(
    "the self test fails when the check stops catching the plant",
    async () => {
      // A row with no gate is reported as having none, not as pressable, so the plant is missed.
      const low = {
        rows: [Object.assign({}, VOYAGE, { hasGate: false, gated: false })],
        hist: -1,
      };
      const { code, said } = await quiet(() =>
        gate.main({ selfTest: true, open: page([low, HIGH]) }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "expedition gate self-test: a pressable short row was not reported",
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
