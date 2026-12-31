"""The recorder that writes a run's coverage point into coverage-history.json.

Two shapes of istanbul report reach it. `coverage-summary.json` carries a `total`
block with every counter; `coverage-final.json` carries one entry per file with
the raw hit counts and no total. The merge step wrote the second and the recorder
was handed it, so it read an empty report and recorded nothing: the JavaScript
history was frozen for 26 runs before anyone noticed (27 December 2026). Both
shapes are driven here, and so is a report with no counters in it at all.
"""

import importlib.util
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / "ci" / "coverage_point.py"

_spec = importlib.util.spec_from_file_location("bendang_coverage_point", MODULE)
assert _spec is not None and _spec.loader is not None
point = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(point)

SUMMARY = {
    "total": {
        "statements": {"covered": 9, "total": 10},
        "branches": {"covered": 1, "total": 4},
        "functions": {"covered": 2, "total": 2},
        "lines": {"covered": 8, "total": 10},
    }
}
MAP = {"/a.js": {"s": {"1": 1, "2": 0}, "b": {"0": [1, 0]}, "f": {"0": 1}}}


@pytest.fixture(autouse=True)
def no_ambient_run(monkeypatch):
    """Clear the runner's run id and attempt before every test here.

    A re-run of the workflow exports GITHUB_RUN_ATTEMPT=2 to every test, and the
    recorder appends it to whatever run id it is given - so a test that names its
    own run id recorded "run-js.2" and failed on the second attempt of a run and
    nowhere else. Attempt 1 hid it, which is how it reached a re-run.
    """
    monkeypatch.delenv("GITHUB_RUN_ID", raising=False)
    monkeypatch.delenv("GITHUB_RUN_ATTEMPT", raising=False)


def test_a_summary_reads_every_counter():
    counts = point.parse_istanbul(SUMMARY)
    assert counts["statements"] == 90.0
    assert counts["branches"] == 25.0
    assert counts["functions"] == 100.0
    assert counts["lines"] == 80.0
    assert counts["statements_covered"] == 9
    assert counts["statements_total"] == 10


def test_a_per_file_map_is_summed_rather_than_read_as_empty():
    counts = point.parse_istanbul(MAP)
    assert (counts["statements_covered"], counts["statements_total"]) == (1, 2)
    assert (counts["branches_covered"], counts["branches_total"]) == (1, 2)
    assert (counts["functions_covered"], counts["functions_total"]) == (1, 1)
    assert counts["lines"] is None


def test_a_point_says_how_many_branches_the_gate_excludes(tmp_path, monkeypatch):
    """99.94 beside a green gate is two right answers and no explanation (#127).

    The gate judges 100 of what it judges because ten branches are unreachable by
    construction. The point keeps the raw figure - the branches exist - and carries the
    count and the file it came from, taken from the gate's own list rather than counted a
    second time, so the record and the gate cannot drift apart.
    """
    summary = tmp_path / "coverage-summary.json"
    summary.write_text(json.dumps(SUMMARY), encoding="utf-8")
    history = tmp_path / "history.json"
    monkeypatch.setattr(point, "gate_exclusions", lambda: 10)
    assert (
        point.main(
            [
                "--istanbul",
                str(summary),
                "--history",
                str(history),
                "--run-id",
                "run-js",
                "--now",
                "2026-12-29T00:00:00Z",
            ]
        )
        == 0
    )
    written = json.loads(history.read_text(encoding="utf-8"))["points"][0]
    assert written["excluded"] == 10
    assert written["excluded_list"] == "tools/unreachable_ranges.json"
    # The raw count is untouched: a record that hid the excluded branches would be the
    # same class of error as the points removed on 29 December.
    assert written["branches"] == 25.0


def test_a_point_with_no_gate_to_ask_carries_no_exclusion_count(tmp_path, monkeypatch):
    """A gate that cannot be imported is silence, not a zero.

    `excluded: 0` would read as "the gate excludes nothing", which is a claim about the
    gate made by a run that never reached it. The key is left out instead.
    """
    summary = tmp_path / "coverage-summary.json"
    summary.write_text(json.dumps(SUMMARY), encoding="utf-8")
    history = tmp_path / "history.json"
    monkeypatch.setattr(point, "gate_exclusions", lambda: None)
    assert (
        point.main(
            [
                "--istanbul",
                str(summary),
                "--history",
                str(history),
                "--run-id",
                "run-js",
                "--now",
                "2026-12-29T00:00:00Z",
            ]
        )
        == 0
    )
    written = json.loads(history.read_text(encoding="utf-8"))["points"][0]
    assert "excluded" not in written
    assert "excluded_list" not in written


