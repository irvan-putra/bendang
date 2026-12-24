"""regency_merge.py: match two PDRB editions to regency outlines (exact, fuzzy, none)."""

import json

from conftest import run_script


def feature(code, prov, name, geometry=True):
    props = {"KDPKAB": code, "WADMPR": prov, "WADMKK": name}
    return {"properties": props, "geometry": {"type": "Polygon"} if geometry else None}


def run_merge(tmp_path, features, e24, e25):
    paths = {}
    for key, data in (("kab", {"features": features}), ("e24", e24), ("e25", e25)):
        paths[key] = tmp_path / f"{key}.json"
        paths[key].write_text(json.dumps(data))
    gdp, rep = tmp_path / "gdp.json", tmp_path / "rep.json"
    out = run_script(
        "regency_merge.py", [paths["kab"], paths["e24"], paths["e25"], gdp, rep]
    )
    return out, json.loads(gdp.read_text()), json.loads(rep.read_text())


def test_merge_exact_fuzzy_none_and_revised(tmp_path):
    features = [
        feature("11.01", "Aceh", "Kabupaten Aceh Besar"),
        feature("11.71", "Aceh", "Kota Administrasi Banda Aceh"),
        feature("11.02", "Aceh", "Kabupaten Pidie"),
        feature("11.03", "Aceh", "Kabupaten Zzz"),
        feature("11.04", "Aceh", "Kabupaten Cross"),
        feature("11.05", "Aceh", "Kabupaten Bandungg"),
        feature("11.06", "Aceh", "Kabupaten OnlyOld"),
        feature("12.01", "Aceh", "Kabupaten Toba"),
        feature("34.01", "Daerah Istimewa Yogyakarta", "Kabupaten Sleman"),
        feature("11.07", "Aceh", "Kabupaten Gone", geometry=False),
    ]
    e25 = {
        "Aceh": {
            "Kab Aceh Besar": {"2025": 100.4, "2024": 200},
            "Kota Banda Aceh": {"2025": 50.0, "2024": 49},
            "Kab Pidiee": {"2024": 70.0},
            "Kota Pidie": {"2025": 9},
            "Kab Toba Samosir": {"2025": 12},
        },
        "DI Yogyakarta": {
            "Kab Sleman": {"2025": 33},
            "Kab Cross": {"2025": 44},
            "Kab Bandung": {"2025": 55},
        },
    }
    e24 = {
        "Aceh": {
            "Kab Aceh Besar": {"2024": 100},
            "Kota Banda Acehh": {"2024": 48},
            "Kab Pidiee": {"2024": 70.0},
            "Kab OnlyOld": {"2024": 5},
        },
    }
    out, gdp, rep = run_merge(tmp_path, features, e24, e25)
    assert gdp["11.01"] == 100 and gdp["11.71"] == 50 and gdp["11.02"] == 70
    assert gdp["11.04"] == 44 and gdp["11.05"] == 55 and gdp["11.06"] == 5
    assert gdp["12.01"] == 12 and gdp["34.01"] == 33
    assert "11.03" not in gdp and rep["none"] == [["Zzz", "Aceh"]]
    assert rep["revised"] == [
        ["Aceh Besar", "Aceh", 100, 200, 100.0],
        ["Banda Aceh", "Aceh", 48, 49, 2.1],
    ]
    fuzzy = {tuple(x) for x in rep["fuzzy"]}
    assert ("Pidie", "Aceh", "fuzzy:Kab Pidiee") in fuzzy
    assert ("Bandungg", "Aceh", "fuzzy:Kab Bandung") in fuzzy
    assert ("Banda Aceh", "Aceh", "fuzzy:Kota Banda Acehh") in fuzzy
    assert len(rep["rows"]) == 9 and "8 with money; 1 none; 3 fuzzy; 2 revised" in out


def test_merge_with_single_province_editions(tmp_path):
    features = [feature("11.01", "Aceh", "Kabupaten Aceh Besar")]
    edition = {"Aceh": {"Kab Aceh Besar": {"2025": 1, "2024": 1}}}
    out, gdp, rep = run_merge(tmp_path, features, edition, edition)
    assert gdp == {"11.01": 1} and rep["fuzzy"] == [] and "0 revised" in out
