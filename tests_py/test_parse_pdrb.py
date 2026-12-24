import json

from conftest import run_script

TEXT = """\
Tabel/Table 1
PDRB Provinsi Aceh Atas Dasar Harga Berlaku
GRDP by Regency 2021 2022 2023 2024
     2021   2022**   2023   2024
 11. Kab. Simeulue     1.234   2.345   3.456   4.567
 12. Kota Banda Aceh   5.000   -   7.000
                       8.000
 13. Kab. Pendek       9.000   8.000
Jml Total of regencies
Tabel/Table 2
PDRB Provinsi Tidak Cocok
  2021 2022 2023 2024
Tabel/Table 3
PDRB Provinsi Bali Atas Dasar Harga Berlaku
 14. Kota Denpasar     10   20   30   40
 15. Kab. Tanpa Angka
Tabel/Table 99
PDRB Provinsi Lain Atas Dasar Harga Berlaku
"""


def test_parses_regency_tables(tmp_path):
    (tmp_path / "in.txt").write_text(TEXT)
    out = run_script("parse_pdrb.py", [tmp_path / "in.txt", tmp_path / "out.json"])
    assert out == "2 provinces, 3 regencies\n"
    data = json.loads((tmp_path / "out.json").read_text())
    assert data["Aceh"]["Kab Simeulue"] == {
        "2021": 1234.0,
        "2022": 2345.0,
        "2023": 3456.0,
        "2024": 4567.0,
    }
    assert data["Aceh"]["Kota Banda Aceh"] == {
        "2021": 5000.0,
        "2022": None,
        "2023": 7000.0,
        "2024": 8000.0,
    }
    assert "Kab Pendek" not in data["Aceh"]
    assert data["Bali"] == {
        "Kota Denpasar": {"2021": 10.0, "2022": 20.0, "2023": 30.0, "2024": 40.0}
    }
