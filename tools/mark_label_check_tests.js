#!/usr/bin/env node
// The mark label check's own tests: both faults it looks for are caught on a first view the test
// writes, and the run's answers, including the ones a broken browser gives, are driven from here
// instead of a real page. Run: node tools/mark_label_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  { spawnSync } = require("child_process"),
  path = require("path");
const { failureArms } = require("./test_common.js");
const mark = require("./mark_label_check.js");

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

/** A first view with nothing wrong with it. */
const CLEAN = [
  { id: "ternate", marks: ["Solor 1566"], outside: [], names: ["Ternate"] },
  { id: "bali", marks: ["Bali 900"], outside: [], names: ["Denpasar"] },
  // The two realms the marks are drawn on: nothing wrong on either, and no mark label of their
  // own in these answers, so the faults the fixtures plant stay the only findings.
  { id: "srivijaya", marks: [], outside: [], names: [] },
  { id: "pajajaran", marks: [], outside: [], names: [] },
];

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
    "a label off the edge and a repeated name both come back",
    async () => {
      const r = await mark.measure({ open: mark.fakePage(mark.FAULTY) });
      assert.deepStrictEqual(r.found, mark.FAULTS);
      assert.strictEqual(r.marks, 3);
      assert.ok(mark.caught(r));
    },
  );

  await t(
    "a first view with nothing wrong comes back with nothing",
    async () => {
      const r = await mark.measure({ open: mark.fakePage(CLEAN) });
      assert.deepStrictEqual(r.found, []);
      assert.ok(!mark.caught(r));
    },
  );

  await t(
    "a mark label repeating a settlement is caught, one that differs is not",
    () => {
      assert.deepStrictEqual(mark.repeats(["Ternate 1522"], ["Ternate"]), [
        "Ternate 1522",
      ]);
      assert.deepStrictEqual(mark.repeats(["Solor 1566"], ["Ternate"]), []);
      // A name that only starts the same is a different place.
      assert.deepStrictEqual(mark.repeats(["Ternate 1522"], ["Tern"]), []);
    },
  );

  await t("the self test passes on its own fixtures", async () => {
    const { code, said } = await quiet(() => mark.main({ selfTest: true }));
    assert.strictEqual(code, 0);
    assert.ok(
      said.some((l) => /both caught/.test(l)),
      said.join("|"),
    );
  });

  await t("the self test fails when its fixtures stop catching", async () => {
    const { code, said } = await quiet(() =>
      mark.main({ selfTest: true, open: mark.fakePage(CLEAN) }),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      "mark labels self-test: the fixtures did not catch",
    ]);
  });

  await t("a first view with a fault fails the run and names it", async () => {
    const { code, said } = await quiet(() =>
      mark.main({ open: mark.fakePage(mark.FAULTY) }),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said.slice(0, 2), [
      "FAIL " + mark.FAULTS[0],
      "FAIL " + mark.FAULTS[1],
    ]);
    assert.strictEqual(
      said[2],
      "mark labels: 3 mark labels over 6 views, 2 problem(s)",
    );
  });

  await t("a clean first view passes and says so", async () => {
    const { code, said } = await quiet(() =>
      mark.main({ open: mark.fakePage(CLEAN) }),
    );
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(said, [
      "mark labels: 2 mark labels over 6 views, all on the map and none repeating a settlement",
    ]);
  });

  await t(
    "a page with no mark label at all measured nothing and fails",
    async () => {
      const empty = [
        { id: "ternate", marks: [], outside: [], names: ["Ternate"] },
        { id: "bali", marks: [], outside: [], names: ["Denpasar"] },
        { id: "srivijaya", marks: [], outside: [], names: [] },
        { id: "pajajaran", marks: [], outside: [], names: [] },
      ];
      const { code, said } = await quiet(() =>
        mark.main({ open: mark.fakePage(empty) }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "mark labels: nothing measured: no mark label was found on any of the 6 views drawn, " +
          "first views and the views where the marks are due. That is the page or the harness, " +
          "not the map.",
      ]);
    },
  );

  await t(
    "a page that does not list the realm the marks are drawn on says so",
    async () => {
      // The marks are drawn on named realms: a page that does not list one of them cannot be
      // measured, and the check says which realm it could not find rather than passing quietly.
      const { code, said } = await quiet(() =>
        mark.main({
          open: mark.fakePage([
            { id: "ternate", marks: ["Solor 1566"], outside: [], names: [] },
          ]),
        }),
      );
      assert.strictEqual(code, 1);
      assert.deepStrictEqual(said, [
        "mark labels: could not measure: no realm srivijaya to draw the marks on",
      ]);
    },
  );

  await t("a page that will not open says so instead of throwing", async () => {
    const { code, said } = await quiet(() =>
      mark.main({
        open: async () => {
          throw new Error("no browser here");
        },
      }),
    );
    assert.strictEqual(code, 1);
    assert.deepStrictEqual(said, [
      "mark labels: could not measure: no browser here",
    ]);
  });

  await t("the script runs its self test when asked", () => {
    const r = spawnSync(
      process.execPath,
      [path.join(__dirname, "mark_label_check.js"), "--self-test"],
      { encoding: "utf8" },
    );
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(/both caught/.test(r.stdout), r.stdout);
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
