#!/usr/bin/env bash
# bendang JS coverage: one c8 report over the unit and data tests, the checker tools, a
# headless auto-play and one seeded sweep. NODE_V8_COVERAGE makes every node process on the
# run write into coverage/tmp, and the single c8 report at the end merges them all.
#
# COVER=1 is not a flag for c8: tools/core_sim.js reads it, and with it loads each site file as
# its own script under its own path instead of one concatenated script. Without it a hand-run
# `NODE_V8_COVERAGE=/tmp/x node tools/unit_tests.js` reports every file in site/ at 0, which
# reads like a file nothing touches rather than a file the run could not see. Set it whenever a
# site file is measured by hand.
# Run: npm run coverage
set -e
cd "$(dirname "$0")/.."
rm -rf coverage/tmp
export COVER=1 NODE_V8_COVERAGE=coverage/tmp
node tools/unit_tests.js
# The suite's other runner: the same list registered with a runner instead of run here, and the
# two arms only a runner reaches - the restore before a registered check, and the failing check's
# own vitest arm. No vitest is involved: the runner is a recorder the test installs.
node tools/unit_tests_runner_tests.js
# The adapter itself, run as an ordinary program with a stub vitest standing in for the real one,
# so the gate has a number for the file vitest's module runner hides from V8 (28 December 2026).
node tools/vitest_adapter_tests.js
# The patch check and its own tests: the paths a patch names against the paths a commit
# carries, and the answer each one gives, which is how a same-size edit that never reached the
# commit gets caught (28 December 2026).
node tools/patch_staged_check_tests.js
# The same list under a real runner, which is the only way tools/unit_tests.vitest.mjs is reached
# at all: the file is an adapter that exists only while vitest runs. Its forks inherit
# NODE_V8_COVERAGE, so their coverage lands in the same directory as every other process here and
# the one c8 report at the end merges it. No coverage provider is needed for that.
# --reporter=verbose because the mutation run's dry run gives each of its four test-runner processes
# this same suite, and the only way to size a per-test ceiling from a measurement rather than a guess
# is to have the runner's own per-test times in the log (31 December 2026).
sh tools/vitest_with_timing.sh
node tools/property_tests.js --self-test
# The self test's other answer: a property that cannot catch the planted fault has to say so and
# fail, or the self test has no teeth and nobody would know.
if node tools/property_tests.js --self-test-blind; then
  echo "property_tests: a blind property passed the self test" >&2
  exit 1
fi
node tools/data_tests.js
# Loads the real game page in jsdom and plays it, so site/page.js is measured too. The pages
# are split into three groups, one process each, because holding every page at once runs a
# small machine out of heap; every process writes into the same NODE_V8_COVERAGE directory,
# so the single c8 report at the end still merges them into one number.
# The 3D view is loaded by the game page itself, so every boot draws it: the states group needs
# more old space than node's default before it can hold fifty boots of it.
for group in main page states; do
  node --max-old-space-size=4096 tools/page_harness.js --only=$group
done
# The standalone test and prototype pages, so their drawing code is measured as well.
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
# The version label shot: its own tests drive the page script and the run through a tab that
# answers without Chrome, and the shot itself is taken for real in the same headless Chrome the
# pages above use, so the tool's own path is measured rather than only its parts.
node tools/version_label_shot_tests.js
# The shot machinery's server and its one browser failure need no browser, so its tests run here
# too: a page and its type, a missing file, a request that climbs out, and a browser that will not
# start.
node tools/shot_common_tests.js
node tools/version_label_shot.js index.html /tmp/bendang-cover-shot.png > /dev/null
# The first view marker check: its own tests answer the page's questions with a tab that is not
# Chrome, and the two runs below open the real one, once over the nine realms and once through the
# self test that pushes a star out of its circle on purpose.
node tools/first_view_marker_check_tests.js
node tools/first_view_marker_check.js
node tools/first_view_marker_check.js --self-test
# The page browser the a11y and visual checks run through: its tests answer the protocol by
# themselves, and one page is opened in the real Chrome, which is the one path a double cannot take.
node tools/page_browser_tests.js
# Whole games through the same interface, in their own process so the heap stays small. Nine
# realms are ten pages of their own, so the harness closes each one and collects it right away
# (--expose-gc); without it the pages pile up and a small machine runs out of heap.
node --expose-gc tools/playthrough_check.js
# The page harness's own checks, driven with inputs that break them: a harness whose failure
# paths never run is a harness nobody can trust to fail.
node tools/page_edges_tests.js
node tools/page_harness_selftest.js
node tools/page_patch_tests.js --self-test
node tools/page_patch_tests.js
# The rules graph harness, at its smallest setting, so its code is measured too.
node tools/rules_graph_tests.js
node tools/rules_graph.js 8 1 4 12000
# Again with the time limit at its smallest, so the harness's own time stop runs.
node tools/rules_graph.js 3 1 1 1
# And with one card-serving try per step, which is the only way a walk reaches the harness's
# give-up: every step that finds no card gives up at once, so the scripted playthrough records the end of each
# option and stops.
node tools/rules_graph.js 8 1 4 12000 1
# The one step function the three runners share: its own tests drive the five answers it
# gives, so the branches a measured game reaches are measured here too (bendang #5).
node tools/turn_step_tests.js
for tool in check_script_order module_map check_types lint_globals card_audit budget_check \
  world_move_check world_tiles_check world_rules_check build_drift_check \
  check_page_refs; do
  node "tools/$tool.js"
