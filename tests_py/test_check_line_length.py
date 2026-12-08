"""check_line_length.py: long lines fail, unwrappable ones are counted and allowed."""

import subprocess

import pytest
from conftest import load_tool, run_script

LONG = "word " * 30


def test_reports_long_lines_and_fails(tmp_path, capsys):
    f = tmp_path / "a.js"
    f.write_text("short\n" + "// " + LONG + "\n")
    assert load_tool("check_line_length.py").main([str(f)]) == 1
    out = capsys.readouterr().out
    assert f"{f}:2: 153 characters (limit 100)" in out
    assert "1 lines over 100 characters; 0 unwrappable lines allowed" in out


def test_exit_code_is_one_when_too_long(tmp_path):
    f = tmp_path / "a.md"
    f.write_text(LONG + "\n")
    with pytest.raises(SystemExit) as stop:
        run_script("check_line_length.py", [f])
    assert stop.value.code == 1


def test_unwrappable_lines_are_allowed(tmp_path):
    url = tmp_path / "a.html"
    url.write_text('  href="https://example.com/' + "x" * 100 + '"\n')
    data = tmp_path / "b.json"
    data.write_text('{\n  "note": "' + LONG + '",\n  "last": "' + LONG + '"\n}\n')
    with pytest.raises(SystemExit) as stop:
        run_script("check_line_length.py", [url, data])
    assert stop.value.code == 0


def test_json_lines_that_are_not_strings_still_fail(tmp_path):
    f = tmp_path / "c.json"
    f.write_text('{ "list": [' + ", ".join(["1"] * 60) + "] }\n")
    with pytest.raises(SystemExit) as stop:
        run_script("check_line_length.py", [f])
    assert stop.value.code == 1


def test_default_is_every_tracked_text_file(tmp_path, monkeypatch):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    (tmp_path / "ok.py").write_text("x = 1\n")
    (tmp_path / "package-lock.json").write_text('{ "a": [' + "1, " * 60 + "] }\n")
    (tmp_path / "notes.txt").write_text(LONG + "\n")
    subprocess.run(["git", "-C", str(tmp_path), "add", "."], check=True)
    with pytest.raises(SystemExit) as stop:
        run_script("check_line_length.py", cwd=tmp_path)
    assert stop.value.code == 0
