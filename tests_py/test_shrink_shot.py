"""Tests for tools/shrink_shot.py: one shot, quantised in place."""

import importlib.util
import random
import runpy
import sys
from pathlib import Path

import pytest
from PIL import Image

TOOLS = Path(__file__).resolve().parent.parent / "tools"
spec = importlib.util.spec_from_file_location("shrink_shot", TOOLS / "shrink_shot.py")
assert spec is not None and spec.loader is not None
shrink_shot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shrink_shot)


def make_picture(path, size=(64, 48)):
    """A picture with more colours than a palette holds and no pattern to compress, so the
    palette version is the smaller one the way a real shot is."""
    picture = Image.new("RGB", size)
    pixels = picture.load()
    noise = random.Random(7)
    for x in range(size[0]):
        for y in range(size[1]):
            pixels[x, y] = (
                noise.randrange(256),
                noise.randrange(256),
                noise.randrange(256),
            )
    picture.save(path, format="PNG")
    return path


def test_shrink_rewrites_the_picture_as_a_palette(tmp_path):
    """The same pixels, one byte a pixel, and no change to the size of the picture."""
    path = make_picture(tmp_path / "shot.png")
    before = Image.open(path)
    shrink_shot.shrink(path)
    after = Image.open(path)
    assert after.mode == "P"
    assert after.size == before.size
    assert len(after.getpalette()) <= 256 * 3


def test_shrink_makes_the_file_smaller(tmp_path):
    """The point of the step: a picture the repository can carry, many of them."""
    path = make_picture(tmp_path / "shot.png", size=(411, 891))
    was = path.stat().st_size
    shrink_shot.shrink(path)
    assert path.stat().st_size < was


def test_main_shrinks_every_file_it_is_given(tmp_path):
    """The command line takes more than one picture, which is how the check calls it."""
    first = make_picture(tmp_path / "a.png")
    second = make_picture(tmp_path / "b.png")
    assert shrink_shot.main(["shrink_shot.py", str(first), str(second)]) == 0
    assert Image.open(first).mode == "P"
    assert Image.open(second).mode == "P"


def test_the_program_shrinks_what_it_is_given(tmp_path, monkeypatch):
    """Run as a program, the way tools/visual_check.js runs it."""
    path = make_picture(tmp_path / "shot.png")
    monkeypatch.setattr(sys, "argv", ["shrink_shot.py", str(path)])
    with pytest.raises(SystemExit) as done:
        runpy.run_path(str(TOOLS / "shrink_shot.py"), run_name="__main__")
    assert done.value.code == 0
    assert Image.open(path).mode == "P"