done

# The checkers mise runs one at a time in its own check tasks, each asked both ways: once over
# this tree, and once through the self test that breaks what it checks, so the failure path is
# measured and not only the happy one. They were added to mise's tasks one at a time and this
# run never learned them, so the gate read them at 0 while `mise run check` ran them on every
# push (26 December 2026). tools/first_view_marker_check.js draws the page, so it runs with the
# tools that draw one rather than in this list: its own tests answer the page themselves, and the
# two runs below measure the browser it really opens.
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
# The status notes check's own tests: a notes file that breaks each rule it guards is refused by
# name, a tree it cannot read is refused rather than crashed on, and both answers of the run are
# driven from a tree of the test's own instead of the file that ships.
node tools/status_notes_check_tests.js
# Every voyage's money and stores: the tool prints the table, and its own tests drive the scale,
# the rows off the site's tables and both answers the run gives.
node tools/voyage_scale.js > /dev/null
node tools/voyage_scale_tests.js
# The mark label check's self test is a fixture now (a first view with a label off the edge and a
# name a settlement already uses), so its own tests drive both answers without a browser.
node tools/mark_label_check_tests.js
# The first view label check's own tests: the walk over the realms, the wait for a realm to land,
# and the three answers it gives - a name outside the frame, one under the margin, and a clean set.
# The page is answered by a tab the tests write, so the walk runs without Chrome.
node tools/first_view_label_check_tests.js
# The checkers with no self test of their own: each reads the tree it ships with, and its
# refusals are reached by the fixture the checker carries.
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
# The ArchaeoGLOBE check reads the layer it ships and would never see a broken one, so its own tests
# hand it a layer doctored one rule at a time.
node tools/archaeoglobe_check_tests.js
# The data invariants check reads the realms and cards it ships, so its own tests hand it data
# doctored one rule at a time. The run itself is here too: its entry block is the only thing that
# reads the shipped tree, and without it those two statements are measured nowhere.
node tools/data_invariants_check.js
node tools/data_invariants_check_tests.js
# The version guard's own tests: the two answers its self test cannot reach, because that self test
# builds a history that never moves - a content-hashed record whose commit a rewrite moved, and a
# record from before the hashes naming a commit this checkout does not have. Neither had ever
# printed a line, and the gate read the file at 776 of 782 statements (31 December 2026).
node tools/version_guard_check_tests.js
node tools/archaeoglobe_yields_check_tests.js
node tools/plan_guard_check_tests.js
# The world name check reads the table it ships, so its own tests hand it tables doctored one
# rule at a time.
node tools/world_names_check_tests.js
# The intro claims check carries no self test of its own: its tests hand it a realm table with a
# line broken, which the real data never does.
node tools/intro_claims_check_tests.js
# The plain names check has no review page left that carries a code, so its own tests hand it pages
# of their own, one for each thing it looks for.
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
# The succession check takes the page and the realm data as arguments, so a test can hand in a page
# that loses a handover, names one the data does not have, or dates an arrow in words.
node tools/succession_check_tests.js
# The credits link check takes the page as an argument, so a test hands in one link of each shape
# it allows and each shape it refuses, rather than relying on the page that ships to carry them.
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

