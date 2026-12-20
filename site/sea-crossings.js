// bendang sea crossings, part of the playable world's rules work. Pure geometry, no DOM, no game state, not
// loaded by the game. Finds the land pieces (tiles joined by neighbour links) and, for each pair
// of pieces, the closest two tiles and the water between them. It only measures: no crossing
// rule and no price is decided here (those need Irvan's yes).
function seaCrossingsBuild(W, maxGapKm) {
  const R = Math.PI / 180,
    KM = 111.195,
    n = W.n,
    lim = maxGapKm || 400;
  const comp = new Int32Array(n).fill(-1),
    size = [],
    hasInd = [];
  for (let i = 0; i < n; i++) {
    if (comp[i] >= 0) continue;
    const st = [i],
      id = size.length;
    comp[i] = id;
    let c = 0,
      ind = false;
    while (st.length) {
      const a = st.pop();
      c++;
      if (a < W.n0) ind = true;
      for (const b of W.nbr[a])
        if (comp[b] < 0) {
          comp[b] = id;
          st.push(b);
        }
    }
    size.push(c);
    hasInd.push(ind);
  }
  const CELL = 5,
    grid = new Map(),
    key = (la, lo) =>
      Math.floor((la + 90) / CELL) * 1000 + Math.floor((lo + 180) / CELL);
  for (let i = 0; i < n; i++) {
    const k = key(W.lat[i], W.lon[i]);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  const dist = (i, j) => {
    const mid = ((W.lat[i] + W.lat[j]) / 2) * R;
    let dl = W.lon[j] - W.lon[i];
    dl = ((dl + 540) % 360) - 180;
    return Math.hypot(dl * Math.cos(mid) * KM, (W.lat[j] - W.lat[i]) * KM);
  };
  const best = new Map(); // "a,b" with a < b -> {gap, i, j}
  const span = Math.ceil(lim / (KM * CELL)) + 1;
  for (let i = 0; i < n; i++) {
    const la = Math.floor((W.lat[i] + 90) / CELL),
      cosl = Math.max(0.2, Math.cos(W.lat[i] * R)),
      lspan = Math.min(72, Math.ceil(span / cosl)),
      lo = Math.floor((W.lon[i] + 180) / CELL);
    for (let a = la - span; a <= la + span; a++)
      for (let b = lo - lspan; b <= lo + lspan; b++) {
        const l = grid.get(a * 1000 + (((b % 72) + 72) % 72));
        if (!l) continue;
        for (const j of l) {
          if (j <= i || comp[j] === comp[i]) continue;
          const d = dist(i, j),
            gap = Math.max(0, d - W.rad[i] - W.rad[j]);
          if (gap > lim) continue;
          const ca = Math.min(comp[i], comp[j]),
            cb = Math.max(comp[i], comp[j]),
            k = ca + "," + cb,
            o = best.get(k);
          if (!o || gap < o.gap)
            best.set(k, { a: comp[i], b: comp[j], gap, d, i, j });
        }
      }
  }
  return {
    comp,
    size,
    hasInd,
    pairs: [...best.values()],
    perTrue: 6.25 / (12.5 / 2.875),
  };
}
