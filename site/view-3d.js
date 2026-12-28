// bendang board views: 2.5D (isometric) and 3D (orbit) of the hex board, own canvas code, no
// library. Display only: no rule reads it. Each hex is a prism whose height follows its mean
// elevation (ELEV, SRTM-derived, exaggerated for the eye); colours are the Terrain view's.
// The whole world (fictional era), cities, province outlines, rivers, unit routes, unit pawns
// and the fog of war are drawn; map clicks do nothing (buttons stay the only controls).
(function () {
  const mapEl = document.getElementById("map");
  const R = HEXR,
    N = HEXES.length;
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
  // Where a name goes: eight sides around its marker, in rings that step further out, the font
  // shrinking to its floor, and each place pulled inside the map's bounds before it is tested. The
  // horizontal sides come first, then below and above, then the four diagonals, which is the order
  // Irvan set; a name hides only when nothing on the map is free (23 Dec 2026).
  // The clearance a name keeps from the map's edge. Six pixels is a letter's worth at the smallest
  // font the labels use, and it is the margin tools/first_view_label_check.js measures.
  const EDGE = 6;
  function placeLabel(t, boxes, mb, skip) {
    const W = cv.clientWidth,
      H = cv.clientHeight,
      cx = (mb[0] + mb[2]) / 2,
      cy = (mb[1] + mb[3]) / 2,
      sides = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ];
    ctx.textBaseline = "middle";
    // The canvas starts left-aligned, so a name drawn at spot.x ran half its width past the right
    // edge and over its neighbour: that is the "cut off by zoom" fault Irvan saw on Medang (#81).
    // placeLabel's box is symmetric around spot.x, so the drawing must be centred too.
    ctx.textAlign = "center";
    for (let size = 11; size >= 9; size--) {
      ctx.font = "700 " + size + "px system-ui,sans-serif";
      const w = ctx.measureText(t).width,
        h = size * 1.2;
      for (let ring = 0; ring < 8; ring++) {
        const gap = 3 + ring * 9;
        for (const [sx, sy] of sides) {
          let x =
            sx > 0 ? mb[2] + gap + w / 2 : sx < 0 ? mb[0] - gap - w / 2 : cx;
          let y =
            sy > 0 ? mb[3] + gap + h / 2 : sy < 0 ? mb[1] - gap - h / 2 : cy;
          // A side whose box would fall outside the map is not a side: try the next one rather
          // than clamping the name against the edge, which leaves it jammed where the next wider
          // realm loses it (bendang, 27 December 2026: Banten Girang sat 2px from the edge of
          // Pajajaran's first view, and Cimanuk 16px, both because the clamp was doing the work a
          // free side should have done). The clamp below is the last resort, after every side has
          // been tried.
          if (
            x - w / 2 < EDGE ||
            x + w / 2 > W - EDGE ||
            y - h / 2 < EDGE ||
            y + h / 2 > H - EDGE
          )
            continue;
          x = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, x));
          y = Math.max(h / 2 + 2, Math.min(H - h / 2 - 2, y));
          const b = [
            x - w / 2 - 2,
            y - h / 2 - 2,
            x + w / 2 + 2,
            y + h / 2 + 2,
          ];
          let hit = false;
          for (const o of boxes)
            if (
              o !== skip &&
              b[0] < o[2] &&
              b[2] > o[0] &&
              b[1] < o[3] &&
              b[3] > o[1]
            ) {
              hit = true;
              break;
            }
          if (hit) continue;
          boxes.push(b);
          return { x: x, y: y, size: size };
        }
      }
    }
    // Every side was blocked or outside the map. A name a player can read beats a name that is
    // not there, so it goes below its marker, pulled inside the frame, and the label check reports
    // the overlap rather than the map going quiet (Irvan's rule, 27 December 2026).
    const size = 9,
      w2 = ctx.measureText(t).width,
      h2 = size * 1.2;
    ctx.font = "700 " + size + "px system-ui,sans-serif";
    const bx = Math.max(w2 / 2 + EDGE, Math.min(W - w2 / 2 - EDGE, cx)),
      by = Math.max(
        h2 / 2 + EDGE,
        Math.min(H - h2 / 2 - EDGE, mb[3] + 3 + h2 / 2),
      );
    return { x: bx, y: by, size: size };
  }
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
  }
  function focusPts() {
    const a = [];
    if (typeof G !== "undefined" && G && G.on && G.cities)
      for (const c of G.cities)
        if (c.hex != null && HEXES[c.hex]) a.push(HEXES[c.hex]);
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
        Math.floor(HEXES[i][0] / CELL) * 100000 +
        Math.floor(HEXES[i][1] / CELL);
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
          const d = (HEXES[i][0] - x) ** 2 + (HEXES[i][1] - y) ** 2;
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
        land(true);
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
    beat();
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
  // The shortest way round between two longitudes: a coast that wraps the map's own seam joins
  // its two sides with a 360-degree jump (WORLD has one), and the densifier has to walk the short
  // way or it draws that edge the long way round the sphere.
  const lonStep = (dl) => (dl > 180 ? dl - 360 : dl < -180 ? dl + 360 : dl);
  const toLL = (x, y) => [(x - WLON[1]) / WLON[0], (y - WLON[3]) / WLON[2]];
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
      eF = ss((e - 0.86) / 0.14);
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
    // True tilt on the ball (his pick B from the 3D-globe review, approved 6 Dec 2026,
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
    // globe position, plus where it sits on the globe's limb when on the far side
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
    // The unroll target is the azimuthal-equidistant disc around the ANCHOR (l0, p0), not around
    // the pitched camera: each point glides from its orthographic place to its disc place, so the
    // disc stays upright however the ball is pitched (bearings measured from the pitched camera
    // would rotate the mid-unroll disc, Irvan 6 Dec 2026: "this one should be wrong right").
    // With no pitch this reduces to the plain radial unroll, pixel for pixel.
    const ae = (lo, la, ux, uy) => {
      const dl = lo * D2R - l0,
        p = la * D2R,
        cp = Math.cos(p),
        sp = Math.sin(p);
      const dA = Math.min(
          Math.acos(
            Math.max(-1, Math.min(1, sp0 * sp + cp0 * cp * Math.cos(dl))),
          ),
          Math.PI * 0.98,
        ),
        bA = Math.atan2(cp * Math.sin(dl), cp0 * sp - sp0 * cp * Math.cos(dl)),
        rr = (dA / (Math.PI / 2)) * r;
      const x = ux + (cx0 + rr * Math.sin(bA) - ux) * eA,
        y = uy + (cy0 - rr * Math.cos(bA) - uy) * eA;
      return [cx0 + (x - cx0) * Z, cy0 + (y - cy0) * Z];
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
    ctx.arc(cx0, cy0, (r + e * W * 1.5) * Z, 0, 7);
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
            const p = ae(lo, la, q[3], q[4]);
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
            const p = ae(lo, la, q[3], q[4]);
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
    ctx.fillStyle = LAND;
    ctx.strokeStyle = COAST;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    // A polygon whose region wraps the projection's antipode turns inside-out on the disc:
    // its coast hugs the rim and its true area is the ring OUTSIDE the coast, so a plain fill
    // floods the ocean (Irvan, 6 Dec 2026: "this is still grey ocean"). Detect it by the
    // signed area of the mapped path flipping against the data's signed area (point-in-polygon
    // tests miss coasts winding around an antipode that sits in an enclosed sea), then fill
    // that ring even-odd against the world-edge circle instead.
    // world-edge radius on the disc: the antipode ring at the current unroll
    const dE = Math.PI * 0.98,
      rOut = r * (Math.sin(dE) * (1 - eA) + (dE / (Math.PI / 2)) * eA) * Z;
    // Nothing in this block belongs outside the disc the view is drawing: its rim while the
    // projection is a globe, the world edge once it has unrolled. Without the clip a polygon
    // that runs past the edge paints the window.
    ctx.save();
    // The clip is its own path: beginning one here would throw away the land path started
    // above, and leave the clip circle as the current path for the shared fill at the end of
    // this block, which then paints the whole disc land grey (the grey ocean, 18 Dec 2026).
    const clipPath = new Path2D();
    clipPath.arc(cx0, cy0, Math.max(r, rOut), 0, 7);
    ctx.clip(clipPath);
    for (const wp of /** @type {any[]} */ (
      e > 0 ? WORLD.concat(WORLD2) : WORLD
    )) {
      const n = wp.length / 2,
        GS = [],
        LLS = [];
      for (let k = 0; k < n; k++) {
        const ll = toLL(wp[2 * k], wp[2 * k + 1]);
        LLS.push(ll);
        GS.push(sph(ll[0], ll[1]));
      }
      if (e > 0) {
        // While the projection is still a globe, a point on the far side is genuinely behind
        // the sphere and must not be drawn: it paints the far hemisphere over the near one.
        // Once the projection is the disc it is not behind anything, it maps outside the near
        // side, and drawing it is right. eA is the unroll's own weight: 0 is the orthographic
        // globe, 1 is the equidistant disc, and the projection blends the two with it. The cut
        // holds while the globe is the larger half of that blend.
        if (eA < 0.5 && GS.every((g) => g[2] <= 0)) continue;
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
              const dl = lonStep(ll[0] - pl[0]);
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
        }
        const dPath = new Path2D();
        let mapA = 0,
          paX = null,
          paY = 0,
          first = true;
        const accA = (X, Y) => {
          if (paX !== null) mapA += (paX - X) * (paY + Y);
          paX = X;
          paY = Y;
        };
        for (const ll of wp._dens) {
          const gm = sph(ll[0], ll[1]),
            dp = ae(ll[0], ll[1], gm[3], gm[4]);
          const bp = dp;
          accA(bp[0], bp[1]);
          if (first) {
            dPath.moveTo(bp[0], bp[1]);
            first = false;
          } else dPath.lineTo(bp[0], bp[1]);
        }
        dPath.closePath();
        let datA = 0;
        for (let k = 0; k < n; k++) {
          const k2 = (k + 1) % n;
          datA += (wp[2 * k] - wp[2 * k2]) * (wp[2 * k + 1] + wp[2 * k2 + 1]);
        }
        const anti =
          datA > 0 !== mapA > 0 && Math.abs(mapA) > rOut * rOut * 0.25;
        // The ring fill is even-odd against the world-edge circle, so it only says what it means
        // when the ring is a real part of the polygon. While the projection is still a globe
        // the ring is the antipode's, a few pixels across against polygons drawn at map scale,
        // and a ring fill there paints a small disc on the anchor instead of a ring.
        let far = 0;
        for (const ll of wp._dens) {
          const gm = sph(ll[0], ll[1]),
            dp = ae(ll[0], ll[1], gm[3], gm[4]);
          const rr = Math.hypot(dp[0] - cx0, dp[1] - cy0);
          if (rr > far) far = rr;
        }
        const ringOk = rOut > 0.25 * Math.max(1, far);
        if (eF > 0) ctx.globalAlpha = 1 - eF;
        if (!anti || !ringOk) {
          ctx.fill(dPath);
          ctx.stroke(dPath);
        } else {
          const ring = new Path2D();
          ring.arc(cx0, cy0, rOut, 0, 7);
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
      let s0 = GS.findIndex((g, k) => g[2] > 0 && GS[(k + n - 1) % n][2] <= 0);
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
      // No guard on exitP: the loop below starts on the first near point after a crossing and
      // so always sets the exit point before it can ask for the rim. Checked 17 Dec 2026 by
      // sweeping the camera and by reading the loop: the first crossing it meets is always the
      // one that leaves the near side.
      const rimTo = (p) => {
        const a0 = Math.atan2(exitP[1] - cy0, exitP[0] - cx0),
          a1 = Math.atan2(p[1] - cy0, p[0] - cx0);
        let da = a1 - a0;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        const nn = Math.ceil(Math.abs(da) / 0.15);
        for (let m = 1; m < nn; m++)
          out(
            cx0 + r * Math.cos(a0 + (da * m) / nn),
            cy0 + r * Math.sin(a0 + (da * m) / nn),
          );
        exitP = null;
      };
      // The crossing is where a polygon edge passes the horizon, and the horizon is the rim, so
      // the point is a rim's radius from the centre: the distance is never nought and there is
      // no guard against dividing by it.
      const cross = (a, b) => {
        const t = a[2] / (a[2] - b[2]),
          x = a[3] + (b[3] - a[3]) * t,
          y = a[4] + (b[4] - a[4]) * t,
          d = Math.hypot(x - cx0, y - cy0);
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
    ctx.restore();
    const fogOn = typeof fogActive === "function" && fogActive() && G.fog;
    const sz = Math.max(1.4, ((R * 2) / WLON[0]) * D2R * r * 1.05) * Z;
    for (let i = 0; i < N; i++) {
      const h = HEXES[i],
        ll = toLL(h[0], h[1]),
        g = sph(ll[0], ll[1]);
      if (g[2] <= 0.02 && e < 0.5) continue;
      const globeFogged = !!(fogOn && G.fog.charAt(i) === "0"),
        globeBase = globeFogged ? FOG_HEX : TCOLOR[TERRAIN.charCodeAt(i) - 97];
      ctx.fillStyle = globeBase;
      if (e <= 0) {
        ctx.globalAlpha = 1;
        ctx.fillRect(g[0] - sz / 2, g[1] - sz / 2, sz, sz);
        continue;
      }
      const ba = g[2] > 0.02 ? 1 : Math.min(1, e * 2),
        d = ae(ll[0], ll[1], g[3], g[4]);
      ctx.globalAlpha = ba;
      ctx.fillRect(d[0] - sz / 2, d[1] - sz / 2, sz, sz);
    }
    ctx.globalAlpha = 1;
    if (G.cities)
      for (const c of G.cities) {
        const h = c.hex != null && HEXES[c.hex];
        if (!h) continue;
        const ll = toLL(h[0], h[1]),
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
        if (e <= 0) {
          dot(g[0], g[1]);
          continue;
        }
        const d = ae(ll[0], ll[1], g[3], g[4]);
        dot(d[0], d[1]);
      }
    ctx.restore();
    if (e < 1) {
      ctx.globalAlpha = 1 - e;
      ctx.beginPath();
      ctx.arc(cx0, cy0, r * Z, 0, 7);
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
    if (window.bendangView) window.bendangView.draws++;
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
    if (typeof G !== "undefined" && G && G.on) {
      // foreign land too
      ctx.fillStyle = LAND;
      ctx.strokeStyle = COAST;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      for (const wp of /** @type {any[]} */ (WORLD.concat(WORLD2))) {
        for (let k = 0; k < wp.length; k += 2) {
          const wq = worldProj(wp[k], wp[k + 1]);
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
      const h = HEXES[i],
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
        base = fogged ? FOG_HEX : TCOLOR[TERRAIN.charCodeAt(i) - 97];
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
      // The same wash the flat map lays over open ground, in the same colour (Irvan, 21 Dec 2026).
      if (!fogged && TERRAIN.charCodeAt(i) - 97 !== WATER_CLASS) {
        ctx.globalAlpha = OPEN_LAND_ALPHA;
        ctx.fillStyle = OPEN_LAND;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = "rgba(255,255,255,.25)";
      ctx.lineWidth = 0.4;
      ctx.stroke();
      if (cityHex.has(i)) pins.push([i, X, Y0 - zs]);
    }
    // overlays, display only: province outlines, rivers, roads and rail, routes, then unit pawns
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
    if ((S.zoom * 1250) / S.span > 0.9) {
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = "rgba(32,43,41,.55)";
      ctx.beginPath();
      for (const rings of HEXOUTLINES) for (const r of rings) poly(r);
      ctx.stroke();
    }
    if (typeof ll2xy === "function") {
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
    // roads (amber) and rail (dashed crimson) open at the current year, same data as the 2D map
    if (typeof G !== "undefined" && G && G.on) {
      const lay = (paths, col, wd, dash) => {
        ctx.beginPath();
        for (const p of paths)
          if (p.y <= G.t && p.hs.length > 1) poly(p.hs.map((h) => HEXES[h]));
        ctx.lineWidth = wd + 2;
        ctx.strokeStyle = "rgba(255,255,255,.85)";
        ctx.setLineDash([]);
        ctx.stroke();
        ctx.lineWidth = wd;
        ctx.strokeStyle = col;
        ctx.setLineDash(dash);
        ctx.stroke();
        ctx.setLineDash([]);
      };
      const lw = Math.max(1.2, 0.45 * sc);
      lay(ROADPATHS, "#e0a030", lw, []);
      lay(RAILPATHS, "#d6336c", lw, [5, 3]);
    }
    const units =
      typeof G !== "undefined" && G && G.on && G.units ? G.units : [];
    for (const u of units) {
      try {
        if (!u.path && typeof planUnit === "function") planUnit(u);
        if (typeof unitPlace === "function") unitPlace(u);
      } catch (e) {
        if (typeof G !== "undefined" && G)
          G.note = "A unit could not be placed on the board: " + e.message;
      }
      if (!u.path) continue;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = "#b8501c";
      ctx.beginPath();
      poly(u.path.map((h) => HEXES[h]));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const paw = [];
    const departing = (u) =>
      u.path && u.cum && u.total > 0 && (G.t - u.t0) * 365.25 < 0.05 * u.total;
    for (const u of units) {
      if (departing(u)) continue; // animated instead, on the overlay canvas
      const x =
          u.x != null
            ? u.x
            : u.hex != null && HEXES[u.hex]
              ? HEXES[u.hex][0]
              : null,
        y =
          u.y != null
            ? u.y
            : u.hex != null && HEXES[u.hex]
              ? HEXES[u.hex][1]
              : null;
      if (x == null) continue;
      const [z, fg] = zAt(x, y);
      if (fg) continue;
      const q = prj(x, y, z);
      if (onScr(q)) paw.push([q, u]);
    }
    paw.sort((a, b) => a[0][1] - b[0][1]);
    const vs = Math.max(5, Math.min(8, 1.5 * sc));
    const veh = (v, q, lbl) => {
      const P = (window.VEH_P || {})[v] || (window.VEH_P || {}).horse;
      if (!P) return;
      const ink = v === "horse",
        p2 = new Path2D(P);
      ctx.save();
      ctx.translate(q[0], q[1] - vs);
      ctx.scale(vs, vs);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = "#fff";
      ctx.stroke(p2);
      ctx.fillStyle = ink ? "#202b29" : "#fff";
      ctx.fill(p2);
      ctx.lineWidth = ink ? 0.12 : 0.26;
      ctx.strokeStyle = "#202b29";
      ctx.stroke(p2);
      ctx.restore();
      if (lbl) {
        ctx.font = "700 10px system-ui,sans-serif";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#fff";
        ctx.strokeText(lbl, q[0] + vs * 1.2, q[1] - vs * 0.6);
        ctx.fillStyle = "#26332e";
        ctx.fillText(lbl, q[0] + vs * 1.2, q[1] - vs * 0.6);
      }
    };
    const at3 = (xy) => {
      const [z, fg] = zAt(xy[0], xy[1]);
      if (fg) return null;
      const q = prj(xy[0], xy[1], z);
      return onScr(q) ? q : null;
    };
    for (const [q, u] of paw) {
      ctx.beginPath();
      ctx.ellipse(q[0], q[1], vs * 0.9, vs * 0.3, 0, 0, 7);
      ctx.fillStyle = "rgba(0,0,0,.28)";
      ctx.fill();
      veh(u.veh || "horse", q, u.target);
    }
    try {
      const o =
        typeof G !== "undefined" &&
        G &&
        G.on &&
        G.cities &&
        G.cities[0] &&
        G.cities[0].hex != null
          ? HEXES[G.cities[0].hex]
          : null;
      if (o && G.pending && G.pending.exp) {
        const q = at3([o[0] + 6, o[1] - 3]);
        if (q) veh(G.pending.pv || "horse", q);
      }
      if (o && G.exp && typeof voyagePts === "function") {
        const vp = voyagePts(G.exp);
        if (vp) {
          const f = Math.min(
              1,
              Math.max(
                0,
                (G.t - G.exp.t0) / Math.max(1e-6, G.exp.dueT - G.exp.t0),
              ),
            ),
            q = at3(alongPts(vp, f < 0.5 ? f * 2 : (1 - f) * 2));
          if (q && f >= 0.05) veh("ship", q);
        }
      }
      if (G && G.arr && !ANIMS.length) {
        const ap = G.arr.xy || (G.arr.hex != null ? HEXES[G.arr.hex] : null);
        const q = ap ? at3(ap) : null;
        if (q) veh(G.arr.veh, q);
      }
    } catch (e) {
      if (typeof G !== "undefined" && G)
        G.note = "The board could not draw its towns: " + e.message;
    }
    const pinBox = new Map(
        pins.map(([i, cx0, cy0]) => [i, [cx0 - 8, cy0 - 22, cx0 + 8, cy0 + 2]]),
      ),
      cityBoxes = [...pinBox.values()];
    // A holding placed by latitude and longitude has no pin of its own in this pass: its marker
    // is drawn later, with the other holdings. So its box goes in here, before any name is
    // placed, or a name put on the board now can land on a star that arrives afterwards, which is
    // exactly what happened between Pasai's name and Samudra's marker (Irvan, 24 December 2026:
    // "Samudra and Pasai icons and labels are overlapping").
    if (G && G.on && KINGDOMS[G.k]) {
      const K0 = KINGDOMS[G.k];
      for (const c of G.cities || []) {
        if (c.hex != null) continue;
        const st0 = K0.sites && K0.sites[c.name];
        if (!Array.isArray(st0)) continue;
        const q = at3(projLL(st0[0], st0[1]));
        if (q) cityBoxes.push([q[0] - 6, q[1] - 13, q[0] + 6, q[1] + 1]);
      }
    }
    for (const [i, cx0, cy0] of pins) {
      const kc = G && G.on && KINGDOMS[G.k] ? KINGDOMS[G.k].color : "#6a2a8a";
      const cr = Math.max(4, Math.min(8, 1.3 * sc)),
        cy1 = cy0 - cr - 1;
      ctx.beginPath();
      ctx.arc(cx0, cy1, cr, 0, 7);
      ctx.fillStyle = kc;
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#202b29";
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = k % 2 ? cr * 0.32 : cr * 0.72,
          an = -Math.PI / 2 + (k * Math.PI) / 5;
        ctx[k ? "lineTo" : "moveTo"](
          cx0 + r * Math.cos(an),
          cy1 + r * Math.sin(an),
        );
      }
      ctx.closePath();
      ctx.fill();
      // 8 Dec 2026: labels never touch. Try right, left, below, above; hide it if none is clear.
      // 23 Dec 2026: the four sides are measured from the marker's own edge, so a name is never
      // drawn under its star, and nothing is skipped for being far away: a name hides only when
      // all four sides are blocked.
      ctx.font = "700 11px system-ui,sans-serif";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#fff";
      // Every pin is a city with a hex, so its name is always there: no fallback is carried.
      const nm = cityHex.get(i),
        spot = placeLabel(
          nm,
          cityBoxes,
          [cx0 - cr, cy1 - cr, cx0 + cr, cy1 + cr],
          null,
        );
      if (spot) {
        ctx.font = "700 " + spot.size + "px system-ui,sans-serif";
        ctx.strokeText(nm, spot.x, spot.y);
        ctx.fillStyle = "#26332e";
        ctx.fillText(nm, spot.x, spot.y);
      }
    }
    // 7 Dec 2026: what the flat map shows and this view lacked. Display only, same data and the
    // same fog rules as drawGame: named places, city sites not yet founded, rival realms, modern
    // claims, cities placed by latitude and longitude, and the dotted voyage and arrival routes.
    try {
      if (typeof G !== "undefined" && G && G.on) {
        const boxes = [];
        const kc = KINGDOMS[G.k] ? KINGDOMS[G.k] : null;
        for (const b of cityBoxes) boxes.push(b);
        const fgOn = typeof fogActive === "function" && fogActive() && G.fog;
        const fgc = (h) => (fgOn && h >= 0 ? G.fog.charAt(h) : "2");
        const at = (xy) => {
          const [z] = zAt(xy[0], xy[1]);
          const q = prj(xy[0], xy[1], z);
          return onScr(q) ? q : null;
        };
        const ll = (lo, la) => projLL(lo, la);
        const fgHex = (xy) => fogHexAt(xy);
        // skip is the marker's own box: a label that must clear other labels is not blocked by the
        // marker it belongs to, which is the fault that left every overseas holding and every
        // historical mark unnamed on the board (#39, #43).
        const label = (t, q, col, skip) => {
          const spot = placeLabel(
            t,
            boxes,
            skip || [q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6],
            skip,
          );
          ctx.font = "700 " + spot.size + "px system-ui,sans-serif";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#f4f1eb";
          ctx.strokeText(t, spot.x, spot.y);
          ctx.fillStyle = col;
          ctx.fillText(t, spot.x, spot.y);
        };
        const ring = (q, r, col, dash) => {
          ctx.beginPath();
          ctx.arc(q[0], q[1] - r - 1, r, 0, 7);
          ctx.setLineDash(dash || []);
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = col;
          ctx.stroke();
          ctx.setLineDash([]);
        };
        const rr = Math.max(4, Math.min(7, 1.1 * sc));
        const dots = (pts) => {
          if (!pts || pts.length < 2) return;
          ctx.beginPath();
          poly(pts);
          ctx.setLineDash([0, 6]);
          ctx.lineCap = "round";
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = "#7a1f1f";
          ctx.stroke();
          ctx.setLineDash([]);
        };
        if (typeof voyagePts === "function") dots(voyagePts(G.exp));
        if (G.arr && G.arr.pts) dots(G.arr.pts);
        if (kc) {
          // Two passes: every holding's dot is on the board before any holding is named, so a
          // name can never sit over the next holding's star (Banten Girang over Pontang).
          const holds = [];
          for (const c of G.cities) {
            if (c.hex != null) continue;
            const st0 = kc.sites[c.name];
            if (!Array.isArray(st0)) continue;
            const q = at(ll(st0[0], st0[1]));
            if (!q) continue;
            holds.push({
              c: c,
              q: q,
              box: [q[0] - 6, q[1] - 13, q[0] + 6, q[1] + 1],
            });
          }
          for (const h of holds) boxes.push(h.box);
          for (const h of holds) {
            const q = h.q;
            ctx.beginPath();
            ctx.arc(q[0], q[1] - 7, 6, 0, 7);
            ctx.fillStyle = kc.color;
            ctx.fill();
            ctx.lineWidth = 1.6;
            ctx.strokeStyle = "#202b29";
            ctx.stroke();
            drawStarInRing(ctx, q[0], q[1] - 7, 6);
            label(h.c.name, q, "#202b29", h.box);
          }
        }
        for (let mi = 0; mi < MARKS.length; mi++) {
          const m = MARKS[mi];
          if (G.t < m[2]) continue;
          const xy = ll(m[1][0], m[1][1]);
          if (fgOn) {
            const mh = fgHex(xy);
            if (mh >= 0 && G.fog.charAt(mh) !== "2") continue;
          }
          const q = at(xy);
          if (!q) continue;
          ring(q, rr * 0.7, "#202b29");
          // The label carries the year the record first names the place, and it takes the rules
          // a settlement's own name takes (Irvan, 24 December 2026: "Ternate 1522" named a place
          // already labelled and "Solor 1566" ran off the edge of the first view). The ring
          // stays: it marks the place, the label is what repeats or runs off.
          const place = m[0].replace(/\s+\d{3,4}$/, "");
          if (G.cities.some((c) => c.name === place)) continue;
          const wMark = m[0].length * 6.2;
          if (q[0] - wMark / 2 < 2 || q[0] + wMark / 2 > W - 2) continue;
          const markBox = [q[0] - 6, q[1] - 14, q[0] + 6, q[1] + 2];
          boxes.push(markBox);
          label(m[0], q, "#202b29", markBox);
        }
        if (kc)
          for (const nm of kc.cities) {
            const site = kc.sites[nm];
            if (site == null || G.cities.some((c) => c.name === nm)) continue;
            const xy = Array.isArray(site) ? ll(site[0], site[1]) : HEXES[site];
            const fh = Array.isArray(site) ? fgHex(xy) : site;
            if (fgOn && fh >= 0 && G.fog.charAt(fh) !== "2") continue;
            const q = at(xy);
            if (!q) continue;
            ring(q, rr * 0.8, "#202b29", [3, 2.4]);
            label(nm, q, "#202b29");
          }
        if (typeof rivalList === "function")
          for (const rv of rivalList()) {
            const f = fgc(rv.hex);
            if (fgOn && f !== "1" && f !== "2") continue;
            const q = at(HEXES[rv.hex]);
            if (!q) continue;
            ring(q, rr, rv.color);
            if (!fgOn || f === "2") label(rv.name, q, rv.color);
          }
        if (G.era === "modern" && typeof claimList === "function")
          for (const cl of claimList()) {
            if (claimHeld(cl)) continue;
            if (fgOn && G.fog.charAt(cl.hex) !== "2") continue;
            const q = at(HEXES[cl.hex]);
            if (!q) continue;
            ring(q, rr * 0.8, "#8a5a2b", [3, 2.4]);
            label(cl.name, q, "#8a5a2b");
          }
        // country names on foreign land (not in the fictional era), last, so place labels win
        if (!G.fic && typeof COUNTRY_LABELS !== "undefined")
          for (const [nm, lo, la] of COUNTRY_LABELS.slice().sort(
            (p, q) => /** @type {any} */ (p)[3] - /** @type {any} */ (q)[3],
          )) {
            const xy = ll(lo, la);
            const q = prj(xy[0], xy[1], 0.3);
            if (!onScr(q)) continue;
            ctx.font = "italic 600 11px system-ui,sans-serif";
            const w = ctx.measureText(String(nm)).width,
              b = [q[0] - w / 2, q[1] - 11, q[0] + w / 2, q[1] + 3];
            if (
              boxes.some(
                (o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1],
              )
            )
              continue;
            boxes.push(b);
            ctx.textAlign = "center";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#c6c8c5";
            ctx.strokeText(String(nm), q[0], q[1]);
            ctx.fillStyle = "#6c796a";
            ctx.fillText(String(nm), q[0], q[1]);
            ctx.textAlign = "start";
          }
      }
    } catch (e) {
      if (typeof G !== "undefined" && G)
        G.note = "The board could not be drawn: " + e.message;
    }
    LP = { prj, zAt, onScr, W, H };
    kickAnim();
  }
  // The animated journeys (the flat map moves a vehicle along each path). The flat map keeps the
  // clock and empties ANIMS when a journey ends; this light canvas sits over the board and draws
  // the same vehicles each frame, so the board itself is not redrawn 60 times a second.
  let LP = null,
    animOn = false,
    animT0 = 0;
  const ac = document.createElement("canvas");
  ac.style.cssText =
    "position:absolute;left:0;top:0;width:100%;height:100%;display:none;pointer-events:none";
  mapEl.appendChild(ac);
  const actx = ac.getContext("2d");
  function animList() {
    const list = ANIMS.slice(),
      dep = [];
    // The animation frame can outlive the units it was started for (a save reload empties them
    // while a frame is still queued), so the loop reads a board with none as a board with none.
    for (const u of G.units || [])
      if (
        u.path &&
        u.path.length > 1 &&
        u.cum &&
        u.total > 0 &&
        (G.t - u.t0) * 365.25 < 0.05 * u.total
      )
        dep.push({
          pts: u.path.map((h) => HEXES[h]),
          vehs: legVehs(u),
          // A save written before a route was shortened can carry more cumulative steps than
          // its path has legs; the stepper walks the path, so the list is cut to it here.
          cum: u.cum.slice(0, u.path.length - 1),
          total: u.total,
        });
    const vp = voyagePts(G.exp);
    // A voyage of one point has no leg to step along, so it is not a journey to animate.
    if (
      vp &&
      vp.length > 1 &&
      G.t - G.exp.t0 < 0.05 * (G.exp.dueT - G.exp.t0)
    ) {
      let c = 0;
      const cum = [];
      for (let i = 0; i < vp.length - 1; i++) {
        c += Math.hypot(vp[i + 1][0] - vp[i][0], vp[i + 1][1] - vp[i][1]);
        cum.push(c);
      }
      dep.push({ pts: vp, vehs: vp.slice(1).map(() => "ship"), cum, total: c });
    }
    return {
      list: list.concat(dep),
      loop: (!!G.arr && !G.pending) || dep.length > 0,
    };
  }
  function kickAnim() {
    if (animOn || mode === "2d" || !live()) return;
    const a = animList();
    if (!a.list.length) return;
    animOn = true;
    animT0 = performance.now();
    requestAnimationFrame(animStep);
  }
  function animStep(now) {
    const dpr = window.devicePixelRatio || 1,
      W = mapEl.clientWidth,
      H = mapEl.clientHeight;
    const stop = () => {
      animOn = false;
      ac.style.display = "none";
    };
    if (mode === "2d" || !live() || !LP || wasGlobe || S.mph < 1) {
      stop();
      return;
    }
    const a = animList();
    if (!a.list.length) {
      stop();
      return;
    }
    if (ac.width !== Math.round(W * dpr) || ac.height !== Math.round(H * dpr)) {
      ac.width = Math.round(W * dpr);
      ac.height = Math.round(H * dpr);
    }
    ac.style.display = "block";
    actx.setTransform(dpr, 0, 0, dpr, 0, 0);
    actx.clearRect(0, 0, W, H);
    let dur = 8000;
    for (const q of a.list) {
      let L = 0;
      for (let i = 0; i < q.pts.length - 1; i++)
        L += Math.hypot(
          q.pts[i + 1][0] - q.pts[i][0],
          q.pts[i + 1][1] - q.pts[i][1],
        );
      dur = Math.max(dur, Math.min(24000, L * 450));
    }
    const raw = (now - animT0) / dur,
      f = a.loop ? raw % 1 : Math.min(1, raw);
    const vs = Math.max(5, Math.min(8, (1.5 * S.zoom * W) / S.span));
    for (const q of a.list) {
      const el = f * q.total;
      let k = 0;
      while (k < q.cum.length - 1 && q.cum[k] <= el) k++;
      const lo = k ? q.cum[k - 1] : 0,
        hi = q.cum[k],
        g = hi > lo ? Math.min(1, Math.max(0, (el - lo) / (hi - lo))) : 1;
      const A = q.pts[k],
        B = q.pts[k + 1];
      const x = A[0] + (B[0] - A[0]) * g,
        y = A[1] + (B[1] - A[1]) * g,
        v = q.vehs[k];
      const [z, fg] = LP.zAt(x, y);
      if (fg) continue;
      const p = LP.prj(x, y, z);
      if (!LP.onScr(p)) continue;
      const P = (window.VEH_P || {})[v] || (window.VEH_P || {}).horse;
      if (!P) continue;
      const ink = v === "horse",
        p2 = new Path2D(P);
      actx.beginPath();
      actx.ellipse(p[0], p[1], vs * 0.9, vs * 0.3, 0, 0, 7);
      actx.fillStyle = "rgba(0,0,0,.28)";
      actx.fill();
      actx.save();
      actx.translate(p[0], p[1] - vs);
      actx.scale(vs, vs);
      actx.lineJoin = "round";
      actx.lineCap = "round";
      actx.lineWidth = 0.7;
      actx.strokeStyle = "#fff";
      actx.stroke(p2);
      actx.fillStyle = ink ? "#202b29" : "#fff";
      actx.fill(p2);
      actx.lineWidth = ink ? 0.12 : 0.26;
      actx.strokeStyle = "#202b29";
      actx.stroke(p2);
      actx.restore();
    }
    if (!a.loop && raw >= 1) {
      stop();
      return;
    }
    requestAnimationFrame(animStep);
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
    // How many times the view has drawn, so a caller can tell a redraw from a quiet frame: the
    // game bar's wrapper (below) redraws after every refresh, and a test that cannot count the
    // redraws cannot tell that wrapper from a no-op.
    draws: 0,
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
    // the same refit the flat map does after a turn: hand the 3D view to the flat map's fit,
    // take it back
    refit(fn) {
      foldPan();
      if (window.bendangPan) bendangPan.set(S.cx, S.cy, S.span / S.zoom);
      fn();
      if (window.bendangPan) {
        const p = bendangPan.get();
        S.cx = p[0];
        S.cy = p[1];
        S.span = p[2];
        S.zoom = 1;
        S.ox = S.oy = 0;
      }
    },
    set: setMode,
    draw,
    state: S,
    mode: () => mode,
    nearest: () => nearest(S.tilt),
    lonStep,
  };
  sync();
})();

// A holding's star on the canvas map, sized and placed from its own measured box so it sits inside
// its ring. A fixed 9px glyph in a radius-6 ring is bigger than the ring on most fonts, which is
// why the star sat outside the circle on some realms and devices (Irvan, 25 Dec 2026). The SVG map
// measures the same way in site/page.js fitStarToRing; this is the canvas path of that rule, and
// tools/first_view_star_check.js holds both to it.
function starBoxInRing(ctx, r, size) {
  const want = r * 1.4;
  const set = (sz) => {
    ctx.font = "700 " + sz + "px system-ui,sans-serif";
    const m = ctx.measureText("\u2605");
    const w =
      m.actualBoundingBoxLeft !== undefined
        ? m.actualBoundingBoxLeft + m.actualBoundingBoxRight
        : m.width;
    const h =
      m.actualBoundingBoxAscent !== undefined
        ? m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
        : sz;
    return {
      w: w,
      h: h,
      left: m.actualBoundingBoxLeft || 0,
      down: m.actualBoundingBoxDescent || 0,
    };
  };
  let box = set(size);
  const big = Math.max(box.w, box.h);
  if (big > want) {
    size = (size * want) / big;
    box = set(size);
  }
  return { size: size, w: box.w, h: box.h, left: box.left, down: box.down };
}
function drawStarInRing(ctx, cx, cy, r) {
  const b = starBoxInRing(ctx, r, 9);
  ctx.fillStyle = "#fff";
  ctx.font = "700 " + b.size + "px system-ui,sans-serif";
  // Placed from the measured box, centred on the ring, not from a -4/-4 offset.
  ctx.fillText("\u2605", cx - b.w / 2 + b.left, cy + (b.h - 2 * b.down) / 2);
}
