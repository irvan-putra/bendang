import json

from conftest import run_script

YEARS = [700, 800, 900, 1300, 1600, 1800, 1900, 1950, 2020]


def layer(values):
    """Sparse [index, value] pairs on a 40-wide window starting at lon 100, lat 0."""
    s = []
    for idx, v in values:
        s += [idx, v]
    return {"w": 40, "c0": 3360, "r0": 1080, "s": s}


def test_builds_the_hyde_data_file(tmp_path):
    (tmp_path / "tools" / "data").mkdir(parents=True)
    # 100 hexes in a row, a little more than 0.1 degree apart
    centers = [[i, 100.0417 + 0.0833 * i, -0.0417] for i in range(100)]
    (tmp_path / "tools" / "data" / "hex_centers.json").write_text(json.dumps(centers))
    hy = tmp_path / "hy"
    hy.mkdir()
    for n, y in enumerate(YEARS):
        # index 0..4 sit on hexes 0..4; index 839 is far from every hex; the grazing layer is empty
        cells = [(i, 10.0 + i * (n + 1)) for i in range(5)] + [(839, 5.0)]
        raw = {
            "popc": layer(cells),
            "cropland": layer(cells[::-1]),
            "grazing": layer([]),
        }
        (hy / f"{y}.json").write_text(json.dumps(raw))
    out = run_script("build_hyde.py", [hy], cwd=tmp_path)
    lines = out.splitlines()
    assert lines[0].startswith("// bendang rules core: HYDE 3.3")
    assert f"const HYDE_Y = {json.dumps(YEARS)};" in lines
    for name in ("CROP", "POP", "GRAZ"):
        start = lines.index(f"const HYDE_{name} = [")
        end = lines.index("];", start)
        body = lines[start + 1 : end]
        # 9 years, each 100 characters cut at 90: two lines per year
        assert len(body) == 18
        assert (
            body[0].endswith(" +") and body[1].endswith(",") and body[-1].endswith('"')
        )
        assert all(
            len(ln.strip().strip(",").strip("+ ").strip('"')) in (90, 10) for ln in body
        )
