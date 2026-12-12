#!/bin/sh
# Every check the Code checks job runs, in the order it runs them, with the same pinned tools.
# Stops at the first failure and prints the step name CI prints, so a push is never the first
# time the whole set runs.
#
# The toolchain: tools/bootstrap.js fetches gitleaks and lychee at their pinned versions and
# installs the Python tools from requirements-dev.txt into .tools/venv, which is the same list
# CI installs, so there is one list and not two.
#
# What this does NOT run: the JavaScript coverage slices. Those are their own jobs in CI because
# they cost minutes, and the gate over them runs in coverage-report. Run `bash tools/coverage.sh`
# for the same thing here; it ends with the same gate.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
export PATH="$root/.tools/bin:$root/.tools/venv/bin:$PATH"
node tools/bootstrap.js --quiet

step() {
  name=$1
  shift
  echo "== $name"
  "$@"
}

step "Script order" npm run --silent order
step "Lint" npm run --silent lint
step "HTML check" npm run --silent html
step "CSS check" npm run --silent css
step "Markdown check" npm run --silent markdown
step "Python check" npm run --silent python
step "Python tests with 100% coverage" npm run --silent pytest
step "Workflow and YAML check" npm run --silent yaml
step "Local link check" npm run --silent links:local
step "Secret scan" npm run --silent secrets
step "Format check" npm run --silent format
step "Type check" npm run --silent types
step "Note links" npm run --silent notelinks
step "Data build drift" npm run --silent drift
step "Size budget" npm run --silent size

echo "all checks passed (the JavaScript coverage gate runs separately: bash tools/coverage.sh)"
