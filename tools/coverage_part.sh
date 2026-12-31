#!/usr/bin/env bash
# One slice of the coverage run, for CI. Each slice runs exactly the commands tools/coverage.sh
# runs for that part, writes V8 coverage into NODE_V8_COVERAGE, and uploads that directory as
# an artifact; tools/coverage_merge.sh then makes the single c8 report over all of them.
# Nothing here changes what is measured: the slices together are the same set of processes.
#
# The core slice is five shards (24 December 2026). It was one job whose single step took 1148 s
# of a 1160 s job, and that job was the whole workflow's wall clock; the five shards run the same
# commands, split by how long each block actually takes (read off the run logs), so the workflow
# waits for the slowest shard instead of the sum. `core` still runs all five in order, which is
# what a laptop or a one-job run wants.
# Run: NODE_V8_COVERAGE=coverage/tmp bash tools/coverage_part.sh core|core-a|core-b|core-c|core-d|core-e|harness-main|harness-page|harness-states|harness-peakview
set -e
cd "$(dirname "$0")/.."
part="${1:?usage: coverage_part.sh core|core-a|core-b|core-c|core-d|core-e|harness-main|harness-page|harness-states|harness-peakview}"
export COVER=1 NODE_V8_COVERAGE="${NODE_V8_COVERAGE:-coverage/tmp}"
# Every shard says when it reached its last line, and records the command it stopped at when one
# fails. Under `set -e` a shard that dies early takes the rest of its list with it and the job log
# shows only the first failure: that is how build_tools_tests.js stayed red behind
# status_notes_check in core-d (28 December 2026), and how a slice can run a list that is short by
# half and still upload its artifact. tools/shard_reached_check.sh reads both files.
SHARD_STATE="${NODE_V8_COVERAGE}"
mkdir -p "$SHARD_STATE"
rm -f "$SHARD_STATE/$part.reached-last-line" "$SHARD_STATE/$part.stopped-at"
trap 'printf "%s\n" "$BASH_COMMAND" > "$SHARD_STATE/$part.stopped-at"' ERR
mkdir -p "$NODE_V8_COVERAGE"
case "$part" in
  core)
    # The whole core slice in one process tree: the five shards below, in order, through this
    # same script so there is one copy of every command.
    for shard in a b c d e; do bash "$0" "core-$shard"; done
    ;;
  core-a)
    # The unit and data tests: about 200 s of the old core slice, and the reason it is a shard
    # of its own rather than part of another.
    node tools/unit_tests.js
    # The suite's other runner: the same list registered with a runner instead of run here, and
    # the two arms only a runner reaches. No vitest is involved: the runner is a recorder.
    node tools/unit_tests_runner_tests.js
    # The same list under a real runner, which is the only way tools/unit_tests.vitest.mjs is
    # reached: the file is an adapter that exists only while vitest runs. It was in the laptop
    # run and in no slice, so CI never loaded it and the gate read it at 0 of 43 while the
    # laptop run measured it (28 December 2026).
    # --reporter=verbose: the mutation run's dry run gives each of its four test-runner processes
    # this same suite, and a per-test ceiling has to be sized from the runner's own times.
    sh tools/vitest_with_timing.sh
    # The adapter itself, run as an ordinary program with a stub vitest: vitest's own module runner
    # keeps the file out of V8's sight, so the shard above runs its 265 tests and the gate still
    # read it at 0 of 43 (28 December 2026).
    node tools/vitest_adapter_tests.js
    # The patch check and its own tests: the paths a patch names against the paths a commit
    # carries, which is how a same-size edit that never reached the commit gets caught.
    # Nothing ran either file, so the gate read both at 0 (28 December 2026).
    node tools/patch_staged_check_tests.js
    node tools/property_tests.js --self-test
# The self test's other answer: a property that cannot catch the planted fault has to say so and
# fail, or the self test has no teeth and nobody would know.
if node tools/property_tests.js --self-test-blind; then
  echo "property_tests: a blind property passed the self test" >&2
  exit 1
