#!/usr/bin/env node
// The shard split's own tests: what counts as a table, how a file becomes chunks, how the chunks
// balance by mutants, and both answers of the command line.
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

t("a generated table is a table, a script is not", () => {
  assert.strictEqual(isTable("data-hexes.js"), true);
  assert.strictEqual(isTable("page-data.js"), true);
  assert.strictEqual(isTable("page.js"), false);
  assert.strictEqual(isTable("world-rules.js"), false);
});

t(
  "codeFiles reads the hand-written files with their lines and counted mutants",
  () => {
    const dir = tmpSite({
      "b.js": "one\ntwo\n",
      "a.js": "one\n",
      "data-x.js": "x\n",
      "page-data.js": "y\n",
    });
    const counts = {
      files: { "a.js": { mutants: 5 }, "b.js": { mutants: 9 } },
    };
    assert.deepStrictEqual(codeFiles(dir, counts), [
      { file: "a.js", lines: 2, mutants: 5 },
      { file: "b.js", lines: 3, mutants: 9 },
    ]);
    assert.throws(() => codeFiles(dir, { files: {} }), /has no mutant count/);
    assert.throws(() => codeFiles(dir, {}), /has no mutant count/);
  },
);

t("chunksOf keeps a small file whole and cuts a big one by its mutants", () => {
  assert.deepStrictEqual(chunksOf("a.js", 3, 4, 10), [
    { file: "a.js", mutate: "a.js", weight: 4 },
  ]);
  // A one-line file with more mutants than the budget still has to be one chunk of that line.
  assert.deepStrictEqual(chunksOf("c.js", 1, 100, 10)[0].mutate, "c.js");
  const cut = chunksOf("b.js", 10, 100, 50);
  assert.strictEqual(cut.length, 2);
  assert.strictEqual(cut[0].mutate, "b.js:1-5");
  assert.strictEqual(cut[1].mutate, "b.js:6-10");
  assert.deepStrictEqual(
    cut.map((c) => c.weight),
    [50, 50],
  );
});

t("plan spreads the chunks over the shards by mutant weight", () => {
  const shards = plan(
    [
      { file: "big.js", lines: 100, mutants: 1000 },
      { file: "small.js", lines: 10, mutants: 10 },
    ],
    2,
  );
  assert.strictEqual(shards.length, 2);
  const all = shards.flatMap((s) => s.mutate);
  assert.ok(all.includes("small.js"));
  assert.ok(shards.every((s) => s.weight > 0));
  // The whole point: two files with the same lines but different mutants land on different
  // shards, and the split follows the mutants.
  const uneven = plan(
    [
      { file: "dense.js", lines: 10, mutants: 900 },
      { file: "thin.js", lines: 10, mutants: 100 },
    ],
    2,
  );
  const pieces = uneven.flatMap((s) => s.mutate);
  assert.ok(pieces.some((m) => m.startsWith("dense.js:")));
  assert.ok(pieces.includes("thin.js"));
  assert.deepStrictEqual(
    uneven.map((s) => s.weight).sort((a, b) => b - a),
    [550, 450],
  );
  const even = plan([{ file: "one.js", lines: 4, mutants: 4 }], 1);
  assert.deepStrictEqual(even, [{ shard: 1, mutate: ["one.js"], weight: 4 }]);
  const many = plan([{ file: "one.js", lines: 4, mutants: 4 }], 4);
  assert.strictEqual(many.length, 4);
  assert.ok(many.every((s) => s.mutate.length === 1));
});

t(
  "equal-weight chunks are ordered by name, and isMain knows a script from an import",
  () => {
    const shards = plan(
      [
        { file: "z.js", lines: 10, mutants: 10 },
        { file: "a.js", lines: 10, mutants: 10 },
        { file: "m.js", lines: 10, mutants: 10 },
      ],
      2,
    );
    assert.deepStrictEqual(shards.map((s) => s.mutate.join(",")).sort(), [
      "a.js,z.js",
      "m.js",
    ]);
    assert.strictEqual(isMain("", "file:///x.mjs"), false);
    assert.strictEqual(isMain("/tmp/x.mjs", "file:///tmp/x.mjs"), true);
  },
);

t("the command line prints a plan and one shard's argument", () => {
  const dir = tmpSite({ "a.js": "1\n2\n3\n4\n", "data-t.js": "1\n" });
  const countsFile = path.join(dir, "counts.json");
  fs.writeFileSync(
    countsFile,
    JSON.stringify({ files: { "a.js": { mutants: 5 } } }),
  );
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [
        path.join(import.meta.dirname, "mutation_shards.mjs"),
        "--counts",
        countsFile,
        ...args,
      ],
      { encoding: "utf8" },
    );
  const planned = run("--plan", "--site", dir, "--of", "2");
  assert.strictEqual(planned.status, 0, planned.stderr);
  assert.match(planned.stdout, /shard 1: \d+ mutants/);
  assert.match(planned.stdout, /total mutants 5 over 2 shards/);
  const one = run("--shard", "2", "--site", dir, "--of", "2");
  assert.strictEqual(one.status, 0, one.stderr);
  assert.match(one.stdout.trim(), /^site\/a\.js:4-5$/);
  const bare = run("--shard", "1", "--site", dir, "--of", "2", "--prefix", "");
  assert.strictEqual(bare.status, 0, bare.stderr);
  assert.match(bare.stdout.trim(), /^a\.js:1-3$/);
  const defaults = run("--plan", "--site", dir);
  assert.strictEqual(defaults.status, 0, defaults.stderr);
  assert.match(defaults.stdout, /over 28 shards/);
  const bad = run("--shard", "9", "--site", dir, "--of", "2");
  assert.strictEqual(bad.status, 1);
  assert.match(bad.stderr, /no shard 9 of 2/);
});

console.log(summary(failures()));
finish(failures());
