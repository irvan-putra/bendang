import json

from conftest import run_script

NAMES = [
    "Kota Sibolga",
    "Kota Tebing Tinggi",
    "Kota Padang Panjang",
    "Kota Bukittinggi",
    "Kepulauan Seribu",
    "Kota Magelang",
    "Kota Mojokerto",
]


def test_adds_missing_regencies_and_drops_empty_ones(tmp_path):
    kab = {
        "features": [
            {
                "geometry": {"type": "Polygon", "coordinates": []},
                "properties": {"WADMKK": "A"},
            },
            {"geometry": None, "properties": {"WADMKK": "junk"}},
        ]
    }
    gb = {
        "features": [
            {
                "geometry": {"type": "Point", "coordinates": [i, i]},
                "properties": {"shapeName": n},
            }
            for i, n in enumerate(NAMES)
        ]
    }
    (tmp_path / "kab.json").write_text(json.dumps(kab))
    (tmp_path / "gb.json").write_text(json.dumps(gb))
    out = run_script(
        "add_outlines.py",
        [tmp_path / "kab.json", tmp_path / "gb.json", tmp_path / "out.json"],
    )
    assert out == "8 features with geometry\n"
    feats = json.loads((tmp_path / "out.json").read_text())["features"]
    assert [f["properties"]["WADMKK"] for f in feats][:2] == ["A", "Kota Sibolga"]
    assert feats[-1]["properties"] == {
        "WADMKK": "Kota Mojokerto",
        "WADMPR": "Jawa Timur",
        "KDPKAB": "35.76",
    }
