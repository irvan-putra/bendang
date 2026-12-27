#!/usr/bin/env bash
# The one c8 report over every coverage slice: point NODE_V8_COVERAGE at a directory holding
# the V8 files from all the slices (the CI job downloads each slice's artifact into it) and this
# prints the same table tools/coverage.sh prints, over the same processes.
# c8 is a dev dependency, so it is called from node_modules/.bin: this script is run directly by
# CI rather than through npm, which is what puts that directory on PATH.
set -e
cd "$(dirname "$0")/.."
export NODE_V8_COVERAGE="${NODE_V8_COVERAGE:-coverage/tmp}"
./node_modules/.bin/c8 report --reporter=text
# The table above cuts every line list off at the width of a terminal, so a file with many open
# branches hides most of them behind an ellipsis. This prints the same lists in full, one file per
# line, which is what a person needs to pick the next arm to cover. It runs from -e rather than a
# file of its own so it adds nothing to the coverage it is reporting on.
# The summary as well as the map: the map is what the open-branch lists below are read from, and
# the summary is the one file that carries a total for every counter, lines included. The record
# step reads the summary, so a run's history point has all four figures.
./node_modules/.bin/c8 report --reporter=json --reporter=json-summary --report-dir=coverage/json > /dev/null
node -e '
const fs = require("fs");
const d = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
for (const [file, v] of Object.entries(d)) {
  const lines = new Set();
  for (const [id, counts] of Object.entries(v.b)) {
    const map = v.branchMap[id];
    counts.forEach((c, i) => {
      if (c) return;
      const loc = (map.locations && map.locations[i]) || map.loc;
      lines.add(loc.start.line);
    });
  }
  if (!lines.size) continue;
  const name = file.replace(/^.*\/(site|tools)\//, "$1/");
  console.log("open branches " + name + ": " + [...lines].sort((a, b) => a - b).join(","));
}
' coverage/json/coverage-final.json 2>/dev/null || true
# The gate over the named list, on the same data: a skipped slice is absent, and a file that
# drops below 100 fails here.
bash tools/coverage_gate.sh
