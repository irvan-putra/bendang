#!/usr/bin/env node
// Every command tools/coverage.sh runs, tools/coverage_part.sh runs too.
//
// The gate reads the shards, not the laptop script: CI runs coverage_part.sh, one job per slice,
// and coverage.sh is the same run in one process. A command added to coverage.sh and not to its
// slice measures nothing in CI and reads as zero forever, and neither file says so on its own:
// tools/mutation_report_tests.js was in one and not the other for a day, and the gate read it and
// the report it runs at 0 of their statements (27 December 2026).
//
// What is compared is the commands that measure something: a node program under tools/ or site/.
// Setting the coverage directory up, and the report, the gate and the Python half at the end of
// the laptop run, are not measurements of a JavaScript file and are not asked of a slice.
//
// The comparison is one way on purpose. A slice may run more than the laptop run - the harness
// slices split a loop, and the rules graph is asked shapes the laptop run does not - but it may
// not run less.
//
// Run: node tools/coverage_wiring_check.js
// Exit code 1 on a command the shards do not run, or when a script could not be read.
const fs = require("fs"),
  path = require("path");
const common = require("./check_common.js");

const ROOT = path.join(__dirname, "..");
const LOCAL = path.join(__dirname, "coverage.sh");
const SHARDS = path.join(__dirname, "coverage_part.sh");
// A command that measures: a node program the coverage run is about, or a runner that loads one.
// `npx vitest run` is named because it is the only command that loads tools/unit_tests.vitest.mjs,
// and while this matcher could not see it that file read 0 of 43 in CI and this check reported no
// drift at all (28 December 2026). A check that cannot see a command is worse than no check.
const MEASURES = /^(?:node "?(?:tools|site)\/[\w./-]+"?|npx vitest run)/;

/** A script's commands: continuations joined, comments and blanks dropped, each with its line. */
function lines(text) {
  const out = [];
  let held = "",
    at = 0;
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    if (!held) at = i + 1;
    if (line.endsWith("\\")) {
      held += line.slice(0, -1).trim() + " ";
      return;
    }
    out.push({ line: at, text: (held + line).trim() });
    held = "";
  });
  if (held) out.push({ line: at, text: held.trim() });
  return out;
}

/**
 * Every command a script runs, with its `for x in a b c; do ... done` loops written out, one entry
 * per command per name, so a tool run in a loop is compared one run at a time.
 * @param {string} text the script
 * @returns {{line: number, text: string}[]}
 */
function commands(text) {
  const ls = lines(text);
  const out = [];
  for (let i = 0; i < ls.length; i++) {
    const { line, text: t } = ls[i];
    const inline = /^for (\w+) in (.+?); do (.+?); done$/.exec(t);
    const block = inline ? null : /^for (\w+) in (.+?); do$/.exec(t);
    if (!inline && !block) {
      out.push({ line, text: t });
      continue;
    }
    const name = (inline || block)[1];
    const names = (inline || block)[2].split(/\s+/).filter(Boolean);
    let body = inline ? [inline[3]] : [];
    let j = i;
    if (!inline) {
      for (j = i + 1; j < ls.length && !/^done\b/.test(ls[j].text); j++)
        body.push(ls[j].text);
    }
    for (const n of names)
      for (const b of body)
        out.push({
          line,
          text: b.replace(
            new RegExp("\\$\\{" + name + "\\}|\\$" + name + "\\b", "g"),
            n,
          ),
        });
    i = j;
  }
  return out;
}

/** One command as it can be compared: what does not change what runs is taken off. */
function normal(text) {
  return text
    .replace(/\s*2?>\s*\/dev\/null/g, "")
    .replace(/\s*2>&1/g, "")
    .replace(/\s*--max-old-space-size=\d+/g, "")
    .replace(/\s*--expose-gc/g, "")
    .replace(/^sh tools\/run\.sh\s+/, "")
    .replace(/^if\s+/, "")
    .replace(/^[\w-]+\)\s+/, "")
    .replace(/;\s*(then|;)$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The measuring commands the laptop script runs that no slice runs.
 * @param {{local?: string, shards?: string}} [o] the two scripts, for a test of this check
 */
function main(o = {}) {
  const measuring = (p) =>
    commands(fs.readFileSync(p, "utf8"))
      .map((c) => ({ line: c.line, text: normal(c.text) }))
      .filter((c) => MEASURES.test(c.text));
  const local = measuring(o.local || LOCAL);
  const shards = new Set(measuring(o.shards || SHARDS).map((c) => c.text));
  const findings = [];
  for (const c of local)
    if (!shards.has(c.text))
      findings.push({
        file: "tools/coverage.sh",
        line: c.line,
        kind: "not in the shards",
        value: c.text,
      });
  return { files: 2, findings, error: null };
}

/** The report and the command line entry, in the shape every check of this kind prints. */
const { report, cli } = common.reportAndCli({
  name: "coverage wiring",
  root: ROOT,
  main,
  line: (f) => `${f.file}:${f.line}: ${f.kind}: ${f.value}`,
  summary: (x) =>
    x.findings.length +
    " command" +
    (x.findings.length === 1 ? "" : "s") +
    " the shards do not run, of " +
    commands(fs.readFileSync(LOCAL, "utf8")).length +
    " in tools/coverage.sh",
});

if (require.main === module) cli({});

module.exports = { main, cli, report, commands, normal };
