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
