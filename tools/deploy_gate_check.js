#!/usr/bin/env node
// What the Pages deploy does about the game's unit tests before it publishes.
//
// A tip that touches the game keeps `node tools/unit_tests.js` as the deploy gate, exactly as it
// was. A tip that touches only notes, docs and Details publishes without waiting for the game's
// tests, because notes are most of what lands on a quiet day and a red notes check has no business
// holding the game back.
//
// The hole that skip would open: a docs commit sitting on top of a game commit whose own Code
// checks never passed. So before skipping, this looks back to the last commit at or before its own
// that touched the game or the tools, and runs the tests anyway unless that commit's Code checks
// succeeded.
//
// The boundary is the one the repository already uses: tools/version_guard_check.js defines the
// game as the files site/index.html loads. It is read from the guard rather than copied into a
// second list, so the two cannot drift apart.
//
// Run: node tools/deploy_gate_check.js --head <sha>
//      node tools/deploy_gate_check.js --head <sha> --last <sha> --conclusion <conclusion>
// The first form answers when it can, and otherwise writes `last=<sha>` to GITHUB_OUTPUT so the
// workflow can ask GitHub for that commit's Code checks; the second form answers with it.
const fs = require("fs");

const { spawnSync } = require("child_process");
const guard = require("./version_guard_check.js");

const TOOLS = "tools/";

function gitOut(root, args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return r.status === 0 ? r.stdout : null;
}

/** What the tip changed, or null when git cannot say: a root commit, or no history to diff. */
function changedPaths(root, head) {
  const out = gitOut(root, ["diff", "--name-only", head + "^", head]);
  if (out === null) return null;
  return out.split("\n").filter(Boolean);
}

/** The last commit at or before head that touched the game or the tools, or null when none did. */
function lastGameCommit(root, head, gameFiles) {
  const out = gitOut(root, [
    "log",
    "-1",
    "--format=%H",
    head,
    "--",
    ...gameFiles,
    TOOLS,
  ]);
  if (out === null) return null;
  const sha = out.trim();
  return sha || null;
}

function isGameOrTools(file, gameFiles) {
  return file.startsWith(TOOLS) || gameFiles.includes(file);
}

function touchesGame(changed, gameFiles) {
  return changed.some((file) => isGameOrTools(file, gameFiles));
}

function named(commits) {
  if (commits.length <= 3) return commits.join(", ");
  return (
    commits.slice(0, 3).join(", ") + ", and " + (commits.length - 3) + " more"
  );
}

// The answer for one deploy: whether the unit tests run, and the line the log carries.
function decide({ changed, gameFiles, last, conclusion }) {
  if (changed === null) {
    return {
      tests: true,
      line: "The tip's own changes cannot be read from git, so the unit tests run before it publishes.",
    };
  }
  if (touchesGame(changed, gameFiles)) {
    const game = changed.filter((file) => isGameOrTools(file, gameFiles));
    return {
      tests: true,
      line:
        "The tip changes the game or the tools (" +
        named(game) +
        "), so the unit tests run before it publishes.",
    };
  }
  if (!last) {
    return {
      tests: true,
      line: "The tip changes only notes, docs and Details, and no earlier commit touching the game was found, so the unit tests run before it publishes.",
    };
  }
  if (conclusion === "success") {
    return {
      tests: false,
      line:
        "The tip changes only notes, docs and Details, and " +
        last +
        ", the last commit that touched the game or the tools, has green Code checks, so the unit tests are skipped.",
    };
  }
  return {
    tests: true,
    line:
      "The tip changes only notes, docs and Details, but " +
      last +
      ", the last commit that touched the game or the tools, has Code checks " +
      (conclusion || "not yet answered") +
      ", so the unit tests run anyway.",
  };
}

function writeOutput(key, value) {
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, key + "=" + value + "\n");
}

function main(argv, deps = {}) {
  const root = deps.root || process.cwd();
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) {
      console.error(
        "usage: deploy_gate_check.js --head <sha> [--last <sha> --conclusion <conclusion>]",
      );
      return 2;
    }
    opt[argv[i].slice(2)] = argv[++i];
  }
  const head = opt.head;
  if (!head) {
    console.error(
      "usage: deploy_gate_check.js --head <sha> [--last <sha> --conclusion <conclusion>]",
    );
    return 2;
  }
  // The game's own list, unless a caller hands one in: the tests drive the notes-only arms that
  // way without building a whole page for each.
  let gameFiles;
  if (deps.gameFiles) gameFiles = deps.gameFiles();
  else gameFiles = guard.gameFiles(root);
  const changed = changedPaths(root, head);
  const asked = opt.last === undefined && opt.conclusion === undefined;
  if (asked && changed !== null && !touchesGame(changed, gameFiles)) {
    // A notes-only tip: the tests are skipped only when the last game or tools commit's own Code
    // checks passed, and that conclusion has to come from GitHub, so ask for it.
    const last = lastGameCommit(root, head, gameFiles);
    if (last) {
      console.log(
        "The tip changes only notes, docs and Details. " +
          last +
          " is the last commit that touched the game or the tools, and its own Code checks decides whether the unit tests still run.",
      );
      writeOutput("last", last);
      return 0;
    }
  }
  const answer = decide({
    changed,
    gameFiles,
    last: opt.last || null,
    conclusion: opt.conclusion || null,
  });
  console.log(answer.line);
  writeOutput("tests", answer.tests);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = {
  main,
  decide,
  changedPaths,
  lastGameCommit,
  touchesGame,
  isGameOrTools,
};
