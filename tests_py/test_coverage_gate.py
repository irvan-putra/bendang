"""Tests for tools/coverage_gate.py, the script that decides whether every check passes.

The gate reads what the two runners already wrote, so nothing here runs c8 or
coverage.py for real: subprocess is replaced with a stub that writes the report
the gate expects, and the source roots are a temporary tree. What is tested is
the gate's own logic — which directories count as source, what makes a file a
test, how a figure and its total are read, and every way main() can end.
"""

import importlib.util
import json
import os
import runpy
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
MODULE = ROOT / "tools" / "coverage_gate.py"

_spec = importlib.util.spec_from_file_location("bendang_coverage_gate", MODULE)
assert _spec is not None and _spec.loader is not None
gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gate)


def make_tree(root: Path, *paths: str) -> None:
    for rel in paths:
        full = root / rel
        full.parent.mkdir(parents=True, exist_ok=True)
        full.write_text("", encoding="utf-8")


class C8:
    """A stand-in for c8: it writes the JSON the gate reads, or writes nothing."""

    def __init__(self, report=None, stdout="", stderr="", write=True):
        self.report = report
        self.stdout = stdout
        self.stderr = stderr
        self.write = write
        self.calls = []

    def __call__(self, args, cwd=None, capture_output=None, text=None, env=None):
        self.calls.append({"args": args, "cwd": cwd, "env": env})
        if self.write:
            out = next(
                a.split("=", 1)[1] for a in args if a.startswith("--report-dir=")
            )
            os.makedirs(out, exist_ok=True)
            with open(
                os.path.join(out, "coverage-final.json"), "w", encoding="utf-8"
            ) as f:
                json.dump(self.report if self.report is not None else {}, f)
        return subprocess.CompletedProcess(args, 0, self.stdout, self.stderr)


class CoveragePy:
    """A stand-in for `python -m coverage json`: it writes the file, or does not."""

    def __init__(self, report=None, stdout="", stderr="", write=True):
        self.report = report
        self.stdout = stdout
        self.stderr = stderr
        self.write = write
        self.calls = []

    def __call__(self, args, cwd=None, capture_output=None, text=None, env=None):
        self.calls.append({"args": args, "cwd": cwd})
        if self.write:
            with open(args[-1], "w", encoding="utf-8") as f:
                json.dump(self.report if self.report is not None else {}, f)
        return subprocess.CompletedProcess(args, 0, self.stdout, self.stderr)


def source_roots_of(tmp_path, monkeypatch, *paths):
    make_tree(tmp_path, *paths)
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    return gate.source_roots()


def test_source_roots_takes_every_top_directory_that_holds_measured_source(
    tmp_path, monkeypatch
):
    roots = source_roots_of(
        tmp_path,
        monkeypatch,
        "site/page.js",
        "tools/deep/nested/tool.py",
        "server/app.mjs",
        "empty/README.md",
        "data/ignored.js",
        "node_modules/pkg/index.js",
        "tests_py/test_x.py",
        ".hidden/thing.js",
        "top-level-file.js",
    )

    assert roots == ["server", "site", "tools"]


def test_source_roots_skips_a_directory_whose_source_is_only_inside_a_not_source_tree(
    tmp_path, monkeypatch
):
    roots = source_roots_of(tmp_path, monkeypatch, "site/node_modules/pkg/index.js")

    assert roots == []


def test_is_test_recognises_the_suite_by_directory_and_by_name():
    assert gate.is_test(os.path.join("tests_py", "test_a.py"))
    assert gate.is_test(os.path.join("site", "tests", "a.js"))
    assert gate.is_test(os.path.join("site", "__tests__", "a.js"))
    assert gate.is_test(os.path.join("tools", "test_a.py"))
    assert gate.is_test(os.path.join("site", "a_test.js"))
    assert gate.is_test(os.path.join("site", "a.test.js"))
    assert gate.is_test(os.path.join("site", "tests.js"))


def test_is_test_leaves_product_files_alone():
    assert not gate.is_test(os.path.join("tools", "coverage_gate.py"))
    assert not gate.is_test(os.path.join("site", "page.js"))


