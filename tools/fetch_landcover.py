import json
import math
import sys
import time
from collections import Counter

import rasterio
from rasterio.enums import Resampling
from rasterio.windows import from_bounds

centers = json.load(open("/tmp/hex_centers.json"))
Rlon, Rlat = 0.1124, 0.1165
bytile = {}
for i, lon, lat in centers:
    key = (3 * math.floor(lat / 3), 3 * math.floor(lon / 3))
    bytile.setdefault(key, []).append((i, lon, lat))
tiles = sorted(bytile)
start, end = int(sys.argv[1]), int(sys.argv[2])
try:
    out = json.load(open("/tmp/hex_lc.json"))
except Exception:
    out = {}


def tname(blat, blon):
    ns = "N" if blat >= 0 else "S"
    ew = "E" if blon >= 0 else "W"
    return f"{ns}{abs(int(blat)):02d}{ew}{abs(int(blon)):03d}"


for key in tiles[start:end]:
    blat, blon = key
    url = (
        "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
        f"ESA_WorldCover_10m_2021_v200_{tname(blat, blon)}_Map.tif"
    )
    t0 = time.time()
    try:
        with rasterio.open(url) as ds:
            for i, lon, lat in bytile[key]:
                w = from_bounds(
                    lon - Rlon, lat - Rlat, lon + Rlon, lat + Rlat, ds.transform
                )
                a = ds.read(
                    1, window=w, out_shape=(16, 16), resampling=Resampling.nearest
                )
                cnt = Counter(a.flatten().tolist())
                maj = cnt.most_common(1)[0][0]
                cx, cy = (
                    int((lon - (blon)) / 3 * 36000),
                    int(((blat + 3) - lat) / 3 * 36000),
                )
                cx = max(0, min(35999, cx))
                cy = max(0, min(35999, cy))
                cc = int(ds.read(1, window=((cy, cy + 1), (cx, cx + 1)))[0, 0])
                out[str(i)] = [maj, cc]
        print(
            tname(blat, blon),
            len(bytile[key]),
            "hexes in",
            round(time.time() - t0, 1),
            "s",
            flush=True,
        )
        json.dump(out, open("/tmp/hex_lc.json", "w"))
    except Exception as e:
        print(tname(blat, blon), "ERROR", repr(e)[:120])
json.dump(out, open("/tmp/hex_lc.json", "w"))
print("total done:", len(out), "/", len(centers))
