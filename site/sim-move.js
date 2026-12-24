// bendang rules core: simulation, movement: hex grid, path checks, unit planning. Pure move, no
// behavior change.
let HGRID = null,
  HRIVER = null,
  HEDGE = null;
function hexGrid() {
  if (HGRID) return;
  HGRID = new Map();
  HRIVER = new Uint8Array(HEXES.length);
  const key = (x, y) => Math.floor(x / 6) + "," + Math.floor(y / 6);
  HEXES.forEach((h, i) => {
    const k = key(h[0], h[1]);
    if (!HGRID.has(k)) HGRID.set(k, []);
    HGRID.get(k).push(i);
  });
  for (const q of RIVERPTS)
    for (const i of near(q[0], q[1], 2.6)) HRIVER[i] = 1;
  // edge hexes: fewer than 6 neighbours within 5.6 units, not Coast or Mangrove
  HEDGE = new Uint8Array(HEXES.length);
  HEXES.forEach((h, i) => {
    const cl = TERRAIN.charCodeAt(i) - 97;
    if (cl !== 10 && cl !== 9 && near(h[0], h[1], 5.6).length - 1 < 6)
      HEDGE[i] = 1;
  });
  HRAIL = new Uint16Array(HEXES.length);
  HROAD = new Uint16Array(HEXES.length);
  LINKS = new Map();
  RAILPATHS = RAILSEGS.map((r) => layerPath(r, HRAIL, "rail"));
  ROADPATHS = ROADSEGS.map((r) => layerPath(r, HROAD, "road"));
}
// Hexes along one rail or road segment: walk the straight line between the two towns in map units
// and snap each step to its hex. mark[] keeps the earliest opening year of each hex.
// A missing hex on a thin coast leaves two hexes of one line a hex apart: LINKS bridges them.
let HRAIL = null,
  HROAD = null,
  RAILPATHS = [],
  ROADPATHS = [],
  LINKS = null;
