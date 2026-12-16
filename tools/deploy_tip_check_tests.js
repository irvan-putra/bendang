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

let checks = 0;
const failed = [];
const ok = (name, cond) => {
  checks++;
  if (!cond) failed.push(name);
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

const stopped = tipCheck(OLD, TIP);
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
const run = (head, name) => {
  const out = path.join(dir, name + "-out.txt");
  const sum = path.join(dir, name + "-summary.md");
  const r = spawnSync(
    process.execPath,
    [path.join(__dirname, "deploy_tip_check.js"), head, TIP],
    {
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: sum },
    },
  );
  return {
    status: r.status,
    stdout: r.stdout,
    out: fs.existsSync(out) ? fs.readFileSync(out, "utf8") : "",
    summary: fs.existsSync(sum) ? fs.readFileSync(sum, "utf8") : "",
  };
};

const deployed = run(TIP, "deployed");
ok(
  "the workflow reads deploy=true for the tip",
  deployed.out === "deploy=true\n",
);
ok("the deploy run exits 0", deployed.status === 0);

const skipped = run(OLD, "skipped");
ok(
  "the workflow reads deploy=false when main moved on",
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

if (failed.length) {
  for (const f of failed) console.log("[FAIL] " + f);
  process.exit(1);
}
console.log(
  "deploy tip check: " + (checks - failed.length) + " of " + checks + " passed",
);
