#!/usr/bin/env bash
# The one c8 report over every coverage slice: point NODE_V8_COVERAGE at a directory holding
# the V8 files from all the slices (the CI job downloads each slice's artifact into it) and this
# prints the same table tools/coverage.sh prints, over the same processes.
set -e
cd "$(dirname "$0")/.."
export NODE_V8_COVERAGE="${NODE_V8_COVERAGE:-coverage/tmp}"
c8 report --reporter=text
