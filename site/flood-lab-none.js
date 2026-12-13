// bendang board views: 2.5D (isometric) and 3D (orbit) of the hex board, own canvas code, no
// library. Display only: no rule reads it. Each hex is a prism whose height follows its mean
// elevation (ELEV, SRTM-derived, exaggerated for the eye); colours are the Terrain view's.
// The whole world (fictional era), cities, province outlines, rivers, unit routes, unit pawns
// and the fog of war are drawn; map clicks do nothing (buttons stay the only controls).
(function () {
  const mapEl = document.getElementById("map");
  if (!mapEl || typeof HEXES === "undefined" || typeof ELEV === "undefined")
    return;
  const R = HEXR,
    N = HEXES.length;
  // One tile source for every canvas view (globe, disc, 2.5D, 3D). HEXES is the 2D SVG
  // map's screen copy, rewritten in place by its own azimuthal blend (reprojApply), so it is
  // not tile data. HEXB is the untouched base position and is the only thing read here, so
  // a flat landing can never bend the tiles of another view (v1.3.36, Step 1 of the unified
  // tile plan; Irvan, 6 Dec 2026).
  const HB = typeof HEXB !== "undefined" ? HEXB : HEXES;
  const ZK = 1.6; // height per 1000 m, in hex radii units of the board
  const hz = (i) =>
    TERRAIN.charCodeAt(i) - 97 === 10
      ? 0.12
      : 0.3 + (Math.max(0, ELEV[i]) / 1000) * ZK;
  const cv = document.createElement("canvas");
  cv.style.cssText =
    "position:absolute;left:0;top:0;width:100%;height:100%;display:none;" +
    "background:#7ec8ec;touch-action:none;cursor:grab";
  mapEl.appendChild(cv);
  const ctx = cv.getContext("2d");
  const SEA = "#7ec8ec",
    LAND = "#c6c8c5",
    COAST = "#f4f1eb",
    SPACE = "#3f7fa6"; // same as the 2D map
  const T = { "2d": Math.PI / 2, "25d": 1.0, "3d": 0.6 }; // tilt of each view, in radians
  // Test seam: with ?test=view in the address this view exposes the handles its smoke test needs
  // to drive a gesture and a view change deterministically. The input lock and the morph run on
  // the page's own timers, which cannot be steered from outside a headless run, and a test that
  // hopes the timers land right passes for the wrong reason. A normal visit gets the same page,
  // with none of this. The smoke run sets window.__testView before the scripts run, because
  // this page rewrites its own document and loses the query string when it does.
  const TEST =
    /(^|[?&])test=view(&|$)/.test(location.search) ||
    window.__testView === true;
  const live = () => typeof G !== "undefined" && G && G.on;
  let mode = "2d"; // "2d": the flat SVG map is shown; otherwise this canvas is
  const S = {
    mph: 1,
    glon: 115,
    glat: -2,
    span: 1250,
    yaw: 0,
    tilt: T["3d"],
    zoom: 1,
    cx: 0,
    cy: 0,
    ox: 0,
    oy: 0,
  };
  let riverPts = null;
  const nearest = (t) => (t > 1.285 ? "2d" : t > 0.8 ? "25d" : "3d");
  // the tilt glyph: feedback only, not a control (the footer toggle shows or hides it)
  const glyph = document.createElement("div");
  glyph.setAttribute("aria-hidden", "true");
  glyph.style.cssText =
    "position:absolute;left:6px;top:6px;z-index:6;pointer-events:none;" +
    "display:none;align-items:center;gap:5px;font:600 11px/1 system-ui," +
    "sans-serif;color:#156c60;white-space:nowrap;" +
    "background:rgba(255,253,248,.88);border:1px solid #156c60;border-radius:8px;padding:4px 7px";
  glyph.innerHTML =
    '<svg width="18" height="14" viewBox="0 0 18 14"><path fill="#156c60" ' +
    'fill-opacity=".25" stroke="#156c60" stroke-width="1.3" stroke-linejoin="round"></path></svg>' +
    "<span></span>";
  mapEl.appendChild(glyph);
  const glyphOn = false; // the tilt glyph is always off (toggle removed, 6 Dec 2026)
  function glyphUpdate() {
    const sn = Math.sin(S.tilt) * (mode === "2d" ? 1 : 1),
      h = 5.5 * Math.max(0.3, sn);
    glyph
      .querySelector("path")
      .setAttribute(
        "d",
        "M9," +
          (7 - h).toFixed(1) +
          "L16.5,7L9," +
          (7 + h).toFixed(1) +
          "L1.5,7Z",
      );
    glyph.querySelector("span").textContent = {
      "2d": "2D",
      "25d": "2.5D",
      "3d": "3D",
    }[nearest(S.tilt)];
    glyph.style.display = live() && glyphOn ? "flex" : "none";
  }
  function showCanvas(on) {
    const svg = mapEl.querySelector("svg");
    if (svg) svg.style.visibility = on ? "hidden" : "";
    cv.style.display = on ? "block" : "none";
    mapEl.style.height = on ? "50vh" : "";
  }
  // the pan offset (screen pixels) is folded into the board centre
  function foldPan() {
    if (isGlobe()) {
      S.ox = S.oy = 0;
      return;
    }
    const sc = (mapEl.clientWidth / S.span) * S.zoom,
      st = Math.sin(S.tilt),
      c = Math.cos(S.yaw),
      s = Math.sin(S.yaw),
      dx = -S.ox / sc,
      dy = -S.oy / (st * sc);
    S.cx += dx * c + dy * s;
    S.cy += -dx * s + dy * c;
    S.ox = S.oy = 0;
  }
  function enterCanvas(fromSvg) {
    if (mode !== "2d") return;
    if (fromSvg && window.bendangPan) {
      const p = bendangPan.get();
      S.cx = p[0];
      S.cy = p[1];
      S.span = p[2];
      S.zoom = 1;
      S.ox = S.oy = 0;
      S.yaw = 0;
      S.tilt = T["2d"];
    } else {
      focusStart();
      S.yaw = 0;
    } // upright board: a 30 deg default yaw read as "skewed" (Irvan, 6 Dec 2026)
    mode = "25d";
    showCanvas(true);
  }
  function leaveCanvas() {
    if (mode === "2d") return;
    foldPan();
    clearTimeout(mt);
    S.mph = 1;
    wasGlobe = false;
    S.yaw = 0;
    mode = "2d";
    showCanvas(false);
    if (window.bendangPan) bendangPan.set(S.cx, S.cy, S.span / S.zoom);
    {
      const c0 = S.cx,
        c1 = S.cy,
        c2 = S.span / S.zoom; // again once the map is shown and measured
      requestAnimationFrame(() => {
        if (mode === "2d" && window.bendangPan) bendangPan.set(c0, c1, c2);
      });
    }
    glyphUpdate();
  }
  let anim = 0;
  function tween(toTilt, toYaw, after) {
    clearTimeout(anim);
    const f0 = S.tilt,
      y0 = S.yaw,
      t0 = performance.now();
    const step = (now) => {
      const f = Math.min(1, (now - t0) / 220),
        e = f * f * (3 - 2 * f);
      S.tilt = f0 + (toTilt - f0) * e;
      if (toYaw != null) S.yaw = y0 + (toYaw - y0) * e;
      draw();
      glyphUpdate();
      if (f < 1) anim = setTimeout(() => step(performance.now()), 16);
      else if (after) after();
    };
    anim = setTimeout(() => step(performance.now()), 0);
  }
  // after a tilt gesture the board settles on the nearest of the three views
  function snapView() {
    const pick = nearest(S.tilt);
    if (mode !== "2d" && pick === "2d") {
      foldPan();
      tween(T["2d"], 0, leaveCanvas);
    } else if (mode !== "2d") {
      foldPan();
      mode = pick;
      tween(T[pick], null);
    }
  }
  function setMode(m) {
    if (m === "2d") {
      if (mode !== "2d") {
        foldPan();
        tween(T["2d"], 0, leaveCanvas);
      }
      return;
    }
    if (mode === "2d") {
      enterCanvas(false);
      S.tilt = T[m];
      draw();
      glyphUpdate();
    } else {
      mode = m;
      tween(T[m], null);
    }
  }
  let wasLive = false,
    wasFic = false;
  function sync() {
    const on = live(),
      fic = on && !!G.fic;
    if (!on && mode !== "2d") {
      clearTimeout(anim);
      clearTimeout(mt);
      S.mph = 1;
      wasGlobe = false;
      mode = "2d";
      showCanvas(false);
      S.yaw = 0;
    } else if (on && fic && !wasFic && mode !== "2d") {
      focusStart();
      S.yaw = 0;
      draw();
    } else if (on && !wasLive) setMode("3d"); // 3D is the view a game opens in
    wasLive = on;
    wasFic = fic;
    glyphUpdate();
  }
  function focusPts() {
    const a = [];
    if (typeof G !== "undefined" && G && G.on && G.cities)
      for (const c of G.cities)
        if (c.hex != null && HB[c.hex]) a.push(HB[c.hex]);
    return a;
  }
  function focusStart() {
    const p = focusPts();
    let x = 0,
      y = 0;
    if (p.length) {
      for (const h of p) {
        x += h[0];
        y += h[1];
      }
      x /= p.length;
      y /= p.length;
    } else {
      x = 602;
      y = 222;
    }
    S.cx = x;
    S.cy = y;
    S.ox = 0;
    S.oy = 0;
    S.span = p.length ? 110 : 1250;
    S.zoom = 1;
    if (typeof G !== "undefined" && G && G.on && G.fic) {
      S.cx = -350;
      S.cy = -325;
      S.span = 5100;
      S.zoom = 0.45;
      S.glon = 115;
      S.glat = -2;
      S.gfresh = true;
    }
  }
  const hexV = [];
  for (let k = 0; k < 6; k++)
    hexV.push([Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3)]);
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.round((n >> 16) * f)),
      g = Math.min(255, Math.round(((n >> 8) & 255) * f)),
      b = Math.min(255, Math.round((n & 255) * f));
    return "rgb(" + r + "," + g + "," + b + ")";
  }
  // nearest-hex height lookup for the overlays (rivers, outlines, routes, pawns)
  let grid = null;
  const CELL = R * 2;
  function buildGrid() {
    grid = new Map();
    for (let i = 0; i < N; i++) {
      const k =
        Math.floor(HB[i][0] / CELL) * 100000 + Math.floor(HB[i][1] / CELL);
      const a = grid.get(k);
      if (a) a.push(i);
      else grid.set(k, [i]);
    }
  }
  function hexAt(x, y) {
    if (!grid) buildGrid();
    const gx = Math.floor(x / CELL),
      gy = Math.floor(y / CELL);
    let best = -1,
      bd = 1e9;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const l = grid.get((gx + a) * 100000 + gy + b);
        if (!l) continue;
        for (const i of l) {
          const d = (HB[i][0] - x) ** 2 + (HB[i][1] - y) ** 2;
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
      }
    return best;
  }
  // The globe: in the fictional era, zoomed out, the world is a spinnable globe (orthographic).
  // Zooming in past GZ flattens it into the flat world and the hex board; same data, same fog.
  const GZ = 0.5,
    D2R = Math.PI / 180;
  const ss = (t) => {
    t = Math.max(0, Math.min(1, t));
    return t * t * (3 - 2 * t);
  };
  const ez = () => (S.zoom * 5100) / S.span; // zoom relative to the world frame
  let lock = false,
    locked = false; // lock: a morph or beat is running; locked: input is off
  const isGlobe = () =>
    mode !== "2d" && live() && !!G.fic && (lock ? wasGlobe : ez() < GZ);
  let wasGlobe = false,
    mt = 0;
  // the morph between globe (0) and flat world (1): the camera rises to top-down, the globe
  // opens into the true azimuthal disc around the anchor, the camera dives into Indonesia,
  // and the flat map takes over at matched scale. Land sits in true projected positions at
  // every moment; the geography itself is never warped (Irvan, 6 Dec 2026).
  // Land on the normal 2D view (span 1250, as a plain 2D game start), not the whole world:
  // the whole world on a portrait screen is a thin horizontal band on blue (Irvan, 6 Dec 2026:
  // "this is still the old wrong horizontal only map").
  const WORLD_VIEW = { cx: 524, cy: 150, span: 1250, zoom: 1 }; // Indonesia in the middle, as in 2D
  function morphTo(target) {
    clearTimeout(mt);
    if (S.instant) {
      S.mph = target;
      draw();
      return;
    }
    if (target === 0) {
      S.mph = 0;
      draw();
      return;
    } // back to the globe: a plain switch
    const m0 = S.mph,
      t0 = performance.now(),
      ms = S.morphMs || 2400;
    // land on the longitude the globe was looking at (180 W to 540 E is drawn, so 0 to 360)
    if (target === 1)
      WORLD_VIEW.cx = WLON[1] + WLON[0] * (((S.glon % 360) + 360) % 360);
    const v0 = {
      cx: S.cx,
      cy: S.cy,
      span: S.span,
      zoom: S.zoom,
      tilt: S.tilt,
      oy: S.oy,
      ox: S.ox,
      yaw: S.yaw,
    };
    lock = true;
    setLocked(true);
    const step = () => {
      const f = Math.min(1, (performance.now() - t0) / ms),
        e = f * f * (3 - 2 * f);
      S.mph = m0 + (target - m0) * f;
      // The morph moves the camera, never the geography (Irvan, 6 Dec 2026: "we shouldn't
      // touch the globe to morph it to the flat land with circle as center"). Phase A:
      // the camera rises to top-down, which settles the true-tilt pitch to zero. The
      // drawGlobe stages do the rest: the true azimuthal disc, then the dive. The view
      // frame stays the globe's until the landing, which sets the normal 2D view.
      if (target === 1) {
        const ra = Math.min(1, e / 0.15),
          eR = ra * ra * (3 - 2 * ra);
        S.tilt = v0.tilt + (T["2d"] - v0.tilt) * eR;
      }
      draw();
      if (f < 1) mt = setTimeout(step, 16);
      else {
        lock = false;
        if (target === 1) land(true);
        else setLocked(false);
      }
    };
    step();
  }
  // landing on the flat map: plain 2D, then a short focus beat before gestures come back
  function land(withBeat) {
    lock = false;
    S.mph = 1;
    wasGlobe = false;
    S.cx = WORLD_VIEW.cx;
    S.cy = WORLD_VIEW.cy;
    S.span = WORLD_VIEW.span;
    S.zoom = WORLD_VIEW.zoom;
    S.tilt = T["2d"];
    S.yaw = 0;
    S.ox = S.oy = 0;
    mode = "25d";
    leaveCanvas();
    if (withBeat) beat();
    else setLocked(false);
  }
  const blocker = document.createElement("div");
  blocker.style.cssText =
    "position:absolute;left:0;top:0;width:100%;height:100%;z-index:7;display:none;touch-ac" +
    "tion:none";
  const ring = document.createElement("div");
  ring.id = "focusring";
  ring.style.cssText =
    "position:absolute;width:70px;height:70px;margin:-35px 0 0 -35px;border:3px solid #b8501c;" +
    "border-radius:50%;pointer-events:none;opacity:0";
  blocker.appendChild(ring);
  mapEl.appendChild(blocker);
  function setLocked(on) {
    locked = on;
    blocker.style.display = on ? "block" : "none";
    if (!on) ring.style.opacity = "0";
  }
  // the focus beat: a ring pulses on Indonesia for 2.6 s; input is off until 0.4 s before it ends
  function beat() {
    setLocked(true);
    const W = mapEl.clientWidth,
      H = mapEl.clientHeight,
      p = window.bendangPan ? bendangPan.get() : [S.cx, S.cy, S.span / S.zoom];
    const vw = p[2],
      vh = (vw * H) / W,
      wx = [-350, -325];
    const x = ((wx[0] - (p[0] - vw / 2)) / vw) * W,
      y = ((wx[1] - (p[1] - vh / 2)) / vh) * H;
    ring.style.left = x + "px";
    ring.style.top = y + "px";
    const t0 = performance.now();
    const tick = () => {
      const f = (performance.now() - t0) / 2600;
      if (f >= 1) {
        setLocked(false);
        return;
      }
      const ph = (f * 2.5) % 1;
      ring.style.opacity = String(f < 0.9 ? 0.9 * (1 - ph) : 0);
      ring.style.transform = "scale(" + (0.4 + 1.6 * ph) + ")";
      if (f > 1 - 0.4 / 2.6) locked = false; // gestures are back just before the cue ends
      setTimeout(tick, 16);
    };
    tick();
  }
  const toLL = (x, y) =>
    x === undefined ? null : [(x - WLON[1]) / WLON[0], (y - WLON[3]) / WLON[2]];
  let HLL = null; // lon/lat of every tile, computed once from the base positions
  const hll = (i) => {
    if (!HLL) HLL = HB.map((h) => toLL(h[0], h[1]));
    return HLL[i];
  };
  function globeEnter() {
    // flat centre -> globe centre
    if (S.gfresh) {
      S.gfresh = false;
      S.mph = 0;
      return;
    }
    let lo = -90,
      hi = 90;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (worldProj(WLON[1], ll2xy(0, m)[1])[1] > S.cy) lo = m;
      else hi = m;
    }
    const lat = (lo + hi) / 2;
    S.glat = lat;
    S.glon = (S.cx - WLON[1]) / WLON[0] / robTab(ROB_X, lat);
  }
  function globeLeave() {
    // globe centre -> flat centre
    const q = worldProj(...ll2xy(S.glon, S.glat));
    S.cx = q[0];
    S.cy = q[1];
    S.ox = S.oy = 0;
  }
  function drawGlobe(W, H) {
    const e0 = S.mph,
      e = e0 * e0 * (3 - 2 * e0);
    const mixc = (a, b, t) => {
      const p = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
      const A = p(a),
        B = p(b);
      return (
        "rgb(" + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(",") + ")"
      );
    };
    const gr = Math.min(W * 0.92 * ez(), W * 0.55),
      r = gr,
      cx0 = W / 2;
    let cy0 = H * 0.5;
    const l0 = S.glon * D2R,
      p0 = S.glat * D2R,
      sp0 = Math.sin(p0),
      cp0 = Math.cos(p0);
    const st = Math.sin(S.tilt);
    // How much tilt dressing to show: none at the flat 2D tilt, gone once the morph lands.
    const tq = (1 - st) * (1 - e);
    cy0 -= H * 0.12 * tq;
    // Globe to disc to flat map, land in true projected positions at every moment (Irvan,
    // 6 Dec 2026: "globe to disc, then disc to flat map", and the disc is "the real 2D
    // map"). Stage one unrolls the sphere radially about the anchor, every bearing true,
    // from the orthographic radius (r sin d) to the equidistant one (r d / (pi/2)): the
    // azimuthal family, so every frame is a true azimuthal map. Stage two is a camera
    // dive into the disc's centre: a scaled azimuthal map is still a true azimuthal map,
    // so the disc zooms toward Indonesia until its scale matches the flat landing view,
    // and the flat map takes over.
    const eA = ss((e - 0.15) / 0.35);
    // Dive zoom: matches the disc's scale to the flat landing view (px per radian).
    const EZF =
        ((W / WORLD_VIEW.span) * WORLD_VIEW.zoom * WLON[0]) /
        D2R /
        (r / (Math.PI / 2)),
      Z = 1 + (EZF - 1) * ss((e - 0.55) / 0.3),
      eF = ss((e - 0.9) / 0.1);
    // Last stretch: the flat map's own polygons fade in over the dived disc at the landing view
    // (matched scale), so the hand-off to the flat renderer does not jump. At this zoom the two
    // projections barely differ. Irvan, 6 Dec 2026: the lab "end before fully flat".
    const fSc = (W / WORLD_VIEW.span) * WORLD_VIEW.zoom,
      fSt = Math.sin(T["2d"]),
      fCt = Math.cos(T["2d"]);
    const toFlat = (lo, la) => {
      const q = worldProj(...ll2xy(lo, la)),
        dx = q[0] - WORLD_VIEW.cx,
        dy = q[1] - WORLD_VIEW.cy;
      return [
        W / 2 + dx * fSc,
        H * 0.55 + dy * fSt * fSc - 0.3 * R * fCt * fSc * 0.55,
      ];
    };
    // The dive is also a camera pan: the disc's centre (the anchor) glides to where the flat
    // landing view puts the anchor. The landing view is centred on the anchor's own longitude
    // (morphTo sets WORLD_VIEW from S.glon), so the anchor's flat spot is the screen centre
    // and the dive just zooms straight in; the azimuthal disc and the Robinson map agree near
    // the anchor, and the flat fade covers what little the far edge of the window disagrees.
    // The anchor itself must NOT move during the morph: gliding it home toward Indonesia
    // looked right in the fraction harness, but that harness never moved WORLD_VIEW, and on
    // the real page it dragged the whole disc sideways off the window mid-dive (Irvan,
    // 6 Dec 2026: "still broken", hexes in long arcs after a spun morph).
    // The anchor's flat spot must be read in the same world copy as the landing view:
    // WORLD_VIEW is set from the normalised longitude (0 to 360, the east copy), so a raw
    // anchor of 60 W would pan the dive one full world width off the window (Irvan,
    // 6 Dec 2026: "still broken", the disc zooming away into empty sea mid-morph).
    const loN = ((S.glon % 360) + 360) % 360,
      dv = ss((e - 0.55) / 0.3),
      aF = toFlat(loN, S.glat),
      panx = (aF[0] - cx0) * dv,
      pany = (aF[1] - cy0) * dv;
    // True tilt on the ball (his pick B from the Kaji 3D-globe review, approved 6 Dec 2026,
    // default on since v1.3.35; set window.BENDANG_TILTBALL = false to switch it off): the
    // map content rotates with the view tilt, so a tilted
    // globe shows a tilted world with a foreshortened horizon instead of a face-on map with
    // 3D lighting. Done by projecting from a camera point pitched toward the viewer instead
    // of the anchor; the silhouette, light and shadow stay put. The morph's camera rise lifts
    // the view to top-down, which settles the pitch to zero before the disc opens.
    const tiltA =
        typeof window !== "undefined" && window.BENDANG_TILTBALL === false
          ? 0
          : Math.min(0.9, Math.max(0, Math.PI / 2 - S.tilt)),
      pC = p0 - tiltA,
      spC = Math.sin(pC),
      cpC = Math.cos(pC);
    // globe position, plus its unclamped orthographic position (ux, uy)
    const sph = (lon, lat) => {
      const l = lon * D2R - l0,
        p = lat * D2R,
        cp = Math.cos(p),
        sp = Math.sin(p);
      const c = spC * sp + cpC * cp * Math.cos(l);
      let x = cx0 + r * cp * Math.sin(l),
        y = cy0 - r * (cpC * sp - spC * cp * Math.cos(l));
      const ux = x,
        uy = y;
      if (c <= 0) {
        const dx = x - cx0,
          dy = y - cy0,
          d = Math.hypot(dx, dy) || 1;
        x = cx0 + (dx / d) * r;
        y = cy0 + (dy / d) * r;
      }
      return [x, y, c, ux, uy];
    };
    // Morph placement is purely radial about the anchor: the bearing stays true and the radius
    // blends two MONOTONIC radius functions of anchor distance, the globe's orthographic radius
    // extended past the horizon (gg) and the equidistant disc radius. Nothing lerps across the
    // screen, so no point ever sweeps through the disc and a fill cannot flood it mid-morph
    // (Irvan, 6 Dec 2026: "flash of gray land radiating through the world while morphing").
    // gg extends sin past 90 degrees because the plain orthographic radius folds back there,
    // which mirrored the far hemisphere over the near one ("grey land isn't exactly the world
    // few frames before"). With no pitch at eA = 0 this reduces to the resting globe's map.
    const gg = (d) =>
      d <= Math.PI / 2 ? Math.sin(d) : 1 + (d - Math.PI / 2) * 0.7;
    const ae = (lo, la) => {
      const dl = lo * D2R - l0,
        p = la * D2R,
        cp = Math.cos(p),
        sp = Math.sin(p);
      const dA = Math.min(
          Math.acos(
            Math.max(-1, Math.min(1, sp0 * sp + cp0 * cp * Math.cos(dl))),
          ),
          Math.PI * 0.998,
        ),
        bA = Math.atan2(cp * Math.sin(dl), cp0 * sp - sp0 * cp * Math.cos(dl)),
        rr = r * ((1 - eA) * gg(dA) + (eA * dA) / (Math.PI / 2));
      return [
        cx0 + rr * Math.sin(bA) * Z + panx,
        cy0 - rr * Math.cos(bA) * Z + pany,
      ];
    };
    ctx.fillStyle = mixc(SPACE, SEA, e);
    ctx.fillRect(0, 0, W, H);
    // Tilt dressing without the squash (Irvan, 6 Dec 2026: the squashed globe "looks
    // weird"): the ball stays round; the tilt shows as a lift, a soft shadow under it,
    // and a light-and-rim shade over it. At the flat 2D tilt nothing is added.
    if (tq > 0.01) {
      ctx.save();
      ctx.translate(cx0, cy0 + r * 1.08 * Z);
      ctx.scale(1, 0.22);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.98 * Z, 0, 7);
      ctx.fillStyle = "rgba(10,20,30," + (0.35 * tq).toFixed(3) + ")";
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx0 + panx, cy0 + pany, (r + e * W * 1.5) * Z, 0, 7);
    ctx.fillStyle = SEA;
    ctx.fill();
    ctx.clip();
    if (e < 0.6) {
      ctx.globalAlpha = 1 - e / 0.6;
      ctx.strokeStyle = "rgba(255,255,255,.4)";
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (let la = -60; la <= 60; la += 30) {
        let pen = false;
        for (let lo = -180; lo <= 180; lo += 5) {
          const q = sph(lo, la);
          if (q[2] > 0) {
            const p = eA <= 0 ? [q[3], q[4]] : ae(lo, la);
            if (pen) ctx.lineTo(p[0], p[1]);
            else {
              ctx.moveTo(p[0], p[1]);
              pen = true;
            }
          } else pen = false;
        }
      }
      for (let lo = -180; lo < 180; lo += 30) {
        let pen = false;
        for (let la = -85; la <= 85; la += 5) {
          const q = sph(lo, la);
          if (q[2] > 0) {
            const p = eA <= 0 ? [q[3], q[4]] : ae(lo, la);
            if (pen) ctx.lineTo(p[0], p[1]);
            else {
              ctx.moveTo(p[0], p[1]);
              pen = true;
            }
          } else pen = false;
        }
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (typeof WORLD !== "undefined") {
      ctx.fillStyle = LAND;
      ctx.strokeStyle = COAST;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      // A polygon whose true land is the OUTER side of its mapped coast turns inside-out
      // with a plain fill: its coast hugs the rim and a plain fill floods the ocean (Irvan,
      // 6 Dec 2026: "this is still grey ocean"). Detected per polygon below from the drawn
      // path's winding around the centre, then filled even-odd against the world-edge circle.
      // world-edge radius on the disc: the antipode ring at the current unroll
      const dE = Math.PI * 0.998,
        rOut = r * ((1 - eA) * gg(dE) + (eA * dE) / (Math.PI / 2)) * Z;
      for (const wp of /** @type {any[]} */ (
        eA > 0 ? WORLD.concat(WORLD2) : WORLD
      )) {
        const n = wp.length / 2,
          GS = [],
          LLS = [];
        for (let k = 0; k < n; k++) {
          const ll = toLL(wp[2 * k], wp[2 * k + 1]);
          LLS.push(ll);
          GS.push(sph(ll[0], ll[1]));
        }
        if (eA > 0) {
          // morphing: the disc stage and the dive. Sparse polygon edges are densified on
          // the sphere first: a long edge that crosses the antipode would otherwise cut a
          // straight chord across the disc and fill the ocean with land (Irvan, 6 Dec
          // 2026: "this is still grey ocean").
          // Densify each polygon's edges ONCE (the subdivision never changes; per frame it made
          // the morph too heavy on phones, Irvan 6 Dec 2026). Per frame the points are projected.
          if (!wp._dens) {
            const dd = [];
            for (let k = 0; k < n; k++) {
              const ll = LLS[k];
              if (k) {
                const pl = LLS[k - 1];
                let dl = ll[0] - pl[0];
                if (dl > 180) dl -= 360;
                if (dl < -180) dl += 360;
                const db = ll[1] - pl[1],
                  ce =
                    Math.sin(pl[1] * D2R) * Math.sin(ll[1] * D2R) +
                    Math.cos(pl[1] * D2R) *
                      Math.cos(ll[1] * D2R) *
                      Math.cos(dl * D2R),
                  steps = Math.max(
                    1,
                    Math.ceil(
                      Math.acos(Math.max(-1, Math.min(1, ce))) / (2.5 * D2R),
                    ),
                  );
                for (let m = 1; m < steps; m++)
                  dd.push([pl[0] + (dl * m) / steps, pl[1] + (db * m) / steps]);
              }
              dd.push(ll);
            }
            wp._dens = dd;
            // Cumulative-unwrapped longitudes and bounds, anchor-independent, for the
            // antipode containment test below: the coast never tears at the wrap.
            let pl2 = null,
              ux2 = 0,
              uMin = 1e9,
              uMax = -1e9,
              laMin = 1e9,
              laMax = -1e9;
            const DU = [],
              DV = [];
            for (const ll of dd) {
              if (pl2 === null) ux2 = ll[0];
              else {
                let d2 = ll[0] - pl2;
                if (d2 > 180) d2 -= 360;
                if (d2 < -180) d2 += 360;
                ux2 += d2;
              }
              DU.push(ux2);
              DV.push(ll[1]);
              pl2 = ll[0];
              if (ux2 < uMin) uMin = ux2;
              if (ux2 > uMax) uMax = ux2;
              if (ll[1] < laMin) laMin = ll[1];
              if (ll[1] > laMax) laMax = ll[1];
            }
            wp._du = DU;
            wp._dv = DV;
            wp._umin = uMin;
            wp._umax = uMax;
            wp._lamin = laMin;
            wp._lamax = laMax;
          }
          const dPath = new Path2D();
          let first = true,
            wind = 0,
            prevA = 0,
            firstA = 0,
            prevP = null,
            prevLL = null;
          // Near the antipode a short coast segment can swing the mapped bearing by half a
          // turn, and a straight screen segment then cuts a chord right across the map (the
          // straight grey edge over Brazil when the globe was spun to the Atlantic, Irvan
          // 6 Dec 2026). Split any segment whose mapped endpoints land far apart, in lon/lat,
          // until the mapped path hugs the coast's true curve.
          const emit = (ll, depth) => {
            const bp = ae(ll[0], ll[1]);
            if (prevP && depth < 8) {
              const gx = bp[0] - prevP[0],
                gy = bp[1] - prevP[1];
              if (gx * gx + gy * gy > 576) {
                emit(
                  [(prevLL[0] + ll[0]) / 2, (prevLL[1] + ll[1]) / 2],
                  depth + 1,
                );
                emit(ll, depth + 1);
                return;
              }
            }
            const an = Math.atan2(bp[1] - (cy0 + pany), bp[0] - (cx0 + panx));
            if (first) {
              firstA = an;
            } else {
              let wa = an - prevA;
              if (wa > Math.PI) wa -= 2 * Math.PI;
              if (wa < -Math.PI) wa += 2 * Math.PI;
              wind += wa;
            }
            prevA = an;
            prevP = bp;
            prevLL = ll;
            if (first) {
              dPath.moveTo(bp[0], bp[1]);
              first = false;
            } else dPath.lineTo(bp[0], bp[1]);
          };
          for (const ll of wp._dens) emit(ll, 0);
          {
            let wa = firstA - prevA;
            if (wa > Math.PI) wa -= 2 * Math.PI;
            if (wa < -Math.PI) wa += 2 * Math.PI;
            wind += wa;
          }
          dPath.closePath();
          // Which side of the mapped coast is land? A plain fill takes the coast's enclosed
          // side. That is wrong whenever the true land is the OUTER side: a polygon that
          // wraps the antipode (the Americas seen from Indonesia: "this is still grey
          // ocean") and also a polygon whose coast ends up circling the view centre without
          // containing it (Antarctica seen from South America: the grey flood Irvan found
          // by spinning the globe away from Indonesia, 6 Dec 2026). Detect it from the drawn
          // path itself: the coast winds around the centre, and the polygon does not contain
          // the anchor (ray casting over the cached unwrapped coast). Then fill the ring
          // between the coast and the world edge instead.
          let anchorIn = false;
          if (wp._umax - wp._umin >= 360)
            anchorIn = S.glat >= wp._lamin && S.glat <= wp._lamax;
          else {
            let aUx = S.glon;
            // Normalise in one step, and only for a real longitude: stepping a non-finite one
            // never comes back.
            if (Number.isFinite(aUx)) {
              aUx -= Math.floor((aUx - wp._umin) / 360) * 360;
              while (aUx > wp._umax) aUx -= 360;
            }
            if (aUx >= wp._umin && aUx <= wp._umax) {
              const DU = wp._du,
                DV = wp._dv;
              for (let k = 0, m = DU.length - 1; k < DU.length; m = k++) {
                const ay = DV[m] - S.glat,
                  by = DV[k] - S.glat;
                if (
                  ay > 0 !== by > 0 &&
                  DU[m] + ((DU[k] - DU[m]) * -ay) / (by - ay) > aUx
                )
                  anchorIn = !anchorIn;
              }
            }
          }
          const anti = false; // the failure: no inside-out test at all
          if (eF > 0) ctx.globalAlpha = 1 - eF;
          // A speck of an island hugging the antipode has its whole coast squashed onto the
          // rim by the clamp above; its true image is a hairline ring at the world edge, so
          // drawing nothing is truer than a ring fill of the whole disc (Irvan, 6 Dec 2026:
          // the grey flood came back when the globe was spun away from Indonesia).
          const speck =
            anti && wp._umax - wp._umin < 1 && wp._lamax - wp._lamin < 1;
          if (speck) {
            /* skip */
          } else if (!anti) {
            ctx.fill(dPath);
            ctx.stroke(dPath);
          } else {
            const ring = new Path2D();
            ring.arc(cx0 + panx, cy0 + pany, rOut, 0, 7);
            ring.addPath(dPath);
            ctx.fill(ring, "evenodd");
            ctx.stroke(dPath);
          }
          if (eF > 0) {
            // the flat map's own polygon fades in over the dived disc (same scale, same place)
            const fPath = new Path2D();
            for (let k = 0; k < n; k++) {
              const f = toFlat(LLS[k][0], LLS[k][1]);
              if (k) fPath.lineTo(f[0], f[1]);
              else fPath.moveTo(f[0], f[1]);
            }
            fPath.closePath();
            ctx.globalAlpha = eF;
            ctx.fill(fPath);
            ctx.stroke(fPath);
            ctx.globalAlpha = 1;
          }
          continue;
        }
        // resting globe: keep only the near side. The edge crossing the horizon is cut at the
        // rim and the
        // rim is followed from where the land leaves the near side to where it comes back.
        let s0 = GS.findIndex(
          (g, k) => g[2] > 0 && GS[(k + n - 1) % n][2] <= 0,
        );
        if (s0 < 0) {
          if (GS[0][2] > 0) s0 = 0;
          else continue;
        }
        let exitP = null,
          started = false;
        const out = (x, y) => {
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else ctx.lineTo(x, y);
        };
        const rimTo = (p) => {
          if (!exitP) return;
          const a0 = Math.atan2(exitP[1] - cy0, exitP[0] - cx0),
            a1 = Math.atan2(p[1] - cy0, p[0] - cx0);
          let da = a1 - a0;
          // Into one turn at once, and only for a real angle: a degenerate view can hand this a
          // non-finite one, and stepping that never comes back.
          if (Number.isFinite(da))
            da -= Math.round(da / (2 * Math.PI)) * 2 * Math.PI;
          const nn = Math.ceil(Math.abs(da) / 0.15);
          for (let m = 1; m < nn; m++)
            out(
              cx0 + r * Math.cos(a0 + (da * m) / nn),
              cy0 + r * Math.sin(a0 + (da * m) / nn),
            );
          exitP = null;
        };
        const cross = (a, b) => {
          const t = a[2] / (a[2] - b[2]),
            x = a[3] + (b[3] - a[3]) * t,
            y = a[4] + (b[4] - a[4]) * t,
            d = Math.hypot(x - cx0, y - cy0) || 1;
          return [cx0 + ((x - cx0) / d) * r, cy0 + ((y - cy0) / d) * r];
        };
        for (let m = 0; m < n; m++) {
          const a = GS[(s0 + m) % n],
            b = GS[(s0 + m + 1) % n];
          if (a[2] > 0) out(a[3], a[4]);
          if (a[2] > 0 !== b[2] > 0) {
            const X = cross(a, b);
            if (a[2] > 0) {
              out(X[0], X[1]);
              exitP = X;
            } else {
              rimTo(X);
              out(X[0], X[1]);
            }
          }
        }
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }
    const fogOn = typeof fogActive === "function" && fogActive() && G.fog;
    const sz = Math.max(1.4, ((R * 2) / WLON[0]) * D2R * r * 1.05) * Z;
    for (let i = 0; i < N; i++) {
      const ll = hll(i),
        g = sph(ll[0], ll[1]);
      if (g[2] <= 0.02 && e < 0.5) continue;
      ctx.fillStyle =
        fogOn && G.fog.charAt(i) === "0"
          ? "#8f9895"
          : TCOLOR[TERRAIN.charCodeAt(i) - 97];
      if (eA <= 0) {
        ctx.globalAlpha = 1;
        ctx.fillRect(g[0] - sz / 2, g[1] - sz / 2, sz, sz);
        continue;
      }
      const ba = g[2] > 0.02 ? 1 : Math.min(1, e * 2),
        d = ae(ll[0], ll[1]);
      ctx.globalAlpha = ba;
      ctx.fillRect(d[0] - sz / 2, d[1] - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;
    if (G.cities)
      for (const c of G.cities) {
        if (c.hex == null || !HB[c.hex]) continue;
        const ll = hll(c.hex),
          g = sph(ll[0], ll[1]);
        if (g[2] <= 0.02 && e < 0.5) continue;
        const dot = (x, y) => {
          ctx.beginPath();
          ctx.arc(x, y, 3.5, 0, 7);
          ctx.fillStyle = "#6a2a8a";
          ctx.fill();
          ctx.lineWidth = 1.3;
          ctx.strokeStyle = "#fff";
          ctx.stroke();
        };
        if (eA <= 0) {
          dot(g[0], g[1]);
          continue;
        }
        const d = ae(ll[0], ll[1]);
        dot(d[0], d[1]);
      }
    ctx.restore();
    if (e < 1) {
      ctx.globalAlpha = 1 - e;
      ctx.beginPath();
      ctx.arc(cx0 + panx, cy0 + pany, r * Z, 0, 7);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#4d7c98";
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // Light straight from above, symmetric about the vertical axis (Irvan, 6 Dec 2026: the
    // diagonal key light on an upright map made the ball "look skewed"). A soft top light
    // and an even rim shade, matching the shadow straight below; the rim stroke above keeps
    // the silhouette crisp where the light brightens the top.
    if (tq > 0.01) {
      const sh = ctx.createRadialGradient(
        cx0,
        cy0 - r * 0.42 * Z,
        r * 0.15 * Z,
        cx0,
        cy0,
        r * 1.02 * Z,
      );
      sh.addColorStop(0, "rgba(255,255,255," + (0.15 * tq).toFixed(3) + ")");
      sh.addColorStop(0.55, "rgba(255,255,255,0)");
      sh.addColorStop(1, "rgba(6,16,28," + (0.28 * tq).toFixed(3) + ")");
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx0, cy0, r * Z, 0, 7);
      ctx.clip();
      ctx.fillStyle = sh;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }
  function draw() {
    if (mode === "2d") return;
    {
      const gl = isGlobe();
      if (gl !== wasGlobe) {
        if (gl) globeEnter();
        else globeLeave();
        wasGlobe = gl;
        if (S.mph !== (gl ? 0 : 1)) morphTo(gl ? 0 : 1);
      }
    }
    const dpr = window.devicePixelRatio || 1,
      W = mapEl.clientWidth,
      H = mapEl.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (wasGlobe || S.mph < 1) {
      drawGlobe(W, H);
      return;
    }
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, W, H);
    const sc = (W / S.span) * S.zoom,
      cy = Math.cos(S.yaw),
      sy = Math.sin(S.yaw);
    const st = Math.sin(S.tilt),
      ct = Math.cos(S.tilt);
    const px = (x, y) => {
      const dx = x - S.cx,
        dy = y - S.cy;
      return [dx * cy - dy * sy, dx * sy + dy * cy];
    };
    if (
      typeof G !== "undefined" &&
      G &&
      G.on &&
      G.fic &&
      typeof WORLD !== "undefined"
    ) {
      ctx.fillStyle = LAND;
      ctx.strokeStyle = COAST;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (const wp of /** @type {any[]} */ (WORLD.concat(WORLD2))) {
        for (let k = 0; k < wp.length; k += 2) {
          const wq =
            typeof worldProj === "function"
              ? worldProj(wp[k], wp[k + 1])
              : [wp[k], wp[k + 1]];
          const p = px(wq[0], wq[1]),
            qx = W / 2 + S.ox + p[0] * sc,
            qy = H * 0.55 + S.oy + p[1] * st * sc - 0.3 * R * ct * sc * 0.55;
          if (k) ctx.lineTo(qx, qy);
          else ctx.moveTo(qx, qy);
        }
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }
    const fogOn = typeof fogActive === "function" && fogActive() && G.fog;
    const items = [];
    for (let i = 0; i < N; i++) {
      const h = HB[i],
        p = px(h[0], h[1]);
      const X = W / 2 + S.ox + p[0] * sc,
        Y0 = H * 0.55 + S.oy + p[1] * st * sc;
      if (X < -40 || X > W + 40 || Y0 < -80 || Y0 > H + 80 + 40) continue;
      items.push([p[1], i, X, Y0]);
    }
    items.sort((a, b) => a[0] - b[0]);
    const cityHex = new Map();
    if (typeof G !== "undefined" && G && G.on && G.cities)
      for (const c of G.cities) if (c.hex != null) cityHex.set(c.hex, c.name);
    const light = [-0.5, -0.6],
      R2 = R * 0.985,
      pins = [];
    for (const [, i, X, Y0] of items) {
      const fogged = fogOn && G.fog.charAt(i) === "0";
      const z = fogged ? 0.15 : hz(i),
        base = fogged ? "#8f9895" : TCOLOR[TERRAIN.charCodeAt(i) - 97];
      const zs = z * R * ct * sc * 0.55,
        rs = R2 * sc;
      const top = [];
      for (let k = 0; k < 6; k++) {
        const a = hexV[k],
          vx = a[0] * cy - a[1] * sy,
          vy = a[0] * sy + a[1] * cy;
        top.push([X + vx * rs, Y0 + vy * rs * st - zs]);
      }
      // visible sides: edge k..k+1 faces the viewer when its normal points to +Y on screen
      for (let k = 0; k < 6; k++) {
        const a0 = hexV[k],
          a1 = hexV[(k + 1) % 6];
        const nx = a0[0] + a1[0],
          ny = a0[1] + a1[1];
        const wy = nx * sy + ny * cy,
          wx = nx * cy - ny * sy;
        if (wy <= 0.01) continue;
        const f =
          0.62 +
          0.38 * Math.max(0, (wx * light[0] + wy * light[1]) / 1.7 + 0.5);
        const p0 = top[k],
          p1 = top[(k + 1) % 6];
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p1[0], p1[1] + zs + 1);
        ctx.lineTo(p0[0], p0[1] + zs + 1);
        ctx.closePath();
        ctx.fillStyle = shade(base, f * 0.8);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (let k = 1; k < 6; k++) ctx.lineTo(top[k][0], top[k][1]);
      ctx.closePath();
      ctx.fillStyle = shade(base, 1.0);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.25)";
      ctx.lineWidth = 0.4;
      ctx.stroke();
      if (cityHex.has(i)) pins.push([i, X, Y0 - zs]);
    }
    // overlays, display only: province outlines, rivers, routes, then unit pawns
    const fogAt = (i) => fogOn && G.fog.charAt(i) === "0";
    const zAt = (x, y) => {
      const i = hexAt(x, y);
      return i < 0 ? [0.3, false] : [fogAt(i) ? 0.15 : hz(i), fogAt(i)];
    };
    const prj = (x, y, z) => {
      const p = px(x, y);
      return [
        W / 2 + S.ox + p[0] * sc,
        H * 0.55 + S.oy + p[1] * st * sc - z * R * ct * sc * 0.55,
      ];
    };
    const onScr = (q) =>
      q[0] > -30 && q[0] < W + 30 && q[1] > -60 && q[1] < H + 60;
    function poly(pts, close) {
      let pen = false;
      for (const [x, y] of pts) {
        const [z] = zAt(x, y),
          q = prj(x, y, Number(z) + 0.04);
        if (!onScr(q)) {
          pen = false;
          continue;
        }
        if (pen) ctx.lineTo(q[0], q[1]);
        else {
          ctx.moveTo(q[0], q[1]);
          pen = true;
        }
      }
    }
    if (typeof HEXOUTLINES !== "undefined" && (S.zoom * 1250) / S.span > 0.9) {
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = "rgba(32,43,41,.55)";
      ctx.beginPath();
      for (const rings of HEXOUTLINES) for (const r of rings) poly(r);
      ctx.stroke();
    }
    if (typeof RIVERS !== "undefined" && typeof ll2xy === "function") {
      if (!riverPts)
        riverPts = RIVERS.map(([, str]) =>
          str.split(";").map((q) => {
            const [lo, la] = q.split(",").map(Number);
            return ll2xy(lo, la);
          }),
        );
      ctx.lineWidth = Math.max(1.2, 0.5 * sc);
      ctx.strokeStyle = "#2f8fd0";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (const pts of riverPts) poly(pts);
      ctx.stroke();
    }
    const units =
      typeof G !== "undefined" && G && G.on && G.units ? G.units : [];
    for (const u of units) {
      try {
        if (!u.path && typeof planUnit === "function") planUnit(u);
        if (typeof unitPlace === "function") unitPlace(u);
      } catch (e) {
        if (typeof G !== "undefined" && G)
          G.note = "A unit could not be placed on the map: " + e.message;
      }
      if (!u.path) continue;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = "#b8501c";
      ctx.beginPath();
      poly(u.path.map((h) => HB[h]));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const paw = [];
    for (const u of units) {
      const x =
          u.x != null ? u.x : u.hex != null && HB[u.hex] ? HB[u.hex][0] : null,
        y =
          u.y != null ? u.y : u.hex != null && HB[u.hex] ? HB[u.hex][1] : null;
      if (x == null) continue;
      const [z, fg] = zAt(x, y);
      if (fg) continue;
      const q = prj(x, y, z);
      if (onScr(q)) paw.push([q, u]);
    }
    paw.sort((a, b) => a[0][1] - b[0][1]);
    const ps = Math.max(7, Math.min(18, 2.6 * sc));
    for (const [q, u] of paw) {
      ctx.beginPath();
      ctx.ellipse(q[0], q[1], ps * 0.75, ps * 0.3, 0, 0, 7);
      ctx.fillStyle = "rgba(0,0,0,.28)";
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(q[0] - ps * 0.7, q[1]);
      ctx.quadraticCurveTo(
        q[0] - ps * 0.3,
        q[1] - ps * 1.5,
        q[0],
        q[1] - ps * 1.7,
      );
      ctx.quadraticCurveTo(
        q[0] + ps * 0.3,
        q[1] - ps * 1.5,
        q[0] + ps * 0.7,
        q[1],
      );
      ctx.closePath();
      ctx.fillStyle = "#b8501c";
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(q[0], q[1] - ps * 2.1, ps * 0.5, 0, 7);
      ctx.fillStyle = "#d9692c";
      ctx.fill();
      ctx.stroke();
      if (u.target) {
        ctx.font = "700 10px system-ui,sans-serif";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#fff";
        ctx.strokeText(u.target, q[0] + ps, q[1] - ps * 1.4);
        ctx.fillStyle = "#26332e";
        ctx.fillText(u.target, q[0] + ps, q[1] - ps * 1.4);
      }
    }
    for (const [i, cx0, cy0] of pins) {
      ctx.beginPath();
      ctx.arc(cx0, cy0 - 6, 5, 0, 7);
      ctx.fillStyle = "#6a2a8a";
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx0, cy0 - 1);
      ctx.lineTo(cx0, cy0 - 2);
      ctx.stroke();
      if (S.span / S.zoom > 1500) continue;
      ctx.font = "700 11px system-ui,sans-serif";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#fff";
      ctx.strokeText(cityHex.get(i), cx0 + 8, cy0 - 4);
      ctx.fillStyle = "#26332e";
      ctx.fillText(cityHex.get(i), cx0 + 8, cy0 - 4);
    }
  }
  // Gestures, no buttons. One finger moves the board; two fingers pinch to zoom, drag up or
  // down to tilt (it settles on 2D, 2.5D or 3D on release) and twist to turn. A dead zone keeps
  // a plain pinch from tilting. Desktop: wheel zooms, right-drag or Ctrl-drag tilts and turns.
  const ptr = new Map();
  let g = null,
    tilted = false;
  const wrap = (a) => {
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  };
  function pair() {
    const a = [...ptr.values()];
    return {
      d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]),
      ang: Math.atan2(a[1][1] - a[0][1], a[1][0] - a[0][0]),
      my: (a[0][1] + a[1][1]) / 2,
    };
  }
  function tiltBy(dt, dyaw) {
    if (mode === "2d") enterCanvas(true);
    clearTimeout(anim);
    S.tilt = Math.max(0.45, Math.min(T["2d"], S.tilt + dt));
    S.yaw += dyaw || 0;
    mode = S.tilt >= T["2d"] - 1e-6 ? "25d" : mode;
    tilted = true;
    draw();
    glyphUpdate();
  }
  mapEl.addEventListener(
    "pointerdown",
    (e) => {
      if (!live() || locked) return;
      ptr.set(e.pointerId, [e.clientX, e.clientY, e.pointerType]);
      if (ptr.size === 2) {
        g = pair();
        g.my0 = g.my;
        g.a0 = g.ang;
        g.tilt = false;
        g.turn = false;
      }
      if (mode !== "2d" && e.target === cv) {
        try {
          cv.setPointerCapture(e.pointerId);
        } catch (err) {
          // A refused capture is survivable: the drag carries on without it.
          if (typeof G !== "undefined" && G)
            G.note = "The map could not take the pointer: " + err.message;
        }
      }
    },
    true,
  );
  mapEl.addEventListener(
    "pointermove",
    (e) => {
      if (!ptr.has(e.pointerId) || !live() || locked) return;
      const o = ptr.get(e.pointerId),
        dx = e.clientX - o[0],
        dy = e.clientY - o[1];
      ptr.set(e.pointerId, [e.clientX, e.clientY, o[2]]);
      if (ptr.size === 1) {
        if (o[2] === "mouse" && (e.buttons & 2 || e.ctrlKey)) {
          tiltBy(dy * 0.006, dx * 0.006);
          return;
        }
        if (mode !== "2d" && wasGlobe) {
          const r = Math.min(
            mapEl.clientWidth * 0.92 * ez(),
            mapEl.clientWidth * 0.55,
          );
          S.glon -= dx / r / D2R / Math.max(0.2, Math.cos(S.glat * D2R));
          S.glat = Math.max(-80, Math.min(80, S.glat + dy / r / D2R));
          draw();
        } else if (mode !== "2d") {
          S.ox += dx;
          S.oy += dy;
          draw();
        }
        return;
      }
      if (ptr.size !== 2 || !g) return;
      const n = pair();
      if (!g.tilt && Math.abs(n.my - g.my0) > 10) g.tilt = true;
      if (!g.turn && Math.abs(wrap(n.ang - g.a0)) > 0.2) g.turn = true;
      if (mode !== "2d" && n.d > 0 && g.d > 0)
        S.zoom = Math.max(0.25, Math.min(8, (S.zoom * n.d) / g.d));
      const dt = g.tilt ? (n.my - g.my) * 0.008 : 0,
        dr = g.turn && mode !== "2d" ? wrap(n.ang - g.ang) : 0;
      if (dt || dr) tiltBy(dt, dr);
      else if (mode !== "2d") draw();
      g.d = n.d;
      g.ang = n.ang;
      g.my = n.my;
    },
    true,
  );
  const up = (e) => {
    if (!ptr.has(e.pointerId)) return;
    ptr.delete(e.pointerId);
    if (ptr.size < 2) g = null;
    if (ptr.size === 0) {
      if (mode !== "2d") foldPan();
      if (tilted) {
        tilted = false;
        snapView();
      }
    }
  };
  mapEl.addEventListener("pointerup", up, true);
  mapEl.addEventListener("pointercancel", up, true);
  mapEl.addEventListener("contextmenu", (e) => {
    if (live()) e.preventDefault();
  });
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (locked) return;
      S.zoom = Math.max(
        0.25,
        Math.min(8, S.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)),
      );
      draw();
    },
    { passive: false },
  );
  cv.addEventListener("dblclick", () => {
    focusStart();
    S.yaw = 0; // upright, as above
    draw();
  });
  window.addEventListener("resize", draw);
  // redraw when the game bar refreshes (a turn, a card, the fog)
  if (typeof gameBar === "function") {
    const gb = gameBar;
    window.gameBar = function () {
      const r = gb.apply(this, arguments);
      sync();
      draw();
      return r;
    };
  }
  window.bendangView = {
    toFlat() {
      if (mode === "2d") setMode("25d");
      S.zoom = (S.span / 5100) * 0.9;
      draw();
    },
    toGlobe() {
      if (mode === "2d") setMode("25d");
      S.zoom = (S.span / 5100) * 0.4;
      draw();
    },
    set: setMode,
    draw,
    state: S,
    mode: () => mode,
    nearest: () => nearest(S.tilt),
  };
  if (TEST)
    window.bendangView.test = {
      lock(on) {
        setLocked(!!on);
      },
      locked: () => locked,
      tiltBy,
      snapView,
      morphTo,
      enterCanvas,
      mode: () => mode,
      tilted: () => tilted,
    };
  glyphUpdate();
  sync();
})();

