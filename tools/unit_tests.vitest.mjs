// The unit tests under vitest, for Stryker's perTest coverage.
//
// The tests themselves are not rewritten: tools/unit_tests.js registers each one through its own
// t(name, fn), and this file hands that function vitest's test(). One definition, two runners:
// `node tools/unit_tests.js` still runs the whole suite the way it always has, and this file runs
// the same list under vitest so a mutation run can ask which test covers which line.
//
// Run: npx vitest run --config vitest.config.mjs
//
// Why no coverage shard runs this file (decided 28 December 2026, not an oversight): it is 27
// statements of adapter, and the only way to reach them is a real vitest run - vitest.config.mjs
// includes this file and nothing else - which is a second full pass of the unit suite that
// tools/coverage.sh already runs under plain node in core-a. The gate reads it at 0 and stays
// there on purpose: a shard added to move the number would be a permanent cost for a figure.
//
// What changes the decision: per-test selection is currently OFF in the weekly mutation run,
// because the suite loads site code through fs.readFileSync and vm, so there is no import graph
// for vitest --related to walk and the runner exits with "No tests were executed" (run
// 52127377901, written up in mutation-weekly.yml). This file exists for that per-test selection.
// When it comes back on, the shard comes with it, and this note is the trigger.
import { test } from "vitest";

// Three of these tests are heavy by design, and vitest's 30 s default is shorter than they need on
// a shared runner. Measured in a plain node run of this same suite on 28 December 2026, all three
// passing: the scripted playthrough over every documented option 29.7 s, the selftest over every
// check 21.8 s, and the borders layer 3.0 s that took longer than 30 s on the runner. The ceiling
// was what was wrong, not the tests - so they get their own limits, and every other test keeps the
// default, which is what makes a test that really hangs still fail at 30 s instead of hiding.
const SLOW = [
  [/^scripted playthrough: every documented option/, 120000],
  [/^selftest: each system check names its own fault/, 90000],
  [/^the borders layer holds the modern world/, 90000],
];

const timeoutFor = (name) =>
  (SLOW.find(([pattern]) => pattern.test(name)) || [])[1];

globalThis.__vitestTest = (name, fn) => test(name, fn, timeoutFor(name));
await import("./unit_tests.js");
