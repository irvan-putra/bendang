// bendang rules core: simulation, movement: hex grid, path checks, unit planning. Pure move, no
// behavior change.
let HGRID = null, HRIVER = null;
function hexGrid() {
  if (HGRID) return;
  HGRID = new Map(); HRIVER = new Uint8Array(HEXES.length);
  const key = (x, y) => Math.floor(x / 6) + "," + Math.floor(y / 6);
  HEXES.forEach((h, i) => { const k = key(h[0],
   h[1]); if (!HGRID.has(k)) HGRID.set(k,
   []); HGRID.get(k).push(i); });
  for (const q of RIVERPTS) for (const i of near(q[0], q[1], 2.6)) HRIVER[i] = 1;
}
function near(x, y, r) {
  const out = [], c0 = Math.floor((x - r) / 6),
   c1 = Math.floor((x + r) / 6), r0 = Math.floor((y - r) / 6),
   r1 = Math.floor((y + r) / 6);
  for (let cx = c0; cx <= c1; cx++) for (let cy = r0;
  cy <= r1; cy++) { const l = HGRID.get(cx +
  "," + cy); if (l) for (const i of l) { const dx = HEXES[i][0] - x,
   dy = HEXES[i][1] - y; if (dx * dx + dy * dy <= r * r) out.push(i); } }
  return out;
}
function waterClear(ax, ay, bx, by) {
  const len = Math.hypot(bx - ax, by - ay), n = Math.ceil(len / 1.5);
  for (const i of [Math.round(n / 4),
   Math.round(n * 3 / 4)]) { const t = i / n; if (i > 0 && i < n && Math.hypot(t * (bx - ax),
   t * (by - ay)) > 3.2 && Math.hypot((1 - t) * (bx - ax),
   (1 - t) * (by - ay)) > 3.2 && near(ax + t * (bx - ax),
   ay + t * (by - ay), 2.2).length) return false; }
  for (let i = 1; i < n; i++) {
    const t = i / n, px = ax + t * (bx - ax), py = ay + t * (by - ay);
    if (t * len < 3.2 || (1 - t) * len < 3.2) continue;
    if (near(px, py, 2.2).length) return false;
  }
  return true;
}
function planUnit(u) {
  hexGrid();
  const th = KINGDOMS[G.k].sites[u.target];
  const lv = pick(landMix(G.t)), sv = pick(seaMix(G.t));
  const N = HEXES.length, dist = new Float64Array(N).fill(Infinity),
   prev = new Int32Array(N).fill(-1), pveh = new Array(N),
   done = new Uint8Array(N);
  dist[u.hex] = 0;
  const heap = [[0, u.hex]];
  const push = e => { heap.push(e);
  let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1;
  if (heap[p][0] <= heap[i][0]) break;
  [heap[p],
   heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0],
   last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1,
   r = l + 1,
   m = i; if (l < heap.length &&
  heap[l][0] < heap[m][0]) m = l;
  if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
  if (m === i) break; [heap[m],
   heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, a] = pop();
    if (done[a]) continue; done[a] = 1;
    if (a === th) break;
    const ax = HEXES[a][0], ay = HEXES[a][1];
    for (const b of near(ax, ay, 40)) {
      if (b === a || done[b]) continue;
      const dx = HEXES[b][0] - ax, dy = HEXES[b][1] - ay,
   d2 = dx * dx + dy * dy, km = Math.sqrt(d2) * 5 * 1.25;
      let cost, veh;
      if (d2 < 30) {
        cost = km / SPEED[lv]; veh = lv;
        if (HRIVER[a] && HRIVER[b] &&
  km / SPEED.river < cost) { cost = km / SPEED.river;
  veh = "ship"; }
      } else {
        // across water only: no hex near the midpoint means open water
        if (near(ax + dx / 2, ay + dy / 2, 2.5).length) continue;
        if (!waterClear(ax, ay, HEXES[b][0], HEXES[b][1])) continue;
        veh = sv === "plane" ? "plane" : sv; cost = km / SPEED[veh] * (veh === "plane" ? 1 : 1.3);
      }
      if (d + cost < dist[b]) { dist[b] = d + cost; prev[b] = a; pveh[b] = veh; push([d + cost,
   b]); }
    }
  }
  const path = [], vehs = [];
  if (prev[th] === -1 && u.hex !== th) { path.push(u.hex,
   th); vehs.push(sv); const km = Math.hypot(HEXES[th][0] - HEXES[u.hex][0],
   HEXES[th][1] - HEXES[u.hex][1]) * 5 * 1.25;
  u.cum = [km / SPEED[sv]]; u.total = u.cum[0];
  u.path = path; u.vehs = vehs;
  u.t0 = G.t; return; }
  for (let c = th; c !== -1; c = prev[c]) { path.unshift(c);
  if (prev[c] !== -1) vehs.unshift(pveh[c]);
  }
  u.t0 = G.t; u.path = path; u.vehs = vehs; u.cum = [];
  let tot = 0;
  for (let k = 0; k < vehs.length;
  k++) { const km = Math.hypot(HEXES[path[k +
  1]][0] - HEXES[path[k]][0],
   HEXES[path[k + 1]][1] - HEXES[path[k]][1]) * 5 * 1.25;
  tot += km / SPEED[vehs[k] === "ship" &&
  HRIVERLEG(path[k],
   path[k + 1]) ? "river" : vehs[k]]; u.cum.push(tot); }
  u.total = tot;
}
function HRIVERLEG(a, b) { const dx = HEXES[b][0] - HEXES[a][0],
   dy = HEXES[b][1] - HEXES[a][1]; return dx * dx + dy * dy < 30 && HRIVER[a] && HRIVER[b]; }
let ANIMS = [], animTok = 0;
