// The weekly mutation run's config.
//
// Renamed from stryker.weekly.json on 28 December 2026 because this file has to carry the reason
// each area is in it, and the .json reader is JSON.parse (config-reader.js:80), which cannot hold a
// comment. Issue #92 carries the routes back to the whole code tree.

export default {
  testRunner: "vitest",

  // The runner selects tests with vitest related by default. This suite has no import graph to
  // walk (it loads site code with fs.readFileSync and vm), so related mode finds no test file
  // and the runner refuses to run a mutant at all: "Vitest failed to find test files related to
  // mutated files" and then "No tests were found" (runs 52148271812 and 52148319737). The
  // option is the runner's own, verified against the pinned @stryker-mutator/vitest-runner
  // 10.2.0: vitest.related, a boolean, default true, additionalProperties false.
  vitest: { related: false },

  // Off on purpose, and this is the whole reason the list below is small. Per-test selection needs
  // an import graph: Stryker asks the runner which tests cover a line. The suite loads site code
  // with fs.readFileSync and vm (tools/unit_tests.js), so nothing imports anything, the runner
  // finds no related test, and the run exits with "No tests were executed" (run 52127377901).
  // With analysis off every mutant runs the whole suite instead: 262 tests, 78.4s on the
  // development box, against a 180 minute window.
  coverageAnalysis: "off",

  mutate: [
    // The world's rule table: what a tile yields, what a move costs, what a border does. Every rule
    // the game enforces passes through this file, and the suite reads it directly.
    "site/world-rules.js",

    // Realm naming, the ring geometry and the heap: small pure functions the suite exercises line
    // by line, so a survivor here is a real gap rather than an unreachable string.
    "site/realm-name.js",
    "site/geo-ring.js",
    "site/sim-heap.js",

    // Switching a world: the seam between the loaded world and the drawn one. Small enough that
    // the file fits the window, and reached by the suite's own world tests.
    "site/world-switch.js",
  ],

  // Four workers, the runner's core count. The window holds roughly 550 mutants at this width;
  // the five files above are about 350 by the estimate in the commit that added them, which is
  // the margin that keeps the job from timing out and returning nothing.
  concurrency: 4,
  timeoutMS: 60000,

  // Stryker's initial test run gets five minutes by default, and five is not enough here: the whole
  // suite took 123.45 s as one process on the runner (run 52532214798), and the dry run starts four
  // of them at once, so shard 15 of run 52869817608 was killed with "Initial test run timed out!"
  // after five minutes without naming a test - which reads like a broken tree and is not one. This
  // is the budget for one pass of the suite under that contention, with room to spare; it does not
  // relax any test's own limit, which is set in tools/unit_tests.vitest.mjs.
  //
  // Twenty, not fifteen, and the number is measured rather than padded: on a four-core runner the
  // suite is 123 s as one process and the dry run starts four of them (run 52924157179, whose
  // coverage shard logged "4 core(s), load before 1.50" and one vitest child), so five times the
  // single-process time is a quarter of an hour before anything unexpected happens. The heaviest
  // tests' own ceilings are in tools/unit_tests.vitest.mjs and are sized from that run's per-test
  // times.
  dryRunTimeoutMinutes: 20,
  reporters: ["clear-text", "json"],
  jsonReporter: {
    fileName: "reports/mutation/weekly.json",
  },

  // Report-only: a survivor is a finding for the issue, never a red build.
  thresholds: {
    high: 100,
    low: 100,
    break: null,
  },
};
