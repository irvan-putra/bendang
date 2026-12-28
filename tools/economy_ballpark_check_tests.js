#!/usr/bin/env node
// The economy ballpark check has two failure paths and neither had ever printed a word: the catch
// for a walk that never got there, and the block that fails a modern figure outside the band, which
// cannot run while MODERN_IS_FATAL is false. The gate read the file at 156 of 173 statements for it.
//
// ECONOMY_BALLOON names the fault to plant, so each path can be shown to say what it says:
//   walk        measure() throws for every peak, which is the catch
//   fatal       the modern era is enforced, which is the failing block and the FAIL lines
//   walk,fatal  both, so the catch's own fail arm is read too
// With the variable unset nothing changes and the check is the check.
//
// Run: node tools/economy_ballpark_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const path = require("path");
const { spawnSync } = require("child_process");
const { runner } = require("./test_common.js");

const { t, finish } = runner();

/** The check, with a fault planted or with none. */
const check = (balloon) => {
  const env = Object.assign({}, process.env);
  delete env.ECONOMY_BALLOON;
  if (balloon) env.ECONOMY_BALLOON = balloon;
  return spawnSync(
    process.execPath,
    [path.join(__dirname, "economy_ballpark_check.js")],
    { encoding: "utf8", env, timeout: 300000 },
  );
};

(async () => {
  await t(
    "a walk that never got there is named, and warns rather than fails",
    () => {
      const r = check("walk");
      assert.strictEqual(r.status, 0, r.stderr.slice(-600));
      assert.match(
        r.stdout,
        /the walk never got there \(the self-test's own fault\)/,
      );
      assert.match(
        r.stdout,
        /economy ballpark \(warning, not a failure\): .* the walk never got there/,
      );
      assert.match(r.stdout, /no modern figure is enforced yet/);
    },
  );

  await t("with the modern era enforced, a missing walk is a failure", () => {
    const r = check("walk,fatal");
    assert.strictEqual(r.status, 1, "a fatal modern era fails the check");
    assert.match(r.stdout, /economy ballpark: .* the walk never got there/);
    assert.match(r.stdout, /modern-era figure\(s\) outside plus or minus 25%/);
  });

  await t(
    "a realm that will not start is named, and the run carries on",
    () => {
      const r = check("realm");
      assert.strictEqual(r.status, 0, r.stderr.slice(-600));
      assert.match(r.stdout, /the walk never got there \(no realm Nowhere\)/);
    },
  );

  await t(
    "a peak too thin for a ratio says nothing rather than a number",
    () => {
      // With every ratio null there is nothing out of band, so the check passes and the summary reads
      // the sentence it cannot otherwise reach: the one for a modern era with no figure outside.
      const r = check("thin,fatal");
      assert.strictEqual(r.status, 0, r.stderr.slice(-600));
      assert.match(r.stdout, /every modern figure inside plus or minus 25%/);
      assert.doesNotMatch(r.stdout, /^FAIL /m);
    },
  );

  await t(
    "a modern figure outside the band fails the check and says by how much",
    () => {
      // The slow one, and the only case that walks the game for real: the FAIL lines and the summary
      // below them cannot be read any other way. It is also the ratchet's own evidence - the figures
      // are out of band today, which is why MODERN_IS_FATAL is false.
      const r = check("fatal");
      assert.strictEqual(r.status, 1, "a modern figure out of band fails");
      assert.match(r.stdout, /^FAIL .* (people|economy|land): game /m);
      assert.match(
        r.stdout,
        /economy ballpark: \d+ modern-era figure\(s\) outside plus or minus 25%/,
      );
    },
  );

  finish();
})();
