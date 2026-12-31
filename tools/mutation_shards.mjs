#!/usr/bin/env node
// The code-tree mutation run's shards: which files, or which lines of a file, one shard mutates.
//
// Why shards at all: the hand-written site files are about 28,000 mutants, and with coverage
// analysis off every mutant carries the whole suite, so one job cannot hold them. Split 28 ways
// they are about 1,000 mutants a shard, roughly four hours each at the 13.64 s a mutant the
// slowest shard measured on CI.
//
// Why the split is by mutants and not by lines: it used to be by lines, on the theory that a
// hand-written file runs at a steady mutants-per-line. It does not. On 31 December 2026 the
// eighteen line-balanced shards held between 1,084 and 2,074 mutants, a factor of two, and the
// slowest of them took 303 minutes against 89 for the fastest. So the weight of a file is its
// mutant count, read from tools/mutant_counts.json, which tools/mutation_counts.mjs writes and
// checks. Lines are still what a chunk is cut by, because Stryker's --mutate takes `file:1-1250`.
//
// Why line ranges: page.js alone is about 6,500 mutants, which is more than a whole shard. A
// boundary that can only fall between files would leave one job at twelve hours, so a file bigger
// than the shard budget is cut into ranges.
//
//   node tools/mutation_shards.mjs --shard 3 --of 28          the --mutate argument for shard 3
//   node tools/mutation_shards.mjs --plan                     every shard, its mutants and chunks
//
// Excluded on purpose: the generated tables (site/data-*.js and site/page-data.js). They are 96%
// of the tree's mutants and their mutants are literals, so they are not what this run is for.
import fs from "node:fs";
import path from "node:path";
import { isMain, arg } from "./mutation_common.mjs";

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const SITE = path.join(ROOT, "site");
const COUNTS = path.join(ROOT, "tools", "mutant_counts.json");

/** A generated table: not code, and not what the code-tree run measures. */
function isTable(file) {
  const base = path.basename(file);
  return base.startsWith("data-") || base === "page-data.js";
}

/** The hand-written files with their line and mutant counts, in a stable order. */
function codeFiles(site, counts) {
  const counted = counts && counts.files ? counts.files : {};
  return fs
    .readdirSync(site)
    .filter((f) => f.endsWith(".js") && !isTable(f))
    .sort()
    .map((f) => {
      const text = fs.readFileSync(path.join(site, f), "utf8");
      const got = counted[f];
      if (!got)
        throw new Error(
          f +
            " has no mutant count: run node tools/mutation_counts.mjs --write",
        );
      return { file: f, lines: text.split("\n").length, mutants: got.mutants };
    });
}

/** One file as chunks of about `budget` mutants, cut by lines so Stryker can take a range. */
function chunksOf(file, lines, mutants, budget) {
  if (mutants <= budget) return [{ file, mutate: file, weight: mutants }];
  const parts = Math.ceil(mutants / budget);
  const span = Math.ceil(lines / parts);
  const out = [];
  for (let from = 1; from <= lines; from += span) {
    const to = Math.min(lines, from + span - 1);
    const share = Math.round((mutants * (to - from + 1)) / lines);
    out.push({
      file,
      mutate: from === 1 && to === lines ? file : `${file}:${from}-${to}`,
      weight: Math.max(1, share),
    });
  }
  return out;
}

/**
 * The shards: every chunk, heaviest first, into whichever shard is lightest so far. Takes the
 * files and the shard count so a test can hand it a fixture instead of this repository.
 */
function plan(files, shards) {
  const total = files.reduce((n, f) => n + f.mutants, 0);
  const budget = Math.max(1, Math.ceil(total / shards));
  const chunks = files.flatMap((f) =>
    chunksOf(f.file, f.lines, f.mutants, budget),
  );
  chunks.sort((a, b) => b.weight - a.weight || (a.mutate < b.mutate ? -1 : 1));
  const out = Array.from({ length: shards }, () => ({ mutate: [], weight: 0 }));
  for (const c of chunks) {
    const lightest = out.reduce((a, b) => (b.weight < a.weight ? b : a));
    lightest.mutate.push(c.mutate);
    lightest.weight += c.weight;
  }
  return out.map((s, i) => ({
    shard: i + 1,
    mutate: s.mutate,
    weight: s.weight,
  }));
}

if (isMain(process.argv[1], import.meta.url)) {
  const shards = Number(arg("of", "28"));
  const counts = JSON.parse(fs.readFileSync(arg("counts", COUNTS), "utf8"));
  const planned = plan(codeFiles(arg("site", SITE), counts), shards);
  if (process.argv.includes("--plan")) {
    for (const s of planned)
      console.log(
        "shard " +
          s.shard +
          ": " +
          s.weight +
          " mutants, " +
          s.mutate.length +
          " chunk(s)",
      );
    const weights = planned.map((s) => s.weight);
    console.log(
      "total mutants " +
        weights.reduce((n, w) => n + w, 0) +
        " over " +
        shards +
        " shards, lightest " +
        Math.min(...weights) +
        ", heaviest " +
        Math.max(...weights),
    );
  } else {
    const want = Number(arg("shard", "1"));
    const s = planned.find((p) => p.shard === want);
    if (!s) {
      console.error("no shard " + want + " of " + shards);
      process.exitCode = 1;
    } else {
      // Stryker reads --mutate relative to the repository root, so every entry carries the site/
      // directory the weekly config writes its own list with.
      const prefix = arg("prefix", "site/");
      console.log(s.mutate.map((m) => prefix + m).join(","));
    }
  }
}

export { isTable, codeFiles, chunksOf, plan };
