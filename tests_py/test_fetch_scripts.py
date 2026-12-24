"""fetch_elevation.py and fetch_landcover.py use fixed /tmp files and the network.

The network is faked."""

import json
import os
import shutil
import struct
import zlib

import numpy as np
import pytest
import rasterio
from conftest import run_script
from rasterio.transform import from_origin


@pytest.fixture
def tmp_files():
    """These scripts read and write fixed /tmp names; start clean and clean up after."""

    def wipe():
        for p in ("/tmp/hex_centers.json", "/tmp/hex_elev.json", "/tmp/hex_lc.json"):
            if os.path.exists(p):
                os.remove(p)
        shutil.rmtree("/tmp/terr", ignore_errors=True)

    wipe()
    yield
    wipe()


def png(r, g, b):
    """A 256x256 solid RGB PNG, written with the standard library alone.

    The tool decodes these with rasterio; a test that needed a decoder to build its own fixture
    would be testing the decoder it is trying not to depend on.
    """
    row = b"\x00" + bytes((r, g, b)) * 256

    def chunk(tag, data):
        body = tag + data
        return (
            struct.pack(">I", len(data))
            + body
            + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)
        )

    header = struct.pack(">IIBBBBB", 256, 256, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(row * 256, 9))
        + chunk(b"IEND", b"")
    )


class FakeResponse:
    def __init__(self, data):
        self.data = data

    def read(self):
        return self.data


def test_fetch_elevation(tmp_files, monkeypatch):
    # tile x=199 is already on disk, 200 fails to download, 201 downloads fine (all at y=127)
    centers = [[1, 100.5, 0.5], [2, 101.2, 0.5], [3, 101.7, 0.5], [4, 103.0, 0.5]]
    with open("/tmp/hex_centers.json", "w") as f:
        json.dump(centers, f)
    os.makedirs("/tmp/terr")
    with open("/tmp/terr/199_127.png", "wb") as f:
        f.write(png(130, 0, 0))  # 130 * 256 - 32768 = 512 m
    fetched = []

    def fake_urlopen(url, timeout):
        fetched.append(url)
        if "/200/" in url:
            raise OSError("no tile")
        return FakeResponse(png(129, 0, 0))  # 256 m

    monkeypatch.setattr("urllib.request.urlopen", fake_urlopen)
    out = run_script("fetch_elevation.py")
    assert len(fetched) == 2 and "tiles on disk: 2" in out
    assert "hexes with elevation: 3" in out
    result = json.load(open("/tmp/hex_elev.json"))
    assert result["1"] == [512.0, 512.0]
    assert (
        result["2"] == [512.0, 512.0]
        and result["4"] == [256.0, 256.0]
        and "3" not in result
    )
    assert "mean>250: 3  max>250: 3" in out and "mean>500: 2  max>500: 2" in out
    assert "fail (200, 127) no tile" in out


class FakeDataset:
    def __init__(self, blon, blat):
        self.transform = from_origin(blon, blat + 3, 3 / 36000, 3 / 36000)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read(self, band, window=None, out_shape=None, resampling=None):
        if out_shape:
            a = np.full(out_shape, 20)
            a[0, 0] = 30
            return a
        return np.array([[40]])


CENTERS = [[1, 100.5, 0.5], [2, 101.0, 1.0], [3, -50.5, -10.5], [4, 10.5, 40.5]]


def test_fetch_landcover_skips_failing_tiles(tmp_files, monkeypatch):
    with open("/tmp/hex_centers.json", "w") as f:
        json.dump(CENTERS, f)
    opened = []

    def fake_open(url):
        opened.append(url)
        if "S12W051" in url:
            raise OSError("no such tile")
        # tile name is N00E099 etc.; derive the corner from it
        name = url.split("_")[-2]
        blat = int(name[1:3]) * (1 if name[0] == "N" else -1)
        blon = int(name[4:7]) * (1 if name[3] == "E" else -1)
        return FakeDataset(blon, blat)

    monkeypatch.setattr(rasterio, "open", fake_open)
    out = run_script("fetch_landcover.py", [0, 10])
    assert "ERROR" in out and "S12W051" in out
    assert "total done: 3 / 4" in out
    result = json.load(open("/tmp/hex_lc.json"))
    assert result["1"] == [20, 40] and set(result) == {"1", "2", "4"}


def test_fetch_landcover_resumes_and_slices(tmp_files, monkeypatch):
    with open("/tmp/hex_centers.json", "w") as f:
        json.dump(CENTERS, f)
    with open("/tmp/hex_lc.json", "w") as f:
        json.dump({"99": [1, 1]}, f)
    monkeypatch.setattr(rasterio, "open", lambda url: FakeDataset(99, 0))
    out = run_script("fetch_landcover.py", [0, 1])
    assert "total done: 2 / 4" in out
    assert "99" in json.load(open("/tmp/hex_lc.json"))
