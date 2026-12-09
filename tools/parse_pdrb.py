#!/usr/bin/env python3
"""Parse the BPS regency PDRB PDFs (text from pdftotext -layout) into JSON.
Usage: python3 tools/parse_pdrb.py pdrb2025.txt out.json
Current-price tables 1-38 only. Values in billion rupiah (the PDF writes thousands with dots).
Output: {"<province>": {"<Kab|Kota> <name>": {"2021": v, ...}}}"""

import json
import re
import sys

txt = open(sys.argv[1]).read().split("\n")
out = {}
prov = None
years = []
for i, ln in enumerate(txt):
    m = re.search(r"Tabel/Table (\d+)\s*$", ln)
    if m:
        n = int(m[1])
        prov = None
        if n <= 38:
            t = txt[i + 1].strip()
            mm = re.match(r"PDRB Provinsi (.+?) Atas Dasar Harga Berlaku", t)
            if mm:
                prov = mm[1]
                out[prov] = {}
        continue
    if prov is None:
        continue
    h = re.findall(r"\b(20\d\d)\*{0,2}(?=\s|$)", ln)
    if (
        len(h) >= 4
        and "Menurut" not in ln
        and "GRDP" not in ln
        and "by Regency" not in ln
    ):
        years = h
    m = re.match(r"\s*(\d\d)\.\s+(Kab\.?|Kota)\s+(.+?)(?:\s{2,}(.*))?$", ln)
    if m and years:
        buf = m[4] or ""
        j = i + 1
        while (
            j < min(i + 9, len(txt))
            and not re.match(r"\s*\d\d\.\s+(Kab|Kota)", txt[j])
            and not re.search(r"Tabel/Table|Jml|Total of", txt[j])
        ):
            buf += "  " + txt[j]
            j += 1
        buf = re.sub(r"[A-Za-z]+", " ", buf)
        vals = re.findall(
            r"(?<!\d)(?:\d{1,3}(?:\.\d{3})+|\d{1,3})(?![\d])|[\u2013-](?=\s|$)", buf
        )
        if len(vals) >= len(years):
            vals = vals[: len(years)]

            def num(v):
                return None if v in "-\u2013" else float(v.replace(".", ""))

            out[prov][("Kota " if m[2] == "Kota" else "Kab ") + m[3].strip()] = {
                y: num(v) for y, v in zip(years, vals, strict=False)
            }
json.dump(out, open(sys.argv[2], "w"), indent=0)
print(len(out), "provinces,", sum(len(v) for v in out.values()), "regencies")