# The checkers the checks run that this list never learned: each has its own mise task or its own
# file, and none of them was in the coverage run, so the gate read them at 0 while `mise run check`
# ran them on every push (26 December 2026).
for tool in anchor_check borders_check border_record_check claim_reference_check \
  history_dep_check; do
  node "tools/$tool.js"
done
# The claim reference check is handed its card reader, so its own tests answer for a card rather
# than opening a page, one thing the card can stop saying at a time.
node tools/claim_reference_check_tests.js
# The border record check is handed its record and its figures, so its own tests drive every
# disagreement it can report, and write a record of their own from the map.
node tools/border_record_check_tests.js
# The history dependency check reads cards out of site/*.js, so its refusals need a tree that
# breaks the rule; its own tests hand it one tree per refusal, and the tree this repository ships.
node tools/history_dep_check_tests.js
# The realms-over-time view, read the way its page loads it: no browser, no game state.
node tools/view_realms_tests.js
# The label the Pages workflow writes into the tree it publishes: run here against the tree in the
# checkout, which writes a file the repository does not carry.
node tools/write_version_label.js > /dev/null
# The test files nothing ran: the card rebuild's own tests, the save text's, and the golden gate's
# own arms.
node tools/card_rebuild_tests.js
node tools/save_text_tests.js
node tools/golden_gate_check.js
# The lint rule beside those tools is code too: its own tests are what exercise it, and until
# they ran here the rule showed 0% while claiming 100.
# The checkers are the same shape: each is run against a fixture that breaks what it checks, so
# its failure path is measured instead of only its happy one.
node tools/spell_check.js
node tools/licence_check.js --js-only
node tools/dead_code_check.js
node tools/pii_check.js
# The suite's own size, checked: the vitest run is the only command that loads the vitest adapter
# (tools/unit_tests.vitest.mjs), and its own tests drive the count's refusal arms without a second
# suite run.
node tools/test_count_check.mjs
node tools/test_count_check_tests.mjs
# The two coverage scripts against each other: a command in the laptop run that no slice runs reads
# as zero in CI forever, which is how the mutation report and its tests read at 0 for a day.
node tools/coverage_wiring_check.js
node tools/coverage_wiring_check_tests.js
node tools/audit_check.js --npm-only
node tools/a11y_check.js --page index.html
sh tools/run.sh node tools/visual_check.js
# The planted faults, and the list itself asked what it would plant.
node tools/mutation_check.js
node tools/mutation_check.js --list > /dev/null
node tools/checker_tests.js
node tools/mutation_report_tests.js
# The weekly mutation run's comment, driven against a report of the test's own: the body, the
# clock line the workflow's times build, and both answers of the posting step with a `gh` the test
# writes instead of GitHub. Nothing here reaches the network.
node tools/mutation_weekly_report_tests.js
# The code tree's split and its merge: what counts as a generated table, how a file becomes
# chunks, how the chunks balance over 18 shards, and the comment both when every shard reported
# and when one did not. The workflow runs the same two programs.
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
# The two card options in site/events-serve.js that no policy ever picks, answered here so the
# file's own lines are measured rather than assumed (28 December 2026).
node tools/events_serve_choice_tests.js
node tools/core_sim.js run --games 2 --until 1700 --out /tmp/bendang-cover-sim.json
# Once without COVER, so the concatenated-load branch of core_sim.js is covered too.
env -u COVER node -e 'require("./tools/core_sim.js").load(3)'
node tools/sweep.js --games 1 --out /tmp/bendang-cover-sweep.json
# The sweep's own tests: every policy's pick, every invariant it watches, and the play loop driven
# by a game that answers for itself. The sweep itself runs above, which is how its command line is
# measured.
node tools/sweep_tests.js
c8 report --reporter=text
# The gate reads both runners, so the Python half is measured here too: the pytest task measures
# it and this writes the same numbers as JSON, which is what tools/coverage_gate.py reads beside
# the JavaScript. Without it the gate fails closed rather than reporting half the code.
mise run check:pytest
.tools/venv/bin/python -m coverage json -o coverage/python.json
bash tools/coverage_gate.sh
