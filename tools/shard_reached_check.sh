#!/usr/bin/env sh
# Did a coverage shard reach its last line?
#
# Each shard in tools/coverage_part.sh writes <part>.reached-last-line at the end of its list and
# <part>.stopped-at when a command fails. A shard that exits early - because one command above it
# failed under `set -e` - silently takes the rest of its list with it: that is how
# build_tools_tests.js stayed red in core-d behind status_notes_check (28 December 2026). The
# workflow runs this after every slice, so a short list is loud and names the line it stopped at.
#
#   NODE_V8_COVERAGE=coverage/tmp sh tools/shard_reached_check.sh core-d
#
# Exits 0 only when the shard reached its last line.
set -eu
part="${1:?usage: shard_reached_check.sh <part>}"
dir="${NODE_V8_COVERAGE:-coverage/tmp}"
if [ -f "$dir/$part.reached-last-line" ]; then
  echo "shard $part reached its last line"
  exit 0
fi
if [ -f "$dir/$part.stopped-at" ]; then
  echo "shard $part stopped before its last line, at: $(cat "$dir/$part.stopped-at")" >&2
else
  echo "shard $part stopped before its last line, and recorded no command" >&2
fi
exit 1
