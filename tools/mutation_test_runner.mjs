// The runner the mutation harness's own test files share.
//
// Both files drive a harness whose failure path is only reachable by failing a test, so each needs
// the same three pieces: a test that answers instead of throwing, a count, and a summary line. They
// carried a copy each, and jscpd counted the copies as a clone - 0.11% of the tree over a 0%
// threshold, which is a red checks job for a duplicated test runner (31 December 2026). One
// definition, imported by both.
//
// Run: imported, not run.

/**
 * Run a test body and answer what it did rather than throwing.
 * @param {string} name the test's name
 * @param {() => any} fn the test
 * @returns {{ok: boolean, line: string}} the line to print, and whether it held
 */
export const outcome = (name, fn) => {
  try {
    fn();
    return { ok: true, line: "ok   " + name };
  } catch (e) {
    return { ok: false, line: "FAIL " + name + ": " + e.message };
  }
};

/** How many failures one result is. */
export const count = (result) => (result.ok ? 0 : 1);

/** The line a file ends on: how many failed, or that none did. */
export const summary = (bad) => (bad ? bad + " failed" : "all passed");

/**
 * Set the exit code from the failures, answering the same number.
 * @param {number} bad how many tests failed
 * @param {(code: number) => void} set how to set it, so a test can watch the value
 * @returns {number} the failures
 */
export const finish = (bad, set = (code) => (process.exitCode = code)) => {
  if (bad) set(1);
  return bad;
};

// The failures so far, kept here rather than in each file: a file that kept its own counter and
// forgot to add to it would print "all passed" over a failing test, which is the one thing a test
// runner must never do.
let failed = 0;

/**
 * A test in one of those files: run it, print its line, count it.
 * @param {string} name the test's name
 * @param {() => any} fn the test
 * @returns {number} the failures so far
 */
export const t = (name, fn) => {
  const result = outcome(name, fn);
  console.log(result.line);
  failed += count(result);
  return failed;
};

/** How many tests have failed so far. */
export const failures = () => failed;
