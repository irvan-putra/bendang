// bendang world tiles: the whole world as hexes with neighbours. Pure data and geometry, no DOM, no
// game state. Not loaded by the game yet (the playable world, tiles and neighbours): the test page and
// tools/world_tiles_check.js
// use it. Three sizes: level 0 = the game's 4,505 Indonesia hexes (12.5 km), level 1 = 25 km,
// level 2 = 50 km.
// Neighbours: tiles of the same size are neighbours by the lattice (up to six, like the game
// board).
// The 25 and 50 km rows each have their own column count, so neighbouring rows drift out of step: a
// lattice neighbour can sit up to about 1.2 tile-widths away instead of 1 and may not quite touch.
// Distance steps (movement) price that by centre distance. Tiles of different sizes (12.5 with 25 km,
// 25 with 50 km) are neighbours when their outlines touch or overlap, or are a sliver apart: at
// most a
// quarter of the smaller tile's radius. Seam gaps wider than that are counted in .seam.wider.
const WT_KM = 111.195;
function worldTilesBuild(HEXES, WLON, WT, hexR) {
  const R = Math.PI / 180,
    SQ3 = Math.sqrt(3),
    n0 = HEXES.length;
  const dec = (lv, Rk) => {
    // rows "r:c+len,c" in base 36 -> tiles (lat, lon, row, col)
    const out = [],
      rowLat = (r) => (r * 1.5 * Rk) / WT_KM;
    for (const row of lv.rows.split(";")) {
      const [rs, runs] = row.split(":"),
        r = parseInt(rs, 36),
        lat = rowLat(r);
      const ncol = Math.max(
          3,
          Math.round((360 * Math.cos(lat * R) * WT_KM) / (SQ3 * Rk)),
        ),
        dLon = 360 / ncol;
      for (const run of runs.split(",")) {
        const [c0, len] = run.split("+"),
          a = parseInt(c0, 36),
          m = len ? parseInt(len, 36) : 1;
        for (let k = 0; k < m; k++)
          out.push({
            lat,
            lon: -180 + (a + k + 0.5 * (r & 1)) * dLon,
            r,
            c: a + k,
            ncol,
          });
      }
    }
    return out;
  };
  const T1 = dec(WT.L1, 25),
    T2 = dec(WT.L2, 50),
    n1 = T1.length,
    n2 = T2.length,
    n = n0 + n1 + n2;
  const lat = new Float64Array(n),
    lon = new Float64Array(n),
    lvl = new Uint8Array(n),
    rad = new Float32Array(n);
  for (let i = 0; i < n0; i++) {
    lon[i] = (HEXES[i][0] - WLON[1]) / WLON[0];
    lat[i] = (HEXES[i][1] - WLON[3]) / WLON[2];
    rad[i] = 12.5;
  }
  [
    [T1, n0, 1, 25],
    [T2, n0 + n1, 2, 50],
  ].forEach(([T, base, l, Rk]) =>
    T.forEach((t, k) => {
      lat[base + k] = t.lat;
      lon[base + k] = t.lon;
      lvl[base + k] = l;
      rad[base + k] = Rk;
    }),
  );
  // outline offsets in km from the centre: level 0 flat-top (as on the game board), levels 1
  // and 2 pointy-top
  const off0 = (i) => {
    const cl = Math.cos(lat[i] * R),
      o = [];
    for (let s = 0; s < 6; s++) {
      const a = (s * Math.PI) / 3;
      o.push([
        ((hexR * Math.cos(a)) / WLON[0]) * WT_KM * cl,
        ((hexR * Math.sin(a)) / Math.abs(WLON[2])) * WT_KM,
      ]);
    }
    return o;
  };
  const offW = (Rk) => {
    const o = [];
    for (let s = 0; s < 6; s++) {
      const a = (30 + 60 * s) * R;
      o.push([Rk * Math.cos(a), Rk * Math.sin(a)]);
    }
    return o;
  };
  const O1 = offW(25),
    O2 = offW(50),
    offs = (i) => (lvl[i] === 0 ? off0(i) : lvl[i] === 1 ? O1 : O2);
  // spatial hash on the sphere, cells of 110 km
  const CELL = 110,
    cellKey = (x, y, z) =>
      ((Math.floor(x / CELL) + 100) * 256 + Math.floor(y / CELL) + 100) * 256 +
      Math.floor(z / CELL) +
      100;
  const P = new Float64Array(n * 3),
    grid = new Map();
  for (let i = 0; i < n; i++) {
    const cl = Math.cos(lat[i] * R);
    P[3 * i] = 6371 * cl * Math.sin(lon[i] * R);
    P[3 * i + 1] = 6371 * Math.sin(lat[i] * R);
    P[3 * i + 2] = 6371 * cl * Math.cos(lon[i] * R);
    const k = cellKey(P[3 * i], P[3 * i + 1], P[3 * i + 2]);
    (grid.get(k) || grid.set(k, []).get(k)).push(i);
  }
  const cross = (ax, ay, bx, by, cx, cy) =>
    (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const segHit = (a, b, c, d) => {
    const d1 = cross(a[0], a[1], b[0], b[1], c[0], c[1]),
      d2 = cross(a[0], a[1], b[0], b[1], d[0], d[1]),
      d3 = cross(c[0], c[1], d[0], d[1], a[0], a[1]),
      d4 = cross(c[0], c[1], d[0], d[1], b[0], b[1]);
    return d1 * d2 < 0 && d3 * d4 < 0;
  };
  const inside = (p, Q) => {
    let pos = 0,
      neg = 0;
    for (let s = 0; s < 6; s++) {
      const t = Q[s],
        u = Q[(s + 1) % 6],
        c = cross(t[0], t[1], u[0], u[1], p[0], p[1]);
      if (c > 0) pos++;
      else if (c < 0) neg++;
    }
    return pos === 0 || neg === 0;
  };
  const ptSeg = (p, a, b) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      t = Math.max(
        0,
        Math.min(
          1,
          ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy),
        ),
      );
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  function polyDist(A, B) {
    // convex hexagons: 0 when they overlap or cross, else the shortest gap
    for (let s = 0; s < 6; s++)
      for (let t = 0; t < 6; t++)
        if (segHit(A[s], A[(s + 1) % 6], B[t], B[(t + 1) % 6])) return 0;
    if (inside(A[0], B) || inside(B[0], A)) return 0;
    let d = 1e9;
    for (let s = 0; s < 6; s++)
      for (let t = 0; t < 6; t++) {
        d = Math.min(
          d,
          ptSeg(A[s], B[t], B[(t + 1) % 6]),
          ptSeg(B[t], A[s], A[(s + 1) % 6]),
        );
      }
    return d;
  }
  const nbr = Array.from({ length: n }, () => []),
    seam = { touch: 0, sliver: 0, wider: 0, pairs01: 0, pairs12: 0 };
  const SEAM_MAX = 20,
    link = (i, j) => {
      if (!nbr[i].includes(j)) {
        nbr[i].push(j);
        nbr[j].push(i);
      }
    };
  // same size: lattice neighbours. Level 0 by position on the board (as the game finds them),
  // levels 1 and 2 by the lattice rows.
  {
    const cell = hexR,
      g = new Map(),
      key = (a, b) => a * 4096 + b,
      cx = (x) => Math.floor(x / cell),
      cy = (y) => Math.floor(y / cell),
      dd = SQ3 * hexR;
    for (let i = 0; i < n0; i++) {
      const k = key(cx(HEXES[i][0]), cy(HEXES[i][1]));
      (g.get(k) || g.set(k, []).get(k)).push(i);
    }
    for (let i = 0; i < n0; i++)
      for (let sd = 0; sd < 6; sd++) {
        const a = (sd * 60 + 30) * R,
          nx = HEXES[i][0] + dd * Math.cos(a),
          ny = HEXES[i][1] + dd * Math.sin(a);
        for (let u = -1; u <= 1; u++)
          for (let v = -1; v <= 1; v++) {
            const l = g.get(key(cx(nx) + u, cy(ny) + v));
            if (!l) continue;
            for (const j of l)
              if (
                Math.abs(HEXES[j][0] - nx) < 0.3 * hexR &&
                Math.abs(HEXES[j][1] - ny) < 0.3 * hexR
              )
                link(i, j);
          }
      }
  }
  [
    [T1, n0, 25],
    [T2, n0 + n1, 50],
  ].forEach(([T, base, Rk]) => {
    const map = new Map();
    T.forEach((t, k) => map.set(t.r * 100003 + t.c, k));
    const rowInfo = (r) => {
      const la = (r * 1.5 * Rk) / WT_KM,
        ncol = Math.max(
          3,
          Math.round((360 * Math.cos(la * R) * WT_KM) / (SQ3 * Rk)),
        );
      return { ncol, dLon: 360 / ncol };
    };
    T.forEach((t, k) => {
      const cl = Math.cos(t.lat * R);
      for (let sd = 0; sd < 6; sd++) {
        const b = (60 + 60 * sd) * R,
          nlat = t.lat + (SQ3 * Rk * Math.sin(b)) / WT_KM,
          nlon = t.lon + (SQ3 * Rk * Math.cos(b)) / (WT_KM * cl);
        const nr = Math.round(nlat / ((1.5 * Rk) / WT_KM)),
          ri = rowInfo(nr);
        let nc = Math.round(
          ((((nlon + 180) % 360) + 360) % 360) / ri.dLon - 0.5 * (nr & 1),
        );
        nc = ((nc % ri.ncol) + ri.ncol) % ri.ncol;
        const j = map.get(nr * 100003 + nc);
        if (j !== undefined && j !== k) link(base + k, base + j);
      }
    });
  });
  // different sizes: outlines
  for (let i = 0; i < n; i++) {
    const oi = offs(i),
      cx = Math.floor(P[3 * i] / CELL),
      cy = Math.floor(P[3 * i + 1] / CELL),
      cz = Math.floor(P[3 * i + 2] / CELL);
    for (let u = -1; u <= 1; u++)
      for (let v = -1; v <= 1; v++)
        for (let w = -1; w <= 1; w++) {
          const l = grid.get(
            ((cx + u + 100) * 256 + cy + v + 100) * 256 + cz + w + 100,
          );
          if (!l) continue;
          for (const j of l) {
            if (j <= i || lvl[j] === lvl[i]) continue;
            const dx3 = P[3 * i] - P[3 * j],
              dy3 = P[3 * i + 1] - P[3 * j + 1],
              dz3 = P[3 * i + 2] - P[3 * j + 2];
            if (
              Math.sqrt(dx3 * dx3 + dy3 * dy3 + dz3 * dz3) >
              rad[i] + rad[j] + 5 + SEAM_MAX
            )
              continue;
            const [bx, by] = kmOffset(i, j),
              d = polyDist(
                oi,
                offs(j).map((q) => [q[0] + bx, q[1] + by]),
              );
            if (d > SEAM_MAX) continue;
            const sm = Math.min(rad[i], rad[j]) / 4;
            if (d === 0) {
              seam.touch++;
              link(i, j);
            } else if (d <= sm) {
              seam.sliver++;
              link(i, j);
            } else seam.wider++;
            if (lvl[i] + lvl[j] === 1) seam.pairs01++;
            else seam.pairs12++;
          }
        }
  }
  // Drawn shape: the outline cut at the line half way to each neighbour (weighted by tile size), so
  // drifted tiles never overlap. Cell shapes only; tile counts, centres and neighbour lists are
  // unchanged.
  // A neighbour's centre in kilometres east and north of this tile's, taken across the seam so a
  // tile at 179 E and one at 179 W are neighbours rather than a world apart. The seam check and
  // the drawn shape both need it, and they have to agree, so it is one function.
  function kmOffset(i, j) {
    const mid = ((lat[i] + lat[j]) / 2) * R;
    let dl = lon[j] - lon[i];
    dl = ((dl + 540) % 360) - 180;
    return [dl * Math.cos(mid) * WT_KM, (lat[j] - lat[i]) * WT_KM];
  }
  function shape(i) {
    let P0 = offs(i).map((q) => [q[0], q[1]]);
    for (const j of nbr[i]) {
      const [bx, by] = kmOffset(i, j),
        lim = (bx * bx + by * by + rad[i] * rad[i] - rad[j] * rad[j]) / 2,
        out = [];
      for (let k = 0; k < P0.length; k++) {
        const a = P0[k],
          b = P0[(k + 1) % P0.length],
          fa = a[0] * bx + a[1] * by - lim,
          fb = b[0] * bx + b[1] * by - lim;
        if (fa <= 0) out.push(a);
        if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) {
          const t = fa / (fa - fb);
          out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
      }
      P0 = out;
      if (P0.length < 3) break;
    }
    return P0;
  }
  return {
    n,
    n0,
    n1,
    n2,
    lat,
    lon,
    lvl,
    rad,
    nbr,
    T1,
    T2,
    seam,
    polyDist,
    offs,
    shape,
  };
}
