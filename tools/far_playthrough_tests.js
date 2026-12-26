#!/usr/bin/env node
// The far-founding playthrough's own tests: both arms, the table it builds and the ways an arm can
// fail, driven against a two-line simulator instead of a whole playthrough (the tool takes its
// simulator from FAR_SIM, the way link_check takes its repo from LINKS_ROOT). Run:
// node tools/far_playthrough_tests.js
// Exit code 1 if any test fails.
const assert = require("assert"),
  { spawnSync } = require("child_process"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const { failureArms } = require("./test_common.js");

const made = [];
const counts = { pass: 0, fail: 0 };
// One test's outcome: nothing when it held, or the reason it did not. A value rather than a branch
// inside the runner, so the runner's own failure line can be driven by a test that throws.
const why = async (fn) => {
  try {
    await fn();
    return "";
  } catch (e) {
    return (e && e.message) || "it threw";
  }
};
const t = async (name, fn) => {
  const reason = await why(fn);
  if (reason) {
    counts.fail++;
    console.log("FAIL " + name + ": " + reason);
  } else {
    counts.pass++;
    console.log("ok   " + name);
  }
};

const tmp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-far-play-"));
  made.push(dir);
  return dir;
};

/**
 * A simulator that answers from a table of policy -> games, and can fail either with a word or
 * without one. It takes the same --policy and --out the real core_sim does, so the tool's own
 * spawn, status check and read are the ones being measured.
 */
let scripts = 0;
const simulator = (arms) => {
  const file = path.join(tmp(), "sim-" + ++scripts + ".js");
  fs.writeFileSync(
    file,
    [
      'const fs = require("fs");',
      "const argv = process.argv.slice(2);",
      'const out = argv[argv.indexOf("--out") + 1];',
      'const policy = argv[argv.indexOf("--policy") + 1];',
      "const arms = " + JSON.stringify(arms) + ";",
      "const how = arms[policy];",
      'if (how === "quiet") process.exit(1);',
      'if (how === "fail") {',
      '  process.stderr.write("the simulation broke\\n");',
      "  process.exit(1);",
      "}",
      "fs.writeFileSync(out, JSON.stringify(how));",
      "",
    ].join("\n"),
  );
  return file;
};

/** A game the report reads a snapshot out of. */
const game = (snaps, farFounded) =>
  Object.assign(farFounded === undefined ? {} : { farFounded }, { snaps });
const SNAPS = {
  2023: { prod: 10, gold: 20, tech: 3, happy: 60, cities: 4 },
  2100: { prod: 30, gold: 50, tech: 9, happy: 70, cities: 6 },
};
const LATE = { 2100: { prod: 20, gold: 40, tech: 7, happy: 50, cities: 5 } };
const ARMS = {
  far: [game(SNAPS, 2), game(LATE)],
  faroff: [game(SNAPS)],
};

// The tool reads its simulator when it loads, so the in-process runs below get the stand-in too.
process.env.FAR_SIM = simulator(ARMS);
const far = require("./far_playthrough.js");

/** Run the tool as the script it is, with a simulator of the test's choosing. */
const run = (sim, args = []) =>
  spawnSync(
    process.execPath,
    [path.join(__dirname, "far_playthrough.js"), ...args],
    {
      encoding: "utf8",
      env: Object.assign({}, process.env, { FAR_SIM: sim }),
    },
  );

/** Run something that prints, and collect what it said instead of showing it. */
const quiet = (fn) => {
  const said = [];
  const log = console.log,
    write = process.stderr.write;
  console.log = (m) => said.push(m);
  process.stderr.write = (m) => {
    said.push(m);
    return true;
  };
  try {
    return { out: fn(), said };
  } finally {
    console.log = log;
    process.stderr.write = write;
  }
};

(async () => {
  await t("the playthrough writes its report and names the file", () => {
    const r = run(simulator(ARMS));
    assert.strictEqual(r.status, 0, r.stderr);
    assert.ok(
      r.stdout.startsWith("## Far-founding playthrough (#7)"),
      r.stdout.slice(0, 80),
    );
    assert.ok(
      r.stdout.includes("2 far foundings in the far arm, 0 in the other."),
      r.stdout,
    );
    // The even arm: two games reached 2100, so the cell is the mean of the middle two.
    assert.ok(r.stdout.includes("| production | 25 | 30 |"), r.stdout);
    const file = /wrote (.+report\.md)/.exec(r.stderr)[1];
    assert.ok(fs.existsSync(file), "the report file is not there");
    assert.ok(
      fs.readFileSync(file, "utf8").includes("| production | 25 | 30 |"),
      "the file is not the report",
    );
  });

  await t("an arm that fails stops the run and says why", () => {
    const r = run(simulator({ far: "fail", faroff: ARMS.faroff }));
    assert.strictEqual(r.status, 1);
    assert.strictEqual(r.stderr, "the simulation broke\n");
    assert.strictEqual(r.stdout, "");
  });

  await t("an arm that fails without a word is still named", () => {
    const r = run(simulator({ far: "quiet", faroff: ARMS.faroff }));
    assert.strictEqual(r.status, 1);
    assert.strictEqual(r.stderr, "the far arm failed\n");
  });

  await t(
    "the median is the middle value, or the mean of the middle two",
    () => {
      assert.strictEqual(far.median([3, 1, 2]), 2);
      assert.strictEqual(far.median([4, 1, 3, 2]), 2.5);
    },
  );

  await t("a meter no game reached reads no games", () => {
    assert.strictEqual(far.row([game(LATE)], "2023", "prod"), "no games");
    assert.strictEqual(far.row([game(LATE)], "2100", "prod"), 20);
  });

  await t("a game that founded nothing counts as nothing", () => {
    const text = far.report([game(LATE)], [game(LATE)], 1);
    assert.ok(
      text.includes("0 far foundings in the far arm, 0 in the other."),
      text,
    );
    assert.ok(text.includes("18-game scripted playthrough"), text);
    assert.ok(text.includes("| at 2023 | far arm | faroff arm |"), text);
  });

  await t("the tool run with no arguments at all reports both arms", () => {
    const { out, said } = quiet(() => far.main());
    assert.ok(out.text.startsWith("## Far-founding playthrough (#7)"));
    assert.ok(
      said.some((l) => l.includes("wrote " + out.file)),
      said.join("|"),
    );
    made.push(path.dirname(out.file));
  });

  await t("the tool takes its games and its folder from the caller", () => {
    const dir = tmp();
    const { out } = quiet(() => far.main({ games: 2, dir }));
    assert.strictEqual(out.file, path.join(dir, "report.md"));
    assert.ok(out.text.includes("36-game scripted playthrough"), out.text);
  });

  await t("a flag is read off a command line, or its default is", () => {
    assert.strictEqual(far.arg(["--games", "3"], "games", 4), "3");
    assert.strictEqual(far.arg([], "games", 4), 4);
  });

  // The runner's own failure line, driven against a test that throws on purpose, and against one
  // that throws something that is not an error at all. The arm lives in tools/test_common.js,
  // shared with the other runners in tools; it puts the counts back afterwards.
  await failureArms(t, counts);

  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
  console.log(counts.pass + " passed, " + counts.fail + " failed");
  process.exit(Math.min(counts.fail, 1));
})();
