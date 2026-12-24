#!/usr/bin/env python3
"""Sum regency area, population and money by province and compare with the province figures in
the DATA table of site/index.html. Usage: python3 tools/province_check.py out.json
(needs /tmp/prov.json from the DATA table, see the README of this step in the commit)."""

import collections
import json
import subprocess
import sys

node = """const fs=require('fs');
eval(fs.readFileSync('site/data-regency.js','utf8')+';globalThis.R=REGENCY');
console.log(JSON.stringify(R.map(r=>[r[0],r[1],r[2],r[4],r[5]])))"""
R = json.loads(subprocess.check_output(["node", "-e", node]))
P = json.load(open("/tmp/prov.json"))
ALIAS = {
    "Kepulauan Bangka Belitung": "Bangka Belitung",
    "Daerah Istimewa Yogyakarta": "Yogyakarta",
    "DKI Jakarta": "Jakarta",
}
S = collections.defaultdict(lambda: [0, 0, 0, 0, 0])
for _n, pv, a, po, g in R:
    s = S[ALIAS.get(pv, pv)]
    s[0] += a
    s[1] += po or 0
    s[2] += g or 0
    s[3] += 1
    s[4] += g is None
rows = [
    [
        pv,
        d["en"],
        d["area"],
        S[pv][0],
        d["pop"],
        S[pv][1],
        d["gold"],
        S[pv][2],
        S[pv][3],
    ]
    for pv, d in P.items()
]
json.dump(rows, open(sys.argv[1], "w"))
for r in rows:
    print(
        r[0][:20].ljust(20),
        "area %+6.1f%%" % ((r[3] / r[2] - 1) * 100),
        "pop %+6.1f%%" % ((r[5] / r[4] - 1) * 100),
        "money %+6.1f%%" % ((r[7] / r[6] - 1) * 100),
        r[8],
    )
tot = [sum(r[i] for r in rows) for i in (2, 3, 4, 5, 6, 7)]
print("TOTAL area", tot[0], tot[1], "pop", tot[2], tot[3], "money", tot[4], tot[5])