fi
    node tools/data_tests.js
    ;;
  core-b)
    # The standalone test and prototype pages, so their drawing code is measured as well: seven
    # runs of the same checker, about 285 s, each one its own process.
    node tools/page_smoke_check.js
    # Again with a deliberate failure, so the checker's own failure reporting is measured.
    node tools/page_smoke_check.js --self-test
    # And against pages broken on purpose, so the checker's two answers for a bad page run.
    node tools/page_smoke_check.js --fixtures
    # And asked what it would check, which is how a person finds a page by name.
    node tools/page_smoke_check.js --list > /dev/null
    # And once with a fixture the checker should not pass, so the harness's own complaint runs.
    node tools/page_smoke_check.js --fixtures-self-check
    # And once more with each check given an input that makes it stay quiet, so the sentence
    # every alarm prints is measured rather than assumed.
    node tools/page_smoke_check.js --self-test-quiet
    # A mistyped page name is answered by the checker's own self test, which runs the command and
    # asserts both the sentence and the exit code, so nothing here throws an exit code away.
    # And asked for one page by name, which is how a person works on a single page.
    node tools/page_smoke_check.js realms.html > /dev/null
    # The version label shot: its own tests drive the page script and the run through a tab that
    # answers without Chrome, and the shot is taken for real in the same Chrome the pages above use.
    node tools/version_label_shot_tests.js
    node tools/shot_common_tests.js
    node tools/version_label_shot.js index.html /tmp/bendang-cover-shot.png > /dev/null
    # The first view marker check: its tests answer the page with a tab that is not Chrome, and the
    # two runs open the real one, once over the nine realms and once through its self test.
    node tools/first_view_marker_check_tests.js
    node tools/first_view_marker_check.js
    node tools/first_view_marker_check.js --self-test
    # The page browser the a11y and visual checks run through: its tests answer the protocol by
    # themselves, and one page is opened in the real Chrome, which is the one path a double cannot take.
    node tools/page_browser_tests.js
    ;;
  core-c)
    # Whole games through the same interface, in their own process so the heap stays small: about
    # 200 s for the nine realms, then the harness's own checks with inputs that break them.
    node tools/playthrough_check.js
    node tools/page_edges_tests.js
    node tools/page_harness_selftest.js
    node tools/page_patch_tests.js --self-test
    node tools/page_patch_tests.js
    ;;
  core-d)
    # The rules graph harness and the checkers that run as their own programs, plus the two
    # simulations' command-line arms: about 240 s of many short processes.
    # The rules graph harness, at its smallest setting, so its code is measured too.
    node tools/rules_graph_tests.js
    # The one step function the three runners share (bendang #5).
    node tools/turn_step_tests.js
    node tools/rules_graph.js 8 1 4 12000
    # Again with the time limit at its smallest, so the harness's own time stop runs.
    node tools/rules_graph.js 3 1 1 1
    # And with one card-serving try per step, which is the only way a walk reaches the harness's
    # give-up: every step that finds no card gives up at once, so the scripted playthrough records the end of each
    # option and stops.
    node tools/rules_graph.js 8 1 4 12000 1
    # Once for each setting the tool falls back to when it is handed a zero: the depth it walks
    # to, the levels it walks exactly, the width it keeps, and the time it gives itself. A zero
    # is the one value a run can pass that takes the fallback and still finish.
    node tools/rules_graph.js 0 6 2 1
    node tools/rules_graph.js 5 0 2 1
    node tools/rules_graph.js 5 3 0 1
    node tools/rules_graph.js 5 3 2 0
    # And one long walk, which is the only run that reaches the end of the deck and the modern
    # years, so the card the game stops serving and the year it stops at are both met.
    node tools/rules_graph.js 400 6 10 40000
    for tool in check_script_order module_map check_types lint_globals card_audit budget_check \
      world_move_check world_tiles_check world_rules_check build_drift_check \
      plan_guard_check world_names_check \
      check_page_refs; do
      node "tools/$tool.js"
    done

    # The checkers mise runs in its own check tasks, which this slice never learned: asked both
    # ways where the checker carries a self test, once where it does not (26 December 2026).
    # A checker that fails must not take the rest of the shard with it. Under `set -e` a
    # single red checker aborted the loop, and every tool after it contributed no coverage at
    # all: version_guard_check.js read 0 of 431 statements in run 52232188701 because a
    # checker ahead of it was red over a restated record. So each run is caught, the whole
    # list is measured, and the shard still fails at the end if any of them failed.
    checkers_failed=""
    for tool in credits_link_check expedition_gate_check first_view_label_check first_view_star_check mark_label_check \
      notes_decision_check status_notes_check succession_check succession_layout_check version_guard_check; do
      node "tools/$tool.js" || checkers_failed="$checkers_failed $tool"
      node "tools/$tool.js" --self-test || checkers_failed="$checkers_failed $tool --self-test"
    done
    if [ -n "$checkers_failed" ]; then
      echo "these checkers failed:$checkers_failed" >&2
      exit 1
    fi
    # The status notes check's own tests: a notes file that breaks each rule it guards is refused
    # by name, a tree it cannot read is refused rather than crashed on, and both answers of the run
    # are driven from a tree of the test's own instead of the file that ships.
    node tools/status_notes_check_tests.js
    # The mark label check's self test is a fixture now, so its own tests drive both answers.
    node tools/mark_label_check_tests.js
    # The first view label check's own tests: the walk over the realms, the wait for a realm to
    # land, and the three answers it gives. The page is answered by a tab the tests write, so the
    # walk runs without Chrome.
    node tools/first_view_label_check_tests.js
    for tool in archaeoglobe_check archaeoglobe_yields_check dead_press_check expedition_panel_check \
      far_panel_check first_view_check economy_ballpark_check opening_arc_check \
        intro_claims_check plain_names_check shared_css_check \
      table_labels yield_floor_check; do
      node "tools/$tool.js"
    done
    # The opening arc's guard carries fifteen sentences for fifteen rules, and none of them had ever
    # been printed: the gate read the file at 129 of 187 statements. Its own tests plant each fault in
    # turn and hold the guard to the sentence it should say (28 December 2026).
    node tools/opening_arc_check_tests.js
    # The economy ballpark check's own tests: its two failure paths - a walk that never got there and a
    # modern figure outside the band - had never printed a word, and the gate read the file at 156 of
    # 173 statements for it (28 December 2026).
    node tools/economy_ballpark_check_tests.js
    # The walkthrough builder's own tests: its refusal of a record naming a realm the data lacks had
    # never printed a word, and the gate read the file at 612 of 618 statements for it. The same file
    # also proves the pages it writes are the pages committed (28 December 2026).
    node tools/build_walkthrough_tests.js
    # The ArchaeoGLOBE check reads the layer it ships and would never see a broken one, so its own
    # tests hand it a layer doctored one rule at a time.
    node tools/archaeoglobe_check_tests.js
    # The data invariants check reads the realms and cards it ships, so its own tests hand it data
    # doctored one rule at a time. The run itself is here too: its entry block is the only thing that
    # reads the shipped tree.
    node tools/data_invariants_check.js
    node tools/data_invariants_check_tests.js
    # The version guard's own tests: the two answers its self test cannot reach, because that self
    # test builds a history that never moves. Neither had ever printed a line (31 December 2026).
    node tools/version_guard_check_tests.js
    node tools/archaeoglobe_yields_check_tests.js
    node tools/plan_guard_check_tests.js
    # The world name check reads the table it ships, so its own tests hand it tables doctored one
    # rule at a time.
    node tools/world_names_check_tests.js
    # The intro claims check carries no self test of its own: its tests hand it a realm table with
    # a line broken, which the real data never does.
    node tools/intro_claims_check_tests.js
    # The plain names check has no review page left that carries a code, so its own tests hand it
    # pages of their own, one for each thing it looks for.
    node tools/plain_names_check_tests.js
    # The first view check's walk is a parameter, so its tests hand it a peak that moved.
    node tools/first_view_check_tests.js
    # The expedition panel check takes its page and the game's numbers as arguments.
    node tools/expedition_panel_check_tests.js
    # The far panel check takes its page and the game's numbers as arguments.
    node tools/far_panel_check_tests.js
    # The table label check takes its tree and its pages as arguments.
    node tools/table_labels_tests.js
    # The dead press check takes its rules core as an argument, so a scripted one drives it.
    node tools/dead_press_check_tests.js
    # The expedition gate check's self test plants a row, so both its answers are driven.
    node tools/expedition_gate_check_tests.js
    # The succession layout check takes its page and its record as arguments.
    node tools/succession_layout_check_tests.js
    # The first view star check takes a page that answers, so a test drives it without a browser.
    node tools/first_view_star_check_tests.js
    # The succession check takes the page and the realm data as arguments, so a test can hand in a
    # page that loses a handover, names one the data does not have, or dates an arrow in words.
    node tools/succession_check_tests.js
    # The credits link check takes the page as an argument, so a test hands in one link of each
    # shape it allows and each shape it refuses, rather than relying on the page that ships.
    # The credits link check takes the page as an argument, so a test hands in one link of each shape
    # it allows and each shape it refuses, rather than relying on the page that ships to carry them.
    node tools/credits_link_check_tests.js
    # The notes decision check takes the tree and the self test's own cases as arguments, so a test can
    # hand in a page with one row of the block wrong, or a case whose answer is wrong.
    # The notes decision check takes the tree and the self test's own cases as arguments, so a test can
    # hand in a page with one row of the block wrong, or a case whose answer is wrong.
    node tools/notes_decision_check_tests.js
    # The phone fit script takes the page as a document, so its tests run it in a document of their own
    # and give it one table of each shape it has an answer for.
    # The phone fit script takes the page as a document, so its tests run it in a document of their own
    # and give it one table of each shape it has an answer for.
    node tools/phone_fit_tests.js
    # The travel panels builder takes its page and its numbers as arguments, so its tests hand in a page
    # of their own and numbers they wrote; the builder itself runs once, which is how the page it ships
    # gets rebuilt from the game's own tables.
    node tools/build_expedition_panels_tests.js
    # The travel panels builder takes its page and its numbers as arguments, so its tests hand in a page
    # of their own and numbers they wrote; the builder itself runs once, which is how the page it ships
    # gets rebuilt from the game's own tables.
    node tools/build_expedition_panels_tests.js
    node tools/build_expedition_panels.js
    git diff --quiet site/notes/how-the-game-plays/index.html || { echo "build_expedition_panels.js changed the page it draws" >&2; exit 1; }
    # The far panels builder, the same way: its tests hand in a page and numbers, and it runs once over
    # the tree, which must leave the page exactly as it is.
    node tools/build_far_panels_tests.js
    # The far panels builder, the same way: its tests hand in a page and numbers, and it runs once over
    # the tree, which must leave the page exactly as it is.
    node tools/build_far_panels_tests.js
    node tools/build_far_panels.js
    git diff --quiet site/notes/how-the-game-plays/index.html || { echo "build_far_panels.js changed the page it draws" >&2; exit 1; }
    # The peak state builder: its tests drive the walk with a game that answers for itself, and the
    # builder itself plays the nine realms through the rules core, which must leave the data file as it is.
    node tools/build_peak_state_tests.js
    node tools/build_peak_state.js > /dev/null
    git diff --quiet site/data-first-view.js || { echo "build_peak_state.js changed the states it records" >&2; exit 1; }
    git diff --quiet site/notes/how-the-game-plays/index.html || { echo "build_far_panels.js changed the page it draws" >&2; exit 1; }
    git diff --quiet site/notes/how-the-game-plays/index.html || { echo "build_expedition_panels.js changed the page it draws" >&2; exit 1; }

    # The checkers the checks run that this slice never learned, and the test files nothing ran
    # (26 December 2026).
    for tool in anchor_check borders_check border_record_check claim_reference_check \
      history_dep_check; do
      node "tools/$tool.js"
    done
    # Its card reader is an argument, so its own tests answer for a card rather than a page.
    node tools/claim_reference_check_tests.js
    # Its record and its figures are arguments, so its own tests drive every disagreement.
    node tools/border_record_check_tests.js
    # Its refusals need a tree that breaks the rule, so its own tests hand it one tree each.
    node tools/history_dep_check_tests.js
    node tools/view_realms_tests.js
    node tools/write_version_label.js > /dev/null
    node tools/card_rebuild_tests.js
    node tools/save_text_tests.js
    node tools/golden_gate_check.js
    # The lint rule beside those tools: its own tests are what exercise it.
    # The checkers get the same treatment: a fixture that breaks what they check, so the
    # failure path is measured and not only the happy one.
    # Every voyage's money and stores: the tool prints the table, and its own tests drive the scale,
    # the rows off the site's tables and both answers the run gives.
    node tools/voyage_scale.js > /dev/null
    node tools/voyage_scale_tests.js
    node tools/spell_check.js
    node tools/licence_check.js --js-only
    node tools/dead_code_check.js
    node tools/pii_check.js
    # The two coverage scripts against each other: a command in the laptop run that no slice runs
    # reads as zero in CI forever, which is how the mutation report and its tests read at 0 for a day.
    # The suite's own size: the vitest run is the only command that loads the vitest adapter, and
    # its own tests drive the count's refusal arms without a second suite run.
    node tools/test_count_check.mjs
    node tools/test_count_check_tests.mjs
    node tools/coverage_wiring_check.js
    node tools/coverage_wiring_check_tests.js
    node tools/audit_check.js --npm-only
    node tools/a11y_check.js --page index.html
