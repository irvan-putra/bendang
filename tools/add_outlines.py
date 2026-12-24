#!/usr/bin/env python3
"""Fill the regencies with no outline in the Kabupaten file from geoBoundaries ADM2 (IDN, 2020,
BPS source; CC BY 3.0 IGO; gbOpen simplified GeoJSON). Also drops the 4 junk entries that
carry no geometry and no usable name. Usage:
python3 tools/add_outlines.py kab.json geoBoundaries-IDN-ADM2_simplified.geojson out.json"""

import json
import sys

kab = json.load(open(sys.argv[1]))
gb = {f["properties"]["shapeName"]: f for f in json.load(open(sys.argv[2]))["features"]}
ADD = [
    ("Kota Sibolga", "12.73", "Sumatera Utara", "Kota Sibolga"),
    ("Kota Tebing Tinggi", "12.76", "Sumatera Utara", "Kota Tebing Tinggi"),
    ("Kota Padang Panjang", "13.74", "Sumatera Barat", "Kota Padang Panjang"),
    ("Kota Bukittinggi", "13.75", "Sumatera Barat", "Kota Bukittinggi"),
    ("Kepulauan Seribu", "31.01", "DKI Jakarta", "Kepulauan Seribu"),
    ("Kota Magelang", "33.71", "Jawa Tengah", "Kota Magelang"),
    ("Kota Mojokerto", "35.76", "Jawa Timur", "Kota Mojokerto"),
]
keep = [f for f in kab["features"] if f["geometry"]]
for name, code, prov, gbname in ADD:
    keep.append(
        {
            "type": "Feature",
            "geometry": gb[gbname]["geometry"],
            "properties": {"WADMKK": name, "WADMPR": prov, "KDPKAB": code},
        }
    )
kab["features"] = keep
json.dump(kab, open(sys.argv[3], "w"))
print(len(keep), "features with geometry")
