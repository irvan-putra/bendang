#!/usr/bin/env bash
# The coverage gate: a named list of tools that must stay at 100% of lines, branches, functions
# and statements. Everything else in tools is reported, and the site is reported, never gated.
#
# Why a named list rather than all of tools: the rest of tools sits between 70% and 99% today,
# and a threshold set at today's number would record that state as acceptable. The list grows
# file by file as tests land; the day it holds every file in tools, the include list goes and
# the threshold covers tools without it. The site is reported and not yet gated: gating it is
# open work on issue #2, not a decision that it cannot be done.
#
# This reads the coverage data already in NODE_V8_COVERAGE; it does not produce it. Both the
# local run (tools/coverage.sh) and the CI merge (tools/coverage_merge.sh) end with it, so
# green means the same thing in both places.
set -e
cd "$(dirname "$0")/.."
export NODE_V8_COVERAGE="${NODE_V8_COVERAGE:-coverage/tmp}"
GATED=(
  tools/eslint_rules/no-inventing-fallback.js
  tools/link_check.js
  tools/check_common.js
  tools/spell_check.js
  tools/licence_check.js
  tools/dead_code_check.js
  tools/pii_check.js
  tools/audit_check.js
  tools/a11y_check.js
  tools/a11y_browser.js
  tools/page_browser.js
  tools/page_weight.js
  tools/checker_tests.js
  tools/property_tests.js
  tools/visual_check.js
  tools/mutation_check.js
  tools/build_world_yields.js
  tools/world_elev_source.js
  tools/world_common.js
  tools/test_common.js
  tools/playthrough_check.js
)
args=()
for f in "${GATED[@]}"; do args+=(--include "$f"); done
echo "== coverage gate: ${#GATED[@]} files must be at 100%"
./node_modules/.bin/c8 report "${args[@]}" --reporter=text \
  --check-coverage --lines 100 --functions 100 --branches 100 --statements 100
