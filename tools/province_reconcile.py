#!/usr/bin/env python3
"""Reconcile regency sums with the province figures, using only the files already downloaded:
the Kemendagri population file (province and regency rows), the BPS PDRB 2021-2025 text
(province total and 'sum of regencies' rows) and site/data-regency.js. Prints a JSON list.
Usage: python3 tools/province_reconcile.py pend.sql pdrb2025.txt prov.json out.json"""

import json
import re
import subprocess
import sys

pend = open(sys.argv[1]).read()
txt = open(sys.argv[2]).read().split("\n")
P = json.load(open(sys.argv[3]))
ALIAS = {
    "Kepulauan Bangka Belitung": "Bangka Belitung",
    "Daerah Istimewa Yogyakarta": "Yogyakarta",
    "DKI Jakarta": "Jakarta",
    "DI Yogyakarta": "Yogyakarta",
    "Daerah Khusus Ibukota Jakarta": "Jakarta",
    "Papua Barat Oaya": "Papua Barat Daya",
}
kem_prov = {}
kem_reg = {}
for m in re.finditer(
    r"\('(\d\d(?:\.\d\d)?)','([^']*)','(\d+)','(\d+)','(\d+)'\)", pend
):
    (kem_prov if len(m[1]) == 2 else kem_reg)[m[1]] = (m[2], int(m[5]))
pcode = {ALIAS.get(n, n): c for c, (n, _) in kem_prov.items()}
node = """const fs=require('fs');
eval(fs.readFileSync('site/data-regency.js','utf8')+';globalThis.R=REGENCY');
console.log(JSON.stringify(R.map(r=>[r[1],r[2],r[4],r[5]])))"""
R = json.loads(subprocess.check_output(["node", "-e", node]))
bps = {}
prov = None
for i, line in enumerate(txt):
    m = re.search(r"Tabel/Table (\d+)\s*$", line)
    if m:
        prov = None
        if int(m[1]) <= 38:
            mm = re.match(
                r"PDRB Provinsi (.+?) Atas Dasar Harga Berlaku", txt[i + 1].strip()
            )
            if mm:
                prov = ALIAS.get(mm[1], mm[1])
                bps[prov] = {}
        continue
    if prov is None or "Atas Dasar" in line:
        continue
    for key, pat in (("jml", r"Jml Kab\./Kota"), ("prov", r"Provinsi/Province")):
        if re.search(pat, line):
            buf = line
            for k2 in range(i + 1, min(i + 8, len(txt))):
                if len(re.findall(r"\d", buf)) >= 15:
                    break
                if re.fullmatch(r"[\s\d.,\-\u2013]*|\s*[a-z.]{1,3}\s*", txt[k2]):
                    buf += "  " + txt[k2]
            n = re.findall(r"(?<!\d)(?:\d{1,3}(?:\.\d{3})+|\d{1,3})(?!\d)", buf)
            n1 = re.findall(r"(?<!\d)(?:\d{1,3}(?:\.\d{3})+|\d{1,3})(?!\d)", line)
            if key not in bps[prov]:
                if len(n) >= 5:
                    bps[prov][key] = int(n[4].replace(".", ""))
                elif (
                    n1
                    and len(re.findall(r"[\d\u2013-]+", line.split("Province")[-1]))
                    >= 5
                ):
                    bps[prov][key] = int(n1[-1].replace(".", ""))
rows = []
for p, d in P.items():
    rs = [r for r in R if ALIAS.get(r[0], r[0]) == p]
    c = pcode.get(p)
    rows.append(
        {
            "prov": p,
            "area": d["area"],
            "area_sum": sum(r[1] for r in rs),
            "pop_bps": d["pop"],
            "pop_kem": kem_prov[c][1] if c else None,
            "pop_sum": sum(r[2] or 0 for r in rs),
            "gold": d["gold"],
            "gold_bps_prov": bps.get(p, {}).get("prov"),
            "gold_bps_jml": bps.get(p, {}).get("jml"),
            "gold_sum": sum(r[3] or 0 for r in rs),
            "n": len(rs),
        }
    )
json.dump(rows, open(sys.argv[4], "w"))
for r in rows:
    print(
        r["prov"][:18].ljust(18),
        r["pop_bps"],
        r["pop_kem"],
        r["pop_sum"],
        "|",
        r["gold"],
        r["gold_bps_prov"],
        r["gold_bps_jml"],
        r["gold_sum"],
    )
