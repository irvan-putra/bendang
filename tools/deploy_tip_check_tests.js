#!/usr/bin/env node
// Drives the Pages deploy's tip check with both answers, and with the command line the workflow
// runs: a run for the tip deploys and exits 0, a run main has moved past stops, names both
// commits in its summary and its log, and exits 1.
// Run: node tools/deploy_tip_check_tests.js
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawnSync } = require("child_process");
const { tipCheck } = require("./deploy_tip_check.js");
const { reportArms } = require("./test_common.js");

let checks = 0;
const failed = [];
// A check is collected into the list it is given, so a failing one is a case this file can drive
// rather than a line that waits for a real failure.
const ok = (name, cond, list = failed) => {
  checks++;
  if (!cond) list.push(name);
};

const TIP = "5e43e62a1b2c3d4e5f60718293a4b5c6d7e8f901";
const OLD = "c08ea6b1a2b3c4d5e6f708192a3b4c5d6e7f8091";

const tip = tipCheck(TIP, TIP);
ok("a run for the tip deploys", tip.deploy === true);
ok("a run for the tip exits 0", tip.exitCode === 0);
ok("a run for the tip writes no summary", tip.summary === "");
ok(
  "a run for the tip says why in its log",
  /tip of main \(5e43e62/.test(tip.line),
);

const behind = tipCheck(OLD, TIP, "true");
ok(
  "a run for an older commit that is still on main deploys",
  behind.deploy === true,
);
ok("a run for an older commit exits 0", behind.exitCode === 0);
ok(
  "a run for an older commit says which commit it publishes",
  behind.line.includes(OLD) && behind.line.includes(TIP),
);

const stopped = tipCheck(OLD, TIP, "false");
ok("a run main has moved past does not deploy", stopped.deploy === false);
ok("a stopped run exits 1", stopped.exitCode === 1);
ok("the stop names the commit the run was for", stopped.summary.includes(OLD));
ok("the stop names where main is", stopped.summary.includes(TIP));
ok(
  "the stop says it published nothing",
  /Nothing was published/.test(stopped.summary),
);
ok(
  "the stop reads as a stop, not a break",
  /stop, not a break/.test(stopped.summary),
);
ok(
  "the log line carries the same reason",
  /Stopped, not broken/.test(stopped.line),
);

// The command line the workflow runs, with the two files it writes.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tipcheck-"));
const run = (head, name, onMain = "true") => {
  const out = path.join(dir, name + "-out.txt");
  const sum = path.join(dir, name + "-summary.md");
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "deploy_tip_check.js"), head, TIP, onMain],
    {
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum },
    },
  );
  // The script always writes the output file. It writes the summary only when it stops a run, so
  // a deploy run has none: null is what the workflow reads as "nothing to show".
  return {
    status: r.status,
    stdout: r.stdout,
    out: fs.readFileSync(out, "utf8"),
    summary: fs.existsSync(sum) ? fs.readFileSync(sum, "utf8") : null,
  };
};

const deployed = run(TIP, "deployed");
ok(
  "the workflow reads deploy=true for the tip",
  deployed.out === "deploy=true\n",
);
ok("the deploy run exits 0", deployed.status === 0);
ok("a deploy run writes no summary", deployed.summary === null);

const behindRun = run(OLD, "behind", "true");
ok(
  "the workflow reads deploy=true for a commit behind main",
  behindRun.out === "deploy=true\n",
);
ok("a run behind main exits 0", behindRun.status === 0);

const skipped = run(OLD, "skipped", "false");
ok(
  "the workflow reads deploy=false when the commit is not on main",
  skipped.out === "deploy=false\n",
);
ok("the stopped run exits 1", skipped.status === 1);
ok("the stopped run writes the summary", skipped.summary.includes(OLD));
ok(
  "the stopped run says it in the log",
  /Stopped, not broken/.test(skipped.stdout),
);

const noArgs = spawnSync(
  process.execPath,
  [path.join(__dirname, "deploy_tip_check.js")],
  { encoding: "utf8" },
);
ok("asked for nothing it says how to be used", noArgs.status === 2);

fs.rmSync(dir, { recursive: true, force: true });

// How the run ends: a failed check is named and the run exits 1, a clean run says how many passed.
// It takes its sink and its exit, so both arms are driven here instead of waiting for a failure.
function report(failed, checks, log = console.log, exit = process.exit) {
  if (failed.length) {
    for (const f of failed) log("[FAIL] " + f);
    exit(1);
    return;
  }
  log(
    "deploy tip check: " +
      (checks - failed.length) +
      " of " +
      checks +
      " passed",
  );
}

const collected = [];
ok("a check that does not hold", false, collected);
ok("a failing check is collected", collected.length === 1);
ok(
  "a check that holds is not collected",
  ok("a check that holds", true, collected) === undefined &&
    collected.length === 1,
);
reportArms(report, "deploy tip check: 3 of 3 passed", ok);

report(failed, checks);
