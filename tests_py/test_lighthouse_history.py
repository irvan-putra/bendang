"""The Lighthouse history writer: what it records, and that a run with no reports fails."""

import importlib.util
import json
from pathlib import Path

import pytest

# The tool is loaded from its path, the way the other tool tests load theirs: there is no pytest
# import path for tools/ here, and adding one just for this file would be a second convention.
TOOLS = Path(__file__).resolve().parent.parent / "tools"


def _load():
    spec = importlib.util.spec_from_file_location(
        "lighthouse_history", TOOLS / "lighthouse_history.py"
    )
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


lighthouse_history = _load()


def report(url, score=0.61, lcp=974.313, tbt=632.0, cls=0.001):
    """A Lighthouse report with just the fields the writer reads."""
    return {
        "finalUrl": url,
        "finalDisplayedUrl": url + "?displayed",
        "categories": {"performance": {"score": score}},
        "audits": {
            "largest-contentful-paint": {"numericValue": lcp},
            "total-blocking-time": {"numericValue": tbt},
            "cumulative-layout-shift": {"numericValue": cls},
        },
    }


def write(directory: Path, name: str, body: dict) -> None:
    (directory / name).write_text(json.dumps(body), encoding="utf-8")


def test_read_page_keeps_the_score_and_the_three_numbers():
    page = lighthouse_history.read_page(report("https://example.test/a"))
    assert page == {
        "url": "https://example.test/a",
        "performance": 61.0,
        "lcp_ms": 974.313,
        "tbt_ms": 632.0,
        "cls": 0.001,
    }


def test_read_page_falls_back_to_the_displayed_url_and_allows_missing_numbers():
    body = report("https://example.test/b")
    body["finalUrl"] = ""
    body["audits"] = {"largest-contentful-paint": {}, "total-blocking-time": {}}
    page = lighthouse_history.read_page(body)
    assert page["url"] == "https://example.test/b?displayed"
    assert page["lcp_ms"] is None
    assert page["cls"] is None


def test_pages_from_reads_every_report_and_the_last_one_wins(tmp_path: Path):
    write(tmp_path, "a.report.json", report("https://example.test/a", score=0.5))
    write(tmp_path, "b.report.json", report("https://example.test/b"))
    write(tmp_path, "c.report.json", report("https://example.test/a", score=0.9))
    pages = lighthouse_history.pages_from(tmp_path)
    assert [p["url"] for p in pages] == [
        "https://example.test/a",
        "https://example.test/b",
    ]
    assert pages[0]["performance"] == 90.0


def test_main_writes_a_new_entry_first_and_keeps_the_old_one(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
):
    reports = tmp_path / "reports"
    reports.mkdir()
    write(reports, "a.report.json", report("https://example.test/a"))
    history = tmp_path / "docs" / "lighthouse-history.json"
    history.parent.mkdir()
    history.write_text(
        json.dumps([{"run_at": "old", "commit": "aaa", "pages": []}]), "utf-8"
    )
    monkeypatch.setattr(lighthouse_history, "HISTORY", history)
    monkeypatch.setenv("RUN_AT", "2026-12-12T20:54:02Z")
    monkeypatch.setenv("GITHUB_SHA", "83b5f6d0000000")
    assert lighthouse_history.main(["prog", str(reports)]) is None
    entries = json.loads(history.read_text(encoding="utf-8"))
    assert [e["run_at"] for e in entries] == ["2026-12-12T20:54:02Z", "old"]
    assert entries[0]["commit"] == "83b5f6d"
    assert entries[0]["pages"][0]["performance"] == 61.0
    assert "performance 61.0" in capsys.readouterr().out


def test_main_without_its_own_variables_uses_the_clock_and_no_commit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    reports = tmp_path / ".lighthouseci"
    reports.mkdir()
    write(reports, "a.report.json", report("https://example.test/a"))
    history = tmp_path / "docs" / "lighthouse-history.json"
    monkeypatch.setattr(lighthouse_history, "HISTORY", history)
    monkeypatch.delenv("RUN_AT", raising=False)
    monkeypatch.delenv("GITHUB_SHA", raising=False)
    monkeypatch.chdir(tmp_path)
    assert lighthouse_history.main(["prog"]) is None
    entry = json.loads(history.read_text(encoding="utf-8"))[0]
    assert entry["run_at"].endswith("Z")
    assert entry["commit"] == ""


def test_main_stops_when_no_report_was_written(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    history = tmp_path / "docs" / "lighthouse-history.json"
    monkeypatch.setattr(lighthouse_history, "HISTORY", history)
    with pytest.raises(SystemExit) as stop:
        lighthouse_history.main(["prog", str(tmp_path / "empty")])
    assert "no *.report.json" in str(stop.value)
    assert not history.exists()


def test_run_as_a_script(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """The entry point itself: run the file the way the workflow runs it."""
    import runpy
    import sys

    reports = tmp_path / "reports"
    reports.mkdir()
    write(reports, "a.report.json", report("https://example.test/a"))
    history = tmp_path / "docs" / "lighthouse-history.json"
    # The module reads this at import, and runpy imports it fresh, so the environment is the
    # only way to keep the test out of the repo's own history file.
    monkeypatch.setenv("LIGHTHOUSE_HISTORY", str(history))
    monkeypatch.setattr(sys, "argv", ["lighthouse_history.py", str(reports)])
    runpy.run_path(str(TOOLS / "lighthouse_history.py"), run_name="__main__")
    assert (
        json.loads(history.read_text(encoding="utf-8"))[0]["pages"][0]["performance"]
        == 61.0
    )
