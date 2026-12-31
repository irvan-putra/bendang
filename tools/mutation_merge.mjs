#!/usr/bin/env node
// The code-tree mutation run's answer: every shard's report, added into one score.
//
// Why this exists: the code-tree run is 18 shards, and 18 artefacts somebody has to open and add
// up is not a number. This reads each shard's Stryker report, prints the per-shard totals beside
// the combined score, and writes the issue comment, so the answer is a figure with its arithmetic
// next to it.
//
//   node tools/mutation_merge.mjs --dir reports --dry-run
//   node tools/mutation_merge.mjs --dir reports --issue 89 --run-url <url>
//
// A shard with no report is not a zero: it is a shard that did not finish, and the comment says so
// and withholds the score, because a partial sum printed as a total is the failure this whole
// issue exists to avoid.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/** One report's counts, and the survivors it carries. */
function summarise(report) {
  const files = Object.entries(report.files || {});
  const all = files.flatMap(([, f]) => f.mutants || []);
  const count = (status) => all.filter((m) => m.status === status).length;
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
    .sort((a, b) => b.survived - a.survived || (a.file < b.file ? -1 : 1));
  return {
    total: all.length,
    killed: count("Killed"),
    timeout: count("Timeout"),
    survived: count("Survived"),
    noCoverage: count("NoCoverage"),
    errors: count("RuntimeError") + count("CompileError"),
    byFile,
  };
}

/** The shards added together: counts summed, survivors by file, and whether any shard is missing. */
function merge(shards) {
  const out = {
    total: 0,
    killed: 0,
    timeout: 0,
    survived: 0,
    noCoverage: 0,
    errors: 0,
    missing: [],
    byFile: [],
  };
  const perFile = new Map();
  for (const s of shards) {
    if (!s.report) {
      out.missing.push(s.shard);
      continue;
    }
    const one = summarise(s.report);
    out.total += one.total;
    out.killed += one.killed;
    out.timeout += one.timeout;
    out.survived += one.survived;
    out.noCoverage += one.noCoverage;
    out.errors += one.errors;
    for (const f of one.byFile) {
      const had = perFile.get(f.file) || {
        file: f.file,
        total: 0,
        survived: 0,
      };
      had.total += f.total;
      had.survived += f.survived;
      perFile.set(f.file, had);
    }
  }
  out.byFile = [...perFile.values()].sort(
    (a, b) => b.survived - a.survived || (a.file < b.file ? -1 : 1),
  );
  out.score =
    out.total > 0 ? (100 * (out.killed + out.timeout)) / out.total : null;
  return out;
}

const spelled = (s) => {
  const m = Math.floor(s / 60),
    r = Math.round(s % 60);
  return m ? m + "m" + String(r).padStart(2, "0") + "s" : r + "s";
};

/** The issue comment: the combined figure, then the shards it came from. */
function body(merged, o) {
  const lines = [
    "## The code-tree mutation run",
    "",
    "- Started: " +
      (o.startedBy || "workflow_dispatch") +
      (o.runUrl ? " (" + o.runUrl + ")" : ""),
    "- Scope: the 41 hand-written files, " +
      (o.shards || 18) +
      " shards. The generated tables are not in this run.",
    "- Mutants: " + merged.total,
  ];
  if (merged.missing.length) {
    lines.push(
      "- **Shards with no report: " +
        merged.missing.join(", ") +
        ".** No score is printed: a partial sum is not a tree score, so this comment says what is outstanding instead of a figure.",
      "",
    );
    if (o.missingNotes && o.missingNotes.length) {
      lines.push("### What is outstanding", "");
      for (const n of o.missingNotes)
        lines.push("- shard " + n.shard + ": " + n.reason);
      lines.push("");
    }
  } else {
    lines.push(
      "- Score: **" +
        merged.score.toFixed(2) +
        "%** (" +
        (merged.killed + merged.timeout) +
        " caught of " +
        merged.total +
        ")",
      "- Survived: " +
        merged.survived +
        ", no coverage: " +
        merged.noCoverage +
        ", errors: " +
        merged.errors,
      "",
    );
  }
  if (o.shardTotals && o.shardTotals.length) {
    lines.push(
      "### Per shard",
      "",
      "| shard | mutants | caught | survived | time |",
      "| --- | --- | --- | --- | --- |",
    );
    for (const s of o.shardTotals)
      lines.push(
        "| " +
          s.shard +
          " | " +
          s.total +
          " | " +
          (s.killed + s.timeout) +
          " | " +
          s.survived +
          " | " +
          (s.seconds == null ? "unknown" : spelled(s.seconds)) +
          " |",
      );
    lines.push("");
  }
  if (merged.byFile.length) {
    lines.push("### Survivors by file", "");
    for (const f of merged.byFile.slice(0, 40))
      lines.push("- `" + f.file + "`: " + f.survived + " of " + f.total);
    lines.push("");
  }
  lines.push(
    "A survivor is a test that does not pin the rule, or a mutant that is genuinely equivalent and is named with its reason. It is not a build failure: this comment is the signal.",
  );
  return lines.join("\n");
}

