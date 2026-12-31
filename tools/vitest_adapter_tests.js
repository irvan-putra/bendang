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

  // The list of ceilings is the one in tools/unit_tests.vitest.mjs. It was three on 28 December
  // 2026 and became five on 31 December, when a mutation run's dry run timed out on two more tests
  // at the 30 s default and again on the playthrough at its own 120 s. The check is not "there are
  // three": it is that every name on that list carries the ceiling written for it, in order, and
  // that nothing else does - so adding a name without adding its ceiling still fails here.
  await t("every slow test gets its own ceiling and no other does", () => {
    const withCeiling = seen.filter((s) => s.timeout != null);
    // Keyed by pattern rather than by position: the ceilings are written in the adapter's list and
    // the tests are registered in the suite's order, which is not the same order. A name that loses
    // its ceiling, or gains one it should not have, still fails here.
    const expected = [
      [/^world tiles: counts, neighbour lists and the adjacency check/, 180000],
      [/^sea crossings: land pieces and gaps are measured/, 180000],
      [/^scripted playthrough: every documented option/, 360000],
      [/^selftest: each system check names its own fault/, 360000],
      [/^the borders layer holds the modern world/, 90000],
    ];
    for (const [pattern, ms] of expected) {
      const hits = withCeiling.filter((s) => pattern.test(s.name));
      assert.strictEqual(hits.length, 1, "one test matches " + pattern);
      assert.strictEqual(hits[0].timeout, ms, pattern + " carries " + ms);
    }
    assert.strictEqual(
      withCeiling.length,
      expected.length,
      "no test outside that list carries a ceiling of its own",
    );
    assert.strictEqual(
      seen.length - withCeiling.length,
      seen.length - expected.length,
      "every other test keeps the runner's own default",
    );
  });

  await t("a test that is not on the slow list is given no ceiling", () => {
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
