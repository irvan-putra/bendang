#!/usr/bin/env bash
# The coverage gate: everything this repository ships, measured by both runners, at 100%.
#
# The gate itself is tools/coverage_gate.py, because it reads two runners' reports and prints two
# figures from one place: c8's JSON over the V8 data the node processes wrote, and coverage.py's
# JSON over what pytest wrote. This shell entry stays because tools/coverage.sh,
# tools/coverage_merge.sh and CI already call it, and green has to mean the same thing everywhere.
#
# It reads coverage data; it does not produce it. Run tools/coverage.sh (or a CI merge) first, and
# the pytest task for the Python half.
set -e
cd "$(dirname "$0")/.."
exec python3 tools/coverage_gate.py "$@"
