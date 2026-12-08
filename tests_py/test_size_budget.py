"""Tests for tools/size_budget.py: the start-page size budget."""

import gzip
import importlib.util
import io
import json
import sys
from pathlib import Path

import pytest

TOOLS = Path(__file__).resolve().parent.parent / "tools"
sys.path.insert(0, str(TOOLS))
spec = importlib.util.spec_from_file_location("size_budget", TOOLS / "size_budget.py")
assert spec is not None and spec.loader is not None
sb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sb)


def make_site(tmp_path, raw=100):
    site = tmp_path / "site"
    site.mkdir()
    (site / "a.js").write_bytes(b"x" * raw)
    (site / "style.css").write_bytes(b"body { color: red; }")
    (site / "index.html").write_text(
        '<script src="a.js"></script><link rel="stylesheet" href="style.css">',
        encoding="utf-8",
    )
    return site


def budgets_for(site, headroom=5):
    sizes = {name: sb.measure(site / name) for name in sb.loaded_files(site)}
    return budgets_set_total(sb.budgets(sizes, headroom))


def budgets_set_total(config, raw=None, gz=None):
    if raw is not None:
        config["total"] = {"raw": raw, "gzip": gz}
    return config


def write_config(tmp_path, config):
    path = tmp_path / "budget.json"
    path.write_text(json.dumps(config), encoding="utf-8")
    return path


def run_check(site, config_path):
    out = io.StringIO()
    over = sb.check(site, config_path, out=out)
    return over, out.getvalue()


def test_loaded_files_includes_index_scripts_and_styles(tmp_path):
    site = make_site(tmp_path)
    assert sb.loaded_files(site) == ["index.html", "a.js", "style.css"]


def test_measure_raw_and_gzip(tmp_path):
    site = make_site(tmp_path, raw=1000)
    raw, gz = sb.measure(site / "a.js")
    assert raw == 1000
    assert gz == len(gzip.compress(b"x" * 1000, compresslevel=9, mtime=0))


def test_budgets_add_headroom_rounded_up():
    config = sb.budgets({"a.js": (101, 53)}, 5)
    assert config["files"]["a.js"] == {"raw": 107, "gzip": 56}
    assert config["total"] == {"raw": 107, "gzip": 56}
    assert config["headroom_pct"] == 5


def test_check_passes_within_budget(tmp_path):
    site = make_site(tmp_path)
    over, table = run_check(site, write_config(tmp_path, budgets_for(site)))
    assert over == []
    assert "TOTAL" in table and "a.js" in table


def test_check_fails_over_budget(tmp_path):
    site = make_site(tmp_path)
    config = budgets_for(site)
    (site / "a.js").write_bytes(b"x" * 10000)
    over, table = run_check(site, write_config(tmp_path, config))
    assert any("a.js" in line and "over" in line for line in over)


def test_check_fails_on_file_without_budget(tmp_path):
    site = make_site(tmp_path)
    config = budgets_for(site)
    del config["files"]["a.js"]
    over, table = run_check(site, write_config(tmp_path, config))
    assert any("no budget" in line for line in over)


def test_check_fails_on_total_over_budget(tmp_path):
    site = make_site(tmp_path)
    config = budgets_set_total(budgets_for(site), raw=1, gz=1)
    over, table = run_check(site, write_config(tmp_path, config))
    assert any(line.startswith("total:") for line in over)


def test_main_write_then_check(tmp_path, monkeypatch):
    site = make_site(tmp_path)
    config_path = tmp_path / "size_budget.json"
    monkeypatch.setattr(sb, "ROOT", tmp_path)
    monkeypatch.setattr(sb, "CONFIG", config_path)
    assert sb.main(["--write"]) == 0
    assert sb.main([]) == 0
    (site / "a.js").write_bytes(b"x" * 10000)
    assert sb.main([]) == 1


def test_runs_as_a_script_on_the_repo():
    from conftest import run_script

    with pytest.raises(SystemExit) as stop:
        run_script("size_budget.py")
    assert stop.value.code == 0