def test_js_report_reads_every_measure_c8_wrote(tmp_path, monkeypatch):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    make_tree(tmp_path, "site/page.js")
    report = {
        str(tmp_path / "site" / "page.js"): {
            "s": {"0": 1, "1": 0},
            "f": {"0": 1},
            "b": {"0": [1, 0]},
            "statementMap": {
                "0": {"start": {"line": 1}},
                "1": {"start": {"line": 2}},
            },
        }
    }
    monkeypatch.setattr(gate.subprocess, "run", C8(report))

    files = gate.js_report(["site"])

    assert files == {
        os.path.join("site", "page.js"): {
            "statements": (1, 2),
            "functions": (1, 1),
            "branches": (1, 2),
            "lines": (1, 2),
        }
    }


def test_js_report_ignores_a_statement_with_no_line(tmp_path, monkeypatch):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    report = {
        str(tmp_path / "site" / "page.js"): {
            "s": {"0": 1},
            "f": {},
            "b": {},
            "statementMap": {"0": {"start": {}}},
        }
    }
    monkeypatch.setattr(gate.subprocess, "run", C8(report))

    files = gate.js_report(["site"])

    assert files[os.path.join("site", "page.js")]["lines"] == (0, 0)


def test_js_report_refuses_when_c8_wrote_nothing(tmp_path, monkeypatch):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    monkeypatch.setattr(gate.subprocess, "run", C8(stderr="c8 exploded", write=False))

    with pytest.raises(SystemExit) as excinfo:
        gate.js_report(["site"])

    assert "c8 wrote no report" in str(excinfo.value)
    assert "c8 exploded" in str(excinfo.value)


def test_js_report_falls_back_to_stdout_when_c8_wrote_no_stderr(tmp_path, monkeypatch):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    monkeypatch.setattr(gate.subprocess, "run", C8(stdout="no data", write=False))

    with pytest.raises(SystemExit) as excinfo:
        gate.js_report(["site"])

    assert "no data" in str(excinfo.value)


def test_py_report_reads_the_uploaded_json(tmp_path, monkeypatch):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    make_tree(tmp_path, "coverage/python.json")
    (tmp_path / "coverage" / "python.json").write_text(
        json.dumps(
            {
                "files": {
                    str(tmp_path / "tools" / "a.py"): {
                        "summary": {
                            "covered_lines": 3,
                            "num_statements": 4,
                            "covered_branches": 1,
                            "num_branches": 2,
                        }
                    }
                }
            }
        ),
        encoding="utf-8",
    )

    files = gate.py_report()

    assert files == {
        os.path.join("tools", "a.py"): {
            "statements": (3, 4),
            "branches": (1, 2),
            "lines": (3, 4),
        }
    }


def test_py_report_runs_coverage_when_no_job_uploaded_a_report(tmp_path, monkeypatch):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    runner = CoveragePy(
        {
            "files": {
                str(tmp_path / "tools" / "a.py"): {
                    "summary": {"covered_lines": 1, "num_statements": 1}
                }
            }
        }
    )
    monkeypatch.setattr(gate.subprocess, "run", runner)

    files = gate.py_report()

    assert len(runner.calls) == 1
    assert files[os.path.join("tools", "a.py")]["statements"] == (1, 1)


def test_py_report_refuses_when_coverage_wrote_nothing(tmp_path, monkeypatch):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    monkeypatch.setattr(
        gate.subprocess, "run", CoveragePy(stderr="no data to report", write=False)
    )

    with pytest.raises(SystemExit) as excinfo:
        gate.py_report()

    assert "no coverage.py report" in str(excinfo.value)
    assert "no data to report" in str(excinfo.value)


def test_py_report_names_the_missing_upload_when_it_never_ran_coverage(
    tmp_path, monkeypatch
):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    monkeypatch.setattr(gate.subprocess, "run", CoveragePy(stdout="", write=False))

    with pytest.raises(SystemExit) as excinfo:
        gate.py_report()

    assert "no coverage.py report" in str(excinfo.value)