def test_a_figure_reads_100_only_when_nothing_is_uncovered():
    """123729 of 123732 is not 100.0 (#126).

    round(100.0 * covered / total, 2) turned a short count into a complete one, so a stored
    point could read 100.0 with three statements uncovered, and the history and the page are
    what a reader sees. The writer floors from the counts instead, so the only way to read
    100.0 is for covered to equal total.
    """
    short = point._with_percentages({"statements": 123729, "statements_total": 123732})
    assert short["statements"] == 99.99
    whole = point._with_percentages({"statements": 123732, "statements_total": 123732})
    assert whole["statements"] == 100.0
    # Flooring is not rounding down from the nearest hundredth: two of three is 66.66, and
    # the counts it came from travel with it so the aggregate can be checked against them.
    two_of_three = point._with_percentages({"lines": 2, "lines_total": 3})
    assert two_of_three["lines"] == 66.66
    assert (two_of_three["lines_covered"], two_of_three["lines_total"]) == (2, 3)


def test_a_report_with_neither_shape_has_no_counters():
    assert point.parse_istanbul({}) == {}
    assert point.parse_istanbul({"nothing": 1}) == {}


def test_a_summary_on_disk_is_recorded(tmp_path, capsys):
    summary = tmp_path / "coverage-summary.json"
    summary.write_text(json.dumps(SUMMARY), encoding="utf-8")
    history = tmp_path / "history.json"
    code = point.main(
        [
            "--istanbul",
            str(summary),
            "--history",
            str(history),
            "--run-id",
            "run-js",
            "--now",
            "2026-12-27T00:00:00Z",
        ]
    )
    assert code == 0
    doc = json.loads(history.read_text(encoding="utf-8"))
    assert doc["points"][0]["run_id"] == "run-js"
    assert doc["points"][0]["statements"] == 90.0
    assert "recorded run run-js" in capsys.readouterr().out


def test_a_map_on_disk_is_recorded_too(tmp_path, capsys):
    report = tmp_path / "coverage-final.json"
    report.write_text(json.dumps(MAP), encoding="utf-8")
    history = tmp_path / "history.json"
    code = point.main(
        [
            "--istanbul",
            str(report),
            "--history",
            str(history),
            "--run-id",
            "run-map",
            "--now",
            "2026-12-27T00:00:00Z",
        ]
    )
    assert code == 0
    doc = json.loads(history.read_text(encoding="utf-8"))
    assert doc["points"][0]["statements"] == 50.0
    assert "recorded run run-map" in capsys.readouterr().out


def test_a_report_with_no_counters_records_nothing(tmp_path, capsys):
    empty = tmp_path / "empty.json"
    empty.write_text("{}", encoding="utf-8")
    history = tmp_path / "history.json"
    code = point.main(
        ["--istanbul", str(empty), "--history", str(history), "--run-id", "run-js"]
    )
    assert code == 1
    assert "no counters found" in capsys.readouterr().err
    assert not history.exists()


def test_an_ambient_attempt_is_still_a_second_point(tmp_path, monkeypatch):
    """The rule the fixture above isolates: the attempt is part of the key, so a
    re-run is a second point rather than a silent replacement of the first."""
    monkeypatch.setenv("GITHUB_RUN_ATTEMPT", "2")
    summary = tmp_path / "coverage-summary.json"
    summary.write_text(json.dumps(SUMMARY), encoding="utf-8")
    history = tmp_path / "history.json"
    code = point.main(
        [
            "--istanbul",
            str(summary),
            "--history",
            str(history),
            "--run-id",
            "run-js",
            "--now",
            "2026-12-27T00:00:00Z",
        ]
    )
    assert code == 0
    doc = json.loads(history.read_text(encoding="utf-8"))
    assert doc["points"][0]["run_id"] == "run-js.2"
