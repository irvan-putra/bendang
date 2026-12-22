#!/usr/bin/env node
// What a preview deploy does when main's tip has not passed its checks: it publishes nothing.
//
// Why: preview.yml rebuilds the site from main and lays the open previews over it, then deploys
// the whole thing with actions/deploy-pages to the same Pages site pages.yml publishes. So a pull
// request event republishes the root, and without this the root could go live on a main whose Code
// checks had not passed: pages.yml refuses that, and this is the same rule on the other path.
//
// Run: node tools/preview_gate_check.js <runs.json> <tip sha>
//      where runs.json is the answer to
//      GET /repos/{owner}/{repo}/actions/workflows/code-checks.yml/runs?head_sha=<tip>
const fs = require("fs");

/**
 * The answer for one preview deploy: whether it publishes, the line the log carries, the summary
 * a person reads on a stopped run, and the exit code that goes with it.
 */
function gateCheck(runs, tip) {
  const list = (runs && runs.workflow_runs) || [];
  const mine = list.filter((r) => r.head_sha === tip);
  const green = mine.find(
    (r) => r.status === "completed" && r.conclusion === "success",
  );
  if (green) {
    return {
      deploy: true,
      line:
        "Main's tip " +
        tip +
        " passed Code checks (run " +
        green.id +
        "), so the preview deploys.",
      summary: "",
      exitCode: 0,
    };
  }
  const why = !mine.length
    ? "no Code checks run is recorded for it"
    : mine.some((r) => r.status !== "completed")
      ? "its Code checks run has not finished"
      : "its Code checks run did not pass";
  return {
    deploy: false,
    line:
      "::error::Stopped, not broken: main is at " +
      tip +
      " and " +
      why +
      ", so the preview published nothing.",
    summary:
      "### The preview deploy stopped: main has not passed its checks\n" +
      "\n" +
      "This preview would publish main's tree at " +
      tip +
      ", and " +
      why +
      ". Nothing was published.\n" +
      "\n" +
      "A red mark on this run is a stop, not a break: the site is unchanged.\n",
    exitCode: 1,
  };
}

module.exports = { gateCheck };

if (require.main === module) {
  const [file, tip] = process.argv.slice(2);
  if (!file || !tip) {
    console.error("usage: preview_gate_check.js <runs.json> <tip sha>");
    process.exit(2);
  }
  let runs = null;
  try {
    runs = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    console.error(
      "preview gate: the runs file could not be read: " + e.message,
    );
    process.exit(1);
  }
  const r = gateCheck(runs, tip);
  console.log(r.line);
  if (r.summary && process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, r.summary);
  process.exit(r.exitCode);
}