def test_totals_and_figure_read_a_measure_and_skip_one_that_is_absent():
    files = {
        "a": {"statements": (1, 2)},
        "b": {"statements": (1, 2), "functions": (1, 1)},
    }

    assert gate.totals(files, "statements") == (2, 4)
    assert gate.figure(files, "statements") == 50.0
    assert gate.figure(files, "functions") == 100.0
    assert gate.figure(files, "branches") is None


def test_report_prints_both_figures_and_records_what_is_below_100(capsys):
    files = {
        os.path.join("site", "page.js"): {
            "statements": (1, 2),
            "functions": (1, 1),
            "branches": (0, 0),
            "lines": (1, 1),
        },
        os.path.join("site", "a.test.js"): {
            "statements": (1, 1),
            "functions": (1, 1),
            "branches": (1, 1),
            "lines": (1, 1),
        },
    }
    problems = []

    gate.report("javascript", files, problems)

    out = capsys.readouterr().out
    assert "== javascript: 2 files measured" in out
    assert "total" in out and "product-only" in out
    assert "branches n/a" in out
    below = os.path.join("site", "page.js")
    assert problems == [
        f"javascript total: {below} is 1 of 2 (statements)",
        f"javascript product-only: {below} is 1 of 2 (statements)",
    ]


def test_report_says_nothing_when_everything_is_at_100(capsys):
    files = {
        os.path.join("site", "page.js"): {
            "statements": (1, 1),
            "functions": (1, 1),
            "branches": (1, 1),
            "lines": (1, 1),
        }
    }
    problems = []

    gate.report("javascript", files, problems)

    assert problems == []
    assert "statements 100.00%" in capsys.readouterr().out


