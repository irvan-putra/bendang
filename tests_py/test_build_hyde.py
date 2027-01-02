import json

import pytest
from conftest import load_tool, run_script

bh = load_tool("build_hyde.py")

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
        # Prettier's trailing comma is on every row, the last one included: the script the wrap
        # writes is the script the format check expects.
        assert body[0].endswith(" +") and body[1].endswith(",")
        assert body[-1].endswith('",')
        assert all(
            len(ln.strip().strip(",").strip("+ ").strip('"')) in (90, 10) for ln in body
        )

    # The JSON source (bendang #86): the build can write it, and wrapping it back is the same
    # script byte for byte, so a reader gets the numbers without parsing the file the page loads.
    json_out = tmp_path / "data-hyde.json"
    again = run_script("build_hyde.py", [hy, "--json", str(json_out)], cwd=tmp_path)
    assert again == out
    doc = json.loads(json_out.read_text())
    assert doc["years"] == YEARS
    assert doc["lo"] == 0.75 and doc["hi"] == 1.25
    assert len(doc["alphabet"]) == 64
    assert [len(row) for row in doc["crop"]] == [100] * 9
    assert run_script("build_hyde.py", ["--from-json", str(json_out)]) == out


def test_a_run_with_no_folder_and_no_json_is_refused():
    with pytest.raises(SystemExit):
        run_script("build_hyde.py", [])


def test_the_render_breaks_the_long_lines_where_prettier_does():
    # The committed script is prettier's own formatting of this text, and the format check runs
    # over it, so the wrap has to write the same breaks: the alphabet and the clamp on two lines,
    # the first row of each variable at the array's indent and the operands of the "+" one in.
    text = bh.render(
        {
            "years": [700, 800],
            "alphabet": ".01",
            "lo": 0.75,
            "hi": 1.25,
            "crop": ["a" * 100, "b" * 5],
            "pop": ["c" * 100, "d" * 5],
            "graz": ["e" * 100, "f" * 5],
        }
    )
    lines = text.splitlines()
    assert lines[3] == "const HYDE_Y = [700, 800];"
    assert lines[4] == "const HYDE_AL ="
    assert lines[5] == '  ".01";'
    assert lines[6] == "const HYDE_LO = 0.75,"
    assert lines[7] == "  HYDE_HI = 1.25;"
    start = lines.index("const HYDE_CROP = [")
    assert lines[start + 1] == '  "' + "a" * 90 + '" +'
    assert lines[start + 2] == '    "' + "a" * 10 + '",'
    assert lines[start + 3] == '  "bbbbb",'
    assert text.endswith("];\n")
