#!/usr/bin/env node
// The merge's own tests: one report's counts, several added together, the comment both ways, the
// reason a shard left no report, and both answers of the command line, including the one where a
// shard never reported.
// Run: node tools/mutation_merge_tests.mjs
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  t,
  count,
  summary,
  finish,
  outcome,
  failures,
} from "./mutation_test_runner.mjs";
import { merge, body, readShards, why } from "./mutation_merge.mjs";
import { summarise, isMain } from "./mutation_common.mjs";

const report = (mutants) => ({ files: { "site/a.js": { mutants } } });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bendang-merge-"));
const run = (args, opts = {}) =>
  spawnSync(
    process.execPath,
    [path.join(import.meta.dirname, "mutation_merge.mjs"), ...args],
    { encoding: "utf8", ...opts },
  );

t(
  "the harness counts a failure, says how many failed, and sets the exit code",
  () => {
    assert.equal(count({ ok: true }), 0);
    assert.equal(count({ ok: false }), 1);
    assert.equal(summary(0), "all passed");
    assert.equal(summary(1), "1 failed");
    assert.equal(summary(3), "3 failed");
    const codes = [];
    finish(0, (c) => codes.push(c));
    finish(2, (c) => codes.push(c));
    assert.deepEqual(codes, [1]);
    // The default setter too, then put the process back: this test must not leave the run failing.
    const before = process.exitCode;
    finish(1);
    assert.equal(process.exitCode, 1);
    process.exitCode = before;
    const thrown = outcome("a test that throws", () => {
      throw new Error("boom");
    });
    assert.equal(thrown.ok, false);
    assert.equal(thrown.line, "FAIL a test that throws: boom");
  },
);

t("summarise counts every status it knows", () => {
  const one = summarise(
    report([
      { status: "Killed" },
      { status: "Killed" },
      { status: "Survived" },
      { status: "Timeout" },
      { status: "NoCoverage" },
      { status: "CompileError" },
    ]),
  );
  assert.deepStrictEqual(
    [
      one.total,
      one.killed,
      one.timeout,
      one.survived,
      one.noCoverage,
      one.errors,
    ],
    [6, 2, 1, 1, 1, 1],
  );
  assert.deepStrictEqual(one.byFile, [
    { file: "site/a.js", total: 6, survived: 1 },
  ]);
});

t(
  "a report with no files, and a file with no mutants, count as nothing",
  () => {
    const bare = summarise({});
    assert.deepStrictEqual(
      [bare.total, bare.survived, bare.byFile],
      [0, 0, []],
    );
    const empty = summarise({ files: { "site/a.js": {} } });
    assert.deepStrictEqual([empty.total, empty.byFile.length], [0, 0]);
    assert.strictEqual(isMain("", "file:///x.mjs"), false);
    assert.strictEqual(isMain("/tmp/x.mjs", "file:///tmp/x.mjs"), true);
  },
);

t("merge adds the shards and withholds the score when one is missing", () => {
  const merged = merge([
    {
      shard: 1,
      report: report([{ status: "Killed" }, { status: "Survived" }]),
    },
    { shard: 2, report: null },
  ]);
  assert.deepStrictEqual(merged.missing, [2]);
  assert.strictEqual(merged.total, 2);
  assert.strictEqual(merged.survived, 1);
  assert.strictEqual(merged.score, 50);
  assert.deepStrictEqual(merged.byFile, [
    { file: "site/a.js", total: 2, survived: 1 },
  ]);
  const empty = merge([{ shard: 1, report: { files: {} } }]);
  assert.strictEqual(empty.score, null);
});

