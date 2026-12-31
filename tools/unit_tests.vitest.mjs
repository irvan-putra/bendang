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

// The heavy tests, and the numbers their ceilings come from.
//
// vitest's default is 30 s. Three tests were given their own limits on 28 December 2026 because
// they are heavy by design, two more on 31 December because a mutation run's dry run timed out on
// them at the default, and the ceilings were wrong both times for the same reason: they were sized
// from a box that is not the runner.
//
// So they are sized from the runner now. Measured by the coverage shard on a runner with four
// cores, one vitest process, load 1.50 (run 52924157179, job 163851130346):
//
//   scripted playthrough   34.5 s
//   selftest               31.0 s
//   sea crossings          14.7 s
//   world tiles            12.3 s
//   world move              2.5 s
//   world rules             2.4 s
//
// The same suite on a one-core development box reads 25.4, 21.8, 9.0 and 4.7 s for the first
// four, so the runner is 1.3 to 2.6 times slower per test and is not oversubscribed by core count.
// Yet the dry run, which starts four test-runner processes, has twice timed out a test that costs
// 9-15 s alone: shard 13 of run 52908093307 reported "Test timed out in 120000ms" for the sea
// crossings check, which is more than eight times its own measured cost. Whatever that factor is -
// a shared runner's throttling is the likeliest - it is above four and below ten, and the ceilings
// below are the runner's measured times times ten, rounded up, so each one is above the worst
// factor actually observed rather than a number that sounded generous.
//
// Every test not in this list keeps the 30 s default, so a test that really hangs still fails at
// 30 s. The heavier fix - these checks rebuild the world in every test that asks for it - is a
// refactor, and one attempt at a cheaper check was reverted because it stopped catching a fault
// the broken-world fixture plants.
const SLOW = [
  [/^scripted playthrough: every documented option/, 360000],
  [/^selftest: each system check names its own fault/, 360000],
  [/^sea crossings: land pieces and gaps are measured/, 180000],
  [/^world tiles: counts, neighbour lists and the adjacency check/, 180000],
  [/^the borders layer holds the modern world/, 90000],
];

const timeoutFor = (name) =>
  (SLOW.find(([pattern]) => pattern.test(name)) || [])[1];

globalThis.__vitestTest = (name, fn) => test(name, fn, timeoutFor(name));
await import("./unit_tests.js");
