#!/usr/bin/env node
// The patch check's own tests: the two ways a commit can differ from its patch, and the answer it
// gives when they agree. Run: node tools/patch_staged_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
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

  // The run itself: every answer it can give, driven without staging anything in this checkout.
  // Until these ran, the checker read 59% of its own statements: its tests drove the two list
  // comparisons and nothing that reads git or answers on the command line (28 December 2026).
  const written = (text) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "patch-check-"));
    const file = path.join(dir, "patch.diff");
    fs.writeFileSync(file, text);
    return file;
  };

  await t("the run refuses a patch it was not given", () => {
    assert.strictEqual(check.main([]), 1);
    assert.strictEqual(check.main(["--patch"]), 1);
  });

  await t("the run refuses a patch file that is not here", () => {
    assert.strictEqual(check.main(["--patch", "/nonexistent/patch.diff"]), 1);
  });

  await t("the run reads the staged list and agrees when the two match", () => {
    const asked = [];
    const code = check.main(["--patch", written(PATCH)], (args) => {
      asked.push(args.join(" "));
      return ["site/page.js", "site/details/index.html"];
    });
    assert.strictEqual(code, 0);
    assert.deepStrictEqual(asked, ["diff --cached --name-only"]);
  });

  await t("the run asks the last commit with --head", () => {
    const asked = [];
    check.main(["--patch", written(PATCH), "--head"], (args) => {
      asked.push(args.join(" "));
      return ["site/page.js"];
    });
    assert.deepStrictEqual(asked, ["show --name-only --format= HEAD"]);
  });

  await t("the run refuses when the commit and the patch disagree", () => {
    assert.strictEqual(
      check.main(["--patch", written(PATCH)], () => ["site/page.js"]),
      1,
    );
  });

  await t(
    "the git reader answers with the files the last commit carries",
    () => {
      const files = check.gitPaths([
        "show",
        "--name-only",
        "--format=",
        "HEAD",
      ]);
      assert.ok(files.length > 0, "the checkout has a commit with files in it");
      assert.ok(files.every((one) => typeof one === "string"));
    },
  );

  await t("the git reader refuses a command git fails on", () => {
    assert.throws(() => check.gitPaths(["no-such-subcommand"]), /failed/);
  });

  await t("the run says the commit agreed when --head agrees", () => {
    const code = check.main(["--patch", written(PATCH), "--head"], () => [
      "site/page.js",
      "site/details/index.html",
    ]);
    assert.strictEqual(code, 0);
  });

  await t("the command line answers when the file is run as a program", () => {
    const file = written(PATCH);
    const run = spawnSync(
      process.execPath,
      ["tools/patch_staged_check.js", "--patch", file],
      {
        cwd: path.join(__dirname, ".."),
        encoding: "utf8",
      },
    );
    assert.ok(
      [0, 1].includes(run.status),
      "the program answers with an exit code",
    );
    assert.ok(run.stdout.includes("patch check:"), run.stdout);
  });

  await t("the run with no reader reads this repository's own git", () => {
    // Which answer it gives depends on what is staged here, so the test holds the shape: the run
    // answers with an exit code and does not throw when it has to read git itself.
    assert.ok([0, 1].includes(check.main(["--patch", written(PATCH)])));
  });

  finish();
})();
