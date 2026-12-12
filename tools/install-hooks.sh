#!/bin/sh
# Points git at the hooks in this repo, so a fresh clone gets them from npm install.
# An existing core.hooksPath is left alone: someone else's hooks are not ours to overwrite.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
[ -d .git ] || exit 0
have=$(git config --get core.hooksPath || true)
if [ -z "$have" ] || [ "$have" = "tools/hooks" ]; then
  git config core.hooksPath tools/hooks
  echo "git hooks: tools/hooks"
else
  echo "git hooks: core.hooksPath is already $have, so the bendang hook was not installed"
fi
