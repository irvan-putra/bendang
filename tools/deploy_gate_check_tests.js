#!/usr/bin/env node
// Drives the deploy's gate check: the tip that changes the game keeps the unit tests, the tip that
// changes only notes skips them when the last game commit's Code checks passed, and every way that
// skip can be unsafe - no green Code checks, no earlier game commit at all, a tip git cannot diff -
// puts the tests back. Each case runs against a real git repository built under a temp directory,
// so the git calls this script makes are the ones a runner makes.
// Run: node tools/deploy_gate_check_tests.js
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawnSync } = require("child_process");
const {
  main,
  decide,
  changedPaths,
  lastGameCommit,
  touchesGame,
} = require("./deploy_gate_check.js");
const { reportArms } = require("./test_common.js");

let checks = 0;
const failed = [];
const ok = (name, cond, list = failed) => {
  checks++;
  if (!cond) list.push(name);
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-gate-"));
const git = (args) => spawnSync("git", args, { cwd: dir, encoding: "utf8" });
git(["init", "-q", "-b", "main"]);
const commit = (message, files) => {
  for (const [name, text] of Object.entries(files)) {
    const p = path.join(dir, name);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  }
  git(["add", "-A"]);
  git([
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@example",
    "commit",
    "-q",
    "-m",
    message,
  ]);
  return git(["rev-parse", "HEAD"]).stdout.trim();
};

try {
  // A game commit, then a notes commit on top of it: the case the look-back exists for.
  const game = commit("the game", {
    "site/index.html":
      '<link rel="stylesheet" href="styles.css">\n<script src="game.js"></script>\n',
    "site/game.js": 'const data = "data-rules.js";\n',
    "site/data-rules.js": "module.exports = {};\n",
    "site/styles.css": "body {}\n",
  });
  const notes = commit("a note", {
    "site/notes/index.html": "<p>a note</p>\n",
  });
  const toolsCommit = commit("a tool", {
    "tools/some_check.js": "// a check\n",
  });
  const afterTools = commit("more notes", {
    "site/notes/two.html": "<p>two</p>\n",
  });

  const gameFiles = [
    "site/index.html",
    "site/game.js",
    "site/data-rules.js",
    "site/styles.css",
  ];

  ok(
    "a commit's changed paths are read",
    (changedPaths(dir, toolsCommit) || []).includes("tools/some_check.js"),
  );
  ok(
    "a root commit's changed paths cannot be read",
    changedPaths(
      dir,
      git(["rev-list", "--max-parents=0", "HEAD"]).stdout.trim(),
    ) === null,
  );
  ok(
    "the last game commit is found from a notes tip",
    lastGameCommit(dir, notes, gameFiles) === game,
  );
  ok(
    "a tools commit counts as a game commit for the look-back",
    lastGameCommit(dir, afterTools, gameFiles) === toolsCommit,
  );
  ok(
    "a head git cannot read finds no game commit",
    lastGameCommit(dir, "not-a-commit", gameFiles) === null,
  );
  ok(
    "no game commit is found when nothing touched the game or the tools",
    lastGameCommit(dir, notes, []) === null,
  );
  ok(
    "a game path is recognised",
    touchesGame(["site/game.js"], gameFiles) === true,
  );
  ok(
    "a tools path is recognised",
    touchesGame(["tools/x.js"], gameFiles) === true,
  );
  ok(
    "a notes path is not the game",
    touchesGame(["site/notes/index.html"], gameFiles) === false,
  );

  // decide(): every arm, without a repository.
  const unreadable = decide({
    changed: null,
    gameFiles,
    last: null,
    conclusion: null,
  });
  ok("unreadable changes run the tests", unreadable.tests === true);
  ok(
    "unreadable changes say why",
    /cannot be read from git/.test(unreadable.line),
  );
  const gameTip = decide({
    changed: ["site/game.js", "site/index.html"],
    gameFiles,
    last: null,
    conclusion: null,
  });
  ok("a game tip runs the tests", gameTip.tests === true);
  ok(
    "a game tip names the files",
    /site\/game\.js, site\/index\.html/.test(gameTip.line),
  );
  const many = decide({
    changed: [
      "site/index.html",
      "site/game.js",
      "site/data-rules.js",
      "site/styles.css",
      "site/x.js",
    ],
    gameFiles,
    last: null,
    conclusion: null,
  });
  ok(
    "a tip with more than three files counts the rest",
    /and 1 more/.test(many.line),
  );
  const noLast = decide({
    changed: ["site/notes/index.html"],
    gameFiles,
    last: null,
    conclusion: null,
  });
  ok("a notes tip with no game commit runs the tests", noLast.tests === true);
  ok(
    "a notes tip with no game commit says so",
    /no earlier commit touching the game/.test(noLast.line),
  );
  const green = decide({
    changed: ["site/notes/index.html"],
    gameFiles,
    last: game,
    conclusion: "success",
  });
  ok("a notes tip on green Code checks skips the tests", green.tests === false);
  ok("the skip names the commit it trusted", green.line.includes(game));
  const red = decide({
    changed: ["site/notes/index.html"],
    gameFiles,
    last: game,
    conclusion: "failure",
  });
  ok("a notes tip on red Code checks runs the tests", red.tests === true);
  ok("the run names the conclusion", /Code checks failure/.test(red.line));
  const unanswered = decide({
    changed: ["site/notes/index.html"],
    gameFiles,
    last: game,
    conclusion: null,
  });
  ok(
    "a notes tip with no answer yet runs the tests",
    unanswered.tests === true,
  );
  ok(
    "the run says the answer has not come",
    /not yet answered/.test(unanswered.line),
  );

  // main(): the command line the workflow runs, with the output file a runner gives it.
  const out = path.join(dir, "github-output");
  const said = [];
  const log = console.log;
  console.log = (line) => said.push(line);
  const ask = (argv, deps = { root: dir }) => {
    fs.writeFileSync(out, "");
    process.env.GITHUB_OUTPUT = out;
    const code = main(argv, deps);
    return {
      code,
      written: fs.readFileSync(out, "utf8"),
      said: said.splice(0),
    };
  };
  const noHead = ask([]);
  ok("no head is a usage error", noHead.code === 2);
  const notAFlag = ask(["head", notes]);
  ok("an argument that is not a flag is a usage error", notAFlag.code === 2);
  const gameAsk = ask([
    "--head",
    notes,
    "--last",
    game,
    "--conclusion",
    "success",
  ]);
  ok(
    "a green look-back writes tests=false",
    /^tests=false$/m.test(gameAsk.written),
  );
  ok("a green look-back exits 0", gameAsk.code === 0);
  const redAsk = ask([
    "--head",
    notes,
    "--last",
    game,
    "--conclusion",
    "failure",
  ]);
  ok("a red look-back writes tests=true", /^tests=true$/m.test(redAsk.written));
  const gameTipAsk = ask(["--head", game]);
  ok(
    "a game tip answers without asking GitHub",
    /^tests=true$/m.test(gameTipAsk.written),
  );
  const notesAsk = ask(["--head", notes]);
  ok(
    "a notes tip asks for the last game commit",
    /^last=[0-9a-f]{40}$/m.test(notesAsk.written),
  );
  ok(
    "the ask names that commit in its log",
    notesAsk.said.join(" ").includes(game),
  );
  ok("the ask does not answer yet", !/tests=/.test(notesAsk.written));
  const toolsAsk = ask(["--head", toolsCommit]);
  const noLastAsk = ask(["--head", notes], { root: dir, gameFiles: () => [] });
  ok(
    "a notes tip with no game commit runs the tests",
    /^tests=true$/m.test(noLastAsk.written),
  );
  ok(
    "a notes tip with no game commit says why",
    /no earlier commit touching the game/.test(noLastAsk.said.join(" ")),
  );
  ok("a tools tip runs the tests", /^tests=true$/m.test(toolsAsk.written));
  console.log = log;

  // The script as the workflow runs it: its own process, the repository as the working directory,
  // and the answer in the file a runner gives it. This is the only arm that runs the file rather
  // than requiring it, and the only one that takes the working directory for its root.
  const childOut = path.join(dir, "child-output");
  fs.writeFileSync(childOut, "");
  const child = spawnSync(
    process.execPath,
    [
      path.join(__dirname, "deploy_gate_check.js"),
      "--head",
      notes,
      "--last",
      game,
      "--conclusion",
      "success",
    ],
    {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, GITHUB_OUTPUT: childOut },
    },
  );
  ok("the script runs as a script", child.status === 0);
  ok(
    "the script answers in the runner's file",
    /^tests=false$/m.test(fs.readFileSync(childOut, "utf8")),
  );
  ok(
    "the script says its answer in the log",
    /unit tests are skipped/.test(child.stdout),
  );

  // Without GITHUB_OUTPUT the answer still prints and the run still exits 0.
  delete process.env.GITHUB_OUTPUT;
  const quiet = main(
    ["--head", notes, "--last", game, "--conclusion", "success"],
    { root: dir },
  );
  ok("no output file is not an error", quiet === 0);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

// How the run ends: a failed check is named and the run exits 1, a clean run says how many passed.
function report(failures, total, log = console.log, exit = process.exit) {
  if (failures.length) {
    for (const f of failures) log("[FAIL] " + f);
    exit(1);
    return;
  }
  log(
    "deploy gate check: " +
      (total - failures.length) +
      " of " +
      total +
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
reportArms(report, "deploy gate check: 3 of 3 passed", ok);

report(failed, checks);
