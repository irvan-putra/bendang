import json

from conftest import run_script


def sq(lon, lat, size):
    return [
        [lon, lat],
        [lon + size, lat],
        [lon + size, lat + size],
        [lon, lat + size],
        [lon, lat],
    ]


def feat(name, prov, code, geom):
    return {
        "geometry": geom,
        "properties": {"WADMKK": name, "WADMPR": prov, "KDPKAB": code},
    }


def poly(*rings):
    return {"type": "Polygon", "coordinates": list(rings)}


KAB = {
    "features": [
        feat("Gone", "Aceh", "11.00", None),
        # a big square with a hole, many points on one side so the simplifier recurses
        feat(
            "Kabupaten Alpha",
            "Aceh",
            "11.01",
            poly(
                [[100, 0], [100.5, 0.3], [101, 0], [101, 1], [100, 1], [100, 0]],
                sq(100.2, 0.4, 0.2),
            ),
        ),
        # a polygon plus a tiny island: the island is dropped
        feat(
            "Kota Beta",
            "Aceh",
            "11.71",
            {
                "type": "MultiPolygon",
                "coordinates": [[sq(102, 0, 1)], [sq(105, 5, 0.01)]],
            },
        ),
        # only tiny islands: kept unsimplified
        feat(
            "Kepulauan Seribu",
            "DKI Jakarta",
            "31.01",
            {
                "type": "MultiPolygon",
                "coordinates": [[sq(106, -5, 0.01)], [sq(106.1, -5, 0.01)]],
            },
        ),
        # a thin sliver that simplifies to two points: falls back to the raw outline
        feat(
            "Sliver",
            "Aceh",
            "11.02",
            poly([[107, 1], [107.001, 1], [107, 1.001], [107, 1]]),
        ),
        # only tiny islands with too few points: nothing to draw, dropped
        feat(
            "Dot",
            "Aceh",
            "11.03",
            {
                "type": "MultiPolygon",
                "coordinates": [
                    [[[108, 1], [108.01, 1], [108, 1]]],
                    [sq(109, 1, 0.01)[:3]],
                ],
            },
        ),
    ]
}
SQL = (
    "('11.01','Kabupaten Alpha','1','2','1000'),"
    "('11.71','Kota Beta','1','2','2000'),"
    "('31.01','Kepulauan Seribu','1','2','3000')"
)


def run(tmp_path, args):
    (tmp_path / "site").mkdir(exist_ok=True)
    (tmp_path / "kab.json").write_text(json.dumps(KAB))
    out = run_script("build_regency.py", args, cwd=tmp_path)
    return out, json.loads((tmp_path / "site" / "data-regency.json").read_text())


def test_builds_without_population(tmp_path):
    out, doc = run(tmp_path, ["kab.json"])
    assert out.startswith("4 regencies, 1 missing; no population: []")
    assert doc["transform"].startswith("game map coordinates")
    assert doc["missing"] == ["Gone, Aceh"]
    names = [row[0] for row in doc["rows"]]
    assert names.count("Kabupaten Alpha") == 1
    assert "Kepulauan Seribu" in names and "Sliver" in names and "Dot" not in names
    alpha = [row for row in doc["rows"] if row[0] == "Kabupaten Alpha"][0]
    assert alpha[1] == "Aceh" and isinstance(alpha[2], int)
    assert alpha[3].startswith("M") or "L" in alpha[3]


def test_builds_with_population_and_money(tmp_path):
    (tmp_path / "pend.sql").write_text(SQL)
    (tmp_path / "gdp.json").write_text(json.dumps({"11.01": 77}))
    out, doc = run(tmp_path, ["kab.json", "pend.sql", "gdp.json"])
    assert out.startswith("4 regencies, 1 missing; no population: ['Sliver']")
    money = {row[0]: (row[4], row[5]) for row in doc["rows"]}
    assert money["Kabupaten Alpha"] == (1000, 77)
    assert money["Kepulauan Seribu"] == (3000, None)
    # The one the population file does not name: no figure, and the run said so above.
    assert money["Sliver"] == (None, None)
