// bendang board views: 2.5D (isometric) and 3D (orbit) of the hex board, own canvas code, no
// library. Display only: no rule reads it. Each hex is a prism whose height follows its mean
// elevation (ELEV, SRTM-derived, exaggerated for the eye); colours are the Terrain view's.
// The whole world (fictional era), cities, province outlines, rivers, unit routes, unit pawns and the fog of war are drawn; map clicks do nothing (buttons stay the only controls).
(function () {
  const mapEl = document.getElementById("map");
  if (!mapEl || typeof HEXES === "undefined" || typeof ELEV === "undefined") return;
  const R = HEXR, N = HEXES.length;
  const ZK = 1.6;                      // height per 1000 m, in hex radii units of the board
  const hz = i => (TERRAIN.charCodeAt(i) - 97 === 10 ? 0.12 : 0.3 + Math.max(0, ELEV[i]) / 1000 * ZK);
  const cv = document.createElement("canvas");
  cv.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:none;" +
    "background:#9fd3ee;touch-action:none;cursor:grab";
  mapEl.appendChild(cv);
  const ctx = cv.getContext("2d");
  const bar = document.createElement("div");
  bar.style.cssText = "position:absolute;left:6px;top:6px;z-index:6;display:flex;gap:3px";
  const btn = {};
  for (const [k, lab] of [["2d", "2D"], ["25d", "2.5D"], ["3d", "3D"]]) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = lab; b.dataset.mode = k;
    b.style.cssText = "font:600 11px/1 system-ui,sans-serif;padding:5px 8px;border-radius:8px;" +
      "border:1px solid #156c60;cursor:pointer";
    b.addEventListener("click", () => setMode(k));
    bar.appendChild(b); btn[k] = b;
  }
  mapEl.appendChild(bar);
  const live = () => typeof G !== "undefined" && G && G.on;
  // 3D is the default view when a game starts or loads; in the fictional era the board
  // widens to the whole world (flat land outlines around the Indonesian hex board)
  let wasLive = false, wasFic = false;
  function sync() {
    const on = live(), fic = on && !!G.fic;
    bar.style.display = on ? "flex" : "none";
    if (!on && mode !== "2d") setMode("2d");
    else if (on && fic && !wasFic && mode !== "2d") { focusStart(); draw(); }
    else if (on && !wasLive) setMode("3d");
    wasLive = on; wasFic = fic;
  }
  let mode = "2d";
  const S = {span: 1250, yaw: Math.PI / 4, tilt: 0.95, zoom: 1, cx: 0, cy: 0, ox: 0, oy: 0};
  const polyCache = []; let riverPts = null;
  function setMode(m) {
    mode = m;
    for (const k in btn) { const on = k === m;
      btn[k].style.background = on ? "#156c60" : "#fffdf8"; btn[k].style.color = on ? "#fff" : "#156c60"; }
    const svg = mapEl.querySelector("svg");
    if (svg) svg.style.visibility = m === "2d" ? "" : "hidden";
    cv.style.display = m === "2d" ? "none" : "block";
    mapEl.style.height = m === "2d" ? "" : "50vh";
    if (m === "25d") { S.yaw = Math.PI / 4; S.tilt = 0.62; }
    if (m === "3d") { S.yaw = Math.PI / 6; S.tilt = 0.95; }
    if (m !== "2d") { focusStart(); draw(); }
  }
  function focusPts() {
    const a = [];
    if (typeof G !== "undefined" && G && G.on && G.cities)
      for (const c of G.cities) if (c.hex != null && HEXES[c.hex]) a.push(HEXES[c.hex]);
    return a;
  }
  function focusStart() {
    const p = focusPts(); let x = 0, y = 0;
    if (p.length) { for (const h of p) { x += h[0]; y += h[1]; } x /= p.length; y /= p.length; }
    else { x = 602; y = 222; }
    S.cx = x; S.cy = y; S.ox = 0; S.oy = 0;
    S.span = p.length ? 110 : 1250; S.zoom = 1;
    if (typeof G !== "undefined" && G && G.on && G.fic) { S.cx = -350; S.cy = -325; S.span = 5100; S.yaw = 0; S.tilt = mode === "25d" ? 0.62 : 0.8; }
  }
  const hexV = [];
  for (let k = 0; k < 6; k++) hexV.push([Math.cos(k * Math.PI / 3), Math.sin(k * Math.PI / 3)]);
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.round((n >> 16) * f)), g = Math.min(255, Math.round((n >> 8 & 255) * f)),
      b = Math.min(255, Math.round((n & 255) * f));
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  // nearest-hex height lookup for the overlays (rivers, outlines, routes, pawns)
  let grid = null; const CELL = R * 2;
  function buildGrid() { grid = new Map();
    for (let i = 0; i < N; i++) { const k = Math.floor(HEXES[i][0] / CELL) * 100000 + Math.floor(HEXES[i][1] / CELL);
      const a = grid.get(k); if (a) a.push(i); else grid.set(k, [i]); } }
  function hexAt(x, y) {
    if (!grid) buildGrid();
    const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL); let best = -1, bd = 1e9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = grid.get((gx + a) * 100000 + gy + b); if (!l) continue;
      for (const i of l) { const d = (HEXES[i][0] - x) ** 2 + (HEXES[i][1] - y) ** 2;
        if (d < bd) { bd = d; best = i; } } }
    return best;
  }
  function draw() {
    if (mode === "2d") return;
    const dpr = window.devicePixelRatio || 1, W = mapEl.clientWidth, H = mapEl.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#9fd3ee"; ctx.fillRect(0, 0, W, H);
    const sc = W / S.span * S.zoom, cy = Math.cos(S.yaw), sy = Math.sin(S.yaw);
    const st = Math.sin(S.tilt), ct = Math.cos(S.tilt);
    const px = (x, y) => { const dx = x - S.cx, dy = y - S.cy;
      return [dx * cy - dy * sy, dx * sy + dy * cy]; };
    if (typeof G !== "undefined" && G && G.on && G.fic && typeof WORLD !== "undefined") {
      ctx.fillStyle = "#d8d3c0"; ctx.strokeStyle = "#a39e86"; ctx.lineWidth = 0.6; ctx.beginPath();
      for (const wp of WORLD) {
        for (let k = 0; k < wp.length; k += 2) {
          const wq = typeof worldProj === "function" ? worldProj(wp[k], wp[k + 1]) : [wp[k], wp[k + 1]];
          const p = px(wq[0], wq[1]), qx = W / 2 + S.ox + p[0] * sc,
            qy = H * 0.55 + S.oy + p[1] * st * sc - 0.3 * R * ct * sc * 0.55;
          if (k) ctx.lineTo(qx, qy); else ctx.moveTo(qx, qy);
        }
        ctx.closePath();
      }
      ctx.fill(); ctx.stroke();
    }
    const fogOn = typeof fogActive === "function" && fogActive() && G.fog;
    const items = [];
    for (let i = 0; i < N; i++) {
      const h = HEXES[i], p = px(h[0], h[1]);
      const X = W / 2 + S.ox + p[0] * sc, Y0 = H * 0.55 + S.oy + p[1] * st * sc;
      if (X < -40 || X > W + 40 || Y0 < -80 || Y0 > H + 80 + 40) continue;
      items.push([p[1], i, X, Y0]);
    }
    items.sort((a, b) => a[0] - b[0]);
    const cityHex = new Map();
    if (typeof G !== "undefined" && G && G.on && G.cities)
      for (const c of G.cities) if (c.hex != null) cityHex.set(c.hex, c.name);
    const light = [-0.5, -0.6], R2 = R * 0.985, pins = [];
    for (const [, i, X, Y0] of items) {
      const fogged = fogOn && G.fog.charAt(i) === "0";
      const z = fogged ? 0.15 : hz(i), base = fogged ? "#8f9895" : TCOLOR[TERRAIN.charCodeAt(i) - 97];
      const zs = z * R * ct * sc * 0.55, rs = R2 * sc;
      const top = [];
      for (let k = 0; k < 6; k++) {
        const a = hexV[k], vx = a[0] * cy - a[1] * sy, vy = a[0] * sy + a[1] * cy;
        top.push([X + vx * rs, Y0 + vy * rs * st - zs]);
      }
      // visible sides: edge k..k+1 faces the viewer when its normal points to +Y on screen
      for (let k = 0; k < 6; k++) {
        const a0 = hexV[k], a1 = hexV[(k + 1) % 6];
        const nx = a0[0] + a1[0], ny = a0[1] + a1[1];
        const wy = nx * sy + ny * cy, wx = nx * cy - ny * sy;
        if (wy <= 0.01) continue;
        const f = 0.62 + 0.38 * Math.max(0, (wx * light[0] + wy * light[1]) / 1.7 + 0.5);
        const p0 = top[k], p1 = top[(k + 1) % 6];
        ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p1[0], p1[1] + zs + 1); ctx.lineTo(p0[0], p0[1] + zs + 1); ctx.closePath();
        ctx.fillStyle = shade(base, f * 0.8); ctx.fill();
      }
      ctx.beginPath(); ctx.moveTo(top[0][0], top[0][1]);
      for (let k = 1; k < 6; k++) ctx.lineTo(top[k][0], top[k][1]);
      ctx.closePath(); ctx.fillStyle = shade(base, 1.0); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = 0.4; ctx.stroke();
      if (cityHex.has(i)) pins.push([i, X, Y0 - zs]);
    }
    // overlays, display only: province outlines, rivers, routes, then unit pawns
    const fogAt = i => fogOn && G.fog.charAt(i) === "0";
    const zAt = (x, y) => { const i = hexAt(x, y); return i < 0 ? [0.3, false] : [fogAt(i) ? 0.15 : hz(i), fogAt(i)]; };
    const prj = (x, y, z) => { const p = px(x, y);
      return [W / 2 + S.ox + p[0] * sc, H * 0.55 + S.oy + p[1] * st * sc - z * R * ct * sc * 0.55]; };
    const onScr = q => q[0] > -30 && q[0] < W + 30 && q[1] > -60 && q[1] < H + 60;
    function poly(pts, close) {
      let pen = false;
      for (const [x, y] of pts) {
        const [z] = zAt(x, y), q = prj(x, y, z + 0.04);
        if (!onScr(q)) { pen = false; continue; }
        if (pen) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); pen = true; }
      }
    }
    if (typeof HEXOUTLINES !== "undefined" && S.zoom * 1250 / S.span > 0.9) {
      ctx.lineWidth = 0.8; ctx.strokeStyle = "rgba(32,43,41,.55)"; ctx.beginPath();
      for (const rings of HEXOUTLINES) for (const r of rings) poly(r);
      ctx.stroke();
    }
    if (typeof RIVERS !== "undefined" && typeof ll2xy === "function") {
      if (!riverPts) riverPts = RIVERS.map(([, str]) => str.split(";").map(q => { const [lo, la] = q.split(",").map(Number);
        return ll2xy(lo, la); }));
      ctx.lineWidth = Math.max(1.2, 0.5 * sc); ctx.strokeStyle = "#2f8fd0"; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); for (const pts of riverPts) poly(pts); ctx.stroke();
    }
    const units = (typeof G !== "undefined" && G && G.on && G.units) ? G.units : [];
    for (const u of units) {
      try { if (!u.path && typeof planUnit === "function") planUnit(u);
        if (typeof unitPlace === "function") unitPlace(u); } catch (e) {}
      if (!u.path) continue;
      ctx.setLineDash([4, 4]); ctx.lineWidth = 1.8; ctx.strokeStyle = "#b8501c";
      ctx.beginPath(); poly(u.path.map(h => HEXES[h])); ctx.stroke(); ctx.setLineDash([]);
    }
    const paw = [];
    for (const u of units) {
      const x = u.x != null ? u.x : (u.hex != null && HEXES[u.hex] ? HEXES[u.hex][0] : null),
        y = u.y != null ? u.y : (u.hex != null && HEXES[u.hex] ? HEXES[u.hex][1] : null);
      if (x == null) continue;
      const [z, fg] = zAt(x, y); if (fg) continue;
      const q = prj(x, y, z); if (onScr(q)) paw.push([q, u]);
    }
    paw.sort((a, b) => a[0][1] - b[0][1]);
    const ps = Math.max(7, Math.min(18, 2.6 * sc));
    for (const [q, u] of paw) {
      ctx.beginPath(); ctx.ellipse(q[0], q[1], ps * 0.75, ps * 0.3, 0, 0, 7);
      ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.fill();
      ctx.beginPath(); ctx.moveTo(q[0] - ps * 0.7, q[1]); ctx.quadraticCurveTo(q[0] - ps * 0.3, q[1] - ps * 1.5, q[0], q[1] - ps * 1.7);
      ctx.quadraticCurveTo(q[0] + ps * 0.3, q[1] - ps * 1.5, q[0] + ps * 0.7, q[1]); ctx.closePath();
      ctx.fillStyle = "#b8501c"; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = "#fff"; ctx.stroke();
      ctx.beginPath(); ctx.arc(q[0], q[1] - ps * 2.1, ps * 0.5, 0, 7); ctx.fillStyle = "#d9692c"; ctx.fill(); ctx.stroke();
      if (u.target) { ctx.font = "700 10px system-ui,sans-serif"; ctx.lineWidth = 3; ctx.strokeStyle = "#fff";
        ctx.strokeText(u.target, q[0] + ps, q[1] - ps * 1.4); ctx.fillStyle = "#26332e"; ctx.fillText(u.target, q[0] + ps, q[1] - ps * 1.4); }
    }
    for (const [i, cx0, cy0] of pins) {
        ctx.beginPath(); ctx.arc(cx0, cy0 - 6, 5, 0, 7); ctx.fillStyle = "#6a2a8a"; ctx.fill();
        ctx.lineWidth = 1.6; ctx.strokeStyle = "#fff"; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx0, cy0 - 1); ctx.lineTo(cx0, cy0 - 2); ctx.stroke();
        if (S.span / S.zoom > 1500) continue;
        ctx.font = "700 11px system-ui,sans-serif"; ctx.lineWidth = 3; ctx.strokeStyle = "#fff";
        ctx.strokeText(cityHex.get(i), cx0 + 8, cy0 - 4);
        ctx.fillStyle = "#26332e"; ctx.fillText(cityHex.get(i), cx0 + 8, cy0 - 4);
    }
  }
  // gestures: one pointer drags (3D: turns and tilts; 2.5D: moves), two pointers zoom
  const ptr = new Map(); let lastD = 0;
  cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId);
    ptr.set(e.pointerId, [e.clientX, e.clientY]); lastD = 0; });
  cv.addEventListener("pointermove", e => {
    if (!ptr.has(e.pointerId)) return;
    const o = ptr.get(e.pointerId), nx = e.clientX, ny = e.clientY;
    if (ptr.size === 1) {
      if (mode === "3d") { S.yaw += (nx - o[0]) * 0.008;
        S.tilt = Math.max(0.25, Math.min(1.35, S.tilt + (ny - o[1]) * 0.006)); }
      else { S.ox += nx - o[0]; S.oy += ny - o[1]; }
    }
    ptr.set(e.pointerId, [nx, ny]);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (lastD) S.zoom = Math.max(0.4, Math.min(8, S.zoom * d / lastD)); lastD = d; }
    draw();
  });
  const up = e => { ptr.delete(e.pointerId); lastD = 0; };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", e => { e.preventDefault();
    S.zoom = Math.max(0.4, Math.min(8, S.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); draw(); },
    {passive: false});
  cv.addEventListener("dblclick", () => { focusStart(); S.zoom = 1;
    if (typeof G !== "undefined" && G && G.fic) { draw(); return; }
    if (mode === "25d") { S.yaw = Math.PI / 4; S.tilt = 0.62; } else { S.yaw = Math.PI / 6; S.tilt = 0.95; }
    draw(); });
  window.addEventListener("resize", draw);
  // redraw when the game bar refreshes (a turn, a card, the fog)
  if (typeof gameBar === "function") {
    const gb = gameBar;
    window.gameBar = function () { const r = gb.apply(this, arguments); sync(); draw(); return r; };
  }
  window.bendangView = {set: setMode, draw, state: S, mode: () => mode};
  setMode("2d"); sync();
})();
