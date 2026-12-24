"""The border layer's build: clipping, simplification and the change windows it writes.

tools/borders_check.js checks the committed layer for the shape the page needs; this file covers
the tool that makes it, so the gate over tools/ stays at 100% and a change to the clipping cannot
land untested.
"""

import json
import zipfile
from pathlib import Path

from conftest import load_tool, run_script

bb = load_tool("build_borders.py")


def square(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]


def feature(name, frm, to, geom, kind="POLITY", props=True):
    props = (
        {"Name": name, "FromYear": frm, "ToYear": to, "Type": kind} if props else None
    )
    return {"type": "Feature", "properties": props, "geometry": geom}


def line_of(feat):
    """One line as the Cliopatria file writes it: `{ "type": "Feature"` then the rest."""
    return json.dumps(feat).replace('{"type"', '{ "type"', 1)


def write_zip(folder, lines):
    """A line-delimited GeoJSON, the shape the Cliopatria file ships in."""
    src = Path(folder) / "cliopatria.zip"
    body = (
        '{"type": "FeatureCollection", "features": [\n'
        + ",\n".join(line_of(x) for x in lines)
        + "\n]}\n"
    )
    with zipfile.ZipFile(src, "w") as z:
        z.writestr("cliopatria.geojson", body)
    return src


def poly(*rings):
    return {"type": "Polygon", "coordinates": list(rings)}


def test_rings_of_reads_polygons_and_multipolygons():
    one = poly(square(100, 0, 101, 1), square(100.2, 0.2, 100.4, 0.4))
    assert bb.rings_of(one) == [
        square(100, 0, 101, 1)
    ]  # the outer ring, as the page draws it
    multi = {
        "type": "MultiPolygon",
        "coordinates": [[square(100, 0, 101, 1)], [square(102, 0, 103, 1)]],
    }
    assert len(bb.rings_of(multi)) == 2
    assert bb.rings_of({"type": "Point", "coordinates": [0, 0]}) == []


def test_clip_ring_keeps_what_is_inside_and_cuts_what_is_not():
    box = (0.0, 0.0, 10.0, 10.0)
    inside = square(2, 2, 8, 8)
    assert bb.clip_ring(inside, box) == inside
    assert bb.clip_ring(square(20, 20, 30, 30), box) == []
    cut = bb.clip_ring(square(-5, -5, 5, 5), box)
    assert cut and all(0 <= p[0] <= 10 and 0 <= p[1] <= 10 for p in cut)


def test_area_and_simplify():
    assert bb.area_deg(square(0, 0, 2, 2)) == 4.0
    short = [[0, 0], [1, 0], [0, 0]]
    assert bb.simplify(short, 0.5) == short  # too few points to simplify
    line = [[0, 0], [1, 0.01], [2, 0], [2, 2], [0, 2], [0, 0]]
    kept = bb.simplify(line, 0.5)
    assert len(kept) < len(line)
    assert kept[0] == line[0] and kept[-1] == line[-1]
    flat = [[0, 0], [1, 0], [2, 0], [3, 0], [0, 0]]
    assert bb.simplify(flat, 0.1) == [[0, 0], [3, 0], [0, 0]]


def test_the_build_keeps_what_falls_in_the_box_and_names_the_source(tmp_path):
    lines = [
        feature("Inside", 600, 1500, poly(square(100, 0, 105, 5))),
        # Starts before the layer does: its span is clamped to the first year the view shows.
        feature("StartsBefore", 300, 700, poly(square(115, 0, 120, 5))),
        feature("Later", 1600, 2024, poly(square(106, 0, 110, 5))),
        feature("Open", 700, 900, poly(square(120, 0, 125, 5)[:-1])),
        feature("NoProps", 700, 900, poly(square(100, 0, 105, 5)), props=False),
        feature("Relation", 600, 1500, poly(square(101, 0, 105, 5)), "RELATION"),
        feature("TooEarly", -3400, 399, poly(square(100, 0, 105, 5))),
        feature("TooLate", 2050, 2100, poly(square(100, 0, 105, 5))),
        feature("Left", 700, 900, poly(square(0, 0, 5, 5))),
        feature("Right", 700, 900, poly(square(200, 0, 205, 5))),
        feature("Below", 700, 900, poly(square(100, -50, 105, -40))),
        feature("Above", 700, 900, poly(square(100, 50, 105, 60))),
        feature("Triangle", 700, 900, poly([[100, 0], [105, 0], [100, 5]])),
        feature("Tiny", 700, 900, poly(square(100, 0, 100.05, 0.05))),
        feature(
            "Thin",
            700,
            900,
            poly([[100, 0], [140, 0], [140, 0.02], [100, 0.02], [100, 0]]),
        ),
        feature(
            "Flat", 700, 900, poly([[100, 0], [110, 0], [120, 0], [130, 0], [100, 0]])
        ),
        feature("Point", 700, 900, {"type": "Point", "coordinates": [0, 0]}),
        {
            "type": "Feature",
            "properties": {
                "Type": "POLITY",
                "Name": "NoGeom",
                "FromYear": 700,
                "ToYear": 900,
            },
            "geometry": None,
        },
    ]
    src = write_zip(tmp_path, lines)
    out = tmp_path / "data-borders.js"
    said = json.loads(
        run_script(
            "build_borders.py", [str(src), "--out", str(out), "--release", "v9.9.9"]
        )
    )
    assert (
        said["polities"] == 4
    )  # Inside, Later and Open; every other row is dropped for a reason
    text = out.read_text()
    assert "globalThis.BORDERS = " in text
    assert "v9.9.9" in text
    assert "CC BY 4.0" in text
    assert "Do not edit by hand" in text
    payload = json.loads(text[text.index("= ") + 2 : text.rindex(";")])
    assert [p[0] for p in payload["polities"]] == [
        "Inside",
        "StartsBefore",
        "Later",
        "Open",
    ]
    assert payload["polities"][1][1] == 400  # clamped to the layer's first year
    assert payload["windows"][0][0] == 400
    assert payload["windows"][-1][1] == 2024
    later = [p for p in payload["polities"] if p[0] == "Later"][0]
    assert later[1] == 1600 and later[2] == 2024


def test_a_broken_line_in_the_source_is_skipped_not_fatal(tmp_path):
    src = Path(tmp_path) / "broken.zip"
    good = line_of(feature("Good", 700, 800, poly(square(100, 0, 105, 5))))
    body = (
        '{"type": "FeatureCollection", "features": [\n'
        '{ "type": "Feature", "properties": { not json\n' + good + "\n]}\n"
    )
    with zipfile.ZipFile(src, "w") as z:
        z.writestr("cliopatria.geojson", body)
    out = tmp_path / "d.js"
    said = json.loads(run_script("build_borders.py", [str(src), "--out", str(out)]))
    assert said["polities"] == 1