t(
  "the comment prints the figure when every shard reported, and refuses when not",
  () => {
    const full = merge([
      {
        shard: 1,
        report: report([{ status: "Killed" }, { status: "Survived" }]),
      },
    ]);
    const said = body(full, {
      runUrl: "https://example.invalid/run/1",
      shards: 1,
      shardTotals: [
        { shard: 1, total: 2, killed: 1, timeout: 0, survived: 1, seconds: 90 },
      ],
    });
    assert.match(said, /Score: \*\*50\.00%\*\* \(1 caught of 2\)/);
    assert.match(said, /\| 1 \| 2 \| 1 \| 1 \| 1m30s \|/);
    assert.match(said, /`site\/a\.js`: 1 of 2/);
    const short = body(full, {
      startedBy: "irvan-putra",
      shards: 1,
      shardTotals: [
        { shard: 1, total: 2, killed: 1, timeout: 0, survived: 1, seconds: 30 },
      ],
    });
    assert.match(short, /- Started: irvan-putra\n/);
    assert.match(short, /\| 1 \| 2 \| 1 \| 1 \| 30s \|/);
    assert.match(
      body(full, {}),
      /- Scope: the 41 hand-written files, 18 shards/,
    );
    const partial = merge([{ shard: 1, report: null }]);
    const refused = body(partial, {
      shards: 1,
      shardTotals: [],
      missingNotes: [
        {
          shard: 1,
          reason:
            "no artifact at all: the job was cancelled or timed out, so nothing was uploaded",
        },
      ],
    });
    assert.match(refused, /Shards with no report: 1/);
    assert.doesNotMatch(refused, /Score:/);
    assert.match(refused, /### What is outstanding/);
    assert.match(refused, /- shard 1: no artifact at all/);
  },
);

t("a shard stopped at its limit reads as stuck, not as a low score", () => {
  // 31 December 2026: eighteen shards ran with nothing to stop the step they were in, and the run
  // was cancelled after four hours and eighteen minutes. Whether those shards were stuck or slow
  // was never established - six finished in 15 to 240 minutes, so hours were plausible - but a
  // stop now reports itself in words, so a shard that is stopped cannot be read as a mutation
  // finding or as a low score either.
  assert.match(
    why({
      exit: 124,
      seconds: 1800,
      wroteReport: false,
      last: null,
      limitMinutes: 30,
    }),
    /ran past its 30 minute limit and was stopped, so it has no report: this shard is stuck, not slow/,
  );
  assert.match(
    why({
      exit: 137,
      seconds: 1860,
      wroteReport: false,
      last: null,
      limitMinutes: 30,
    }),
    /ran past its 30 minute limit and was stopped/,
  );
  // A shard that failed on its own, inside the limit, keeps the ordinary wording: the limit is
  // not an excuse for every shard that leaves no report.
  assert.match(
    why({ exit: 1, seconds: 300, wroteReport: false, last: "Error: boom" }),
    /Stryker ran 5m00s and exited 1 without writing a report: Error: boom/,
  );
});

t("a shard that left no report is named with the reason it left none", () => {
  assert.match(
    why({ exit: null, seconds: null }),
    /no artifact at all: the job was cancelled or timed out/,
  );
  assert.match(
    why({ exit: 1, seconds: 300, wroteReport: false, last: "Error: boom" }),
    /Stryker ran 5m00s and exited 1 without writing a report: Error: boom/,
  );
  assert.match(
    why({ exit: 0, seconds: 0, wroteReport: false, last: null }),
    /Stryker ran 0s without writing a report$/,
  );
  assert.match(
    why({ exit: 2, seconds: 90, wroteReport: true, last: null }),
    /Stryker ran 1m30s and exited 2, and the report it wrote did not reach the artifacts/,
  );
  // A shard stopped at its limit that did not write a limit into its timing file: the sentence
  // still has to say it was stopped rather than run out of time on its own (31 December 2026).
  assert.match(
    why({ exit: 124, seconds: 1800, wroteReport: false, last: null }),
    /ran past its time limit and was stopped, so it has no report: this shard is stuck, not slow/,
  );
});

t("readShards reads what is there and reports what is not", () => {
  const dir = tmp();
  fs.writeFileSync(
    path.join(dir, "shard-1.json"),
    JSON.stringify(report([{ status: "Killed" }])),
  );
  fs.writeFileSync(
    path.join(dir, "shard-1-timing.json"),
    JSON.stringify({
      seconds: 60,
      exit: 0,
      report: true,
      last: "done",
      limit: 330,
    }),
  );
  // A third shard that wrote a timing file without an exit status: a shard killed before it could
  // record one reads as "no exit", not as exit 0.
  fs.writeFileSync(
    path.join(dir, "shard-3-timing.json"),
    JSON.stringify({ seconds: 30, report: false }),
  );
  const read = readShards(dir, 3);
  assert.strictEqual(read[0].report.files["site/a.js"].mutants.length, 1);
  assert.strictEqual(read[0].seconds, 60);
  assert.strictEqual(read[0].exit, 0);
  assert.strictEqual(read[0].wroteReport, true);
  assert.strictEqual(read[0].last, "done");
  assert.strictEqual(read[1].report, null);
  assert.strictEqual(read[1].seconds, null);
  assert.strictEqual(read[1].exit, null);
  assert.strictEqual(read[1].wroteReport, false);
  assert.strictEqual(
    read[2].exit,
    null,
    "a timing file with no exit is not exit 0",
  );
  assert.strictEqual(read[2].seconds, 30);
  assert.strictEqual(read[1].last, null);
});

t(
  "the command line prints the comment, names what is missing, and says when it cannot post",
  () => {
    const dir = tmp();
    fs.writeFileSync(
      path.join(dir, "shard-1.json"),
      JSON.stringify(report([{ status: "Killed" }])),
    );
    const dry = run(["--dir", dir, "--shards", "1", "--dry-run"]);
    assert.strictEqual(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /## The code-tree mutation run/);

    // One shard ran and failed, one never uploaded anything: the comment names both and prints no
    // figure at all.
    fs.writeFileSync(
      path.join(dir, "shard-2-timing.json"),
      JSON.stringify({
        seconds: 600,
        exit: 1,
        report: false,
        last: "Error: out of time",
      }),
    );
    const gaps = run(["--dir", dir, "--shards", "3", "--dry-run"]);
    assert.strictEqual(gaps.status, 0, gaps.stderr);
    assert.match(gaps.stdout, /Shards with no report: 2, 3/);
    assert.match(
      gaps.stdout,
      /- shard 2: Stryker ran 10m00s and exited 1 without writing a report: Error: out of time/,
    );
    assert.match(gaps.stdout, /- shard 3: no artifact at all/);
    assert.doesNotMatch(gaps.stdout, /Score:/);

    // A run that measured nothing fails, even though the comment still prints.
    const empty = tmp();
    const nothing = run(["--dir", empty, "--shards", "2", "--dry-run"]);
    assert.strictEqual(nothing.status, 1);
    assert.match(nothing.stderr, /measured nothing/);
    assert.match(nothing.stdout, /Shards with no report: 1, 2/);

    const noGh = run(["--dir", dir, "--shards", "1", "--issue", "89"], {
      env: { ...process.env, PATH: "/nonexistent" },
    });
    assert.strictEqual(noGh.status, 1);
    assert.match(noGh.stderr, /the comment was not posted/);
  },
);

console.log(summary(failures()));
finish(failures());
