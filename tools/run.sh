#!/bin/sh
# Runs one command with the Python test venv on PATH, building it first if it is missing.
# The tool versions themselves come from mise.toml: `mise run check` is the entry point that puts
# them on PATH, and tools/check.sh runs every step through this file so a single step works on its
# own from a clean clone too.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
export PATH="$root/.tools/venv/bin:$PATH"
node tools/bootstrap.js --quiet
exec "$@"
