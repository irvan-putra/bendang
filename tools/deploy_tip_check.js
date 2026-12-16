#!/usr/bin/env node
// What a Pages deploy does when main has moved on since the run that triggered it: it publishes
// nothing, it stops, and the stop says so in its own words instead of reading as a break. The
// decision is a function of the two commits, so a test drives both answers; the command line
// writes them where the workflow reads them.
// Run: node tools/deploy_tip_check.js <head sha> <tip sha>
const fs = require("fs");

// The answer for one run: whether it deploys, the line the log carries, the summary a person
// reads on a stopped run, and the exit code that goes with it.
function tipCheck(head, tip) {
  if (head === tip) {
    return {
      deploy: true,
      line: "This run is the tip of main (" + tip + "), so it deploys.",
      summary: "",
      exitCode: 0,
    };
  }
  const summary =
    "### The deploy stopped: main has moved on\n" +
    "\n" +
    "This run was for " +
    head +
    ", and main is at " +
    tip +
    ". Nothing was published and this run made no deployment record.\n" +
    "\n" +
    "The run for " +
    tip +
    " deploys it. A red mark on this run is a stop, not a break: the site is unchanged.\n";
  return {
    deploy: false,
    line:
      "::error::Stopped, not broken: main is at " +
      tip +
      " and this run was for " +
      head +
      ", so nothing was published. The run for " +
      tip +
      " deploys it.",
    summary,
    exitCode: 1,
  };
}

function main(argv) {
  const [head, tip] = argv;
  if (!head || !tip) {
    console.error("usage: deploy_tip_check.js <head sha> <tip sha>");
    return 2;
  }
  const r = tipCheck(head, tip);
  console.log(r.line);
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, "deploy=" + r.deploy + "\n");
  if (r.summary && process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, r.summary);
  return r.exitCode;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { tipCheck, main };
