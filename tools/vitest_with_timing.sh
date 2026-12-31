#!/usr/bin/env bash
# The suite under vitest, with the numbers a per-test ceiling has to be sized from.
#
# Why this exists: the mutation run's dry run starts four test-runner processes, each running this
# same suite, and a test that takes 9 s alone has been seen to pass 120 s there. Sizing a ceiling
# from that needs three things the run's log did not carry: the runner's own per-test times, how
# many cores it has, and how many processes vitest itself forks - because four Stryker runners are
# four times whatever vitest does inside one of them, and a ceiling sized as if it were four is
# wrong if vitest forks a worker per test file as well (31 December 2026).
#
# Run: sh tools/vitest_with_timing.sh   (from the repository root; NODE_V8_COVERAGE passes through)
set -u
echo "vitest timing: $(nproc) core(s), load before $(cut -d' ' -f1-3 /proc/loadavg)"
npx vitest run --config vitest.config.mjs --reporter=verbose &
run=$!
peak=0
while kill -0 "$run" 2>/dev/null; do
  # The processes vitest started: its own children, counted, so the peak says how wide the run
  # really is rather than how wide the config says it is.
  n=$(ps -eo ppid= 2>/dev/null | awk -v p="$run" '$1 == p' | wc -l)
  [ "$n" -gt "$peak" ] && peak="$n"
  sleep 1
done
wait "$run"
status=$?
echo "vitest timing: children at peak $peak, load after $(cut -d' ' -f1-3 /proc/loadavg)"
exit "$status"
