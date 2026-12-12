#!/bin/sh
# Runs one command with the fetched binaries on PATH, bootstrapping them first if needed.
# The npm scripts use this, so every check can be run on its own from a clean clone.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
export PATH="$root/.tools/bin:$PATH"
node tools/bootstrap.js --quiet
exec "$@"
