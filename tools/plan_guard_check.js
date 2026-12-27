#!/usr/bin/env node
// A target the planner cannot address must leave the unit unplanned, not freeze the page.
// The id used here is past both tile sets: an id inside the world tiles is addressable now that a plan
// is addressed by tile id across both, so it would be planned, and rightly.
//   node tools/plan_guard_check.js
// The planner's search arrays are sized by the hex list, so a target id outside it makes the loop
// run to exhaustion and the page stop. That is a hang, and a hang cannot be reported from inside
// the process that hangs: this check runs the planner in a child and gives it a few seconds.
const { spawnSync } = require("child_process"),
  path = require("path");
const ROOT = path.join(__dirname, "..");
const CODE = `
  const vm = require("vm");
  const { load } = require(${JSON.stringify(path.join(ROOT, "tools", "core_sim.js"))});
  const c = load(7);
  const run = (s) => vm.runInContext(s, c);
  run("startGame(0)");
  const out = run(\`(function(){
    var K = KINGDOMS[G.k];
    K.sites.__nowhere = HEXES.length + 40000;
    var u = { hex: G.cities[0].hex, target: "__nowhere" };
    planUnit(u);
    return { planned: !!(u.path && u.path.length), total: u.total };
  })()\`);
  console.log(JSON.stringify(out));
`;
const LIMIT_MS = 8000;

/**
 * Run the planner in a child and judge its answer. `spawn` is the child runner, so a test can hand
 * in the four answers a child can give - it returned, it hung, it failed, it printed nothing usable
 * - without waiting eight seconds for a real hang.
 * @param {Function} [spawn] the child runner, spawnSync by default
 * @returns {{name: string, ok: boolean, detail: string}[]} what the run found
 */
function check(spawn = spawnSync) {
  const r = spawn(process.execPath, ["-e", CODE], {
    cwd: ROOT,
    timeout: LIMIT_MS,
    encoding: "utf8",
  });
  const res = [],
    add = (name, ok, detail) => res.push({ name, ok, detail });
  add(
    "the planner returns for a target it cannot address",
    !r.error && r.status === 0,
    r.error && r.error.code === "ETIMEDOUT"
      ? "it did not return within " +
          LIMIT_MS / 1000 +
          " seconds: the search never settles"
      : "exit " + r.status + (r.stderr ? ": " + r.stderr.split("\n")[0] : ""),
  );
  let out = null;
  try {
    out = JSON.parse((r.stdout || "").trim());
  } catch (e) {
    out = null;
  }
  add(
    "the unit is left unplanned rather than given a wrong plan",
    !!out && out.planned === false,
    out ? "planned: " + out.planned : "no answer from the planner",
  );
  return res;
}

/**
 * Print what the run found and answer with the exit code.
 * @param {{name: string, ok: boolean, detail: string}[]} res
 * @returns {number} 1 when anything failed
 */
function report(res) {
  let bad = 0;
  for (const c of res) {
    console.log((c.ok ? "ok   " : "FAIL ") + c.name + " :: " + c.detail);
    if (!c.ok) bad++;
  }
  return bad ? 1 : 0;
}

/**
 * The run: check the planner in a child and report it.
 * @param {{spawn?: Function}} [o]
 * @returns {number} the exit code
 */
function main(o = {}) {
  return report(check(o.spawn));
}

if (require.main === module) process.exit(main({}));

module.exports = { check, main, report };
