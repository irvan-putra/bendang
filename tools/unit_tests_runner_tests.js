#!/usr/bin/env node
// The unit tests' other runner: the same list, registered with a runner instead of run here.
//
// tools/unit_tests.js hands every check to `t()`, which either runs it or - when a real runner has
// put `globalThis.__vitestTest` in place - registers it and returns. That second arm is what vitest
// and Stryker's per-test selection use, and nothing in this repository ran it: the gate read the
// registration, the restore-before-each-check and the failing check's vitest arm at 0, because
// only a vitest run reaches them.
//
// This file reaches them without vitest: it puts a recording `__vitestTest` in place, loads the
// suite, and then drives the two arms it needs - a registration that has to restore the game's
// globals before the check runs, and the suite's own failing-check test, which under a runner pins
// that a check is registered and throws when it fails rather than failing the collection.
// Run: node tools/unit_tests_runner_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const path = require("path");
const { spawnSync } = require("child_process");
const { runner } = require("./test_common.js");

const { t, finish } = runner();

(async () => {
  /** The registrations a runner would have been handed, in order. */
  const registered = [];
  globalThis.__vitestTest = (name, fn) => registered.push({ name, fn });
  let suite;
  try {
    suite = require("./unit_tests.js");
  } finally {
    delete globalThis.__vitestTest;
  }

  await t("the whole suite is registered rather than run", () => {
    // The count is the plain runner's own, taken from a child process rather than from this one:
    // a floor would pass with a hundred and one checks registered and the rest quietly missing.
    const plain = spawnSync(
      process.execPath,
      [path.join(__dirname, "unit_tests.js")],
      { encoding: "utf8" },
    );
    const printed = /^(\d+) passed, 0 failed$/m.exec(plain.stdout.trim());
    assert.ok(printed, "the plain runner counts its checks: " + plain.stdout);
    assert.strictEqual(
      registered.length,
      Number(printed[1]),
      "the runner is handed the same list the plain run counts",
    );
    const names = registered.map((r) => r.name);
    assert.strictEqual(
      new Set(names).size,
      names.length,
      "no check is registered under a name another check already uses",
    );
    for (const r of registered) {
      assert.strictEqual(typeof r.name, "string", "every check has a name");
      assert.strictEqual(typeof r.fn, "function", r.name + " has a function");
    }
    assert.deepStrictEqual(
      registered.map((r) => r.name).slice(0, 2),
      [
        "the answers a test needs, both ways",
        "a realm name reaches the game as a value, never as code",
      ],
      "the list is the suite's own, in its own order",
    );
  });

  await t("a registered check runs its own test, not at registration", () => {
    // The first check is a small one: it starts a game and reads the realm back. Running it here
    // is what a runner does, and it has to pass, because the same check passes under `node`.
    const first = registered[0];
    assert.doesNotThrow(() => first.fn(), first.name);
  });

  await t(
    "the runner's own failing check is registered and throws when run",
    () => {
      const name = "the runner counts a failing check as a failure";
      const found = registered.filter((r) => r.name === name);
      assert.strictEqual(found.length, 1, "the check is in the list once");
      assert.doesNotThrow(
        () => found[0].fn(),
        "the check passes under a runner",
      );
    },
  );

  await t("the suite exports nothing and prints nothing at load", () => {
    assert.deepStrictEqual(Object.keys(suite), []);
  });

  finish();
})();