/** The shard reports on disk: `shard-<n>.json` beside `shard-<n>-timing.json`, either may be missing. */
function readShards(dir, shards) {
  const out = [];
  for (let i = 1; i <= shards; i++) {
    const reportPath = path.join(dir, "shard-" + i + ".json");
    const timingPath = path.join(dir, "shard-" + i + "-timing.json");
    const report = fs.existsSync(reportPath)
      ? JSON.parse(fs.readFileSync(reportPath, "utf8"))
      : null;
    const timing = fs.existsSync(timingPath)
      ? JSON.parse(fs.readFileSync(timingPath, "utf8"))
      : null;
    out.push({
      shard: i,
      report,
      seconds: timing ? timing.seconds : null,
      exit: timing && timing.exit != null ? timing.exit : null,
      wroteReport: Boolean(timing && timing.report),
      last: timing && timing.last ? timing.last : null,
    });
  }
  return out;
}

/**
 * Why a shard left no report, from the timing file the shard writes after its Stryker run: the
 * seconds it ran, the exit status, whether it managed to write a report, and the last line of its
 * Stryker log. A shard with no timing file at all never finished, so nothing was uploaded.
 */
function why(s) {
  if (s.exit == null)
    return "no artifact at all: the job was cancelled or timed out, so nothing was uploaded";
  const ran =
    "Stryker ran " +
    spelled(s.seconds || 0) +
    (s.exit ? " and exited " + s.exit : "");
  if (s.wroteReport)
    return ran + ", and the report it wrote did not reach the artifacts";
  return ran + " without writing a report" + (s.last ? ": " + s.last : "");
}

/** Whether this file is the program being run, rather than a module being imported by a test. */
function isMain(argv1, url) {
  return Boolean(argv1) && url === pathToFileURL(argv1).href;
}

const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i === -1 ? fallback : process.argv[i + 1];
};

if (isMain(process.argv[1], import.meta.url)) {
  const dir = arg("dir", "reports/mutation");
  const shards = Number(arg("shards", "18"));
  const read = readShards(dir, shards);
  const merged = merge(read);
  const shardTotals = read
    .filter((s) => s.report)
    .map((s) => ({
      shard: s.shard,
      ...summarise(s.report),
      seconds: s.seconds,
    }));
  const missingNotes = read
    .filter((s) => !s.report)
    .map((s) => ({ shard: s.shard, reason: why(s) }));
  const text = body(merged, {
    runUrl: arg("run-url", ""),
    startedBy: arg("started-by", "workflow_dispatch"),
    shards,
    shardTotals,
    missingNotes,
  });
  console.log(text);
  const issue = arg("issue", "");
  if (!process.argv.includes("--dry-run") && issue) {
    const said = spawnSync(
      "gh",
      ["issue", "comment", issue, "--body-file", "-"],
      { input: text, encoding: "utf8" },
    );
    if (said.status !== 0) {
      console.error("the comment was not posted: " + (said.stderr || ""));
      process.exitCode = 1;
    }
  }
}

export { summarise, merge, body, readShards, why, isMain };
