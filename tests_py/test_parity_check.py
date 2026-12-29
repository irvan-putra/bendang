"""parity_check.py compares the page (fake Chrome) with core_sim.js (faked node output)."""

import io
import json
import runpy
from contextlib import redirect_stdout

import pytest
from conftest import TOOLS, install_fake_chrome, run_script

# The hash is the game's state as JSON, which is what both sides send and what the check parses
# to compare them as data (#108): a bare token here is not a state and cannot be compared.
# A float and a list as well as the plain figures: canon() rounds a float and walks a list, and a
# state that held only whole numbers left both branches unread.
STATE = json.dumps({"turn": 1, "gold": 5.5, "cities": [1, 2]})
OTHER = json.dumps({"turn": 9, "gold": 5.5, "cities": [1, 2]})
NODE = {"steps": [0, 1, "a1.000"], "hash": STATE}


def page_for(cfg):
    realm = cfg["realm"]
    if realm == "Broken":
        return {}
    if realm == "Diff":
        return {"value": {"steps": [0, 9, "a1.000"], "hash": OTHER}}
    if realm == "Short":
        return {"value": {"steps": [0, 1], "hash": STATE}}
    if realm == "Err":
        return {
            "value": {"error": "no realm", "steps": [0, 1, "a1.000"], "hash": OTHER}
        }
    return {"value": NODE}


def handler(method, params):
    if method == "Runtime.evaluate" and "Math.random" in params["expression"]:
        cfg = json.loads(params["expression"].rsplit("})(", 1)[1].rstrip(");\n"))
        return {"result": page_for(cfg)}
    return {"result": {}}


@pytest.fixture
def fake(monkeypatch):
    install_fake_chrome(monkeypatch, handler)
    # The core can refuse a realm as well as the page: one game gets an error from both sides.
    monkeypatch.setattr(
        "subprocess.check_output",
        lambda cmd: json.dumps(
            {"error": "no realm", "steps": []} if "Err" in cmd else NODE
        ).encode(),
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
    assert "first step difference at 1" in out and "state equal: False" in out
    assert "first step difference at 2" in out and "no realm" in out
