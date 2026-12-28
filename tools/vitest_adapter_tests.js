#!/usr/bin/env node
// tools/unit_tests.vitest.mjs is the adapter that hands the unit list to vitest, and vitest's own
// module runner keeps it out of V8's sight: the coverage shard runs all 265 tests and the gate
// still reads the adapter at 0 of 43. This test runs the adapter as an ordinary program, with the
// stub vitest next door standing in for the real one, which is the only way the file is measured.
//
// The number is not the whole point: the test also checks that the handover is the one the file
// promises - every test registered, exactly the three slow ones given a ceiling of their own, and
// every one of them a function. A stub that swallowed the list would cover the file and prove
// nothing.
//
// Run: node tools/vitest_adapter_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const path = require("path");
const { spawnSync } = require("child_process");
const { runner } = require("./test_common.js");

const { t, finish } = runner();

const ROOT = path.join(__dirname, "..");
const MARKER = "__VITEST_STUB__";

/** The adapter, run as a program with the stub standing in for vitest. */
const runAdapter = () =>
  spawnSync(
    process.execPath,
    [
      "--experimental-loader",
      path.join(__dirname, "vitest_stub", "loader.mjs"),
      path.join(__dirname, "unit_tests.vitest.mjs"),
    ],
    { cwd: ROOT, encoding: "utf8", timeout: 120000 },
  );

const handover = () => {
  const out = runAdapter();
  assert.strictEqual(
    out.status,
    0,
    "the adapter ran as a program: " + String(out.stderr).slice(-600),
  );
  // String() rather than a fallback: spawnSync answers null for a program it could not start, and
  // the status check above is what catches that. A `|| ""` here is a branch that only fires on a
  // run that never happened, and the gate would hold this file below 100 for it.
  const line = String(out.stdout)
    .split("\n")
    .find((l) => l.startsWith(MARKER));
  assert.ok(line, "the stub reported what it was handed");
  return JSON.parse(line.slice(MARKER.length));
};

(async () => {
  const seen = handover();

  await t("the adapter hands the runner every test in the list", () => {
    assert.ok(
      seen.length > 200,
      "the whole suite, not a handful: " + seen.length + " tests",
    );
    assert.ok(
      seen.every((s) => s.fn === "function"),
      "every entry is a test function, not a name",
    );
  });

  await t("exactly the three slow tests get a ceiling of their own", () => {
    const withCeiling = seen.filter((s) => s.timeout != null);
    assert.deepStrictEqual(
      withCeiling.map((s) => s.timeout),
      [120000, 90000, 90000],
      "the three ceilings, in the order the list meets them",
    );
    assert.match(
      withCeiling[0].name,
      /^scripted playthrough: every documented option/,
    );
    assert.match(
      withCeiling[1].name,
      /^selftest: each system check names its own fault/,
    );
    assert.match(
      withCeiling[2].name,
      /^the borders layer holds the modern world/,
    );
    assert.strictEqual(
      seen.length - withCeiling.length,
      seen.length - 3,
      "every other test keeps the runner's own default",
    );
  });

  await t("a test that is not one of the three is given no ceiling", () => {
    const plain = seen.filter((s) => s.timeout == null);
    assert.ok(plain.length > 200, "the rest of the suite: " + plain.length);
    assert.ok(
      plain.every(
        (s) => !/^scripted playthrough: every documented option/.test(s.name),
      ),
      "the slow ones are not left without their ceiling",
    );
  });

  finish();
})();
