#!/usr/bin/env node
// The weekly mutation run's figure, written where the issue can read it.
//
// Stryker's report is a file on a runner that nobody opens. This turns it into one comment on the
// tracking issue: the score over the code tree, how many mutants there were, and the survivors
// grouped by file, so the week's answer is on the issue rather than in an artifact.
//
// Report-only: this script never fails the job for survivors. A survivor is a finding, and the
// only thing that should be red is a run that could not be carried out at all.
//
// Run: node tools/mutation_weekly_report.mjs --issue 89 --run-url <url> --started-by schedule
//      node tools/mutation_weekly_report.mjs --dry-run          print the body, post nothing
//
// --job-start <epoch seconds> is when the job began, and --stryker-log <path> is the Stryker output
// the step already keeps; together with the run's own queue wait they put the wall clock in the
// comment rather than only in the workflow.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf("--" + name);
  return i === -1 ? fallback : args[i + 1];
};
const dryRun = args.includes("--dry-run");
const issue = arg("issue", "89");
const runUrl = arg("run-url", "");
const startedBy = arg("started-by", "schedule");
const scope = arg("scope", "");
const reportPath = arg("report", "reports/mutation/weekly.json");
const jobStart = Number(arg("job-start", ""));
// The clock the elapsed time is measured against. A test passes a fixed one, so
// the line it asserts is the formatting and not how long the test itself took:
// reading the wall clock made this assertion fail by a second whenever the run
// crossed a second boundary (28 December 2026).
const nowArg = Number(arg("now", ""));
const now =
  Number.isFinite(nowArg) && nowArg > 0
    ? nowArg
    : Math.round(Date.now() / 1000);
const strykerLog = arg("stryker-log", "/tmp/stryker.log");

const report = JSON.parse(readFileSync(reportPath, "utf8"));
const files = Object.entries(report.files || {});
const all = files.flatMap(([, f]) => f.mutants || []);
const count = (status) => all.filter((m) => m.status === status).length;
const killed = count("Killed");
const timeout = count("Timeout");
const survived = count("Survived");
const noCoverage = count("NoCoverage");
const errors = count("RuntimeError") + count("CompileError");
const total = all.length;
const score = total ? (100 * (killed + timeout)) / total : 100;

const byFile = files
  .map(([file, f]) => {
    const ms = f.mutants || [];
    return {
      file,
      total: ms.length,
      survived: ms.filter((m) => m.status === "Survived").length,
    };
  })
  .filter((f) => f.survived > 0)
  .sort((a, b) => b.survived - a.survived);

// The wall clock, in the run's own words rather than only in a workflow comment three files away.
// Three numbers and one that is not a number: the job's own time, Stryker's own total, the first
// pass over the suite, and the queue wait, which is named apart because it is not this run's cost.
function seconds(value) {
  const m = /^(?:(\d+)m)?(?:(\d+)s)?$/.exec(value.trim());
  return m ? Number(m[1] || 0) * 60 + Number(m[2] || 0) : null;
}

function spelled(secs) {
  const m = Math.floor(secs / 60);
  const s = Math.round(secs % 60);
  return m ? m + "m" + String(s).padStart(2, "0") + "s" : s + "s";
}

function queueWait() {
  const id = (runUrl.match(/\/runs\/(\d+)/) || [])[1];
  if (!id) return null;
  const repo = process.env.GITHUB_REPOSITORY || "irvan-putra/bendang";
  const got = spawnSync(
    "gh",
    [
      "api",
      "repos/" + repo + "/actions/runs/" + id,
      "--jq",
      "[.created_at, .started_at] | @tsv",
    ],
    { encoding: "utf8" },
  );
  if (got.status !== 0) return null;
  const [created, started] = (got.stdout || "").trim().split("\t");
  if (!created || !started) return null;
  const secs = (Date.parse(started) - Date.parse(created)) / 1000;
  return Number.isFinite(secs) && secs >= 0 ? secs : null;
}

function strykerClock() {
  let log = "";
  try {
    log = readFileSync(strykerLog, "utf8");
  } catch {
    return {};
  }
  const first = /(\d+)-second initial run over (\d+) tests/.exec(log);
  const done = /Stryker done in ([0-9ms ]+)/i.exec(log);
  return {
    firstSecs: first ? Number(first[1]) : null,
    tests: first ? Number(first[2]) : null,
    totalSecs: done ? seconds(done[1]) : null,
  };
}

