#!/bin/sh
# Prints the version of every tool the check uses, so a local run and a CI run can be compared
# line for line. A difference here is a push that fails after a green laptop run, which is the
# thing this file exists to catch: the seven red runs of 13 December 2026 were all a tool that was
# one version different from the one on the laptop.
#
# Run it on its own with `mise run versions`; `mise run check` prints the same list first.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
export PATH="$root/.tools/venv/bin:$PATH"

say() {
  printf '%-12s %s\n' "$1" "$2"
}

# The first number on the line, for the tools whose --version says more than the version.
first_number() {
  tr ' ' '\n' | grep -E '^v?[0-9]+\.[0-9]+\.[0-9]+' | head -1 | sed 's/^v//'
}

say mise "$(mise --version | awk '{print $1}')"
say node "$(node --version | sed 's/^v//')"
say npm "$(npm --version)"
say python "$(python3 -c 'import sys; print("%d.%d.%d" % sys.version_info[:3])')"
say ruff "$(ruff --version | first_number)"
say pyright "$(pyright --version 2>/dev/null | first_number)"
say yamllint "$(yamllint --version 2>&1 | first_number)"
say actionlint "$(actionlint --version | first_number)"
say shellcheck "$(shellcheck --version | awk '/^version:/ {print $2}')"
say gitleaks "$(gitleaks version | first_number)"
say lychee "$(lychee --version | first_number)"
say typos "$(typos --version | first_number)"
say pytest "$(python3 -m pytest --version 2>&1 | first_number)"
say coverage "$(coverage --version | first_number)"
say prettier "$(node_modules/.bin/prettier --version)"
say eslint "$(node_modules/.bin/eslint --version | sed 's/^v//')"