function layerPath(r, mark, kind) {
  const a = ll2xy(r[3][0], r[3][1]),
    b = ll2xy(r[4][0], r[4][1]),
    n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5)),
    hs = [];
  for (let i = 0; i <= n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n,
      y = a[1] + ((b[1] - a[1]) * i) / n;
    let best = -1,
      bd = 9;
    for (const h of near(x, y, 3)) {
      const d = (HEXES[h][0] - x) ** 2 + (HEXES[h][1] - y) ** 2;
      if (d < bd) {
        bd = d;
        best = h;
      }
    }
    if (best >= 0 && hs[hs.length - 1] !== best) hs.push(best);
  }
  for (const h of hs) if (!mark[h] || mark[h] > r[0]) mark[h] = r[0];
  for (let i = 1; i < hs.length; i++) {
    const dx = HEXES[hs[i]][0] - HEXES[hs[i - 1]][0],
      dy = HEXES[hs[i]][1] - HEXES[hs[i - 1]][1];
    if (dx * dx + dy * dy < 30 || dx * dx + dy * dy > 260) continue;
    const k = Math.min(hs[i], hs[i - 1]) + "," + Math.max(hs[i], hs[i - 1]),
      o = LINKS.get(k);
    if (!o || o.y > r[0]) LINKS.set(k, { y: r[0], kind });
  }
  return { y: r[0], est: r[1], hs };
}
function near(x, y, r) {
  const out = [],
    c0 = Math.floor((x - r) / 6),
    c1 = Math.floor((x + r) / 6),
    r0 = Math.floor((y - r) / 6),
    r1 = Math.floor((y + r) / 6);
  for (let cx = c0; cx <= c1; cx++)
    for (let cy = r0; cy <= r1; cy++) {
      const l = HGRID.get(cx + "," + cy);
      if (l)
        for (const i of l) {
          const dx = HEXES[i][0] - x,
            dy = HEXES[i][1] - y;
          if (dx * dx + dy * dy <= r * r) out.push(i);
        }
    }
  return out;
}
function waterClear(ax, ay, bx, by) {
  const len = Math.hypot(bx - ax, by - ay),
    n = Math.ceil(len / 1.5);
  for (const i of [Math.round(n / 4), Math.round((n * 3) / 4)]) {
    const t = i / n;
    if (
      i > 0 &&
      i < n &&
      Math.hypot(t * (bx - ax), t * (by - ay)) > 3.2 &&
      Math.hypot((1 - t) * (bx - ax), (1 - t) * (by - ay)) > 3.2 &&
      near(ax + t * (bx - ax), ay + t * (by - ay), 2.2).length
    )
      return false;
  }
  for (let i = 1; i < n; i++) {
    const t = i / n,
      px = ax + t * (bx - ax),
      py = ay + t * (by - ay);
    if (t * len < 3.2 || (1 - t) * len < 3.2) continue;
    if (near(px, py, 2.2).length) return false;
  }
  return true;
}
// How many nodes a plan can be addressed over: the Indonesia hexes, then the world tiles when the
// world movement rules are loaded. One number, used by the guard and the search alike.
function planNodeCount(th) {
  if (th < HEXES.length) return HEXES.length;
  if (typeof worldMove !== "function") return HEXES.length;
  return WR.count;
}
// Where a node is on the map. A world tile carries latitude and longitude rather than a map
// position, so it is put where the world movement rules put it.
function nodeXY(i) {
  if (i < HEXES.length) return HEXES[i];
  const p = WR.pos(i);
  return [WLON[0] * p[1] + WLON[1], WLON[2] * p[0] + WLON[3]];
}
// What one step costs between two nodes, in the game kilometres planUnit charges, when either end
// is a world tile: the world movement rules price it, so there is one price list, not two.
function worldStep(a, b) {
  return worldMove().stepKm(a, b);
}
function planUnit(u) {
  hexGrid();
  // A unit sent to a shore beyond the realm carries the world tile it is bound for (#7); every
  // other unit names a site of its realm, which resolves to a place.
  const th = u.tile != null ? u.tile : KINGDOMS[G.k].sites[u.target];
  // A unit whose target does not resolve to a place is left unplanned. The search below would run
  // the whole grid without ever settling, and a hang is worse than a wrong answer: a unit that
  // stands still can be seen and fixed, a frozen game cannot.
  if (th == null) return;
  // A plan is addressed by tile id across both sets (the playable world, issue #4): 0 to the end of the hex
  // list are the Indonesia hexes, and past it are the world tiles from site/world-tiles.js. The
  // same rule as an unresolvable target applies to an id in neither set: leave the unit unplanned
  // rather than run the search to exhaustion and stop the page.
  const N = planNodeCount(th);
  if (!(th >= 0 && th < N)) return;
  const lv = pick(landMix(G.t)),
    sv = pick(seaMix(G.t));
  const dist = new Float64Array(N).fill(Infinity),
    prev = new Int32Array(N).fill(-1),
    pveh = new Array(N),
    done = new Uint8Array(N);
  dist[u.hex] = 0;
  const heap = [[0, u.hex]];
  while (heap.length) {
    const [d, a] = heapPop(heap);
    if (done[a]) continue;
    done[a] = 1;
    if (a === th) break;
    const worldA = a >= HEXES.length;
    if (worldA) {
      for (const b of WR.neighbours(a)) {
        if (b === a || done[b]) continue;
        const cost = worldStep(a, b) / SPEED[lv];
        if (d + cost < dist[b]) {
          dist[b] = d + cost;
          prev[b] = a;
          pveh[b] = lv;
          heapPush(heap, [d + cost, b]);
        }
      }
      continue;
    }
    const ax = HEXES[a][0],
      ay = HEXES[a][1];
    for (const b of near(ax, ay, 40)) {
      if (b === a || done[b]) continue;
      if (b >= HEXES.length) {
        // the seam between the two sets: an Indonesia hex and a world tile that touch. Priced by
        // the world movement rules, like every other step onto a world tile.
        const cost = worldStep(a, b) / SPEED[lv];
        if (d + cost < dist[b]) {
          dist[b] = d + cost;
          prev[b] = a;
          pveh[b] = lv;
          heapPush(heap, [d + cost, b]);
        }
        continue;
      }
      const dx = HEXES[b][0] - ax,
        dy = HEXES[b][1] - ay,
        d2 = dx * dx + dy * dy,
        km = Math.sqrt(d2) * 5 * 1.25;
      let cost, veh;
      const lk =
        d2 < 30 ? null : LINKS.get(Math.min(a, b) + "," + Math.max(a, b));
      if (lk && lk.y <= G.t && (lk.kind === "rail" || G.t >= CAR_FROM)) {
        veh = lk.kind === "rail" ? "train" : "car";
        cost = km / SPEED[veh];
      } else if (d2 < 30) {
        // rail: a train leg needs an open rail hex at one end at least, so a train may step one hex
        // off the line at a station. Road: both hexes on an open road and cars on the road.
        veh = lv;
        if ((HRAIL[a] && HRAIL[a] <= G.t) || (HRAIL[b] && HRAIL[b] <= G.t))
          veh = "train";
        else if (
          G.t >= CAR_FROM &&
          HROAD[a] &&
          HROAD[a] <= G.t &&
          HROAD[b] &&
          HROAD[b] <= G.t
        )
          veh = "car";
        cost = km / SPEED[veh];
        if (HRIVER[a] && HRIVER[b] && km / SPEED.river < cost) {
          cost = km / SPEED.river;
          veh = "ship";
        }
      } else {
        // across water only: no hex near the midpoint means open water
        if (near(ax + dx / 2, ay + dy / 2, 2.5).length) continue;
        if (!waterClear(ax, ay, HEXES[b][0], HEXES[b][1])) continue;
        veh = sv === "plane" ? "plane" : sv;
        cost = (km / SPEED[veh]) * (veh === "plane" ? 1 : 1.3);
      }
      if (d + cost < dist[b]) {
        dist[b] = d + cost;
        prev[b] = a;
        pveh[b] = veh;
        heapPush(heap, [d + cost, b]);
      }
    }
  }
  const path = [],
    vehs = [];
  if (prev[th] === -1 && u.hex !== th) {
    path.push(u.hex, th);
    vehs.push(sv);
    const pa = nodeXY(u.hex),
      pb = nodeXY(th);
    const km =
      th >= HEXES.length
        ? worldStep(u.hex, th)
        : Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) * 5 * 1.25;
    u.cum = [km / SPEED[sv]];
    u.total = u.cum[0];
    u.path = path;
    u.vehs = vehs;
    u.t0 = G.t;
    return;
  }
  for (let c = th; c !== -1; c = prev[c]) {
    path.unshift(c);
    if (prev[c] !== -1) vehs.unshift(pveh[c]);
  }
  u.t0 = G.t;
  u.path = path;
  u.vehs = vehs;
  u.cum = [];
  let tot = 0;
  for (let k = 0; k < vehs.length; k++) {
    const a = path[k],
      b = path[k + 1],
      pa = nodeXY(a),
      pb = nodeXY(b);
    let km;
    if (a >= HEXES.length || b >= HEXES.length) km = worldStep(a, b);
    else km = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) * 5 * 1.25;
    tot +=
      km /
      SPEED[
        vehs[k] === "ship" &&
        a < HEXES.length &&
        b < HEXES.length &&
        HRIVERLEG(a, b)
          ? "river"
          : vehs[k]
      ];
    u.cum.push(tot);
  }
  u.total = tot;
}
// A unit can arrive without leg vehicles (an old save, a debug page): the horse, per leg.
const legVehs = (u) =>
  u.vehs && u.vehs.length
    ? u.vehs.slice()
    : Array(Math.max(1, (u.path || []).length - 1)).fill("horse");
function HRIVERLEG(a, b) {
  const dx = HEXES[b][0] - HEXES[a][0],
    dy = HEXES[b][1] - HEXES[a][1];
  return dx * dx + dy * dy < 30 && HRIVER[a] && HRIVER[b];
}
let ANIMS = [],
  animTok = 0;
