#!/usr/bin/env node
// The world name check's own tests: tables doctored one rule at a time, so a row outside the world,
// a row that is not a name, a distance past the radius, a missing tile and an unknown source are
// each seen failing, and a clean table is seen passing.
// Run: node tools/world_names_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, quiet, runner } = require("./test_common.js");
const names = require("./world_names_check.js");

const { counts, t, finish } = runner();

/** The check's answer for one named check, by name. */
const by = (res, name) => res.find((c) => c.name === name);

/** A table doctored one rule at a time: three tiles outside Indonesia, two of them broken. */
const doctored = () => ({
  n0: 3,
  n: 6,
  names: {
    km: 10,
    built: "not a date",
    source: "",
    tiles: {
      1: ["a name inside Indonesia", 1, "geonames"],
      x: "not a row at all",
      3: ["", 20, "geonames"],
      4: ["an invented name", 50, "invented", true],
    },
  },
  yieldStr: "------abcdef",
  yieldN0: 3,
});

(async () => {
  await t(
    "a row outside the world, and a row that is not a row, are both named",
    () => {
      const res = names.check(doctored());
      assert.strictEqual(
        by(res, "every row names a tile outside Indonesia").ok,
        false,
      );
      assert.match(
        by(res, "every row names a tile outside Indonesia").detail,
        /^2 of 4 rows outside/,
      );
    },
  );

  await t(
    "a row with no name, and a distance past the radius, are both named",
    () => {
      const res = names.check(doctored());
      const c = by(
        res,
        "every row is a name, a distance inside the radius, and a source",
      );
      assert.strictEqual(c.ok, false);
      assert.match(
        c.detail,
        /^2 without a name, 1 with a distance outside 10 km$/,
      );
    },
  );

  await t(
    "a table that does not say when it was built fails that check",
    () => {
      const res = names.check(doctored());
      assert.strictEqual(
        by(res, "the table says when it was built and from what").ok,
        false,
      );
    },
  );

  await t(
    "an unnamed tile answers nothing rather than an invented name",
    () => {
      // The doctored table leaves tile 5 out, so the check asks the real name table for it and gets
      // no name back: the arm that says an unnamed tile answers nothing.
      const res = names.check(doctored());
      assert.strictEqual(
        by(
          res,
          "a rule can ask a tile for its name, and an unnamed tile answers nothing",
        ).ok,
        false,
      );
    },
  );

  await t(
    "an unknown source is named, and a table with no invented row fails",
    () => {
      // One row names a source nobody knows, and the table keeps its own invented row, so only the
      // unknown source can fail this check.
      const stray = doctored();
      stray.names.tiles[1] = ["a name inside Indonesia", 1, "elsewhere"];
      const c = by(
        names.check(stray),
        "every name says which source it came from",
      );
      assert.strictEqual(c.ok, false);
      assert.match(c.detail, /unknown: elsewhere$/);
      const plain = doctored();
      plain.names.tiles[4] = ["a sourced name", 50, "geonames"];
      const again = by(
        names.check(plain),
        "every name says which source it came from",
      );
      // The same table with every source known, but no invented row: the check still fails, because
      // a table with no invented name cannot be telling the truth about where its names came from.
      assert.strictEqual(again.ok, false);
      assert.match(again.detail, /^geonames 3$/);
    },
  );

  await t("a table with no rows at all is counted as holding nothing", () => {
    const res = names.check({
      n0: 0,
      n: 0,
      names: { km: 5, built: "2026-01-01", source: "geonames", tiles: {} },
      yieldStr: "",
      yieldN0: 0,
    });
    assert.strictEqual(by(res, "the count is what the file holds").ok, false);
    assert.match(
      by(res, "the count is what the file holds").detail,
      /^0 tiles named of 0/,
    );
    assert.strictEqual(
      by(
        res,
        "a rule can ask a tile for its name, and an unnamed tile answers nothing",
      ).ok,
      false,
    );
  });

  await t(
    "a land tile with no name, and an unnamed tile at all, are both named",
    () => {
      const res = names.check(doctored());
      const land = by(res, "every land tile outside Indonesia carries a name");
      assert.strictEqual(land.ok, false);
      assert.match(land.detail, /^1 of 1 land tiles unnamed$/);
      const all = by(
        res,
        "every tile outside Indonesia carries a name, land, ice and water alike",
      );
      assert.strictEqual(all.ok, false);
      assert.match(all.detail, /^1 of 3 tiles unnamed$/);
    },
  );

  await t("the run against the real table passes, and exits zero", async () => {
    const { code, said } = await quiet(() => names.main(names.load()));
    assert.strictEqual(code, 0);
    assert.strictEqual(said.length, 8);
    assert.ok(
      said.every((l) => l.startsWith("ok   ")),
      said.join(" | "),
    );
  });

  await t(
    "a table that breaks a rule is printed as a failure and exits one",
    async () => {
      const { code, said } = await quiet(() => names.main(doctored()));
      assert.strictEqual(code, 1);
      assert.ok(
        said.some((l) => l.startsWith("FAIL every row names a tile")),
        said.join(" | "),
      );
      assert.ok(
        said.some((l) => l.startsWith("ok   ")),
        said.join(" | "),
      );
    },
  );

  // The runner's own failure line, shared with the other runners in tools.
  await failureArms(t, counts);

  finish();
})();
