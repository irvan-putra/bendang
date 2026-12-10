#!/usr/bin/env node
// Whole games through the real interface: the realm's link in the bar starts the game, then the
// first open option on every card and Advance in between, to 2023. Checks the era order, the end
// state against a recorded snapshot, and that the same clicks at two different wall clocks end in
// the same save. It shares the page harness's boot code but runs in its own process, so the heap
// stays small; tools/coverage.sh runs both under the same NODE_V8_COVERAGE.
// Run: node tools/playthrough_check.js
process.env.PLAYTHROUGH = "1";
require("./page_harness.js");
