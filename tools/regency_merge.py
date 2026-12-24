#!/usr/bin/env python3
"""Match the two BPS PDRB editions to the regency outlines and compare totals with the province
figures. Usage:
python3 tools/regency_merge.py kab.json g2024.json g2025.json out_gdp.json report.json
g2024 = edition 2020-2024, g2025 = edition 2021-2025 (from tools/parse_pdrb.py).
gdp (billion Rp) per code = 2025 (newer edition), else 2024 (newer edition), else 2024 (older)."""

import collections
import difflib
import json
import re
import sys

kab = json.load(open(sys.argv[1]))["features"]
e24 = json.load(open(sys.argv[2]))
e25 = json.load(open(sys.argv[3]))
PROVMAP = {"Daerah Istimewa Yogyakarta": "DI Yogyakarta"}
ALIAS = {"Toba": "Toba Samosir", "Kepulauan Anambas": "Kep. Anambas"}


def norm(n):
    return re.sub(r"[^a-z]", "", n.lower())


def lookup(ed, prov, name, kota):
    key = ("Kota " if kota else "Kab ") + name
    tabs = [ed.get(prov, {})] + [v for k, v in ed.items() if k != prov]
    for t in tabs:
        for k, v in t.items():
            if k == key:
                return v, "exact"
    nk = norm(name)
    cands = []
    for t in tabs[:1]:
        for k, v in t.items():
            if k.startswith("Kota ") == kota:
                cands.append(
                    (
                        difflib.SequenceMatcher(
                            None, nk, norm(k[5:] if kota else k[4:])
                        ).ratio(),
                        k,
                        v,
                    )
                )
    for t in tabs[1:]:
        for k, v in t.items():
            if k.startswith("Kota ") == kota:
                cands.append(
                    (
                        difflib.SequenceMatcher(
                            None, nk, norm(k[5:] if kota else k[4:])
                        ).ratio()
                        - 0.1,
                        k,
                        v,
                    )
                )
    cands.sort(key=lambda x: -x[0])
    if cands and cands[0][0] >= 0.8:
        return cands[0][2], "fuzzy:" + cands[0][1]
    return None, "none"


gdp = {}
rep = {"fuzzy": [], "none": [], "revised": [], "rows": []}
byprov = collections.defaultdict(
    lambda: {"area": 0, "pop": 0, "g25": 0, "g24": 0, "n": 0, "nog": 0}
)
for f in kab:
    p = f["properties"]
    g = f["geometry"]
    if not g:
        continue
    code = p["KDPKAB"]
    kota = code[3:5] >= "71"
    prov = PROVMAP.get(p["WADMPR"], p["WADMPR"])
    nm = re.sub(r"^(Kota|Kabupaten)\s+(Administrasi\s+)?", "", p["WADMKK"]).strip()
    nm = ALIAS.get(nm, nm)
    p["WADMKK"] = nm
    a, ma = lookup(e25, prov, nm, kota)
    b, mb = lookup(e24, prov, nm, kota)
    for m, _e in ((ma, a), (mb, b)):
        if m.startswith("fuzzy") and [nm, prov, m] not in rep["fuzzy"]:
            rep["fuzzy"].append([nm, prov, m])
    v25 = a and a.get("2025")
    v24n = a and a.get("2024")
    v24o = b and b.get("2024")
    val = v25 or v24n or v24o
    if not val:
        rep["none"].append([p["WADMKK"], prov])
    else:
        gdp[code] = round(val)
    if v24n and v24o and abs(v24n - v24o) / v24o > 0.001:
        rep["revised"].append(
            [p["WADMKK"], prov, v24o, v24n, round((v24n - v24o) / v24o * 100, 1)]
        )
    rep["rows"].append([code, p["WADMKK"], prov, v24o, v24n, v25])
json.dump(gdp, open(sys.argv[4], "w"))
json.dump(rep, open(sys.argv[5], "w"))
print(
    len(gdp),
    "with money;",
    len(rep["none"]),
    "none;",
    len(rep["fuzzy"]),
    "fuzzy;",
    len(rep["revised"]),
    "revised >0.1%",
)
print("none:", rep["none"])
print("fuzzy:", rep["fuzzy"][:20])
