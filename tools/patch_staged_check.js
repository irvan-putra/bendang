#!/usr/bin/env node
// The patch the commit is supposed to be: what the patch changes against what the commit holds.
//
// Why (28 December 2026): a same-size edit does not move the file's size, so a clone with a stale
// stat cache keeps treating the file as unchanged, and `git add -A` takes only the files whose size
// moved. Three times in one night a patch was applied, committed and pushed with files missing:
// v1.3.576 to v1.3.577 left the Details page behind, and the #5 end-card patch left the version
// line and the test count out of a five-file commit that reported two. The version guard caught
// the first kind afterwards, on a head nobody had run, which is the expensive place to find out.
//
// What it compares: the paths the patch names, against the paths the commit carries - the staged
// paths with --staged, the last commit's paths with --head. Both are read as sorted lists, so a
// file in the patch and not in the commit, or in the commit and not in the patch, is a refusal.
//
// Run: node tools/patch_staged_check.js --patch FILE              the staged paths
//      node tools/patch_staged_check.js --patch FILE --head       the last commit's paths
// Exit code 1 when the two lists differ, or when the patch names no file at all.
const fs = require("fs"),
  { spawnSync } = require("child_process");

const ROOT = require("path").join(__dirname, "..");

/** The paths a patch names, from its own "diff --git a/X b/Y" lines. */
function patchPaths(text) {
  const out = [];
  for (const line of text.split("\n")) {
    const m = /^diff --git a\/(.*?) b\/(.*)$/.exec(line);
    if (!m) continue;
    // The file git names second is the one the patch is about. A deletion still names it there:
    // the "/dev/null" a deletion carries is on its +++ line, not on this one, so there is no
    // second case to choose between (28 December 2026).
    out.push(m[2]);
  }
  return out;
}

/** The paths a git command names, one per line. */
function gitPaths(args) {
  const r = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (r.status !== 0) throw new Error("git " + args.join(" ") + " failed");
  return r.stdout.split("\n").filter(Boolean);
}

/** What the two lists say, as a list of lines and whether they agree. */
function compare(patch, commit) {
  const inPatch = new Set(patch),
    inCommit = new Set(commit);
  const missing = patch.filter((p) => !inCommit.has(p)).sort();
  const extra = commit.filter((p) => !inPatch.has(p)).sort();
  const lines = [];
  if (!patch.length) lines.push("the patch names no file");
  for (const p of missing) lines.push("in the patch, not in the commit: " + p);
  for (const p of extra) lines.push("in the commit, not in the patch: " + p);
  return { ok: lines.length === 0, lines: lines };
}

/**
 * The run: read both lists, say what they hold, answer with the exit code.
 *
 * The git reader is an argument, so its tests drive both answers without staging anything in the
 * checkout, the way every other checker here takes its inputs (28 December 2026).
 * @param {string[]} argv the command line
 * @param {(args: string[]) => string[]} [git] the git reader; `gitPaths` unless a test hands one in
 */
function main(argv, git) {
  const read = git || gitPaths;
  const at = argv.indexOf("--patch");
  if (at === -1 || !argv[at + 1]) {
    console.log("patch check: name the patch with --patch FILE");
    return 1;
  }
  const file = argv[at + 1];
  if (!fs.existsSync(file)) {
    console.log("patch check: " + file + " is not here");
    return 1;
  }
  const patch = patchPaths(fs.readFileSync(file, "utf8"));
  const head = argv.includes("--head");
  const commit = head
    ? read(["show", "--name-only", "--format=", "HEAD"])
    : read(["diff", "--cached", "--name-only"]);
  const r = compare(patch, commit);
  for (const line of r.lines) console.log("patch check: " + line);
  console.log(
    r.ok
      ? "patch check: the " +
          (head ? "commit" : "staged files") +
          " are the patch's " +
          patch.length +
          " file(s)"
      : "patch check: refusing - the " +
          (head ? "commit" : "staged files") +
          " are not the patch",
  );
  return r.ok ? 0 : 1;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { compare, gitPaths, main, patchPaths };
