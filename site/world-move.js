// bendang world movement, Part 2 of stage C. Pure geometry, no DOM, no game state. Not loaded
// by the game yet.
// A step between two touching tiles costs the distance between their centres, in "game km": the
// same unit
// planUnit uses today (map units x 5 x 1.25 = 6.25 per unit). Between two 12.5 km tiles the
// cost is computed
// exactly as planUnit does (from map units), so every Indonesia step is unchanged. Everywhere
// else the cost is
// the true centre distance times 1.4375 (6.25 map-unit km over the 4.348 true km a map unit is
// worth).
// Sea legs are not part of Part 2 (open water between tiles follows with the rules in Part 4).
const WM_GAME_PER_TRUE = 6.25 / (12.5 / 2.875),
  WM_KM = 111.195;
function worldMoveBuild(W, WLON) {
  const R = Math.PI / 180;
  const mapX = (i) => WLON[0] * W.lon[i] + WLON[1],
    mapY = (i) => WLON[2] * W.lat[i] + WLON[3];
  function stepKm(i, j) {
    // game km between two touching tiles
    if (W.lvl[i] === 0 && W.lvl[j] === 0)
      return Math.hypot(mapX(i) - mapX(j), mapY(i) - mapY(j)) * 6.25;
    const mid = ((W.lat[i] + W.lat[j]) / 2) * R;
    let dl = W.lon[j] - W.lon[i];
    dl = ((dl + 540) % 360) - 180;
    return (
      Math.hypot(dl * Math.cos(mid) * WM_KM, (W.lat[j] - W.lat[i]) * WM_KM) *
      WM_GAME_PER_TRUE
    );
  }
  // shortest journey over land tiles. allowed(i) limits the tiles (for example Indonesia only).
  // Returns {cost, path} or null.
  function route(from, to, speed, allowed) {
    const dist = new Map([[from, 0]]),
      prev = new Map(),
      done = new Set(),
      heap = [[0, from]];
    const push = (e) => {
      heap.push(e);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0],
        last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1,
            r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    while (heap.length) {
      const [d, a] = pop();
      if (done.has(a)) continue;
      done.add(a);
      if (a === to) break;
      for (const b of W.nbr[a]) {
        if (done.has(b) || (allowed && !allowed(b))) continue;
        const nd = d + stepKm(a, b) / speed;
        if (nd < (dist.has(b) ? dist.get(b) : Infinity)) {
          dist.set(b, nd);
          prev.set(b, a);
          push([nd, b]);
        }
      }
    }
    if (!done.has(to)) return null;
    const path = [to];
    for (let c = to; c !== from; c = prev.get(c)) path.unshift(prev.get(c));
    return { cost: dist.get(to), path };
  }
  return { stepKm, route, perTrue: WM_GAME_PER_TRUE };
}
