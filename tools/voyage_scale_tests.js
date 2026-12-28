#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The voyage scale's own tests: the two numbers a voyage pays for, the rows read off the site's
// tables, and the table a person reads. Run: node tools/voyage_scale_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const vm = require("vm");
const { failureArms, quiet, runner } = require("./test_common.js");
const scaleTool = require("./voyage_scale.js");

const { counts, t, finish } = runner();

/**
 * A site small enough to hold in one's head: two realms the map carries, one voyage with no
 * destination, and one realm the map does not carry at all.
 */
const small = () => {
  const c = strykerContext({});
  vm.runInContext(
    `var KINGDOMS = [
       { id: "a", sites: { town: 3 }, cities: ["town"] },
       { id: "b", sites: { port: [95, -5] }, cities: ["port"] },
     ];
     var HEXES = [[0, 0], [1, 1], [2, 2], [3, 3]];
     var VOYAGES = {
       a: [
         { name: "a run long enough to hit the cap", days: 4000, to: ["Guangzhou", 10, 100], doc: true },
         { name: "a voyage with no destination", days: 0 },
       ],
       b: [{ name: "a short run", days: 8, to: ["a port", 96, -6], hypo: true }],
       gone: [{ name: "a realm the map does not carry", days: 10, to: ["a place", 1, 1] }],
     };
     function ll2xy(lat, lon) { return [lon * 10, lat * 10]; }`,
    c,
  );
  return c;
};

/** One row, as the tool would build it, for the table's own tests. */
const row = (over) => ({
  realm: "a",
  name: "a run",
  days: 8,
  km: 3000,
  pay: 2,
  food: 0,
  prod: 0,
  line: 0,
  doc: false,
  hypo: false,
  ...over,
});

(async () => {
  await t(
    "a voyage pays for its days and its water, and carries for both",
    () => {
      assert.deepStrictEqual(scaleTool.scale(8, 3000), {
        pay: 2,
        food: 0,
        prod: 0,
        line: 0,
      });
      assert.deepStrictEqual(scaleTool.scale(365, 4246), {
        pay: 47,
        food: 15,
        prod: 4,
        line: 8,
      });
    },
  );

  await t("no run out-pays the cap, however long it is", () => {
    assert.strictEqual(scaleTool.scale(4000, 100000).pay, scaleTool.S.payMax);
  });

  await t(
    "a voyage's days and distance come off the realm's own home port",
    () => {
      const rows = scaleTool.voyages(small());
      assert.deepStrictEqual(
        Array.from(rows, (r) => [r.realm, r.name, r.days, r.doc, r.hypo]),
        [
          ["a", "a run long enough to hit the cap", 4000, true, false],
          ["a", "a voyage with no destination", 0, false, false],
          ["b", "a short run", 8, false, true],
          ["gone", "a realm the map does not carry", 10, false, false],
        ],
      );
      // The capped run: a hex home to a far destination is the longest distance here, and it pays
      // the cap rather than its days.
      assert.ok(rows[0].km > 0);
      assert.strictEqual(
        rows[0].km,
        Math.round(Math.hypot(1000 - 3, 100 - 3) * 6.25),
      );
    },
  );

  await t("a voyage with no destination covers no water", () => {
    const rows = scaleTool.voyages(small());
    assert.strictEqual(rows[1].km, 0);
  });

  await t(
    "a realm the map does not carry has no home port to measure from",
    () => {
      const rows = scaleTool.voyages(small());
      assert.strictEqual(rows[3].km, 0);
    },
  );

  await t("the table names its columns, and says doc, hypo or neither", () => {
    const lines = scaleTool.table([
      row({ doc: true }),
      row({ hypo: true }),
      row({ name: "an unattributed run" }),
    ]);
    assert.match(lines[0], /^realm +days +km +pay +food +prod +line +name$/);
    assert.ok(lines[1].endsWith("doc a run"), lines[1]);
    assert.ok(lines[2].endsWith("hypo a run"), lines[2]);
    assert.ok(lines[3].endsWith("     an unattributed run"), lines[3]);
    assert.strictEqual(lines[4], "3 voyages; top pay 2");
  });

  await t("the run prints the table over the voyages it is given", async () => {
    const { code, said } = await quiet(() => scaleTool.main({ c: small() }));
    assert.strictEqual(code, 0);
    assert.strictEqual(said.length, 6);
    assert.match(said[0], /^realm +days/);
    assert.strictEqual(said[5], "4 voyages; top pay 90");
  });

  await t(
    "asked for JSON, the run prints the rows and nothing else",
    async () => {
      const { code, said } = await quiet(() =>
        scaleTool.main({ c: small(), json: true }),
      );
      assert.strictEqual(code, 0);
      assert.strictEqual(said.length, 1);
      const rows = JSON.parse(said[0]);
      assert.strictEqual(rows.length, 4);
      assert.deepStrictEqual(Object.keys(rows[0]).sort(), [
        "days",
        "doc",
        "food",
        "hypo",
        "km",
        "line",
        "name",
        "pay",
        "prod",
        "realm",
      ]);
      assert.strictEqual(rows[0].pay, 90);
    },
  );

  await t(
    "with no context given, the run reads the site's own tables",
    async () => {
      const { code, said } = await quiet(() => scaleTool.main({}));
      assert.strictEqual(code, 0);
      assert.match(said[0], /^realm +days/);
      assert.match(said[said.length - 1], /^[0-9]+ voyages; top pay [0-9]+$/);
    },
  );

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  finish();
})();
