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
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const recorded = JSON.parse(
  readFileSync(join(root, "tools", "test_count.json"), "utf8"),
);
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
if (run.status !== 0) {
  process.stderr.write(run.stdout || "");
  process.stderr.write(run.stderr || "");
  console.error(
    "the suite did not pass, so its count is not the thing to look at",
  );
  process.exit(1);
}
const report = JSON.parse(readFileSync(out, "utf8"));
const collected = report.numTotalTests;
if (collected < recorded.count) {
  console.error(
    "the suite collects " +
      collected +
      " tests, and the repository records " +
      recorded.count +
      ": " +
      (recorded.count - collected) +
      " test(s) are gone. A fall is a failure to explain, not a number to edit.",
  );
  process.exit(1);
}
console.log(
  "the suite collects " +
    collected +
    " tests, at least the " +
    recorded.count +
    " recorded",
);
