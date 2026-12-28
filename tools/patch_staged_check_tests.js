#!/usr/bin/env node
// The patch check's own tests: the two ways a commit can differ from its patch, and the answer it
// gives when they agree. Run: node tools/patch_staged_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { failureArms, runner } = require("./test_common.js");
const check = require("./patch_staged_check.js");

const { counts, t, finish } = runner();

const PATCH = [
  "diff --git a/site/page.js b/site/page.js",
  "--- a/site/page.js",
  "+++ b/site/page.js",
  "@@ -1 +1 @@",
  "-a",
  "+b",
  "diff --git a/site/details/index.html b/site/details/index.html",
  "--- a/site/details/index.html",
  "+++ b/site/details/index.html",
  "@@ -1 +1 @@",
  "-a",
  "+b",
].join("\n");

(async () => {
  await t("the paths are the patch's own, in its order", () => {
    assert.deepStrictEqual(check.patchPaths(PATCH), [
      "site/page.js",
      "site/details/index.html",
    ]);
  });

  await t("a commit that holds every file the patch names agrees", () => {
    const r = check.compare(check.patchPaths(PATCH), [
      "site/page.js",
      "site/details/index.html",
    ]);
    assert.strictEqual(r.ok, true);
    assert.deepStrictEqual(r.lines, []);
  });

  await t("a file the patch names and the commit does not is named", () => {
    const r = check.compare(check.patchPaths(PATCH), ["site/page.js"]);
    assert.strictEqual(r.ok, false);
    assert.deepStrictEqual(r.lines, [
      "in the patch, not in the commit: site/details/index.html",
    ]);
  });

  await t("a file the commit carries and the patch does not is named", () => {
    const r = check.compare(check.patchPaths(PATCH), [
      "site/page.js",
      "site/details/index.html",
      "tools/test_count.json",
    ]);
    assert.strictEqual(r.ok, false);
    assert.deepStrictEqual(r.lines, [
      "in the commit, not in the patch: tools/test_count.json",
    ]);
  });

  await t("a patch that names no file is refused rather than agreeing", () => {
    const r = check.compare(check.patchPaths("not a patch at all"), []);
    assert.strictEqual(r.ok, false);
    assert.deepStrictEqual(r.lines, ["the patch names no file"]);
  });

  await t("a patch that deletes a file still names it", () => {
    const text = [
      "diff --git a/tools/gone.js b/tools/gone.js",
      "deleted file mode 100644",
      "--- a/tools/gone.js",
      "+++ /dev/null",
    ].join("\n");
    assert.deepStrictEqual(check.patchPaths(text), ["tools/gone.js"]);
  });

  await t("a patch that only adds a file names it", () => {
    const text = [
      "diff --git a/tools/new.js b/tools/new.js",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/tools/new.js",
    ].join("\n");
    assert.deepStrictEqual(check.patchPaths(text), ["tools/new.js"]);
  });

  await failureArms(t, counts);

  finish();
})();
