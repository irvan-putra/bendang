// The unit tests under vitest, for Stryker's perTest coverage.
//
// The tests themselves are not rewritten: tools/unit_tests.js registers each one through its own
// t(name, fn), and this file hands that function vitest's test(). One definition, two runners:
// `node tools/unit_tests.js` still runs the whole suite the way it always has, and this file runs
// the same list under vitest so a mutation run can ask which test covers which line.
//
// Run: npx vitest run --config vitest.config.mjs
//
// Why a coverage shard runs this file (decided 28 December 2026, revised the same day): it is 39
// statements of adapter, and while nothing ran it under coverage the gate read all 39 at 0 by
// decision rather than by gap. That is the one thing a gate must not do - a file below 100 has to
// mean something is unmeasured, not that we agreed not to look. The shard is one line in
// tools/coverage.sh, next to the suite's other runner, and the cost is one more pass of this suite;
// the added wall time on CI is recorded on the bendang issue rather than guessed here.
//
// The pass is also the only place these lines can be reached: vitest.config.mjs includes this file
// and nothing else, so nothing but a real vitest run ever loads it.
//
// Per-test selection itself is still off in the weekly mutation run, for a reason that is not this
// shard's: the suite loads site code through fs.readFileSync and vm, so there is no import graph
// for vitest --related to walk and the runner exits with "No tests were executed" (run 52127377901,
// written up in mutation-weekly.yml). This file exists for that per-test selection; the coverage
// pass above does not wait for it.
import { test } from "vitest";

// Three of these tests are heavy by design, and vitest's 30 s default is shorter than they need on
// a shared runner. Measured in a plain node run of this same suite on 28 December 2026, all three
// passing: the scripted playthrough over every documented option 29.7 s, the selftest over every
// check 21.8 s, and the borders layer 3.0 s that took longer than 30 s on the runner. The ceiling
// was what was wrong, not the tests - so they get their own limits, and every other test keeps the
// default, which is what makes a test that really hangs still fail at 30 s instead of hiding.
//
// 31 December 2026: two more tests timed out at the default 30 s inside a mutation run's dry run
// (shards 10 and 13 of run 52869817608), and the playthrough timed out again at its own 120 s
// (shard 17). Measured in a plain vitest run of this same suite on one core: the world tiles check
// 4.7 s, the sea crossings check 9.0 s, the playthrough 25.4 s. So none of them is slow on its own,
// and the ceiling that failed is wall clock, not cost: Stryker starts four test runner processes
// ("Creating 4 test runner process(es)" in that run's log) and they share one runner, so a test
// that takes 9 s alone can pass 30 s there. The limits below are sized from that: 120 s is 13x the
// world tiles check and 4x the point at which it failed, 120 s is 13x the sea crossings check, and
// 300 s is 12x the playthrough. The whole suite, one process, measured 123.45 s on the runner in
// run 52532214798, which is why the dry run needs its own budget as well (stryker.weekly.mjs).
//
// This is a ceiling sized from a measurement, not a timeout raised to get green: every test not in
// this list keeps the 30 s default, so a test that really hangs still fails at 30 s. The deeper fix
// - these checks rebuild the world in every test that asks for it, so a shared load would cut all
// three - is a refactor with its own risk and is not done here.
const SLOW = [
  [/^scripted playthrough: every documented option/, 300000],
  [/^selftest: each system check names its own fault/, 90000],
  [/^the borders layer holds the modern world/, 90000],
  [/^world tiles: counts, neighbour lists and the adjacency check/, 120000],
  [/^sea crossings: land pieces and gaps are measured/, 120000],
];

const timeoutFor = (name) =>
  (SLOW.find(([pattern]) => pattern.test(name)) || [])[1];

globalThis.__vitestTest = (name, fn) => test(name, fn, timeoutFor(name));
await import("./unit_tests.js");
