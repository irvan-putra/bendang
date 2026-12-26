// The pieces two test files of the same shape both need: the failure arms of a runner, and the
// two answers a checker's own report has to give. One definition each, so a test of a runner and
// a test of a report cannot say two different things about the same arm.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

/**
 * Run something that prints, and collect what it said instead of showing it. The two streams a
 * checker writes to are captured, and put back however the run ends.
 * @param {() => Promise<number>} fn the run, answering its exit code
 * @returns {Promise<{code: number, said: string[]}>} the code it came back with, and its lines
 */
async function quiet(fn) {
  const said = [];
  const log = console.log,
    err = console.error;
  console.log = (m) => said.push(m);
  console.error = (m) => said.push(m);
  try {
    return { code: await fn(), said };
  } finally {
    console.log = log;
    console.error = err;
  }
}

/**
 * A temporary folder holding one file, handed to a test and removed after it, whether the test held
 * or threw. `prefix` names the folder so a run that leaves one behind says which tool made it.
 * @param {string} prefix the folder's own prefix
 * @param {string} name the file's name inside the folder
 * @param {string} body what to write into that file
 * @param {(dir: string, file: string) => Promise<any>} fn the test's own work
 */
async function tempFile(prefix, name, body, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const file = path.join(dir, name);
  fs.writeFileSync(file, body);
  try {
    return await fn(dir, file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * A test file's runner: the counts it keeps, and a test that prints its own line, naming the reason
 * it did not hold. A value rather than a branch inside the runner, so a test that throws on purpose
 * can drive the runner's own failure line (see `failureArms`). `finish` prints the file's total and
 * exits on it, which is the last line of every test file of this shape.
 * @returns {{counts: {pass: number, fail: number}, t: (name: string, fn: Function) => Promise<void>, finish: () => void}}
 */
function runner() {
  const counts = { pass: 0, fail: 0 };
  const t = async (name, fn) => {
    let reason = "";
    try {
      await fn();
    } catch (e) {
      reason = (e instanceof Error && e.message) || "it threw";
    }
    if (reason) {
      counts.fail++;
      console.log("FAIL " + name + ": " + reason);
    } else {
      counts.pass++;
      console.log("ok   " + name);
    }
  };
  const finish = () => {
    console.log(counts.pass + " passed, " + counts.fail + " failed");
    process.exit(Math.min(counts.fail, 1));
  };
  return { counts, t, finish };
}

/**
 * Drive a runner's own failure line with two tests that throw, one an Error and one a bare value,
 * and check the two lines it printed and the two counts it moved. The counts are put back
 * afterwards, so a deliberate failure is not counted in the file's own total. `t` may be sync or
 * async: an await on a sync runner's answer costs nothing.
 * @param {(name: string, fn: Function) => any} t
 * @param {{pass: number, fail: number}} counts
 */
async function failureArms(t, counts) {
  const before = { pass: counts.pass, fail: counts.fail };
  const said = [];
  const log = console.log;
  console.log = (...a) => said.push(a.join(" "));
  try {
    await t("a test that throws on purpose", () => {
      throw new Error("deliberate");
    });
    // A test can throw something that is not an error at all, and the runner still has to name it.
    await t("a test that throws a bare reason on purpose", () => {
      // eslint-disable-next-line no-throw-literal
      throw "a bare reason";
    });
  } finally {
    console.log = log;
  }
  assert.strictEqual(counts.fail, before.fail + 2);
  assert.strictEqual(counts.pass, before.pass);
  assert.ok(
    said.some((l) =>
      /^FAIL a test that throws on purpose: deliberate$/.test(l),
    ),
  );
  assert.ok(
    said.some((l) =>
      /^FAIL a test that throws a bare reason on purpose: it threw$/.test(l),
    ),
  );
  counts.fail = before.fail;
  counts.pass = before.pass;
}

/**
 * The two answers a checker's own report has to give: a failing check named and exiting one, and a
 * clean run saying how many passed. `clean` is the sentence the clean run has to print.
 * @param {Function} report the checker's report function
 * @param {string} clean
 * @param {(name: string, cond: boolean) => void} ok the caller's own assertion
 */
function reportArms(report, clean, ok) {
  const named = [];
  let code = null;
  report(
    ["a check"],
    3,
    (m) => named.push(m),
    (c) => (code = c),
  );
  ok("a failed check is named", named[0] === "[FAIL] a check");
  ok("a failed check exits 1", code === 1);
  const passing = [];
  report(
    [],
    3,
    (m) => passing.push(m),
    (c) => void c,
  );
  ok("a clean run says how many passed", passing[0] === clean);
}

module.exports = { failureArms, quiet, reportArms, runner, tempFile };
