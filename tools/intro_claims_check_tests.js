#!/usr/bin/env node
// The intro claims check's own tests: the real realm table holds, and a realm that breaks a line is
// caught and named, so the check is known to fail as well as to pass. Run:
// node tools/intro_claims_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  { spawnSync } = require("child_process"),
  path = require("path");
const { failureArms } = require("./test_common.js");
const intro = require("./intro_claims_check.js");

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

/** A copy of the realm table a test can break without touching the real one. */
const clone = () => JSON.parse(JSON.stringify(intro.facts));

/** Run something that prints, and collect what it said instead of showing it. */
const quiet = (fn) => {
  const said = [];
  const log = console.log;
  console.log = (...a) => said.push(a.join(" "));
  try {
    return { code: fn(), said };
  } finally {
    console.log = log;
  }
};

(async () => {
  await t("every line the picker carries still holds against the data", () => {
    const r = intro.check(intro.facts);
    assert.deepStrictEqual(r.problems, []);
    assert.strictEqual(r.checked.length, 16);
  });

  await t("a realm whose region moved breaks the line that names it", () => {
    const table = clone();
    table.Bali.region = "java";
    const r = intro.check(table);
    assert.strictEqual(r.problems.length, 1);
    assert.ok(/^Bali /.test(r.problems[0]), r.problems[0]);
    assert.strictEqual(r.checked.length, 15);
  });

  await t(
    "a realm that is no longer the earliest breaks the oldest line",
    () => {
      const table = clone();
      table.Kutai.year = 2000;
      const r = intro.check(table);
      assert.strictEqual(r.problems.length, 1);
      assert.ok(/^Kutai /.test(r.problems[0]), r.problems[0]);
    },
  );

  await t(
    "a table with no Islamic realm breaks the first-sultanate line",
    () => {
      const table = clone();
      for (const realm of intro.PICKER) table[realm].religion = "Hindu";
      const r = intro.check(table);
      assert.ok(
        r.problems.some((p) => /^Perlak "The first Islamic/.test(p)),
        r.problems.join("|"),
      );
    },
  );

  await t(
    "an Islamic realm older than Perlak breaks the first-sultanate line",
    () => {
      const table = clone();
      table.Kutai.religion = "Islam";
      const r = intro.check(table);
      assert.ok(
        r.problems.some((p) => /^Perlak "The first Islamic/.test(p)),
        r.problems.join("|"),
      );
    },
  );

  await t("the report says how many held, and how many broke", () => {
    const clean = intro.report(["a line"], []);
    assert.deepStrictEqual(clean.slice(-1), [
      "claims check: 1 claims still hold (2 descriptive lines untested)",
    ]);
    assert.strictEqual(
      clean[1],
      "     no number behind it, not tested: " + intro.DESCRIPTIVE[0],
    );
    const broke = intro.report([], ["a line :: it moved"]);
    assert.deepStrictEqual(broke.slice(-1), [
      "claims check: 1 false (2 descriptive lines untested)",
    ]);
    assert.strictEqual(broke[2], "FAIL a line :: it moved");
  });

  await t(
    "the command line exits one on a broken table and zero on the real one",
    () => {
      const table = clone();
      table.Bali.region = "java";
      const broken = quiet(() => intro.cli({ facts: table }));
      assert.strictEqual(broken.code, 1);
      assert.ok(
        broken.said.includes(
          'FAIL Bali "An island kingdom." :: its region in the data is the island of Bali',
        ),
        broken.said.join("|"),
      );
      const real = quiet(() => intro.cli({}));
      assert.strictEqual(real.code, 0);
      const noArgs = quiet(() => intro.cli());
      assert.strictEqual(noArgs.code, 0);
    },
  );

  await t("the script itself checks the tree it ships with", () => {
    const r = spawnSync(
      process.execPath,
      [path.join(__dirname, "intro_claims_check.js")],
      { encoding: "utf8" },
    );
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(
      r.stdout.includes("claims check: 16 claims still hold"),
      r.stdout.slice(-200),
    );
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
