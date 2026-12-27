#!/usr/bin/env node
// The suite's size, checked rather than assumed.
//
// The tests moved from the hand-rolled harness onto vitest on 27 December 2026, for Stryker's
// perTest coverage. A port that quietly loses tests would still look green, because the tests it
// kept do pass; the only way to see the loss is to compare the collected count against the number
// the repository records. That number lives in tools/test_count.json and only ever rises: adding
// tests updates it, losing them fails this check.
//
// Run: node tools/test_count_check.mjs
//
// The run is a parameter (`check({root, recorded, run})`), so a test can hand in a count and a
// failure without running the suite twice, and the command line is the same check over this tree.
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The number the repository records, as `{count}`. */
export function recordedAt(root) {
  return JSON.parse(
    readFileSync(join(root, "tools", "test_count.json"), "utf8"),
  );
}

/**
 * Run the suite once and answer what it collected.
 * @param {string} root the tree whose suite to run
 * @returns {{status: number, stdout: string, stderr: string, collected: number|null}}
 */
export function collect(root) {
  const out = join(mkdtempSync(join(tmpdir(), "test-count-")), "vitest.json");
  const run = spawnSync(
    process.execPath,
    [
      join(root, "node_modules", "vitest", "vitest.mjs"),
      "run",
      "--config",
      join(root, "vitest.config.mjs"),
      "--reporter=json",
      "--outputFile=" + out,
    ],
    { cwd: root, encoding: "utf8" },
  );
  let collected = null;
  if (run.status === 0) {
    try {
      collected = JSON.parse(readFileSync(out, "utf8")).numTotalTests;
    } catch {
      collected = null;
    }
  }
  return {
    status: run.status,
    stdout: run.stdout || "",
    stderr: run.stderr || "",
    collected,
  };
}

/**
 * Compare what the suite collected with what the repository records.
 * @param {{root: string, recorded: {count: number}, run?: Function}} o the tree, the recorded
 *   number, and the runner, which a test replaces with a count and a status of its own
 * @returns {{code: number, said: string[]}} the exit code, and every line the run would print
 */
export function check(o) {
  const run = o.run || collect;
  const r = run(o.root);
  if (r.status !== 0) {
    return {
      code: 1,
      said: [
        (r.stdout || "") + (r.stderr || ""),
        "the suite did not pass, so its count is not the thing to look at",
      ],
    };
  }
  const collected = r.collected;
  if (collected == null)
    return {
      code: 1,
      said: [
        "the suite passed and wrote no count, so there is nothing to compare",
      ],
    };
  if (collected < o.recorded.count) {
    return {
      code: 1,
      said: [
        "the suite collects " +
          collected +
          " tests, and the repository records " +
          o.recorded.count +
          ": " +
          (o.recorded.count - collected) +
          " test(s) are gone. A fall is a failure to explain, not a number to edit.",
      ],
    };
  }
  return {
    code: 0,
    said: [
      "the suite collects " +
        collected +
        " tests, at least the " +
        o.recorded.count +
        " recorded",
    ],
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const result = check({ root: ROOT, recorded: recordedAt(ROOT) });
  for (const line of result.said)
    if (line) (result.code ? console.error : console.log)(line);
  process.exitCode = result.code;
}
