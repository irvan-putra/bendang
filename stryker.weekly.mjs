// The weekly mutation run's config.
//
// Renamed from stryker.weekly.json on 28 December 2026 because this file has to carry the reason
// each area is in it, and the .json reader is JSON.parse (config-reader.js:80), which cannot hold a
// comment. Issue #92 carries the routes back to the whole code tree.

export default {
  testRunner: "vitest",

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
