#!/usr/bin/env sh
# The shard guard's own tests: the three states a shard can leave behind, and what the checker says
# about each. A guard that cannot tell "reached the end" from "stopped early" would pass every
# shard, which is the failure it exists to catch.
#
#   sh tools/shard_reached_check_tests.sh
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
failed=0
ok() { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1" >&2; failed=1; }

# 1. A shard that reached its last line passes, and says so.
printf 'core-d\n' > "$dir/core-d.reached-last-line"
out=$(NODE_V8_COVERAGE="$dir" sh "$here/shard_reached_check.sh" core-d 2>&1) && \
  [ "$out" = "shard core-d reached its last line" ] && \
  ok "a shard that reached its last line passes" || bad "a finished shard did not pass: $out"

# 2. A shard that stopped early fails, and names the command it stopped at.
rm "$dir/core-d.reached-last-line"
printf "node tools/build_tools_tests.js\n" > "$dir/core-d.stopped-at"
if out=$(NODE_V8_COVERAGE="$dir" sh "$here/shard_reached_check.sh" core-d 2>&1); then
  bad "a shard that stopped early passed"
else
  case "$out" in
    *"stopped before its last line, at: node tools/build_tools_tests.js") \
      ok "a shard that stopped early fails and names the command" ;;
    *) bad "the guard did not name the command: $out" ;;
  esac
fi

# 3. A shard that left nothing at all fails, and says it recorded no command.
rm "$dir/core-d.stopped-at"
if out=$(NODE_V8_COVERAGE="$dir" sh "$here/shard_reached_check.sh" core-d 2>&1); then
  bad "a shard that left no marker passed"
else
  case "$out" in
    *"stopped before its last line, and recorded no command") \
      ok "a shard that left no marker fails and says so" ;;
    *) bad "the guard said something else for no marker: $out" ;;
  esac
fi

[ "$failed" -eq 0 ] && echo "shard guard: every case behaved"
exit "$failed"