function clockLines() {
  const job =
    Number.isFinite(jobStart) && jobStart > 0
      ? Math.max(0, Math.round(now - jobStart))
      : null;
  const queue = queueWait();
  const stryker = strykerClock();
  const parts = [];
  if (job != null) parts.push("the job took " + spelled(job));
  if (queue != null) parts.push("after a queue wait of " + spelled(queue));
  const head = parts.length ? "- Time: " + parts.join(" ") + "." : "";
  const detail = [];
  if (stryker.totalSecs != null)
    detail.push("Stryker itself " + spelled(stryker.totalSecs));
  if (stryker.firstSecs != null)
    detail.push(
      "of which the first pass over " +
        stryker.tests +
        " tests" +
        " was " +
        spelled(stryker.firstSecs),
    );
  if (detail.length)
    detail[0] = detail[0][0].toUpperCase() + detail[0].slice(1);
  const measured =
    total && stryker.totalSecs != null
      ? Math.max(
          0,
          Math.round((stryker.totalSecs - (stryker.firstSecs || 0)) / total),
        )
      : null;
  const body = [];
  if (detail.length)
    body.push(
      detail.join(", ") +
        ", for " +
        total +
        " mutants over " +
        files.length +
        " file" +
        (files.length === 1 ? "" : "s") +
        ".",
    );
  if (queue != null) body.push("The queue wait is not part of the run's cost.");
  if (measured != null)
    body.push("Here that is about " + measured + " seconds a mutant.");
  const out = [];
  if (head) out.push(head);
  if (body.length) out.push("  " + body.join(" "));
  return out;
}

// What this run actually was, in its own numbers. The sentence that stood here said a dispatch
// over one file is not the five-file list, which was true of the run it was written for and false
// of the five-file run it was printed on (run 52220365729, 28 December 2026). A line that
// describes a run has to read the run: a dispatch named its own files, and everything else is the
// curated list's own run.
function runLine() {
  const n = files.length;
  const plural = n === 1 ? "file" : "files";
  if (scope)
    return (
      "  This dispatch mutated " +
      n +
      " " +
      plural +
      " instead of the curated list, so it proves the mechanism rather than the weekly figure."
    );
  return (
    "  This is the curated list's own run: " +
    n +
    " " +
    plural +
    " and " +
    total +
    " mutants, so it is the one that says whether the list fits the 180-minute window."
  );
}

const heading = scope
  ? "## Mutation run over " +
    files.length +
    " " +
    (files.length === 1 ? "file" : "files") +
    " named by this dispatch"
  : "## Weekly mutation run over the curated list";
const lines = [
  heading,
  "",
  "- Started: " + startedBy + (runUrl ? " (" + runUrl + ")" : ""),
  ...(scope
    ? ["- Scope: " + scope + " (this dispatch only, not the curated list)"]
    : []),
  "- Files mutated: " + files.length + ", mutants: " + total,
  runLine(),
  ...clockLines(),
  "- Score: **" +
    score.toFixed(2) +
    "%** (" +
    (killed + timeout) +
    " caught of " +
    total +
    ")",
  "- Survived: " +
    survived +
    ", no coverage: " +
    noCoverage +
    ", errors: " +
    errors,
  "",
];
if (!survived) {
  lines.push(
    "Nothing survived this run: every mutant was caught by the tests.",
    "",
  );
} else {
  lines.push("### Survivors by file", "");
  for (const f of byFile.slice(0, 20)) {
    lines.push("- `" + f.file + "`: " + f.survived + " of " + f.total);
  }
  if (byFile.length > 20)
    lines.push("- and " + (byFile.length - 20) + " more files");
  lines.push("");
  lines.push(
    "A survivor is a test that does not pin the rule, or a mutant that is genuinely equivalent " +
      "and gets named with its reason. It is not a build failure: this comment is the signal.",
  );
  lines.push("");
}
const body = lines.join("\n");

if (dryRun) {
  process.stdout.write(body);
  process.exit(0);
}
const file = join(mkdtempSync(join(tmpdir(), "mutation-weekly-")), "body.md");
writeFileSync(file, body);
const posted = spawnSync(
  "gh",
  ["issue", "comment", issue, "--body-file", file],
  { encoding: "utf8" },
);
if (posted.status !== 0) {
  process.stderr.write(posted.stdout || "");
  process.stderr.write(posted.stderr || "");
  console.error(
    "the run happened but its figure could not be written to issue " + issue,
  );
  process.exit(1);
}
console.log(
  "the figure is on issue " +
    issue +
    ": " +
    score.toFixed(2) +
    "% of " +
    total +
    " mutants",
);
