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
import { join, dirname, relative } from "node:path";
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
 * @param {Function} [spawn] the process runner, so a test can answer for a run that wrote no
 *   report without starting the suite
 * @returns {{status: number, stdout: string, stderr: string, collected: number|null}}
 */
export function collect(root, spawn = spawnSync) {
  const out = join(mkdtempSync(join(tmpdir(), "test-count-")), "vitest.json");
  const run = spawn(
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
  // The report is read whether the suite passed or failed. On a failure it is the only place the
  // failing tests are named: vitest runs with --reporter=json, so its own output names nothing, and
  // a check that says only "the suite did not pass" leaves the next person with no way to find out
  // which test it was.
  let report = null;
  try {
    report = JSON.parse(readFileSync(out, "utf8"));
  } catch {
    report = null;
  }
  const collected = run.status === 0 && report ? report.numTotalTests : null;
  const failures = failuresIn(report, root);
  return {
    status: run.status,
    stdout: run.stdout || "",
    stderr: run.stderr || "",
    collected,
    failures,
  };
}

/**
 * Every failed test a report names, as one line each.
 *
 * Read whether the run passed or failed: a green run answers nothing here, and reading it anyway
 * is what keeps this line covered when the suite is green rather than only when it is red.
 * @param {object|null} report the vitest JSON report, or null when it wrote none
 * @param {string} root the tree, so a file is named by its path in it
 * @returns {string[]} one line per failed test
 */
export function failuresIn(report, root) {
  const failures = [];
  if (!report || !Array.isArray(report.testResults)) return failures;
  for (const file of report.testResults)
    for (const one of file.assertionResults || [])
      if (one.status === "failed") failures.push(namedFailure(one, file, root));
  return failures;
}

/**
 * One failed test, named so the next reader can find it: its name, its file, and the first line of
 * what it said. A name alone - "the core keeps a save" - sends that reader looking through the
 * suite; the file says where it is, and the first line of the assertion says what was expected.
 * The stack below that line is left out: whoever reads a log stops at the error line.
 * @param {{fullName?: string, title?: string, failureMessages?: string[]}} one the failed test
 * @param {{name?: string}} file the report's entry for the file it ran in
 * @param {string} root the tree, so the file is named by its path in it
 * @returns {string} the line to print
 */
export function namedFailure(one, file, root) {
  const name = one.fullName || one.title || "(unnamed)";
  const where = file && file.name ? " (" + relative(root, file.name) + ")" : "";
  const why = ((one.failureMessages || [])[0] || "").split("\n")[0].trim();
  return name + where + (why ? " - " + why : "");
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
    const said = [(r.stdout || "") + (r.stderr || "")];
    if (r.failures && r.failures.length)
      said.push("the suite failed these tests: " + r.failures.join("; "));
    said.push(
      "the suite did not pass, so its count is not the thing to look at",
    );
    return { code: 1, said };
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

/**
 * The command itself: the check's lines printed where they belong, and the code the process should
 * exit with. It is a function so that both answers - a failing check printed as an error and a
 * passing one printed as a log - are driven by the tests rather than only by a real run.
 * @param {string} root the tree to check
 * @param {{log?: Function, error?: Function}} io where the lines go
 * @param {Function} [run] the suite run, so a test does not have to run the suite
 * @returns {number} the exit code
 */
export function main(root, io = {}, run) {
  const log = io.log || console.log,
    error = io.error || console.error;
  const result = check({ root, recorded: recordedAt(root), run });
  for (const line of result.said) if (line) (result.code ? error : log)(line);
  return result.code;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = main(ROOT);
