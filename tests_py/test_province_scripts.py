import json
import shutil

import pytest
from conftest import run_script


@pytest.fixture(autouse=True)
def needs_node():
    """Every test here measures what node produces, so a machine without node has tested nothing.

    This fails rather than skipping: a skip reports a suite that did not run as a suite that
    passed. mise installs node from mise.toml, and CI proves it is on PATH before this suite runs.
    """
    if shutil.which("node") is None:
        raise AssertionError(
            "node is not on PATH: these tests measure the JavaScript, so without it nothing here "
            "has been tested"
        )


REGENCY_JS = """const REGENCY = [
  ["Kab A", "Aceh", 60, "M0", 400, 20],
  ["Kab B", "Aceh", 40, "M0", null, null],
  ["Kota C", "Kepulauan Bangka Belitung", 10, "M0", 100, 5],
  ["Kota D", "DKI Jakarta", 5, "M0", 50, 2],
];
"""


def make_site(tmp_path):
    (tmp_path / "site").mkdir()
    (tmp_path / "site" / "data-regency.js").write_text(REGENCY_JS)


PROV = {
    "Aceh": {"en": "Aceh", "area": 100, "pop": 500, "gold": 25},
    "Bangka Belitung": {"en": "Bangka Belitung", "area": 10, "pop": 100, "gold": 5},
    "Jakarta": {"en": "Jakarta", "area": 5, "pop": 50, "gold": 2},
}


def test_province_check_sums_by_province(tmp_path):
    make_site(tmp_path)
    (tmp_path / "prov.json").write_text(json.dumps(PROV))
    # the script reads /tmp/prov.json
    with open("/tmp/prov.json", "w") as f:
        json.dump(PROV, f)
    out = run_script("province_check.py", [tmp_path / "rows.json"], cwd=tmp_path)
    rows = json.loads((tmp_path / "rows.json").read_text())
    assert rows[0] == ["Aceh", "Aceh", 100, 100, 500, 400, 25, 20, 2]
    assert "TOTAL area 115 115 pop 650 550 money 32 27" in out
    assert out.splitlines()[0].split() == [
        "Aceh",
        "area",
        "+0.0%",
        "pop",
        "-20.0%",
        "money",
        "-20.0%",
        "2",
    ]


SQL = (
    "('11','Aceh','1','2','5000'),('11.01','Kab A','1','2','400'),"
    "('19','Kepulauan Bangka Belitung','1','2','900'),('99','Papua','1','2','7')"
)
PDRB = """\
Tabel/Table 1
PDRB Provinsi Aceh Atas Dasar Harga Berlaku
Jml Kab./Kota  1.000  2.000  3.000  4.000  5.000
Provinsi/Province  6.000  7.000  8.000  9.000  10.000
Jml Kab./Kota  9.000  9.000  9.000  9.000  9.000
Tabel/Table 2
PDRB Provinsi Kepulauan Bangka Belitung Atas Dasar Harga Berlaku
Jml Kab./Kota  1.000  2.000
   3.000  4.000
text row
   5.000  6.000  7.000  8.000  9.000  10.000  11.000  12.000  13.000  14.000  15.000
   99.000
Provinsi/Province  1.000 \u2013 \u2013 \u2013 2.000
Jml Kab./Kota  7.000
Jml Kab./Kota  8.000 8.000 8.000 8.000 8.000
Tabel/Table 3
PDRB Provinsi Tidak Ada
Tabel/Table 50
PDRB Provinsi Papua Atas Dasar Harga Berlaku
Jml Kab./Kota  1.000  2.000  3.000  4.000  5.000
Tabel/Table 4
Bukan header
Jml Kab./Kota  1.000  2.000  3.000  4.000  5.000
"""


def test_province_reconcile(tmp_path):
    make_site(tmp_path)
    (tmp_path / "pend.sql").write_text(SQL)
    (tmp_path / "pdrb.txt").write_text(PDRB)
    (tmp_path / "prov.json").write_text(json.dumps(PROV))
    out = run_script(
        "province_reconcile.py",
        [
            tmp_path / "pend.sql",
            tmp_path / "pdrb.txt",
            tmp_path / "prov.json",
            tmp_path / "out.json",
        ],
        cwd=tmp_path,
    )
    rows = {r["prov"]: r for r in json.loads((tmp_path / "out.json").read_text())}
    assert rows["Aceh"]["pop_kem"] == 5000
    assert rows["Aceh"]["gold_bps_jml"] == 5000
    assert rows["Aceh"]["gold_bps_prov"] == 10000
    assert rows["Aceh"]["n"] == 2 and rows["Aceh"]["pop_sum"] == 400
    bb = rows["Bangka Belitung"]
    assert bb["gold_bps_jml"] == 8000 and bb["gold_bps_prov"] == 2000
    assert (
        rows["Jakarta"]["pop_kem"] is None and rows["Jakarta"]["gold_bps_jml"] is None
    )
    assert "Aceh" in out
