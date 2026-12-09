"""parity_check.py compares the page (fake Chrome) with core_sim.js (faked node output)."""

import io
import json
import runpy
from contextlib import redirect_stdout

import pytest
from conftest import TOOLS, install_fake_chrome, run_script

NODE = {"steps": [0, 1, "a1.000"], "hash": "h"}


def page_for(cfg):
    realm = cfg["realm"]
    if realm == "Broken":
        return {}
    if realm == "Diff":
        return {"value": {"steps": [0, 9, "a1.000"], "hash": "other"}}
    if realm == "Short":
        return {"value": {"steps": [0, 1], "hash": "h"}}
    if realm == "Err":
        return {"value": {"error": "no realm", "steps": [0, 1, "a1.000"], "hash": "z"}}
    return {"value": NODE}


def handler(method, params):
    if method == "Runtime.evaluate" and "Math.random" in params["expression"]:
        cfg = json.loads(params["expression"].rsplit("})(", 1)[1].rstrip(");\n"))
        return {"result": page_for(cfg)}
    return {"result": {}}


@pytest.fixture
def fake(monkeypatch):
    install_fake_chrome(monkeypatch, handler)
    monkeypatch.setattr(
        "subprocess.check_output", lambda cmd: json.dumps(NODE).encode()
    )


def test_default_games_all_match(fake):
    with pytest.raises(SystemExit) as stop:
        run_script("parity_check.py")
    assert stop.value.code == 0


def test_differences_are_reported(fake, monkeypatch):
    buf = io.StringIO()
    games = [
        "Same:1:first:1650",
        "Diff:1:first:1650",
        "Short:1:first:1650",
        "Err:1:last:1650",
    ]
    games.append("Broken:1:random:1650")
    monkeypatch.setattr("sys.argv", ["x", *games])
    with redirect_stdout(buf), pytest.raises(SystemExit) as stop:
        runpy.run_path(str(TOOLS / "parity_check.py"), run_name="__main__")
    out = buf.getvalue()
    assert stop.value.code == 1 and "PARITY FAILED (4)" in out
    assert "same Same:1:first:1650 3 steps" in out
    assert "first step difference at 1" in out and "hash equal: False" in out
    assert "first step difference at 2" in out and "no realm" in out
