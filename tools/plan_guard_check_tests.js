#!/usr/bin/env node
// The plan guard check's own tests: the four answers a child can give, and the two the check has to
// tell apart - a planner that returned with the unit unplanned, and one that did not return at all.
// Run: node tools/plan_guard_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, quiet, runner } = require("./test_common.js");
const guard = require("./plan_guard_check.js");

const { counts, t, finish } = runner();

/** A child that answered: what it printed, and how it ended. */
const child = (over) => () => ({
  status: 0,
  stdout: '{"planned":false,"total":0}',
  stderr: "",
  error: null,
  ...over,
});

(async () => {
  await t(
    "a planner that returned with the unit unplanned passes both checks",
    () => {
      assert.deepStrictEqual(guard.check(child({})), [
        {
          name: "the planner returns for a target it cannot address",
          ok: true,
          detail: "exit 0",
        },
        {
          name: "the unit is left unplanned rather than given a wrong plan",
          ok: true,
          detail: "planned: false",
        },
      ]);
    },
  );

  await t("a child that hung is named as a search that never settles", () => {
    const res = guard.check(
      child({ status: null, error: { code: "ETIMEDOUT" }, stdout: "" }),
    );
    assert.strictEqual(res[0].ok, false);
    assert.strictEqual(
      res[0].detail,
      "it did not return within 8 seconds: the search never settles",
    );
    assert.deepStrictEqual(res[1], {
      name: "the unit is left unplanned rather than given a wrong plan",
      ok: false,
      detail: "no answer from the planner",
    });
  });

  await t("a child that failed says how, with its own first line", () => {
    const res = guard.check(
      child({ status: 1, stdout: "", stderr: "boom\nmore\n" }),
    );
    assert.deepStrictEqual(res[0], {
      name: "the planner returns for a target it cannot address",
      ok: false,
      detail: "exit 1: boom",
    });
    const quiet = guard.check(child({ status: 2, stdout: "", stderr: "" }));
    assert.strictEqual(quiet[0].detail, "exit 2", "no stderr, no colon");
  });

  await t("an answer that is not JSON is no answer", () => {
    const res = guard.check(child({ stdout: "not json at all" }));
    assert.strictEqual(res[1].ok, false);
    assert.strictEqual(res[1].detail, "no answer from the planner");
  });

  await t("a unit that was planned is a failure, and says so", () => {
    const res = guard.check(child({ stdout: '{"planned":true,"total":3}' }));
    assert.deepStrictEqual(res[1], {
      name: "the unit is left unplanned rather than given a wrong plan",
      ok: false,
      detail: "planned: true",
    });
  });

  await t("the report names each check, and counts the failures", async () => {
    const pass = await quiet(async () => guard.report(guard.check(child({}))));
    assert.strictEqual(pass.code, 0);
    assert.deepStrictEqual(pass.said, [
      "ok   the planner returns for a target it cannot address :: exit 0",
      "ok   the unit is left unplanned rather than given a wrong plan :: planned: false",
    ]);
    const fail = await quiet(async () =>
      guard.report(guard.check(child({ status: 1, stderr: "boom" }))),
    );
    assert.strictEqual(fail.code, 1);
    assert.deepStrictEqual(
      fail.said[0],
      "FAIL the planner returns for a target it cannot address :: exit 1: boom",
    );
  });

  await t("the run against the real planner passes", async () => {
    const { code, said } = await quiet(async () => guard.main({}));
    assert.strictEqual(code, 0);
    assert.strictEqual(said.length, 2);
    assert.ok(
      said.every((l) => l.startsWith("ok   ")),
      said.join(" | "),
    );
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
