#!/usr/bin/env node
// What a Pages deploy does with the commit its Code checks run was for: it publishes it when that
// commit is main or is still on main, and stops when it is not on main at all. A run for an older
// commit that is still on main publishes, because otherwise the site goes stale exactly while work
// is landing: every push supersedes the previous Code checks run, so the tip rarely holds still long
// enough for a deploy to see it. Publishing an older tree over a newer one is prevented separately,
// by the step that refuses to deploy when a commit after this one is already live.
// Run: node tools/deploy_tip_check.js <head sha> <tip sha> <on-main true|false>
const fs = require("fs");

// The answer for one run: whether it deploys, the line the log carries, the summary a person
// reads on a stopped run, and the exit code that goes with it.
function tipCheck(head, tip, onMain) {
  if (head === tip || onMain === true || onMain === "true") {
    return {
      deploy: true,
      line:
        head === tip
          ? "This run is the tip of main (" + tip + "), so it deploys."
          : "This run is for " +
            head +
            ", which is on main behind " +
            tip +
            ", so it deploys.",
      summary: "",
      exitCode: 0,
    };
  }
  const summary =
    "### The deploy stopped: the commit is not on main\n" +
    "\n" +
    "This run was for " +
    head +
    ", which is not on main (" +
    tip +
    "). Nothing was published and this run made no deployment record.\n" +
    "\n" +
    "A commit that is not on main has no business on the site. A red mark on this run is a stop, not a break: the site is unchanged.\n";
  return {
    deploy: false,
    line:
      "::error::Stopped, not broken: this run was for " +
      head +
      ", which is not on main (" +
      tip +
      "), so nothing was published.",
    summary,
    exitCode: 1,
  };
}

function main(argv) {
  const [head, tip, onMain] = argv;
  if (!head || !tip) {
    console.error(
      "usage: deploy_tip_check.js <head sha> <tip sha> <on-main true|false>",
    );
    return 2;
  }
  const r = tipCheck(head, tip, onMain);
  console.log(r.line);
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, "deploy=" + r.deploy + "\n");
  if (r.summary && process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, r.summary);
  return r.exitCode;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));

module.exports = { tipCheck, main };
