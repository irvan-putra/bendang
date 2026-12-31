#!/usr/bin/env node
// What the mutation tooling shares: one Stryker report's counts, and the two lines every one of
// these programs starts with.
//
// Why a module: tools/mutation_merge.mjs, tools/mutation_shards.mjs and tools/mutation_weekly_report.mjs
// each began as a copy of the counting block or the command-line preamble, and the duplication check
// runs at a threshold of zero on purpose: a copy is how two reports of the same run start disagreeing
// about what "survived" means (31 December 2026). One copy, imported three ways.
import { pathToFileURL } from "node:url";

/**
 * One Stryker report's counts, and the files a survivor is in, worst first.
 * @param {object} report Stryker's JSON report: `{files: {<path>: {mutants: [{status}]}}}`
 * @returns {{total: number, killed: number, timeout: number, survived: number,
 *   noCoverage: number, errors: number, byFile: {file: string, total: number, survived: number}[]}}
 */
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

/** Whether this file is the program being run, rather than a module being imported by a test. */
function isMain(argv1, url) {
  return Boolean(argv1) && url === pathToFileURL(argv1).href;
}

/** A `--name value` argument, or the fallback when the command line does not carry it. */
const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i === -1 ? fallback : process.argv[i + 1];
};

export { summarise, isMain, arg };