// Staged fix (v1.3.37): the 2D map's tile-coast outline layer traces every tile, including
// the hidden ones, so on the world view it drew a second, dark coast beside the grey polygon
// land (Irvan's screenshot, 6 Dec 2026). On the world view only rings inside Indonesia's box
// keep their outline; the polygon coast alone marks the rest of the world.
(function () {
  if (typeof outlineEls === "undefined" || typeof outlinePath !== "function")
    return;
  const inIdn = (rings) => {
    const q = rings[0][0],
      lo = (q[0] - WLON[1]) / WLON[0],
      la = (q[1] - WLON[3]) / WLON[2];
    return lo > 92 && lo < 143 && la > -13 && la < 9;
  };
  const orig = outlinePath;
  window.outlinePath = function (p, rings) {
    if (typeof worldOn !== "undefined" && worldOn && !inIdn(rings)) {
      p.setAttribute("d", "");
      return;
    }
    orig(p, rings);
  };
  const redo = () => {
    for (const [p, rings] of outlineEls) window.outlinePath(p, rings);
  };
  if (typeof worldSync === "function") {
    const ws = worldSync;
    window.worldSync = function () {
      const was = worldOn;
      const r = ws.apply(this, arguments);
      if (worldOn !== was) redo();
      return r;
    };
  }
  redo();
})();

