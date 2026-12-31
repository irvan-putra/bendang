#!/usr/bin/env node
// The code-tree mutation run's shards: which files, or which lines of a file, one shard mutates.
//
// Why shards at all: the 41 hand-written site files are about 28,000 mutants, and with coverage
// analysis off every mutant carries the whole suite, so one job cannot hold them. Split 18 ways
// they are about 1,500 mutants a shard, roughly three hours each at the 6.84 s a mutant the logic
// file measured on CI.
//
// Why line ranges: page.js alone is 4,990 lines and about 6,500 mutants, which is more than a
// whole shard. A shard boundary that can only fall between files would leave one job at twelve
// hours, so a file bigger than the shard budget is cut into ranges, which Stryker's --mutate
// takes as `site/page.js:1-1250`.
//
// The split is by lines, not by mutants: the mutants are only known after Stryker instruments the
// files, and the job that would count them is the job being split. Lines are a good enough proxy
// on hand-written code, where a file runs at about 1.2 to 1.6 mutants a line.
//
//   node tools/mutation_shards.mjs --shard 3 --of 18          the --mutate argument for shard 3
//   node tools/mutation_shards.mjs --plan                     every shard and its weight
//
// Excluded on purpose: the generated tables (site/data-*.js and site/page-data.js). They are 96%
// of the tree's mutants and their mutants are literals, so they are not what this run is for.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SITE = path.join(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
  "site",
);

/** A generated table: not code, and not what the code-tree run measures. */
function isTable(file) {
  const base = path.basename(file);
  return base.startsWith("data-") || base === "page-data.js";
}

/** The hand-written files and their line counts, in a stable order. */
function codeFiles(site) {
  return fs
    .readdirSync(site)
    .filter((f) => f.endsWith(".js") && !isTable(f))
    .sort()
    .map((f) => ({
      file: f,
      lines: fs.readFileSync(path.join(site, f), "utf8").split("\n").length,
    }));
}

/** One file as chunks no bigger than `budget` lines, the last one carrying the remainder. */
function chunksOf(file, lines, budget) {
  const out = [];
  for (let from = 1; from <= lines; from += budget) {
    const to = Math.min(lines, from + budget - 1);
    out.push({
      file,
      mutate: from === 1 && to === lines ? file : `${file}:${from}-${to}`,
      weight: to - from + 1,
    });
  }
  return out;
}

/**
 * The shards: every chunk, largest first, into whichever shard is lightest so far. Takes the
 * files and the shard count so a test can hand it a fixture instead of this repository.
 */
function plan(files, shards) {
  const total = files.reduce((n, f) => n + f.lines, 0);
  const budget = Math.max(1, Math.ceil(total / shards));
  const chunks = files.flatMap((f) => chunksOf(f.file, f.lines, budget));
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

/** Whether this file is the program being run, rather than a module being imported by a test. */
function isMain(argv1, url) {
  return Boolean(argv1) && url === pathToFileURL(argv1).href;
}

const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i === -1 ? fallback : process.argv[i + 1];
};

if (isMain(process.argv[1], import.meta.url)) {
  const shards = Number(arg("of", "18"));
  const planned = plan(codeFiles(arg("site", SITE)), shards);
  if (process.argv.includes("--plan")) {
    for (const s of planned)
      console.log(
        "shard " +
          s.shard +
          ": " +
          s.weight +
          " lines, " +
          s.mutate.length +
          " chunk(s)",
      );
    console.log(
      "total lines " +
        planned.reduce((n, s) => n + s.weight, 0) +
        " over " +
        shards +
        " shards",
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

export { isTable, codeFiles, chunksOf, plan, isMain };
