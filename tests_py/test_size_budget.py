"""Tests for tools/size_budget.py: one gzipped budget per published page."""

import gzip
import importlib.util
import io
import json
import random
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
    """A site with one page at the top and one in a subdirectory that loads ../a.js."""
    site = tmp_path / "site"
    (site / "sub").mkdir(parents=True)
    (site / "a.js").write_bytes(b"x" * raw)
    (site / "style.css").write_bytes(b"body { color: red; }")
    (site / "index.html").write_text(
        '<script src="a.js"></script><link rel="stylesheet" href="style.css">',
        encoding="utf-8",
    )
    (site / "sub" / "index.html").write_text(
        '<script src="../a.js"></script>', encoding="utf-8"
    )
    (site / "_draft.html").write_text("", encoding="utf-8")
    return site


def filler(n):
    """n bytes that do not compress, so a percentage of the weight is a real change."""
    return random.Random(0).randbytes(n)


def write_config(tmp_path, config):
    path = tmp_path / "budget.json"
    path.write_text(json.dumps(config), encoding="utf-8")
    return path


def run_check(site, config_path):
    out = io.StringIO()
    over = sb.check(site, config_path, out=out)
    return over, out.getvalue()


def test_published_pages_walks_subdirectories_and_skips_underscore(tmp_path):
    site = make_site(tmp_path)
    assert sb.published_pages(site) == ["index.html", "sub/index.html"]


def test_page_files_resolves_a_subdirectory_page_and_drops_duplicates(tmp_path):
    site = make_site(tmp_path)
    assert sb.page_files(site, "index.html") == ["a.js", "index.html", "style.css"]
    assert sb.page_files(site, "sub/index.html") == ["a.js", "sub/index.html"]


def test_measure_raw_and_gzip(tmp_path):
    site = make_site(tmp_path, raw=1000)
    raw, gz = sb.measure(site / "a.js")
    assert raw == 1000
    assert gz == len(gzip.compress(b"x" * 1000, compresslevel=9, mtime=0))


def test_weights_are_per_page_not_per_file(tmp_path):
    site = make_site(tmp_path)
    got = sb.weights(site)
    assert set(got) == {"index.html", "sub/index.html"}
    # the page that loads the stylesheet weighs more than the one that does not
    assert got["index.html"]["gzip"] > got["sub/index.html"]["gzip"]


def test_budgets_store_the_measured_weight_per_page():
    config = sb.budgets({"a.html": {"raw": 500, "gzip": 200}}, warn_pct=5)
    assert config["pages"] == {"a.html": 200}
    assert config["warn_pct"] == 5


def test_check_passes_within_budget(tmp_path):
    site = make_site(tmp_path)
    config = sb.budgets(sb.weights(site))
    over, table = run_check(site, write_config(tmp_path, config))
    assert over == []
    assert "index.html" in table and "gzip" in table


def test_check_warns_and_passes_inside_the_band(tmp_path):
    site = make_site(tmp_path, raw=20000)
    (site / "a.js").write_bytes(filler(20000))
    config = sb.budgets(sb.weights(site))
    # a small addition: over the number, inside the five percent band
    (site / "a.js").write_bytes(filler(20400))
    over, table = run_check(site, write_config(tmp_path, config))
    assert over == []
    assert "warn:" in table


def test_check_fails_beyond_the_band(tmp_path):
    site = make_site(tmp_path, raw=20000)
    (site / "a.js").write_bytes(filler(20000))
    config = sb.budgets(sb.weights(site))
    (site / "a.js").write_bytes(filler(30000))
    over, table = run_check(site, write_config(tmp_path, config))
    assert any("index.html" in line and "over" in line for line in over)


def test_check_fails_on_page_without_budget(tmp_path):
    site = make_site(tmp_path)
    config = sb.budgets(sb.weights(site))
    del config["pages"]["sub/index.html"]
    over, table = run_check(site, write_config(tmp_path, config))
    assert any("no budget" in line for line in over)


def test_check_fails_on_a_budget_for_a_page_that_is_gone(tmp_path):
    site = make_site(tmp_path)
    config = sb.budgets(sb.weights(site))
    config["pages"]["gone.html"] = 100
    over, table = run_check(site, write_config(tmp_path, config))
    assert any("not published any more" in line for line in over)


def test_main_write_then_check(tmp_path, monkeypatch):
    site = make_site(tmp_path)
    config_path = tmp_path / "size_budget.json"
    monkeypatch.setattr(sb, "ROOT", tmp_path)
    monkeypatch.setattr(sb, "CONFIG", config_path)
    assert sb.main(["--write"]) == 0
    assert sb.main([]) == 0
    (site / "a.js").write_bytes(b"x" * 100000)
    assert sb.main([]) == 1


def test_runs_as_a_script_on_the_repo():
    from conftest import run_script

    with pytest.raises(SystemExit) as stop:
        run_script("size_budget.py")
    assert stop.value.code == 0


def test_page_files_ignores_refs_that_are_not_a_file_in_the_repo(tmp_path):
    site = make_site(tmp_path)
    (site / "mixed.html").write_text(
        '<script src=""></script>'
        '<script src="https://cdn.example.test/lib.js"></script>'
        '<script src="//cdn.example.test/other.js"></script>'
        '<link rel="stylesheet" href="photo.png">'
        '<link rel="stylesheet" href="#top">'
        '<link rel="stylesheet" href="mailto:irvan.putra@gmail.com">'
        '<link rel="stylesheet" href="data:text/css,body{}">',
        encoding="utf-8",
    )
    assert sb.page_files(site, "mixed.html") == ["mixed.html"]


def test_page_files_ignores_a_ref_that_resolves_outside_the_site(tmp_path):
    site = make_site(tmp_path)
    (tmp_path / "outside.js").write_bytes(b"x" * 10)
    (site / "escaping.html").write_text(
        '<script src="../../outside.js"></script>', encoding="utf-8"
    )
    assert sb.page_files(site, "escaping.html") == ["escaping.html"]


def test_page_files_ignores_a_ref_to_a_file_that_is_not_there(tmp_path):
    site = make_site(tmp_path)
    (site / "broken.html").write_text(
        '<script src="missing.js"></script>', encoding="utf-8"
    )
    assert sb.page_files(site, "broken.html") == ["broken.html"]