// Staged fix (v1.3.37.2): the world land is drawn twice, WORLD and its copy shifted 360 degrees
// east (WORLD2), so the flat map wraps. In the azimuthal blend both copies land on the same
// spot only at t = 1; just below that (t 0.99 on his phone) they sit up to 64 px apart, which
// read as a faint second coast and inner lines. Past t = 0.3 each polygon is drawn once, as the
// copy closer to the view centre. Below that both stay, so the flat map is unchanged.
(function () {
  if (
    typeof worldLandD !== "function" ||
    typeof WORLD2 === "undefined" ||
    typeof landPt !== "function"
  )
    return;
  const path = (p) =>
    "M" +
    Array.from({ length: p.length / 2 }, (_, i) =>
      landPt(p[2 * i], p[2 * i + 1])
        .map((c) => c.toFixed(1))
        .join(","),
    ).join("L") +
    "Z";
  window.worldLandD = function () {
    if (PROJ.t < 0.3) return WORLD.concat(WORLD2).map(path).join("");
    let d = "";
    for (let i = 0; i < WORLD.length; i++) {
      const a = landPt(WORLD[i][0], WORLD[i][1]),
        b = landPt(WORLD2[i][0], WORLD2[i][1]);
      const da = Math.hypot(a[0] - PROJ.cx0, a[1] - PROJ.cy0),
        db = Math.hypot(b[0] - PROJ.cx0, b[1] - PROJ.cy0);
      d += path(da <= db ? WORLD[i] : WORLD2[i]);
    }
    return d;
  };
  if (typeof reprojApply === "function") reprojApply();
})();
