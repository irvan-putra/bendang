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

const lines = [
  "## Weekly mutation run over the code tree",
  "",
  "- Started: " + startedBy + (runUrl ? " (" + runUrl + ")" : ""),
  ...(scope ? ["- Scope: " + scope + " (this dispatch only, not the curated list)"] : []),
  "- Files mutated: " + files.length + ", mutants: " + total,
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
    "Nothing survived this week: every mutant was caught by the tests.",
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
