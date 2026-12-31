#!/usr/bin/env node
// How many mutants each hand-written site file carries, counted once and committed.
//
// Why this file exists: the code-tree run is split into shards, and the split used to balance
// lines. Lines do not predict mutants. On 31 December 2026 the eighteen line-balanced shards held
// between 1,084 and 2,074 mutants, a factor of two, so one shard could cost twice what its
// neighbour cost before any difference in survivor rate; shard 2 took 303 minutes and shard 14
// took 89. Balancing mutants needs the counts before the run, and the count is a property of the
// instrumenter, so it is measured here, committed, and checked against the files it describes.
//
//   node tools/mutation_counts.mjs --write     count every file and rewrite tools/mutant_counts.json
//   node tools/mutation_counts.mjs --check     fail when a counted file changed or a file has no count
//
// The check is cheap and does not instrument anything: it compares each file's sha256 with the one
// recorded beside its count. A file that changed fails the check with the command to re-run, so a
// stale count cannot quietly skew a shard.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { arg } from "./mutation_common.mjs";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const SITE = path.join(ROOT, "site");
const OUT = path.join(ROOT, "tools", "mutant_counts.json");

/** A generated table: not code, and not what the code-tree run measures. */
function isTable(file) {
  const base = path.basename(file);
  return base.startsWith("data-") || base === "page-data.js";
}

/** The hand-written files, in a stable order. */
function codeFiles(site) {
  return fs
    .readdirSync(site)
    .filter((f) => f.endsWith(".js") && !isTable(f))
    .sort();
}

/** A short, stable digest of a file's text, so a change is visible without keeping the text. */
function digest(text) {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/** How many lines a file has, counted the way the split counts them. */
function linesOf(text) {
  return text.split("\n").length;
}

/** One file's mutants, from the instrumenter the run itself uses. */
async function count(file, site) {
  const { Instrumenter } = require("@stryker-mutator/instrumenter");
  // Every level answers nothing, and the two `isEnabled` probes answer false: the instrumenter only
  // logs through them, and a count is not a reason to fill the job log.
  const quiet = new Proxy(
    {},
    {
      get: () => () => false,
    },
  );
  const content = fs.readFileSync(path.join(site, file), "utf8");
  const instrumenter = new Instrumenter(quiet);
  const result = await instrumenter.instrument(
    [{ name: "site/" + file, content, mutate: true }],
    { excludedMutations: [], ignorers: [] },
  );
  return {
    mutants: result.mutants.length,
    lines: linesOf(content),
    sha256: digest(content),
  };
}

/** Every file counted, with the instrumenter version that counted it. */
async function write(site, out) {
  const version = require("@stryker-mutator/instrumenter/package.json").version;
  const files = {};
  for (const file of codeFiles(site)) files[file] = await count(file, site);
  fs.writeFileSync(
    out,
    JSON.stringify({ instrumenter: version, files }, null, 2) + "\n",
  );
  return files;
}

/**
 * What changed since the counts were written: a file whose text or line count moved, a file with
 * no count, and a count for a file that is no longer there.
 */
function check(site, counts) {
  const recorded = counts.files || {};
  const present = codeFiles(site);
  const changed = [];
  for (const file of present) {
    const got = recorded[file];
    if (!got) {
      changed.push(file + ": not counted");
      continue;
    }
    const text = fs.readFileSync(path.join(site, file), "utf8");
    // Lines first, then the digest: a file edited without adding or removing a line is the case a
    // line count misses, and it is the one that would quietly move a shard.
    if (got.lines !== linesOf(text) || got.sha256 !== digest(text))
      changed.push(file + ": changed since it was counted");
  }
  for (const file of Object.keys(recorded))
    if (!present.includes(file)) changed.push(file + ": counted but gone");
  return changed;
}

export { isTable, codeFiles, digest, linesOf, count, write, check };

if (
  process.argv[1] &&
  import.meta.url === new URL("file://" + path.resolve(process.argv[1])).href
) {
  const site = arg("site", SITE);
  const out = arg("out", OUT);
  const want = process.argv.includes("--write");
  if (!want && !process.argv.includes("--check")) {
    console.error("usage: node tools/mutation_counts.mjs --write|--check");
    process.exitCode = 2;
  } else if (want) {
    const files = await write(site, out);
    const total = Object.values(files).reduce((n, f) => n + f.mutants, 0);
    console.log(
      "counted " + Object.keys(files).length + " files, " + total + " mutants",
    );
  } else {
    const counts = JSON.parse(fs.readFileSync(out, "utf8"));
    const changed = check(site, counts);
    if (changed.length) {
      console.error(
        "tools/mutant_counts.json is stale:\n  " +
          changed.join("\n  ") +
          "\nRun: node tools/mutation_counts.mjs --write",
      );
      process.exitCode = 1;
    } else
      console.log(
        "counts match " +
          Object.keys(counts.files).length +
          " files, " +
          Object.values(counts.files).reduce((n, f) => n + f.mutants, 0) +
          " mutants",
      );
  }
}
