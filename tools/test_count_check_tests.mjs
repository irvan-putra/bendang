#!/usr/bin/env node
// The suite-count check's own tests: a count and a status handed in, so the passing arm, a count
// that fell, a suite that did not pass and a run that wrote no count are each seen, without running
// the suite four times.
// Run: node tools/test_count_check_tests.mjs
// Exit code 1 if any test fails.
import assert from "node:assert";
import { runner } from "./test_common.js";
import {
  check,
  failuresIn,
  main,
  namedFailure,
  recordedAt,
} from "./test_count_check.mjs";

const { t, finish } = runner();
const root = new URL("..", import.meta.url).pathname;

/** A run that answers with one status and one count. */
const runOf = (status, collected) => () => ({
  status,
  collected,
  stdout: status === 0 ? "" : "the suite said why",
  stderr: "",
});

await t("a count at the recorded number passes", () => {
  const r = check({ root, recorded: { count: 262 }, run: runOf(0, 262) });
  assert.strictEqual(r.code, 0);
  assert.deepStrictEqual(r.said, [
    "the suite collects 262 tests, at least the 262 recorded",
  ]);
});

await t("a count above the recorded number passes too", () => {
  const r = check({ root, recorded: { count: 262 }, run: runOf(0, 300) });
  assert.strictEqual(r.code, 0);
  assert.match(
    r.said[0],
    /^the suite collects 300 tests, at least the 262 recorded$/,
  );
});

await t(
  "a count below the recorded number is refused, with the difference",
  () => {
    const r = check({ root, recorded: { count: 262 }, run: runOf(0, 258) });
    assert.strictEqual(r.code, 1);
    assert.deepStrictEqual(r.said, [
      "the suite collects 258 tests, and the repository records 262: 4 test(s) are gone. A fall is a failure to explain, not a number to edit.",
    ]);
  },
);

await t(
  "a failed suite names the tests that failed, not only that it failed",
  () => {
    const r = check({
      root,
      recorded: { count: 262 },
      run: () => ({
        status: 1,
        collected: null,
        stdout: "",
        stderr: "",
        failures: ["site/status-notes.test.js > it says what it measured"],
      }),
    });
    assert.strictEqual(r.code, 1);
    assert.match(
      r.said[1],
      /site\/status-notes\.test\.js > it says what it measured/,
    );
    assert.match(r.said[2], /not the thing to look at/);
  },
);

await t(
  "a failed test is named with its file and its first assertion line",
  () => {
    const line = namedFailure(
      {
        fullName: "the core keeps a save",
        status: "failed",
        failureMessages: [
          "AssertionError: expected 1 to be 2\n  at tools/unit_tests.vitest.mjs:40:5",
        ],
      },
      { name: "/tree/tools/unit_tests.vitest.mjs" },
      "/tree",
    );
    assert.strictEqual(
      line,
      "the core keeps a save (tools/unit_tests.vitest.mjs) - AssertionError: expected 1 to be 2",
    );
  },
);

await t("a report with no failures answers none, whatever its status", () => {
  assert.deepStrictEqual(failuresIn(null, "/tree"), []);
  assert.deepStrictEqual(failuresIn({}, "/tree"), []);
  assert.deepStrictEqual(failuresIn({ testResults: [{}] }, "/tree"), []);
  assert.deepStrictEqual(
    failuresIn(
      {
        testResults: [
          {
            name: "/tree/tools/x.mjs",
            assertionResults: [{ title: "passes", status: "passed" }],
          },
        ],
      },
      "/tree",
    ),
    [],
  );
});

await t(
  "a failed test with no message, no name and no file still names itself",
  () => {
    assert.strictEqual(namedFailure({ title: "bare" }, {}, "/tree"), "bare");
    assert.strictEqual(namedFailure({}, null, "/tree"), "(unnamed)");
  },
);

await t(
  "a suite that did not pass is refused, and says why it cannot count",
  () => {
    const r = check({ root, recorded: { count: 262 }, run: runOf(1, null) });
    assert.strictEqual(r.code, 1);
    assert.deepStrictEqual(r.said, [
      "the suite said why",
      "the suite did not pass, so its count is not the thing to look at",
    ]);
  },
);

await t("a suite that passed and wrote no count is refused", () => {
  const r = check({ root, recorded: { count: 262 }, run: runOf(0, null) });
  assert.strictEqual(r.code, 1);
  assert.deepStrictEqual(r.said, [
    "the suite passed and wrote no count, so there is nothing to compare",
  ]);
});

await t("the recorded number is read from the tree", () => {
  const recorded = recordedAt(root);
  assert.strictEqual(typeof recorded.count, "number");
  assert.ok(recorded.count > 0);
});

await t(
  "a failing check is printed to the error sink and answers its code",
  () => {
    const said = [],
      erred = [];
    const code = main(
      root,
      { log: (l) => said.push(l), error: (l) => erred.push(l) },
      runOf(1, null),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, []);
    assert.deepStrictEqual(erred, [
      "the suite said why",
      "the suite did not pass, so its count is not the thing to look at",
    ]);
  },
);

await t("and a passing check is printed to the log and answers zero", () => {
  const said = [],
    erred = [];
  const code = main(
    root,
    { log: (l) => said.push(l), error: (l) => erred.push(l) },
    runOf(0, 99999),
  );
  assert.strictEqual(code, 0);
  assert.strictEqual(said.length, 1);
  assert.deepStrictEqual(erred, []);
});

finish();
