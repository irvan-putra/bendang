#!/usr/bin/env node
// The shard split's own tests: what counts as a table, how a file becomes chunks, how the chunks
// balance, and both answers of the command line.
// Run: node tools/mutation_shards_tests.mjs
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { isTable, codeFiles, chunksOf, plan } from "./mutation_shards.mjs";
import { isMain } from "./mutation_common.mjs";
import { t, summary, finish, failures } from "./mutation_test_runner.mjs";

const tmpSite = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-shards-"));
  for (const [name, text] of Object.entries(files))
    fs.writeFileSync(path.join(dir, name), text);
  return dir;
};

// The shared runner's own answers are tested once, in tools/mutation_merge_tests.mjs, where the
// runner is used; a second copy of that test was what jscpd counted as a clone (31 December 2026).

t("a generated table is a table, a script is not", () => {
  assert.strictEqual(isTable("data-hexes.js"), true);
  assert.strictEqual(isTable("page-data.js"), true);
  assert.strictEqual(isTable("page.js"), false);
  assert.strictEqual(isTable("world-rules.js"), false);
});

t("codeFiles lists the hand-written files with their line counts", () => {
  const dir = tmpSite({
    "b.js": "one\ntwo\n",
    "a.js": "one\n",
    "data-x.js": "x\n",
    "page-data.js": "y\n",
  });
  assert.deepStrictEqual(codeFiles(dir), [
    { file: "a.js", lines: 2 },
    { file: "b.js", lines: 3 },
  ]);
});

t("chunksOf keeps a small file whole and cuts a big one into ranges", () => {
  assert.deepStrictEqual(chunksOf("a.js", 3, 10), [
    { file: "a.js", mutate: "a.js", weight: 3 },
  ]);
  assert.deepStrictEqual(chunksOf("b.js", 5, 2), [
    { file: "b.js", mutate: "b.js:1-2", weight: 2 },
    { file: "b.js", mutate: "b.js:3-4", weight: 2 },
    { file: "b.js", mutate: "b.js:5-5", weight: 1 },
  ]);
});

t("plan spreads the chunks over the shards it is given", () => {
  const shards = plan(
    [
      { file: "big.js", lines: 100 },
      { file: "small.js", lines: 10 },
    ],
    2,
  );
  assert.strictEqual(shards.length, 2);
  const all = shards.flatMap((s) => s.mutate);
  assert.strictEqual(all.length, 3);
  assert.ok(all.includes("small.js"));
  assert.ok(shards.every((s) => s.weight > 0));
  const even = plan([{ file: "one.js", lines: 4 }], 1);
  assert.deepStrictEqual(even, [{ shard: 1, mutate: ["one.js"], weight: 4 }]);
  const many = plan([{ file: "one.js", lines: 4 }], 4);
  assert.strictEqual(many.length, 4);
  assert.ok(many.every((s) => s.mutate.length === 1));
});

t(
  "equal-weight chunks are ordered by name, and isMain knows a script from an import",
  () => {
    const shards = plan(
      [
        { file: "z.js", lines: 10 },
        { file: "a.js", lines: 10 },
        { file: "m.js", lines: 10 },
      ],
      2,
    );
    // Asserted one by one: a `||` whose left side is always true leaves its right side as a
    // branch no test reaches, and both names belong to the same shard.
    assert.equal(shards[0].mutate.includes("z.js"), true);
    assert.equal(shards[0].mutate.includes("a.js"), true);
    assert.strictEqual(isMain("", "file:///x.mjs"), false);
    assert.strictEqual(isMain("/tmp/x.mjs", "file:///tmp/x.mjs"), true);
  },
);

t("the command line prints a plan and one shard's argument", () => {
  const dir = tmpSite({ "a.js": "1\n2\n3\n4\n", "data-t.js": "1\n" });
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [path.join(import.meta.dirname, "mutation_shards.mjs"), ...args],
      {
        encoding: "utf8",
      },
    );
  const planned = run("--plan", "--site", dir, "--of", "2");
  assert.strictEqual(planned.status, 0, planned.stderr);
  assert.match(planned.stdout, /shard 1: \d+ lines/);
  assert.match(planned.stdout, /total lines 5 over 2 shards/);
  const one = run("--shard", "2", "--site", dir, "--of", "2");
  assert.strictEqual(one.status, 0, one.stderr);
  assert.match(one.stdout.trim(), /^site\/a\.js:4-5$/);
  const bare = run("--shard", "1", "--site", dir, "--of", "2", "--prefix", "");
  assert.strictEqual(bare.status, 0, bare.stderr);
  assert.match(bare.stdout.trim(), /^a\.js:1-3$/);
  const defaults = run("--plan", "--site", dir);
  assert.strictEqual(defaults.status, 0, defaults.stderr);
  assert.match(defaults.stdout, /over 18 shards/);
  const bad = run("--shard", "9", "--site", dir, "--of", "2");
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stderr, /no shard 9 of 2/);
});

console.log(summary(failures()));
finish(failures());
