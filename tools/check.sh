#!/bin/sh
# Every check the Code checks job runs, in the order it runs them, as the task list in
# mise.toml. One entry point on a laptop and in CI: `mise run check`.
#
# Each step is a task of its own, so `mise run check:python` runs that step alone, and the task
# runs it through tools/run.sh, which puts the Python test venv on PATH and builds it on first use.
#
# The tools come from mise.toml at the versions mise.lock records (node, python, ruff, pyright,
# yamllint, actionlint, shellcheck, gitleaks, lychee), which is what makes a local run and a CI
# run the same run. The versions are printed first so the two logs can be compared line for line.
#
# What this does NOT run: the JavaScript coverage slices. Those are their own jobs in CI because
# they cost minutes, and the gate over them runs in coverage-report. `mise run coverage` is the
# same thing here.
#
# Every step runs even when one fails, and the failures are listed together at the end: a run that
# stopped at the first red measured nothing after it. On 7c68cf5 the format check failed two thirds
# down and about twenty later steps never ran, including the version guard, the first-view peak
# states and the link checks, so that run said nothing about them (Irvan, 2026-12-27). The cost is
# that a red run now takes about as long as a green one instead of stopping early.
set -u
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"

if ! command -v mise >/dev/null 2>&1; then
  echo "check: mise is not on PATH; it is what installs the pinned tools (see README, What runs)" >&2
  exit 1
fi
if [ ! -x node_modules/.bin/eslint ]; then
  echo "check: node_modules is missing; run 'mise run setup' once first" >&2
  exit 1
fi

node tools/bootstrap.js --quiet || {
  echo "check: tools/bootstrap.js failed, so no step could be trusted to run" >&2
  exit 1
}
sh tools/versions.sh || exit 1

failed=""
step() {
  name=$1
  shift
  echo "== $name"
  if mise run --quiet "$@"; then
    return 0
  fi
  failed="$failed
  $name"
  echo "!! $name failed; the checks after it still run, and the summary at the end names it" >&2
}

# What this suite covers, said in its own output: one guard, not both. The interface playthrough
# (tools/playthrough_check.js) drives the real page through jsdom, which this box does not have, so
# it runs in CI on the Golden-path walk workflow only. A green run here is the rules-core guard.
echo "guards: this suite runs the rules-core golden walk (tools/golden_gate_check.js); the interface playthrough (tools/playthrough_check.js) runs in CI only"
step "Script order" check:order
step "Module map" check:module_map
step "Lint" check:lint
step "HTML check" check:html
step "CSS check" check:css
step "Markdown check" check:markdown
step "Spell check" check:spell
step "Licence check" check:licences
step "Dead code check" check:dead_code
step "Coverage wiring" check:coverage_wiring
step "Duplication check" check:duplication
step "Dependency audit" check:audit
step "Personal-data check" check:pii
step "Accessibility check" check:a11y
step "Property-based run over the site" check:bombadil
step "Visual check" check:visual
step "Mutation check" check:mutation
step "Python check" check:python
step "Python tests with 100% coverage" check:pytest
step "Workflow and YAML check" check:yaml
step "Mise lock" check:locked
step "Version guard" check:version
step "Page references" check:page_refs
step "Anchors" check:anchors
step "Card dependencies" check:history_deps
step "Succession map" check:successions
step "Succession map layout" check:succession_layout
step "Credits links point outward" check:credits_links
step "A holding's star inside its ring" check:star_rings
step "Documented-place labels" check:mark_labels
step "Expedition rows that cannot be taken" check:expedition_gate
step "Local link check" check:links
step "Secret scan" check:secrets
step "Format check" check:format
step "Type check" check:types
step "Data build drift" check:drift
step "Status notes are dated" check:status_notes
step "First view peak states" check:first_view
step "Picker lines against the data" check:intro_claims
step "Plain names in review pages" check:plain_names
step "Every review page's decision" check:decisions
step "One stylesheet, no page copies" check:shared_css
step "Table cells carry their headers" check:table_labels
step "The claim numbers page and the press card" check:claim_reference
step "Every tile yields above zero" check:yield_floor
step "The travel note's days drawing is the voyage table's" check:expedition_panel
step "The far-settlement drawings are the game's numbers" check:far_panels
step "The ArchaeoGLOBE layer holds its rules" check:archaeoglobe
step "The committed layer is what the builder writes" check:archaeoglobe_builder
step "The realm and card data hold their invariants" check:data_invariants
step "The page's edges, in one boot" check:page_edges
step "The build tools' destinations" check:build_tools
step "The shard guard names a shard that stopped" check:shard_guard
step "The yields read the layer" check:archaeoglobe_yields
step "Border layer covers every year" check:borders
step "The border layer's figures and its attribution" check:border_record

if [ -n "$failed" ]; then
  echo "checks failed:$failed" >&2
  echo "each one's own output is above, under its == line" >&2
  exit 1
fi
echo "all checks passed (the JavaScript coverage gate runs separately: mise run coverage)"
