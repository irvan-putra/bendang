#!/usr/bin/env node
// The suite-count check's own tests: a count and a status handed in, so the passing arm, a count
// that fell, a suite that did not pass and a run that wrote no count are each seen, without running
// the suite four times.
// Run: node tools/test_count_check_tests.mjs
// Exit code 1 if any test fails.
import assert from "node:assert";
import path from "node:path";
import { runner } from "./test_common.js";
import {
  check,
  collect,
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

await t(
  "a run that wrote no report answers no count and names no failures",
  () => {
    // The suite is not started: the runner answers for a run that failed and wrote nothing, which
    // is the case where the report is the only place a failure could have been named and there is
    // none to read.
    const out = collect(root, () => ({
      status: 1,
      stdout: "the suite said why",
      stderr: "",
    }));
    assert.strictEqual(out.status, 1);
    assert.strictEqual(out.collected, null);
    assert.deepStrictEqual(out.failures, []);
    assert.strictEqual(out.stdout, "the suite said why");
  },
);

await t(
  "a report that is missing or not shaped like one names no failures",
  () => {
    assert.deepStrictEqual(failuresIn(null, root), []);
    assert.deepStrictEqual(failuresIn({ testResults: "not a list" }, root), []);
    assert.deepStrictEqual(failuresIn({ testResults: [] }, root), []);
  },
);

await t(
  "a failed test is named with its file and the first line it said",
  () => {
    // The whole point of reading the report: a failed run names the test that failed, where it lives
    // and the first line of what it said, so the next reader does not have to run the suite again.
    const report = {
      testResults: [
        {
          name: path.join(root, "tools", "a.test.js"),
          assertionResults: [
            {
              status: "failed",
              fullName: "the core keeps a save",
              failureMessages: ["expected 2 to be 3\n    at somewhere.js:1:1"],
            },
            { status: "passed", fullName: "a test that passed" },
          ],
        },
      ],
    };
    assert.deepStrictEqual(failuresIn(report, root), [
      "the core keeps a save (tools/a.test.js) - expected 2 to be 3",
    ]);
  },
);

await t("a report of tests that all passed names no failures", () => {
  // The report a green suite writes: assertions in it, none of them failed. Reading it is what
  // keeps the failure list empty rather than the report being absent.
  const report = {
    testResults: [
      {
        name: path.join(root, "tools", "a.test.js"),
        assertionResults: [
          { status: "passed", fullName: "a test that passed" },
          { status: "pending", title: "a test that was skipped" },
        ],
      },
    ],
  };
  assert.deepStrictEqual(failuresIn(report, root), []);
  // A file in the report that lists no assertions at all: a suite file that was skipped whole.
  assert.deepStrictEqual(
    failuresIn(
      { testResults: [{ name: path.join(root, "tools", "b.test.js") }] },
      root,
    ),
    [],
  );
});

await t(
  "a failure with no name, and one with no file, still read as a line",
  () => {
    assert.strictEqual(namedFailure({}, {}, root), "(unnamed)");
    assert.strictEqual(
      namedFailure({ title: "the core keeps a save" }, {}, root),
      "the core keeps a save",
    );
  },
);

await t("a run that failed without a word still answers what it said", () => {
  // A spawn that fails and writes nothing to either stream: the report is still read, and the two
  // streams answer empty strings rather than undefined, so nothing downstream has to guard them.
  const out = collect(root, () => ({ status: 1 }));
  assert.strictEqual(out.status, 1);
  assert.strictEqual(out.stdout, "");
  assert.strictEqual(out.stderr, "");
  assert.strictEqual(out.collected, null);
  assert.deepStrictEqual(out.failures, []);
});

await t("the recorded number is read from the tree", () => {
  const recorded = recordedAt(root);
  assert.strictEqual(typeof recorded.count, "number");
  assert.ok(recorded.count > 0);
});

// One pair of sinks for both commands, emptied before each: a failing check prints to the error
// side and a passing one to the log, so the same two functions are called either way and neither
// is a function only one of the two answers can reach.
const sinkSaid = [],
  sinkErred = [];
const sinks = {
  log: (l) => sinkSaid.push(l),
  error: (l) => sinkErred.push(l),
};

await t(
  "a failing check is printed to the error sink and answers its code",
  () => {
    sinkSaid.length = 0;
    sinkErred.length = 0;
    const code = main(root, sinks, runOf(1, null));
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(sinkSaid, []);
    assert.deepStrictEqual(sinkErred, [
      "the suite said why",
      "the suite did not pass, so its count is not the thing to look at",
    ]);
  },
);

await t("and a passing check is printed to the log and answers zero", () => {
  sinkSaid.length = 0;
  sinkErred.length = 0;
  const code = main(root, sinks, runOf(0, 99999));
  assert.strictEqual(code, 0);
  assert.strictEqual(sinkSaid.length, 1);
  assert.deepStrictEqual(sinkErred, []);
});

await t("a failing run that said nothing prints no empty line", () => {
  // A suite that failed without writing a word - killed, or gone without a message - leaves the
  // first line of the report empty, and an empty line is not printed: the run's own words are
  // skipped rather than printed as a blank, and the two sentences that follow still are.
  sinkSaid.length = 0;
  sinkErred.length = 0;
  const code = main(root, sinks, () => ({ status: 1, stdout: "", stderr: "" }));
  assert.strictEqual(code, 1);
  assert.deepStrictEqual(sinkSaid, []);
  assert.deepStrictEqual(sinkErred, [
    "the suite did not pass, so its count is not the thing to look at",
  ]);
});

finish();
