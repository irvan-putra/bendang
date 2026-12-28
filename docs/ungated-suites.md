# bendang: test and check files no local gate names

Re-read it by grepping tools/check.sh, mise.toml, package.json and .github/workflows for a
file's name, and tools/coverage.sh and tools/coverage_part.sh for the slice it sits in.

Read 28 December 2026 at a5c4ea4 from tools/check.sh, mise.toml, package.json,
.github/workflows/*.yml, tools/coverage.sh and tools/coverage_part.sh.

- candidate files (name contains test or check): **135**
- named in a local gate (check.sh, mise.toml, package.json, a workflow): **52**
- not named there: **83**
  - coverage slices only: **55**
  - dead: **1**
  - helper module, loaded by other files: **12**
  - pytest collection: **15**

A suite named only in a coverage slice does run in CI, but with `set -e` a shard that dies
before reaching it skips it silently - which is how build_tools_tests.js stayed red in
core-d behind status_notes_check. Nothing in this list is dead: every file is either
collected by pytest (conftest.py included, which pytest loads by convention), loaded by another
file, or run inside a slice.

| file                               | where it runs                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| archaeoglobe_check_tests.js        | tools/coverage.sh; coverage slice core-d                                                                           |
| archaeoglobe_yields_check_tests.js | tools/coverage.sh; coverage slice core-d                                                                           |
| border_record_check_tests.js       | tools/coverage.sh; coverage slice core-d                                                                           |
| budget_check.js                    | loaded by checker_tests.js                                                                                         |
| build_expedition_panels_tests.js   | tools/coverage.sh; coverage slice core-d                                                                           |
| build_far_panels_tests.js          | tools/coverage.sh; coverage slice core-d                                                                           |
| build_peak_state_tests.js          | tools/coverage.sh; coverage slice core-d                                                                           |
| build_walkthrough_tests.js         | tools/coverage.sh; coverage slice core-d                                                                           |
| card_rebuild_tests.js              | tools/coverage.sh; coverage slice core-d                                                                           |
| check_common.js                    | loaded by a11y_check.js, audit_check.js, claim_reference_check.js and others                                       |
| check_page_refs_tests.js           | tools/coverage.sh; coverage slice core-d                                                                           |
| claim_reference_check_tests.js     | tools/coverage.sh; coverage slice core-d                                                                           |
| conftest.py                        | loaded by pytest by convention (tests_py/conftest.py)                                                              |
| core_sim_tests.js                  | tools/coverage.sh; coverage slice core-d                                                                           |
| coverage_wiring_check_tests.js     | tools/coverage.sh; coverage slice core-d                                                                           |
| crawl_live_tests.js                | tools/coverage.sh; coverage slice core-d                                                                           |
| credits_link_check_tests.js        | tools/coverage.sh; coverage slice core-d                                                                           |
| dead_press_check.js                | loaded by dead_press_check_tests.js                                                                                |
| dead_press_check_tests.js          | tools/coverage.sh; coverage slice core-d                                                                           |
| deploy_tip_check_tests.js          | tools/coverage.sh; coverage slice core-d                                                                           |
| economy_ballpark_check_tests.js    | tools/coverage.sh; coverage slice core-d                                                                           |
| events_serve_choice_tests.js       | tools/coverage.sh; coverage slice core-d                                                                           |
| expedition_gate_check_tests.js     | tools/coverage.sh; coverage slice core-d                                                                           |
| expedition_panel_check_tests.js    | tools/coverage.sh; coverage slice core-d                                                                           |
| far_panel_check_tests.js           | tools/coverage.sh; coverage slice core-d                                                                           |
| far_playthrough_tests.js           | tools/coverage.sh; coverage slice core-d                                                                           |
| first_view_check_tests.js          | tools/coverage.sh; coverage slice core-d                                                                           |
| first_view_label_check.js          | loaded by first_view_label_check_tests.js                                                                          |
| first_view_label_check_tests.js    | tools/coverage.sh; coverage slice core-d                                                                           |
| first_view_marker_check.js         | tools/coverage.sh; coverage slice core-b                                                                           |
| first_view_marker_check_tests.js   | tools/coverage.sh; coverage slice core-b                                                                           |
| first_view_star_check_tests.js     | tools/coverage.sh; coverage slice core-d                                                                           |
| history_dep_check_tests.js         | tools/coverage.sh; coverage slice core-d                                                                           |
| intro_claims_check_tests.js        | tools/coverage.sh; coverage slice core-d                                                                           |
| mark_label_check_tests.js          | tools/coverage.sh; coverage slice core-d                                                                           |
| mutation_report_tests.js           | tools/coverage.sh; coverage slice core-e                                                                           |
| mutation_weekly_report_tests.js    | tools/coverage.sh; coverage slice core-e                                                                           |
| notes_decision_check_tests.js      | tools/coverage.sh; coverage slice core-d                                                                           |
| opening_arc_check_tests.js         | tools/coverage.sh; coverage slice core-d                                                                           |
| page_browser_tests.js              | tools/coverage.sh; coverage slice core-b                                                                           |
| page_patch_tests.js                | tools/coverage.sh; coverage slice core-c                                                                           |
| patch_staged_check.js              | loaded by patch_staged_check_tests.js                                                                              |
| patch_staged_check_tests.js        | tools/coverage.sh; coverage slice core-a                                                                           |
| phone_fit_tests.js                 | tools/coverage.sh; coverage slice core-d                                                                           |
| plain_names_check_tests.js         | tools/coverage.sh; coverage slice core-d                                                                           |
| plan_guard_check.js                | loaded by plan_guard_check_tests.js                                                                                |
| plan_guard_check_tests.js          | tools/coverage.sh; coverage slice core-d                                                                           |
| rules_graph_tests.js               | tools/coverage.sh; coverage slice core-d                                                                           |
| save_text_tests.js                 | tools/coverage.sh; coverage slice core-d                                                                           |
| shot_common_tests.js               | tools/coverage.sh; coverage slice core-b                                                                           |
| status_notes_check_tests.js        | tools/coverage.sh; coverage slice core-d                                                                           |
| succession_check_tests.js          | tools/coverage.sh; coverage slice core-d                                                                           |
| succession_layout_check_tests.js   | tools/coverage.sh; coverage slice core-d                                                                           |
| sweep_tests.js                     | tools/coverage.sh; coverage slice core-e                                                                           |
| table_labels_tests.js              | tools/coverage.sh; coverage slice core-d                                                                           |
| test_add_outlines.py               | pytest collection of tests_py                                                                                      |
| test_balance_sim.py                | pytest collection of tests_py                                                                                      |
| test_build_borders.py              | pytest collection of tests_py                                                                                      |
| test_build_hyde.py                 | pytest collection of tests_py                                                                                      |
| test_build_regency.py              | pytest collection of tests_py                                                                                      |
| test_common.js                     | loaded by archaeoglobe_check_tests.js, archaeoglobe_yields_check_tests.js, border_record_check_tests.js and others |
| test_coverage_gate.py              | pytest collection of tests_py                                                                                      |
| test_coverage_point.py             | pytest collection of tests_py                                                                                      |
| test_fetch_scripts.py              | pytest collection of tests_py                                                                                      |
| test_harness.js                    | loaded by checker_tests.js, data_tests.js, mutation_report_tests.js and others                                     |
| test_lighthouse_history.py         | pytest collection of tests_py                                                                                      |
| test_mise_lock_check.py            | pytest collection of tests_py                                                                                      |
| test_parity_check.py               | pytest collection of tests_py                                                                                      |
| test_parse_pdrb.py                 | pytest collection of tests_py                                                                                      |
| test_record_contributor.py         | pytest collection of tests_py                                                                                      |
| test_record_coverage_point.py      | pytest collection of tests_py                                                                                      |
| test_regency_merge.py              | pytest collection of tests_py                                                                                      |
| turn_step_tests.js                 | tools/coverage.sh; coverage slice core-d                                                                           |
| unit_tests_runner_tests.js         | tools/coverage.sh; coverage slice core-a                                                                           |
| version_label_shot_tests.js        | tools/coverage.sh; coverage slice core-b                                                                           |
| view_realms_tests.js               | tools/coverage.sh; coverage slice core-d                                                                           |
| vitest_adapter_tests.js            | tools/coverage.sh; coverage slice core-a                                                                           |
| voyage_scale_tests.js              | tools/coverage.sh; coverage slice core-d                                                                           |
| world_move_check.js                | loaded by checker_tests.js, page_harness.js, unit_tests.js                                                         |
| world_names_check.js               | loaded by spell_check.js, world_names_check_tests.js                                                               |
| world_names_check_tests.js         | tools/coverage.sh; coverage slice core-d                                                                           |
| world_rules_check.js               | loaded by checker_tests.js, unit_tests.js                                                                          |
| world_tiles_check.js               | loaded by checker_tests.js, unit_tests.js                                                                          |
