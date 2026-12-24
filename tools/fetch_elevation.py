import json
import math
import os
import urllib.request
import warnings
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio

Z = 8
centers = json.load(open("/tmp/hex_centers.json"))


def deg2tile(lon, lat):
    n = 2**Z
    x = (lon + 180) / 360 * n
    la = math.radians(lat)
    y = (1 - math.log(math.tan(la) + 1 / math.cos(la)) / math.pi) / 2 * n
    return int(x), int(y), x, y


tiles = set()
for _, lon, lat in centers:
    x, y, _, _ = deg2tile(lon, lat)
    tiles.add((x, y))
os.makedirs("/tmp/terr", exist_ok=True)


def dl(t):
    x, y = t
    p = f"/tmp/terr/{x}_{y}.png"
    if os.path.exists(p):
        return p
    u = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png"
    try:
        d = urllib.request.urlopen(u, timeout=30).read()
        open(p, "wb").write(d)
        return p
    except Exception as e:
        print("fail", t, e)
        return None


with ThreadPoolExecutor(10) as ex:
    list(ex.map(dl, tiles))
print("tiles on disk:", len(os.listdir("/tmp/terr")))
# decode
elev = {}
for x, y in tiles:
    p = f"/tmp/terr/{x}_{y}.png"
    if not os.path.exists(p):
        continue
    # rasterio reads the same PNG tiles the game's own build reads with: a terrarium tile is RGB,
    # and a bare PNG carries no georeferencing, which is why the warning is not news here.
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        with rasterio.open(p) as ds:
            a = np.transpose(ds.read(), (1, 2, 0)).astype(np.float32)
    e = a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
    elev[(x, y)] = e
n = 2**Z * 256


def sample(lon, lat):
    gx = (lon + 180) / 360 * n
    la = math.radians(lat)
    gy = (1 - math.log(math.tan(la) + 1 / math.cos(la)) / math.pi) / 2 * n
    tx, ty = int(gx // 256), int(gy // 256)
    e = elev.get((tx, ty))
    if e is None:
        return None
    px, py = min(255, int(gx % 256)), min(255, int(gy % 256))
    return float(e[py, px])


Rlon, Rlat = 0.1124, 0.1165
out = {}
for i, lon, lat in centers:
    pts = [(lon, lat)]
    for k in range(6):
        a = math.radians(60 * k)
        pts.append((lon + Rlon * math.cos(a), lat + Rlat * math.sin(a)))
    vals = [v for v in (sample(lo, la) for lo, la in pts) if v is not None]
    if vals:
        out[i] = [round(sum(vals) / len(vals), 1), round(max(vals), 1)]
json.dump(out, open("/tmp/hex_elev.json", "w"))
print("hexes with elevation:", len(out))

means = [v[0] for v in out.values()]
maxs = [v[1] for v in out.values()]
for th in [100, 250, 500, 800, 1500, 2500]:
    print(
        f"mean>{th}: {sum(1 for m in means if m > th)}  max>{th}: {sum(1 for m in maxs if m > th)}"
    )
