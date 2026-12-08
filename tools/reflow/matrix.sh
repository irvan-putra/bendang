#!/bin/bash
cd /downloads/bendang || exit
for realm in "Srivijaya" "Medang" "Kutai" "Majapahit" "Bali" "Gowa" "Ternate & Tidore" \
  "Pasai" "Pajajaran" "Raja Ampat" "Aceh" "Singhasari"; do
  for seed in 7 77; do
    node tools/core_sim.js one "$realm" $seed first 2025 2>/dev/null | python3 -c "
import json,sys
try:
  d=json.load(sys.stdin)
  print('$realm', $seed, d['final']['era'], round(d['final']['t'],1),
        len(d['hash']), d['hash'][-60:])
except Exception as e:
  print('$realm', $seed, 'ERR', str(e)[:50])"
  done
done
