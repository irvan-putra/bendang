#!/usr/bin/env node
// The version guard's own tests: the two answers its self test cannot reach, because the self test
// builds a history that never moves. Both are about a record naming a commit this checkout does not
// have - the case a rewrite, a squash merge or a shallow clone leaves behind - and until this file
// existed neither had ever printed a line.
//
// Run: node tools/version_guard_check_tests.js
// Exit code 1 if any test fails.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { quiet, runner } = require("./test_common.js");
const guard = require("./version_guard_check.js");

const { t, finish } = runner();

/**
 * A tree the guard can read: a page, the script that carries the version line, and a stylesheet the
 * page loads, committed once. The folder is removed however the test ends.
 * @param {(f: {dir: string, git: (args: string[]) => string, page: (v: string) => string}) => Promise<void>} fn the test's own work
 */
/**
 * Run git in a folder, or say which command failed and what git said about it. A test that builds
 * its own history has to notice a git that refused, because the failure after it would name the
 * wrong thing: the guard's answer instead of the setup that never happened.
 * @param {string} dir the folder
 * @param {string[]} args the git arguments
 * @returns {string} git's output, trimmed
 */
function gitIn(dir, args) {
  const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

async function tree(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "version-guard-tests-"));
  const git = (args) => gitIn(dir, args);
  const page = (v) => `const VERSION = "${v}";\n`;
  fs.mkdirSync(path.join(dir, "site"));
  fs.mkdirSync(path.join(dir, "tools"));
  fs.writeFileSync(
    path.join(dir, "site", "index.html"),
    '<html><head><link rel="stylesheet" href="bendang.css" /></head><body><script src="page.js"></script></body></html>\n',
  );
  fs.writeFileSync(path.join(dir, "site", "bendang.css"), "body{color:#000}\n");
  fs.writeFileSync(path.join(dir, "site", "page.js"), page("v1.0.0"));
  git(["init", "-q"]);
  git(["config", "user.email", "guard-test"]);
  git(["config", "user.name", "t"]);
  git(["add", "-A"]);
  git(["commit", "-qm", "first"]);
  try {
    return await fn({ dir, git, page });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

(async () => {
  await t(
    "a content-hashed record whose commit a rewrite moved says so, and still holds",
    async () => {
      await tree(async ({ dir, git, page }) => {
        const wrote = await quiet(() => guard.record(dir));
        assert.strictEqual(wrote.code, 0, wrote.said.join("\n"));
        const recorded = JSON.parse(
          fs.readFileSync(
            path.join(dir, "tools", "version_record.json"),
            "utf8",
          ),
        );
        assert.ok(recorded.files, "the record carries content hashes");
        // The amend moves the commit the record names, and changes no file's content, which is the
        // case the hashes exist for: the record still describes the game.
        git(["commit", "--amend", "-qm", "amended"]);
        assert.notStrictEqual(
          git(["rev-parse", "HEAD"]),
          recorded.commit,
          "the amend moved the commit",
        );
        fs.writeFileSync(path.join(dir, "site", "page.js"), page("v1.0.1"));
        const r = await quiet(() => guard.check(dir, "HEAD"));
        assert.ok(
          r.said.some((l) =>
            /is not in this history; the record is content-hashed and still holds/.test(
              l,
            ),
          ),
          "the guard says which commit is not there: " + r.said.join("\n"),
        );
        assert.strictEqual(
          r.code,
          0,
          "the version moved, so the guard passes: " + r.said.join("\n"),
        );
      });
    },
  );

  await t(
    "a record from before the hashes, naming a commit this checkout does not have, is refused",
    async () => {
      await tree(async ({ dir, page }) => {
        // A record with no `files` reads the recorded version out of history, so a commit that is
        // not here leaves it with nothing to compare: it says so rather than passing quietly.
        fs.writeFileSync(
          path.join(dir, "tools", "version_record.json"),
          JSON.stringify(
            {
              version: "v1.0.0",
              commit: "0123456789abcdef0123456789abcdef01234567",
            },
            null,
            2,
          ) + "\n",
        );
        fs.writeFileSync(path.join(dir, "site", "page.js"), page("v1.0.1"));
        const r = await quiet(() => guard.check(dir, "HEAD"));
        assert.strictEqual(r.code, 1, r.said.join("\n"));
        assert.ok(
          r.said.some((l) =>
            /is not in this checkout, so the version it carries cannot be read/.test(
              l,
            ),
          ),
          r.said.join("\n"),
        );
        assert.ok(
          r.said.some((l) => /run --record on a commit that is here/.test(l)),
          r.said.join("\n"),
        );
      });
    },
  );

  await t(
    "a record from before the hashes, whose commit has no version line, reads as the current version",
    async () => {
      // The recorded commit is here, so the guard reads its page. If that page has no VERSION line
      // there is nothing to compare against, and the honest reading is the version the tree has
      // now: the game changed and nothing moved, which is the failure the guard exists for.
      await tree(async ({ dir, git, page }) => {
        fs.writeFileSync(
          path.join(dir, "site", "page.js"),
          "// no version line in this one\n",
        );
        git(["add", "-A"]);
        git(["commit", "-qm", "before the version line"]);
        const older = git(["rev-parse", "HEAD"]);
        fs.writeFileSync(path.join(dir, "site", "page.js"), page("v1.0.1"));
        git(["add", "-A"]);
        git(["commit", "-qm", "with the version line"]);
        fs.writeFileSync(
          path.join(dir, "tools", "version_record.json"),
          JSON.stringify({ version: "v1.0.0", commit: older }, null, 2) + "\n",
        );
        const r = await quiet(() => guard.check(dir, "HEAD"));
        assert.strictEqual(r.code, 1, r.said.join("\n"));
        assert.ok(
          r.said.some((l) =>
            /the game changed and site\/page\.js still reads v1\.0\.1/.test(l),
          ),
          r.said.join("\n"),
        );
      });
    },
  );

  await t(
    "a record from before the hashes, whose commit does carry a version line, is compared to it",
    async () => {
      // The other side of the branch above: the recorded page has a version, so the guard compares
      // what that commit says against what the tree says, and a bump passes.
      await tree(async ({ dir, git, page }) => {
        const older = git(["rev-parse", "HEAD"]);
        fs.writeFileSync(path.join(dir, "site", "page.js"), page("v1.0.1"));
        git(["add", "-A"]);
        git(["commit", "-qm", "the bump"]);
        fs.writeFileSync(
          path.join(dir, "tools", "version_record.json"),
          JSON.stringify({ version: "v1.0.0", commit: older }, null, 2) + "\n",
        );
        const r = await quiet(() => guard.check(dir, "HEAD"));
        assert.strictEqual(r.code, 0, r.said.join("\n"));
        assert.ok(
          r.said.some((l) => /the version moved v1\.0\.0 -> v1\.0\.1/.test(l)),
          r.said.join("\n"),
        );
      });
    },
  );

  await t(
    "a game file the page names but the tree lacks is recorded as no content",
    async () => {
      // A deleted script is still part of the game - the page loads it - so the record has to carry
      // the fact that there is nothing there, not skip it. Without this the file would read as
      // unchanged forever.
      await tree(async ({ dir, git }) => {
        fs.writeFileSync(
          path.join(dir, "site", "index.html"),
          '<html><head><link rel="stylesheet" href="bendang.css" /></head><body><script src="page.js"></script><script src="ghost.js"></script></body></html>\n',
        );
        // Committed first: the record refuses to be written over a game change the commit it names
        // does not carry, and the page naming a file that is not there is such a change.
        git(["add", "-A"]);
        git([
          "commit",
          "-qm",
          "the page names a script the tree does not have",
        ]);
        const wrote = await quiet(() => guard.record(dir));
        assert.strictEqual(wrote.code, 0, wrote.said.join("\n"));
        const recorded = JSON.parse(
          fs.readFileSync(
            path.join(dir, "tools", "version_record.json"),
            "utf8",
          ),
        );
        assert.ok(
          "site/ghost.js" in recorded.files,
          "the missing file is in the record",
        );
        assert.strictEqual(recorded.files["site/ghost.js"], null);
        assert.notStrictEqual(recorded.files["site/page.js"], null);
      });
    },
  );

  await t(
    "a git that refuses is named, not read as an empty answer",
    async () => {
      const dir = fs.mkdtempSync(
        path.join(os.tmpdir(), "version-guard-tests-"),
      );
      try {
        assert.throws(
          () => gitIn(dir, ["rev-parse", "HEAD"]),
          /git rev-parse HEAD:/,
          "a folder that is not a repository is a failure, not an empty sha",
        );
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );

  await t("the self test says how many cases failed, and exits 1", async () => {
    const failed = await quiet(() => guard.reportSelfTest(2));
    assert.strictEqual(failed.code, 1);
    assert.ok(
      failed.said.some((l) => /2 case\(s\) failed/.test(l)),
      failed.said.join("\n"),
    );
    const passed = await quiet(() => guard.reportSelfTest(0));
    assert.strictEqual(passed.code, 0);
    assert.ok(
      passed.said.some((l) => /all cases passed/.test(l)),
      passed.said.join("\n"),
    );
  });

  finish();
})();
