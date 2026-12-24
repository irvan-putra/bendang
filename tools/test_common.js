// The pieces two test files of the same shape both need: the failure arms of a runner, and the
// two answers a checker's own report has to give. One definition each, so a test of a runner and
// a test of a report cannot say two different things about the same arm.
const assert = require("assert");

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

module.exports = { failureArms, reportArms };
