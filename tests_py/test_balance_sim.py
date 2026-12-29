"""balance_sim.py drives Chrome over a websocket; Chrome, the socket and the server are faked."""

import json
import urllib.request

import pytest
from conftest import install_fake_chrome, load_tool, run_script

SNAP = {
    "t": 1602,
    "era": "early",
    "gold": 10,
    "food": 5,
    "prod": 1,
    "tech": 2,
    "str": 3,
}


def play_result(realm, seed):
    snaps = {"1602": dict(SNAP, gold=seed % 7, happy=50), "1950": dict(SNAP, happy=40)}
    gates = {"Gate A": {"offered": 4, "disabled": 1, "soft": 2}}
    return {
        "realm": realm,
        "seed": seed,
        "snaps": snaps,
        "gates": gates,
        "cards": 3,
        "advanced": True,
    }


def handler(method, params):
    if method != "Runtime.evaluate":
        return {}
    expr = params["expression"]
    if "KINGDOMS" in expr:
        return {"result": {"value": json.dumps(["Alpha", "Bad", "Gamma"])}}
    if "localStorage" in expr:
        return {"result": {}}
    cfg = json.loads(expr.rsplit("})(", 1)[1].rstrip(");\n")) if "})(" in expr else {}
    if cfg.get("realm") == "Bad":
        return {"result": {}}
    return {"result": {"value": play_result(cfg["realm"], cfg["seed"])}}


def test_run_and_report(tmp_path, monkeypatch):
    install_fake_chrome(monkeypatch, handler)
    out_file = tmp_path / "out.json"
    argv = [
        "run",
        "--out",
        out_file,
        "--games",
        "2",
        "--label",
        "t",
        "--policy",
        "random,first",
    ]
    out = run_script("balance_sim.py", argv)
    results = json.loads(out_file.read_text())
    assert f"{len(results)} games -> {out_file}" in out and len(results) == 12
    assert {r["label"] for r in results} == {"t"}
    assert sum("error" in r for r in results) == 4
    # a realm filter keeps only the named realm
    only = tmp_path / "only.json"
    run_script(
        "balance_sim.py", ["run", "--out", only, "--games", "1", "--realm", "Gamma"]
    )
    assert {r["realm"] for r in json.loads(only.read_text())} == {"Gamma"}
    rep = run_script("balance_sim.py", ["report", out_file])
    assert "games=8 (errors 4)" in rep and "Gate A" in rep and "at 1950: n=8" in rep
    assert "ALL: Treasury p10" in rep and "happy at 1602" in rep


def test_a_realm_name_that_matches_nothing_stops_the_batch(tmp_path, monkeypatch):
    install_fake_chrome(monkeypatch, handler)
    out_file = tmp_path / "out.json"
    with pytest.raises(SystemExit) as e:
        run_script(
            "balance_sim.py",
            ["run", "--out", out_file, "--games", "1", "--realm", "srivijaya"],
        )
    # the picker's own names are what it answers to, and a miss says so instead of writing a
    # batch of 0 games and exiting 0 (#108)
    assert "no realm named srivijaya" in str(e.value)
    assert "Alpha, Bad, Gamma" in str(e.value)
    assert not out_file.exists()


def test_a_batch_where_no_game_advanced_fails(tmp_path, monkeypatch):
    def stuck(method, params):
        if method != "Runtime.evaluate":
            return {}
        expr = params["expression"]
        if "KINGDOMS" in expr:
            return {"result": {"value": json.dumps(["Alpha"])}}
        if "localStorage" in expr:
            return {"result": {}}
        return {
            "result": {
                "value": {
                    "realm": "Alpha",
                    "seed": 1,
                    "snaps": {},
                    "gates": {},
                    "cards": 0,
                    "advanced": False,
                }
            }
        }

    install_fake_chrome(monkeypatch, stuck)
    out_file = tmp_path / "out.json"
    with pytest.raises(SystemExit) as e:
        run_script("balance_sim.py", ["run", "--out", out_file, "--games", "1"])
    assert e.value.code == 1
    # the file is written first, so the state it stopped in can be read
    assert json.loads(out_file.read_text())[0]["advanced"] is False


def test_report_handles_missing_data(tmp_path):
    no_1602 = {
        "realm": "R",
        "seed": 1,
        "snaps": {},
        "gates": {},
        "label": "x",
        "stuck": 1,
    }
    path = tmp_path / "a.json"
    path.write_text(json.dumps([no_1602]))
    empty = tmp_path / "b.json"
    empty.write_text("[]")
    out = run_script("balance_sim.py", ["report", path, empty])
    assert "no run reached 1602" in out and "label=x" in out
    assert "ALL:" not in out and "Gate reachability" not in out


def test_quantile():
    balance_sim = load_tool("balance_sim.py")

    assert balance_sim.q([1, 2, 3, 4], 0.5) == 2.5
    assert balance_sim.q([5], 0.9) == 5


def test_serve_really_serves_the_site(monkeypatch):
    balance_sim = load_tool("balance_sim.py")

    srv = balance_sim.serve(0)
    try:
        port = srv.server_address[1]
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/index.html") as r:
            assert r.status == 200
    finally:
        srv.shutdown()


def test_chrome_failures(monkeypatch):
    balance_sim = load_tool("balance_sim.py")

    install_fake_chrome(monkeypatch, handler)
    monkeypatch.setattr("shutil.which", lambda name: None)
    with pytest.raises(SystemExit, match="Chrome or Chromium not found"):
        balance_sim.Chrome(1)

    def refuse(url):
        raise OSError("closed")

    monkeypatch.setattr(
        "shutil.which", lambda name: "/usr/bin/chromium" if "chromium" == name else None
    )
    monkeypatch.setattr("urllib.request.urlopen", refuse)
    with pytest.raises(RuntimeError, match="debugging port"):
        balance_sim.Chrome(1)


def test_chrome_close_survives_a_broken_socket(monkeypatch):
    balance_sim = load_tool("balance_sim.py")

    install_fake_chrome(monkeypatch, handler)
    ch = balance_sim.Chrome(1)

    def boom():
        raise OSError("gone")

    ch.ws.close = boom
    ch.close()
