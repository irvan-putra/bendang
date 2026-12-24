#!/bin/sh
# Fails when no tracked file matches the given git pathspecs.
# A check that takes its file list from `git ls-files` would otherwise pass having looked at
# nothing as soon as a pathspec stops matching. An empty list is an error here, never a pass.
# Run it in front of the check it guards, in the same npm script.
set -e
files=$(git ls-files "$@")
if [ -z "$files" ]; then
  echo "have_files: no tracked files match: $*" >&2
  exit 1
fi
