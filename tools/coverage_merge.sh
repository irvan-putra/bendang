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
# The gate over the named list, on the same data: a skipped slice is absent, and a file that
# drops below 100 fails here.
bash tools/coverage_gate.sh