def test_main_lists_what_each_runner_measures(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(gate, "ROOT", str(tmp_path))
    make_tree(tmp_path, "site/page.js")
    monkeypatch.setattr(
        gate, "js_report", lambda roots: {os.path.join("site", "page.js"): {}}
    )
    monkeypatch.setattr(gate, "py_report", lambda: {os.path.join("tools", "a.py"): {}})
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py", "--list"])

    assert gate.main() == 0
    out = capsys.readouterr().out
    assert "js " + os.path.join("site", "page.js") in out
    assert "py " + os.path.join("tools", "a.py") in out


def test_main_is_green_when_every_figure_is_at_100(monkeypatch, capsys):
    # A file the unreachable list does not name: a listed file at 100 is a stale entry and a red
    # gate, which is the behaviour its own test covers.
    monkeypatch.setattr(gate, "source_roots", lambda: ["site"])
    monkeypatch.setattr(
        gate,
        "js_report",
        lambda roots: {
            os.path.join("site", "not-listed.js"): {
                "statements": (1, 1),
                "functions": (1, 1),
                "branches": (1, 1),
                "lines": (1, 1),
            }
        },
    )
    monkeypatch.setattr(
        gate,
        "py_report",
        lambda: {
            os.path.join("tools", "a.py"): {
                "statements": (1, 1),
                "branches": (1, 1),
                "lines": (1, 1),
            }
        },
    )
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py"])

    assert gate.main() == 0
    assert "every measured file is at 100" in capsys.readouterr().out


def test_main_fails_and_names_each_figure_below_100(monkeypatch, capsys):
    monkeypatch.setattr(gate, "source_roots", lambda: ["site"])
    monkeypatch.setattr(
        gate,
        "js_report",
        lambda roots: {
            os.path.join("site", f"page{i}.js"): {
                "statements": (0, 1),
                "functions": (0, 1),
                "branches": (0, 1),
                "lines": (0, 1),
            }
            for i in range(20)
        },
    )
    monkeypatch.setattr(gate, "py_report", lambda: {})
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py"])

    assert gate.main() == 1
    out = capsys.readouterr().out
    assert "FAIL coverage javascript total" in out
    assert " more" in out
    assert "figure(s) below 100" in out


def test_main_fails_when_a_runner_could_not_be_read(monkeypatch, capsys):
    monkeypatch.setattr(gate, "source_roots", lambda: ["site"])

    def missing(roots):
        raise SystemExit("coverage gate: c8 wrote no report")

    monkeypatch.setattr(gate, "js_report", missing)
    monkeypatch.setattr(
        gate,
        "py_report",
        lambda: {
            os.path.join("tools", "a.py"): {
                "statements": (1, 1),
                "branches": (1, 1),
                "lines": (1, 1),
            }
        },
    )
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py"])

    assert gate.main() == 1
    out = capsys.readouterr().out
    assert "c8 wrote no report" in out
    assert "could not be read" in out


def test_main_fails_when_both_runners_could_not_be_read(monkeypatch, capsys):
    monkeypatch.setattr(gate, "source_roots", lambda: [])

    def missing(*_args):
        raise SystemExit("nothing to read")

    monkeypatch.setattr(gate, "js_report", missing)
    monkeypatch.setattr(gate, "py_report", missing)
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py"])

    assert gate.main() == 1
    out = capsys.readouterr().out
    assert "2 runner(s) could not be read" in out


def test_the_script_runs_as_a_script(monkeypatch, capsys):
    # The script's own entry point, with the two runners stubbed: --list returns before the
    # verdict, so the stub only has to stop c8 and coverage.py being run for real.
    monkeypatch.setattr(subprocess, "run", C8(write=False))
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py", "--list"])

    with pytest.raises(SystemExit) as excinfo:
        runpy.run_path(str(MODULE), run_name="__main__")

    assert excinfo.value.code == 0
    assert "coverage gate: source roots" in capsys.readouterr().out


def one_short_file(short):
    """One product file whose branches are short by the number given, everything else at 100."""
    return {
        os.path.join("site", "page.js"): {
            "statements": (1, 1),
            "functions": (1, 1),
            "branches": (4 - short, 4),
            "lines": (1, 1),
        }
    }


def test_report_explains_a_shortfall_the_unreachable_list_states(capsys):
    """A figure the list explains is not a problem, and the key comes back as explained."""
    problems = []
    exempt = {(os.path.join("site", "page.js"), "branches"): {"short": 1}}

    explained = gate.report("javascript", one_short_file(1), problems, exempt)

    assert problems == []
    assert explained == {(os.path.join("site", "page.js"), "branches")}
    assert "branches 75.00%" in capsys.readouterr().out


def test_report_fails_when_the_shortfall_is_not_the_number_the_list_states(capsys):
    """A listed file that gets shorter, or longer, than the list says is a problem either way."""
    problems = []
    exempt = {(os.path.join("site", "page.js"), "branches"): {"short": 1}}

    explained = gate.report("javascript", one_short_file(2), problems, exempt)

    assert explained == set()
    assert any("the count changed" in p for p in problems)
    assert any("explains 1" in p for p in problems)
    capsys.readouterr()


def test_report_fails_on_a_shortfall_no_entry_explains(capsys):
    """Nothing on the list means the figure is a problem, exactly as before the list existed."""
    problems = []

    gate.report("javascript", one_short_file(1), problems, {})

    assert any("is 3 of 4 (branches)" in p for p in problems)
    capsys.readouterr()


def test_stale_entries_names_the_listed_branches_that_are_no_longer_short():
    """A reason that has stopped being true is named, so the list cannot quietly go stale."""
    exempt = {
        (os.path.join("site", "page.js"), "branches"): {"short": 1},
        (os.path.join("site", "world-rules.js"), "branches"): {"short": 3},
    }
    explained = {(os.path.join("site", "page.js"), "branches")}
    measured = {key[0]: {} for key in exempt}

    assert gate.stale_entries(exempt, explained, measured) == [
        (os.path.join("site", "world-rules.js"), "branches")
    ]


def test_unreachable_ranges_reads_the_list_this_repository_carries():
    """The list on disk loads, and every range it names gives its reason."""
    exempt, total = gate.unreachable_ranges()

    assert total == sum(entry["short"] for entry in exempt.values())
    assert total >= 1
    for key, entry in exempt.items():
        assert entry["file"] == key[0]
        assert entry["measure"] == key[1]
        assert entry["short"] == len(entry["ranges"])
        for one in entry["ranges"]:
            assert isinstance(one["line"], int)
            assert len(one["reason"]) > 40


def test_unreachable_ranges_answers_nothing_when_the_list_is_missing(
    tmp_path, monkeypatch
):
    """A tree without the list is a tree with nothing explained, rather than a crash."""
    monkeypatch.setattr(gate, "UNREACHABLE", str(tmp_path / "none.json"))

    assert gate.unreachable_ranges() == ({}, 0)


def test_main_names_the_count_and_the_files_of_the_unreachable_list(
    monkeypatch, capsys
):
    """The gate prints the count it is excusing and the files they are in, and is green on them."""
    exempt, total = gate.unreachable_ranges()
    files = {}
    for (name, measure), entry in exempt.items():
        files.setdefault(
            name,
            {
                "statements": (1, 1),
                "functions": (1, 1),
                "branches": (4, 4),
                "lines": (1, 1),
            },
        )
        files[name][measure] = (4 - entry["short"], 4)
    monkeypatch.setattr(gate, "source_roots", lambda: ["site"])
    monkeypatch.setattr(gate, "js_report", lambda roots: files)
    monkeypatch.setattr(gate, "py_report", lambda: {})
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py"])

    assert gate.main() == 0
    out = capsys.readouterr().out
    assert f"{total} branch(es)" in out
    assert "unreachable by construction" in out
    for name in {key[0] for key in exempt}:
        assert name in out


def test_main_is_red_when_a_listed_file_is_shorter_than_the_list_says(
    monkeypatch, capsys
):
    """One branch more than the list explains is a red gate, which is how the count cannot grow."""
    exempt, _ = gate.unreachable_ranges()
    (name, measure), entry = sorted(exempt.items())[0]
    files = {
        name: {
            "statements": (1, 1),
            "functions": (1, 1),
            "branches": (4, 4),
            "lines": (1, 1),
        }
    }
    files[name][measure] = (4 - entry["short"] - 1, 4)
    monkeypatch.setattr(gate, "source_roots", lambda: ["site"])
    monkeypatch.setattr(gate, "js_report", lambda roots: files)
    monkeypatch.setattr(gate, "py_report", lambda: {})
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py"])

    assert gate.main() == 1
    assert "the count changed" in capsys.readouterr().out


def test_main_says_nothing_about_a_list_it_does_not_have(monkeypatch, capsys):
    """A tree with no manifest is a gate with nothing excused, and no line claiming otherwise."""
    monkeypatch.setattr(gate, "unreachable_ranges", lambda: ({}, 0))
    monkeypatch.setattr(gate, "source_roots", lambda: ["site"])
    monkeypatch.setattr(
        gate,
        "js_report",
        lambda roots: {
            os.path.join("site", "not-listed.js"): {
                "statements": (1, 1),
                "functions": (1, 1),
                "branches": (1, 1),
                "lines": (1, 1),
            }
        },
    )
    monkeypatch.setattr(gate, "py_report", lambda: {})
    monkeypatch.setattr(sys, "argv", ["coverage_gate.py"])

    assert gate.main() == 0
    assert "unreachable by construction" not in capsys.readouterr().out


def test_a_missing_c8_says_which_tool_and_how_to_install_it(monkeypatch):
    """A gate that dies with a traceback tells you nothing about what it was checking. Found on
    1 January 2027 running the gate in a clone with no node_modules: a FileNotFoundError out of
    subprocess, and no mention of c8 anywhere in it."""

    def missing(*args, **kwargs):
        raise FileNotFoundError(2, "No such file or directory", args[0][0])

    monkeypatch.setattr(gate.subprocess, "run", missing)
    with pytest.raises(SystemExit) as excinfo:
        gate.js_report(["site"])
    said = str(excinfo.value)
    assert "cannot run" in said
    assert "c8" in said
    assert "npm ci" in said