sh tools/run.sh node tools/visual_check.js
    node tools/check_page_refs_tests.js
    # The build tools' destination, both arms: the file the site loads and the one a check gives.
    node tools/build_tools_tests.js
    node tools/deploy_tip_check_tests.js
    node tools/deploy_gate_check_tests.js
    node tools/crawl_live_tests.js
    # The far-founding playthrough: its tests run both arms against a stand-in simulator, and the
    # script itself at zero games, which is the real simulator and no waiting.
    node tools/far_playthrough_tests.js
    node tools/far_playthrough.js --games 0 > /dev/null
    node tools/eslint_rules/no_inventing_fallback.test.js
        node tools/core_sim_tests.js
    # The two card options in site/events-serve.js that no policy ever picks: the envoys card
    # with no "no" option, and the war-regroup card's Regroup arm. The gate read them at 17
    # statements of 2214 for want of one answer each (28 December 2026).
    node tools/events_serve_choice_tests.js
node tools/core_sim.js run --games 2 --until 1700 --out /tmp/bendang-cover-sim.json
    # Once without COVER, so the concatenated-load branch of core_sim.js is covered too.
    env -u COVER node -e 'require("./tools/core_sim.js").load(3)'
    ;;
  core-e)
    # The planted faults and the checkers' own tests, then the seeded sweep: about 250 s, and the
    # sweep is most of it.
    # The planted faults, and the list itself asked what it would plant.
    node tools/mutation_check.js
    node tools/mutation_check.js --list > /dev/null
    node tools/checker_tests.js
    # The weekly mutation run's report, turned into the tracking issue. Its own tests are the only
    # thing that runs it, and this slice never learned them, so the gate read the report and its
    # tests at 0 while coverage.sh ran them on every laptop run (27 December 2026).
    node tools/mutation_report_tests.js
    # The weekly mutation run's comment, driven against a report of the test's own: the body, the
    # clock line the workflow's times build, and both answers of the posting step with a `gh` the
    # test writes instead of GitHub. Nothing here reaches the network.
    node tools/mutation_weekly_report_tests.js
    # The code tree's split and its merge, the two programs the dispatched job runs. The gate read
    # them at 0 until this slice learned their tests (31 December 2026).
    node tools/mutation_shards_tests.mjs
    # The committed per-file mutant counts the split balances by, and the check that fails when a
    # counted file changes: the split cannot balance what it cannot measure.
    node tools/mutation_counts_tests.mjs
    # The counts themselves, not only their tests: a counted file that changed without being
    # recounted would leave the split balancing by a number that is no longer true.
    node tools/mutation_counts.mjs --check
    node tools/mutation_merge_tests.mjs
    # One group on its own, which is the way the mutation check runs the tests it plants faults in.
    node tools/checker_tests.js --only mutation > /dev/null
    node tools/sweep.js --games 1 --out /tmp/bendang-cover-sweep.json
    # The sweep's own tests: every policy's pick, every invariant it watches, and the play loop driven
    # by a game that answers for itself. The sweep itself runs above, which is how its command line is
    # measured.
    node tools/sweep_tests.js
    ;;
  harness-main) node tools/page_harness.js --only=main ;;
  harness-page) node tools/page_harness.js --only=page ;;
  harness-states) node tools/page_harness.js --only=states ;;
  harness-peakview) node tools/page_harness.js --only=peakview ;;
  *) echo "coverage_part.sh: unknown part: $part" >&2; exit 2 ;;
esac
printf "%s\n" "$part" > "$SHARD_STATE/$part.reached-last-line"
