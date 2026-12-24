#!/usr/bin/env node
// The ok/FAIL harness the data tests print with. One test is one call: it runs, it passes or it
// counts a failure and says why, and the caller decides the exit code from the counts. It lives
// on its own so the harness itself is a thing a test can run, including the failing half.
//   const { t, counts } = makeHarness(console.log);
function makeHarness(log) {
  const counts = { pass: 0, fail: 0 };
  function t(name, fn) {
    try {
      fn();
      counts.pass++;
      log("ok   " + name);
    } catch (e) {
      counts.fail++;
      log("FAIL " + name + ": " + (e && e.message));
    }
  }
  /** The exit code for the counts so far: a run with a failure in it fails. */
  function code() {
    return counts.fail ? 1 : 0;
  }
  return { t, counts, code };
}

module.exports = { makeHarness };
