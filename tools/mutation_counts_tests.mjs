#!/usr/bin/env node
// The committed mutant counts' own tests: what a count is, what the check catches, and both
// answers of the command line.
// Run: node tools/mutation_counts_tests.mjs
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  isTable,
  codeFiles,
  digest,
  linesOf,
  check,
  write,
} from "./mutation_counts.mjs";
import { t, summary, finish, failures } from "./mutation_test_runner.mjs";

const tmpSite = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-counts-"));
  for (const [name, text] of Object.entries(files))
    fs.writeFileSync(path.join(dir, name), text);
  return dir;
};

t("tables are not code, and the file list is stable and sorted", () => {
  assert.strictEqual(isTable("data-x.js"), true);
  assert.strictEqual(isTable("page-data.js"), true);
  assert.strictEqual(isTable("feel.js"), false);
  const dir = tmpSite({ "b.js": "x\n", "a.js": "y\n", "data-z.js": "z\n" });
  assert.deepStrictEqual(codeFiles(dir), ["a.js", "b.js"]);
});

t("a digest is short and changes with the text", () => {
  assert.strictEqual(digest("abc").length, 16);
  assert.notStrictEqual(digest("abc"), digest("abd"));
  assert.strictEqual(linesOf("a\nb\n"), 3);
});

t("the check names a changed file, an uncounted one and a vanished one", () => {
  const dir = tmpSite({ "a.js": "one\n", "b.js": "two\n" });
  const counts = {
    files: {
      "a.js": { mutants: 3, lines: 2, sha256: digest("one\n") },
      "b.js": { mutants: 4, lines: 2, sha256: digest("two\n") },
    },
  };
  assert.deepStrictEqual(check(dir, counts), []);
  fs.writeFileSync(path.join(dir, "a.js"), "one\nmore\n");
  assert.deepStrictEqual(check(dir, counts), [
    "a.js: changed since it was counted",
  ]);
  // Same line count, different text: the case a line count alone would miss.
  fs.writeFileSync(path.join(dir, "a.js"), "two\n");
  assert.deepStrictEqual(check(dir, counts), [
    "a.js: changed since it was counted",
  ]);
  fs.writeFileSync(path.join(dir, "a.js"), "one\n");
  assert.deepStrictEqual(
    check(dir, { files: { "a.js": counts.files["a.js"] } }),
    ["b.js: not counted"],
  );
  // A counts file with no files at all: every file is uncounted, and nothing throws.
  assert.deepStrictEqual(check(dir, {}), [
    "a.js: not counted",
    "b.js: not counted",
  ]);
  fs.rmSync(path.join(dir, "b.js"));
  assert.deepStrictEqual(check(dir, counts), ["b.js: counted but gone"]);
});

t(
  "the command line writes a count, checks it, and refuses to run without a mode",
  () => {
    const run = (...args) =>
      spawnSync(
        process.execPath,
        [path.join(import.meta.dirname, "mutation_counts.mjs"), ...args],
        { encoding: "utf8" },
      );
    const dir = tmpSite({ "a.js": "const y = 2 + 2;\n" });
    const out = path.join(dir, "counts.json");
    const wrote = run("--write", "--site", dir, "--out", out);
    assert.strictEqual(wrote.status, 0, wrote.stderr);
    assert.match(wrote.stdout, /counted 1 files/);
    const checkedFixture = run("--check", "--site", dir, "--out", out);
    assert.strictEqual(checkedFixture.status, 0, checkedFixture.stderr);
    fs.writeFileSync(path.join(dir, "a.js"), "const y = 3 + 3;\n");
    const stale = run("--check", "--site", dir, "--out", out);
    assert.strictEqual(stale.status, 1);
    assert.match(stale.stderr, /a\.js: changed since it was counted/);
    const bare = run();
    assert.strictEqual(bare.status, 2);
    assert.match(bare.stderr, /usage: node tools\/mutation_counts\.mjs/);
    // The real tree, counted: this is the check CI runs, and it also exercises --write's counting
    // path against a file whose count is already committed.
    const checked = run("--check");
    assert.strictEqual(checked.status, 0, checked.stderr);
    assert.match(checked.stdout, /counts match \d+ files/);
  },
);

// The counting path itself, through the instrumenter the run uses: a small file, counted and
// written, then read back.
{
  const dir = tmpSite({ "a.js": "const x = 1 + 1;\n" });
  const out = path.join(dir, "counts.json");
  const files = await write(dir, out);
  assert.ok(files["a.js"].mutants > 0);
  assert.strictEqual(files["a.js"].lines, 2);
  const read = JSON.parse(fs.readFileSync(out, "utf8"));
  assert.strictEqual(read.files["a.js"].mutants, files["a.js"].mutants);
  assert.strictEqual(typeof read.instrumenter, "string");
  console.log(
    "ok   write counts a file with the instrumenter and records its digest",
  );
}

console.log(summary(failures()));
finish(failures());
