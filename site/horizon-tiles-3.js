// bendang horizon tiles (staged test page): one perspective camera over the globe, the real coast
// polygons with a horizon clip, and the game's 4,505 Indonesia hexes as stacked prisms.
// Reads tile data only (HX, HT, HE, HC); no game code, no save data.
(function () {
  const R = Math.PI / 180,
    ZK = 1.6,
    rT = (HEXR / Math.abs(WLON[0])) * R; // tile radius in globe radii
  const ll = (lo, la) => {
    const c = Math.cos(la * R);
    return [c * Math.sin(lo * R), Math.sin(la * R), c * Math.cos(lo * R)];
  };
  const body = document.body;
  body.style.cssText =
    "margin:0;background:#0c1b2b;font:14px system-ui,sans-serif;color:#26332e";
  body.innerHTML =
    '<header style="padding:8px 12px;background:#fffdf8;border-bottom:2px ' +
    'solid #156c60"><strong style="color:#156c60">bendang</strong> ' +
    "horizon tiles 3 (cheaper walls) · camera over the globe, Indonesia " +
    "hexes stacked</header>" +
    '<canvas id="cv" style="display:block;width:100%;touch-action:none"></canvas>' +
    '<pre id="st" style="margin:0;padding:6px 12px;color:#cfd8dc;font:12px/1.4 ' +
    'ui-monospace,monospace;white-space:pre-wrap"></pre>' +
    '<div id="bar" style="position:fixed;left:0;right:0;bottom:0;background:#fffdf8;border' +
    '-top:2px solid #156c60;padding:8px 10px">' +
    '<div id="msg" style="font:700 15px system-ui;margin-bottom:6px">Drag ' +
    "to turn. Descend lowers the camera. Run test takes about 15 " +
    "seconds.</div>" +
    '<div style="height:18px;background:#dfe7e3;border-radius:9px;overflow:hidden;margin-b' +
    'ottom:8px"><div id="pbar" style="height:100%;width:0;background:#156c60"></div></div>' +
    '<button id="go">Descend</button> <button id="up" class="g">Rise</button> ' +
    '<button id="auto">Run test</button> <button id="dl" class="g" ' +
    "disabled>Run test first</button>" +
    '<input id="hs" type="range" min="0" max="1000" value="0" style="width:100%;margin:6px' +
    ' 0 0"></div>' +
    "<style>button{font:700 15px system-ui;padding:9px 12px;border-radius:10px;border:2px " +
    "solid #156c60;background:#156c60;color:#fff}button.g{background:#fff;color:#156c60}bu" +
    "tton:disabled{opacity:.45}</style>" +
    '<p style="padding:0 12px 150px;color:#9fb0b8;font-size:12px;margin:0">Stand-alone ' +
    "test page, nothing here changes the game. Built with AI assistance. " +
    "Not everything by Irvan.</p>";
  const cv = document.getElementById("cv"),
    ctx = cv.getContext("2d"),
    st = document.getElementById("st");
  const W = Math.min(innerWidth, 520),
    H = Math.round(W * 1.15),
    SC0 = Math.min(3, Math.max(1, devicePixelRatio || 1));
  let SC = SC0;
  const opt = { poly: 1, sea: 1, walls: 1 };
  function setScale(k) {
    SC = k;
    cv.width = Math.round(W * SC);
    cv.height = Math.round(H * SC);
    ctx.setTransform(SC, 0, 0, SC, 0, 0);
  }
  setScale(SC);
  const PH = [
      { h: 0.25, l: "normal" },
      { h: 0.6, l: "normal" },
      { h: 0.9, l: "normal" },
      { h: 0.9, l: "old walls (all faces, for comparison)", walls: 2 },
      { h: 0.9, l: "no walls (tops only)", walls: 0 },
    ],
    PT = 3000;
  // land polygons as unit vectors
  const POLY = WORLD.map((p) => {
    const o = [];
    let pl = null,
      ux = 0; // unwrap longitude so a polygon
    for (let i = 0; i < p.length; i += 2) {
      // crossing 180 stays one piece
      const lo = (p[i] - WLON[1]) / WLON[0],
        la = (p[i + 1] - WLON[3]) / WLON[2];
      if (pl === null) ux = lo;
      else {
        let d = lo - pl;
        if (d > 180) d -= 360;
        if (d < -180) d += 360;
        ux += d;
      }
      pl = lo;
      o.push(ll(ux, la));
    }
    return o;
  });
  // tiles: centre and 6 corners on the unit sphere, colour, height
  const N = HX.length / 2,
    TC = new Float32Array(N * 3),
    TK = new Float32Array(N * 18),
    TH = new Float32Array(N);
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    return (
      "rgb(" +
      [n >> 16, (n >> 8) & 255, n & 255]
        .map((v) => Math.round(v * k))
        .join(",") +
      ")"
    );
  };
  const SIDE = HC.map((c) => shade(c, 0.62)),
    TOP = HC;
  const CLS = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const x = HX[2 * i],
      y = HX[2 * i + 1],
      c = ll((x - WLON[1]) / WLON[0], (y - WLON[3]) / WLON[2]);
    TC[3 * i] = c[0];
    TC[3 * i + 1] = c[1];
    TC[3 * i + 2] = c[2];
    for (let s = 0; s < 6; s++) {
      const a = (s * Math.PI) / 3,
        q = ll(
          (x + HEXR * Math.cos(a) - WLON[1]) / WLON[0],
          (y + HEXR * Math.sin(a) - WLON[3]) / WLON[2],
        );
      TK[18 * i + 3 * s] = q[0];
      TK[18 * i + 3 * s + 1] = q[1];
      TK[18 * i + 3 * s + 2] = q[2];
    }
    const cl = HT.charCodeAt(i) - 97;
    CLS[i] = cl;
    TH[i] = (cl === 10 ? 0.12 : 0.3 + (Math.max(0, HE[i]) / 1000) * ZK) * rT;
  }
  // neighbours: for each side of each hex, the index of the hex across it (or -1)
  const NB = new Int32Array(N * 6).fill(-1);
  {
    const cell = HEXR,
      g = new Map(),
      key = (a, b) => a * 4096 + b,
      cx = (x) => Math.floor(x / cell),
      cy = (y) => Math.floor(y / cell);
    for (let i = 0; i < N; i++) {
      const k = key(cx(HX[2 * i]), cy(HX[2 * i + 1]));
      (g.get(k) || g.set(k, []).get(k)).push(i);
    }
    const dd = Math.sqrt(3) * HEXR;
    for (let i = 0; i < N; i++)
      for (let sd = 0; sd < 6; sd++) {
        const a = ((sd * 60 + 30) * Math.PI) / 180,
          nx = HX[2 * i] + dd * Math.cos(a),
          ny = HX[2 * i + 1] + dd * Math.sin(a);
        for (let u = -1; u <= 1; u++)
          for (let v = -1; v <= 1; v++) {
            const l = g.get(key(cx(nx) + u, cy(ny) + v));
            if (!l) continue;
            for (const j of l)
              if (
                Math.abs(HX[2 * j] - nx) < 0.3 * HEXR &&
                Math.abs(HX[2 * j + 1] - ny) < 0.3 * HEXR
              )
                NB[6 * i + sd] = j;
          }
      }
  }
  let LON = 112,
    LAT = -6,
    h = +(new URLSearchParams(location.search).get("h") || 0),
    done = false,
    test = null,
    results = [];
  const qs = new URLSearchParams(location.search);
  if (qs.get("lon")) LON = +qs.get("lon");
  if (qs.get("lat")) LAT = +qs.get("lat");
  const f = W / 2 / Math.tan(30 * R),
    stats = { gaps: [], last: 0, drawn: 0, frames: 0 };
  const KEY = new Float64Array(N),
    STK = +(new URLSearchParams(location.search).get("st") || 6);
  function render() {
    const e = h * h * (3 - 2 * h),
      D = 3.2 - 2.18 * Math.pow(e, 0.8),
      TH_ = Math.min(1.3, e * 1.3);
    // the point at 70 percent down the screen is (LON, LAT): the nadir sits south of it by the
    // ground
    // angle between the nadir and where that view ray lands
    const TF = Math.max(0, TH_ - Math.atan((0.2 * H) / f)),
      cT0 = Math.cos(TF),
      sT0 = Math.sin(TF),
      disc = D * D * cT0 * cT0 - D * D + 1;
    const sh = disc >= 0 ? D * cT0 - Math.sqrt(disc) : -1,
      dl =
        sh > 0 ? Math.atan2(sh * sT0, D - sh * cT0) / R : Math.acos(1 / D) / R;
    const A = ll(LON, Math.max(-89, LAT - dl));
    let E = [A[2], 0, -A[0]];
    const el = Math.hypot(...E) || 1;
    E = E.map((v) => v / el);
    let Nn = [-A[0] * A[1], 1 - A[1] * A[1], -A[2] * A[1]];
    const nl = Math.hypot(...Nn) || 1;
    Nn = Nn.map((v) => v / nl);
    const cT = Math.cos(TH_),
      sT = Math.sin(TH_);
    const F = Nn.map((v, i) => v * sT - A[i] * cT),
      U = A.map((v, i) => v * sT + Nn[i] * cT),
      C = A.map((v) => v * D);
    const cam = (p) => {
      const rx = p[0] - C[0],
        ry = p[1] - C[1],
        rz = p[2] - C[2];
      return [
        rx * E[0] + ry * E[1] + rz * E[2],
        rx * U[0] + ry * U[1] + rz * U[2],
        rx * F[0] + ry * F[1] + rz * F[2],
      ];
    };
    const scr = (q) => [W / 2 + (f * q[0]) / q[2], H / 2 - (f * q[1]) / q[2]];
    const ZN = 0.02;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#4f87ad");
    g.addColorStop(0.55, "#16304a");
    g.addColorStop(1, "#0c1b2b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // fill a camera-space polygon, clipped against the near plane
    function fillCam(q, color, stroke) {
      const out = [];
      for (let i = 0; i < q.length; i++) {
        const a = q[i],
          b = q[(i + 1) % q.length],
          ia = a[2] >= ZN,
          ib = b[2] >= ZN;
        if (ia) out.push(a);
        if (ia !== ib) {
          const t = (ZN - a[2]) / (b[2] - a[2]);
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, ZN]);
        }
      }
      if (out.length < 3) return;
      ctx.beginPath();
      for (let i = 0; i < out.length; i++) {
        const s = scr(out[i]);
        i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }
    // sea: the horizon circle
    {
      const ch = 1 / D,
        rad = Math.sqrt(1 - ch * ch),
        pts = [];
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * 2 * Math.PI,
          ca = Math.cos(a) * rad,
          sa = Math.sin(a) * rad;
        pts.push(
          cam([
            A[0] * ch + E[0] * ca + Nn[0] * sa,
            A[1] * ch + E[1] * ca + Nn[1] * sa,
            A[2] * ch + E[2] * ca + Nn[2] * sa,
          ]),
        );
      }
      if (opt.sea) fillCam(pts, "#7ec8ec");
    }
    // land polygons with a horizon clip (keep the part with dot(p, C) >= 1)
    const dotC = (p) => p[0] * C[0] + p[1] * C[1] + p[2] * C[2] - 1;
    {
      const ch = 1 / D,
        rad = Math.sqrt(1 - ch * ch);
      const ang = (p) =>
        Math.atan2(
          p[0] * Nn[0] + p[1] * Nn[1] + p[2] * Nn[2],
          p[0] * E[0] + p[1] * E[1] + p[2] * E[2],
        );
      const onC = (a) => {
        const ca = Math.cos(a) * rad,
          sa = Math.sin(a) * rad;
        return [
          A[0] * ch + E[0] * ca + Nn[0] * sa,
          A[1] * ch + E[1] * ca + Nn[1] * sa,
          A[2] * ch + E[2] * ca + Nn[2] * sa,
        ];
      };
      for (const poly of opt.poly ? POLY : []) {
        const out = [];
        let any = false; // out items: [point, angle or null (null = not on the horizon circle)]
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i],
            b = poly[(i + 1) % poly.length],
            sa = dotC(a),
            sb = dotC(b);
          if (sa >= 0) {
            out.push([a, null]);
            any = true;
          } else out.push([null, ang(a)]); // hidden vertex rides the horizon circle
          if (sa >= 0 !== sb >= 0) {
            const t = sa / (sa - sb),
              p = [
                a[0] + (b[0] - a[0]) * t,
                a[1] + (b[1] - a[1]) * t,
                a[2] + (b[2] - a[2]) * t,
              ];
            out.push([null, ang(p)]);
          }
        }
        if (!any || out.length < 3) continue;
        const pts = [];
        for (let i = 0; i < out.length; i++) {
          const it = out[i],
            nx = out[(i + 1) % out.length];
          pts.push(it[0] || onC(it[1]));
          if (!it[0] && !nx[0]) {
            let d = nx[1] - it[1];
            while (d > Math.PI) d -= 2 * Math.PI;
            while (d < -Math.PI) d += 2 * Math.PI;
            const n = Math.floor(Math.abs(d) / 0.1);
            for (let k = 1; k <= n; k++)
              pts.push(onC(it[1] + (d * k) / (n + 1)));
          }
        }
        fillCam(pts.map(cam), "#c6c8c5", "#f4f1eb");
      }
    }
    // tiles: visible ones, far to near (fast path: no per-tile arrays, typed-array sort, tiny
    // tiles as squares)
    let m = 0;
    const ex = E[0],
      ey = E[1],
      ez = E[2],
      ux = U[0],
      uy = U[1],
      uz = U[2],
      fx = F[0],
      fy = F[1],
      fz = F[2];
    for (let i = 0; i < N; i++) {
      const x = TC[3 * i],
        y = TC[3 * i + 1],
        z = TC[3 * i + 2],
        d = x * C[0] + y * C[1] + z * C[2];
      if (d < 1 + 0.002) continue;
      const rx = x - C[0],
        ry = y - C[1],
        rz = z - C[2],
        qz = rx * fx + ry * fy + rz * fz;
      if (qz < ZN) continue;
      const qx = rx * ex + ry * ey + rz * ez,
        qy = rx * ux + ry * uy + rz * uz,
        pr = (f * rT * 1.4) / qz,
        sx = W / 2 + (f * qx) / qz,
        sy = H / 2 - (f * qy) / qz;
      if (
        sx < -pr - 30 ||
        sx > W + pr + 30 ||
        sy < -pr - 60 ||
        sy > H + pr + 30
      )
        continue;
      KEY[m++] = Math.round(qz * 1e5) * 8192 + i;
    }
    KEY.subarray(0, m).sort();
    let drawn = 0;
    const SBX = new Float64Array(6),
      SBY = new Float64Array(6),
      STX = new Float64Array(6),
      STY = new Float64Array(6);
    for (let k = m - 1; k >= 0; k--) {
      const key = KEY[k],
        i = key - Math.floor(key / 8192) * 8192,
        qz0 = Math.floor(key / 8192) / 1e5;
      const cx = TC[3 * i],
        cy = TC[3 * i + 1],
        cz = TC[3 * i + 2],
        hh = 1 + TH[i],
        cl = CLS[i],
        tw = (f * rT) / qz0;
      if (tw < 1.6) {
        // tiny: one square at the top centre
        const rx = cx * hh - C[0],
          ry = cy * hh - C[1],
          rz = cz * hh - C[2],
          z2 = rx * fx + ry * fy + rz * fz;
        if (z2 < ZN) continue;
        const sx = W / 2 + (f * (rx * ex + ry * ey + rz * ez)) / z2,
          sy = H / 2 - (f * (rx * ux + ry * uy + rz * uz)) / z2,
          r = Math.max(tw, 0.5);
        ctx.fillStyle = TOP[cl];
        ctx.fillRect(sx - r, sy - r, 2 * r, 2 * r);
        drawn++;
        continue;
      }
      let ok = true;
      for (let s = 0; s < 6; s++) {
        const px = TK[18 * i + 3 * s],
          py = TK[18 * i + 3 * s + 1],
          pz = TK[18 * i + 3 * s + 2];
        let rx = px - C[0],
          ry = py - C[1],
          rz = pz - C[2],
          z1 = rx * fx + ry * fy + rz * fz;
        let rx2 = px * hh - C[0],
          ry2 = py * hh - C[1],
          rz2 = pz * hh - C[2],
          z2 = rx2 * fx + ry2 * fy + rz2 * fz;
        if (z1 < ZN || z2 < ZN) {
          ok = false;
          break;
        }
        SBX[s] = W / 2 + (f * (rx * ex + ry * ey + rz * ez)) / z1;
        SBY[s] = H / 2 - (f * (rx * ux + ry * uy + rz * uz)) / z1;
        STX[s] = W / 2 + (f * (rx2 * ex + ry2 * ey + rz2 * ez)) / z2;
        STY[s] = H / 2 - (f * (rx2 * ux + ry2 * uy + rz2 * uz)) / z2;
      }
      if (!ok) continue; // a tile crossing the near plane is skipped
      const wall = Math.abs(SBY[0] - STY[0]) + Math.abs(SBY[3] - STY[3]);
      if (opt.walls && wall > 1.2) {
        ctx.fillStyle = SIDE[cl];
        ctx.beginPath();
        let any = false;
        for (let s = 0; s < 6; s++) {
          const s2 = (s + 1) % 6;
          const mx = (TK[18 * i + 3 * s] + TK[18 * i + 3 * s2]) / 2 - cx,
            my = (TK[18 * i + 3 * s + 1] + TK[18 * i + 3 * s2 + 1]) / 2 - cy,
            mz = (TK[18 * i + 3 * s + 2] + TK[18 * i + 3 * s2 + 2]) / 2 - cz;
          if (mx * (C[0] - cx) + my * (C[1] - cy) + mz * (C[2] - cz) <= 0)
            continue;
          const j = opt.walls === 2 ? -1 : NB[6 * i + s];
          let hn = 1;
          if (j >= 0) hn = Math.max(1, 1 + TH[j]);
          if (hn >= hh) continue; // neighbour is as tall: no wall to see
          if (hn === 1) {
            ctx.moveTo(SBX[s], SBY[s]);
            ctx.lineTo(SBX[s2], SBY[s2]);
            ctx.lineTo(STX[s2], STY[s2]);
            ctx.lineTo(STX[s], STY[s]);
            any = true;
            continue;
          }
          if ((wall * 0.5 * (hh - hn)) / (hh - 1) < 0.7) continue; // the drop is under a pixel
          const k = (hn - 1) / (hh - 1); // the lower edge sits on the neighbour's top
          ctx.moveTo(
            STX[s] + (SBX[s] - STX[s]) * k,
            STY[s] + (SBY[s] - STY[s]) * k,
          );
          ctx.lineTo(
            STX[s2] + (SBX[s2] - STX[s2]) * k,
            STY[s2] + (SBY[s2] - STY[s2]) * k,
          );
          ctx.lineTo(STX[s2], STY[s2]);
          ctx.lineTo(STX[s], STY[s]);
          any = true;
        }
        if (any) ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(STX[0], STY[0]);
      for (let s = 1; s < 6; s++) ctx.lineTo(STX[s], STY[s]);
      ctx.closePath();
      ctx.fillStyle = TOP[cl];
      ctx.fill();
      if (tw >= STK) {
        ctx.strokeStyle = "rgba(0,0,0,.18)";
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
      drawn++;
    }
    stats.drawn = drawn;
    document.getElementById("hs").value = Math.round(h * 1000);
    return { D, TH: TH_ };
  }
  function setProgress(p, t) {
    document.getElementById("pbar").style.width = (p * 100).toFixed(1) + "%";
    document.getElementById("msg").textContent = t;
  }
  function setDl(s) {
    const b = document.getElementById("dl");
    b.disabled = s !== "ready";
    b.textContent =
      s === "ready"
        ? "Download results"
        : s === "running"
          ? "Wait..."
          : "Run test first";
  }
  function show(avg, cam) {
    st.textContent =
      "Indonesia tiles: " +
      N +
      " stacked prisms, drawn now: " +
      stats.drawn +
      "\nframe gap " +
      avg.toFixed(1) +
      " ms (" +
      (1000 / avg).toFixed(0) +
      " fps)\ncamera height " +
      h.toFixed(2) +
      " (" +
      cam.D.toFixed(2) +
      " radii, pitch " +
      Math.round(cam.TH / R) +
      " deg), canvas " +
      cv.width +
      "x" +
      cv.height +
      (results.length
        ? "\n" +
          results
            .map(
              (r) =>
                "h" +
                r.h +
                ": " +
                r.fps +
                " fps, worst " +
                r.worst +
                " ms, tiles " +
                r.drawn,
            )
            .join("\n")
        : "");
  }
  let anim = 0;
  function go(target) {
    cancelAnimationFrame(anim);
    const h0 = h,
      t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 3200);
      h = h0 + (target - h0) * k;
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  function loop(now) {
    const gap = now - stats.last;
    stats.last = now;
    stats.frames++;
    stats.gaps.push(gap);
    if (stats.gaps.length > 60) stats.gaps.shift();
    const cam = render(),
      avg = stats.gaps.reduce((a, b) => a + b, 0) / stats.gaps.length;
    if (test) {
      test.samples.push(gap);
      if (!test.t0) {
        test.t0 = now;
        setDl("running");
        applyPh(0);
      }
      const total = PT * PH.length,
        p = Math.min(1, (now - test.t0) / total),
        k = Math.min(PH.length - 1, Math.floor((now - test.t0) / PT));
      if (k !== test.k) {
        if (test.k >= 0) phase();
        test.k = k;
        test.samples = [];
        applyPh(k);
      }
      if (p < 1)
        setProgress(
          p,
          "Testing, step " +
            (k + 1) +
            " of " +
            PH.length +
            ": " +
            Math.round(p * 100) +
            "%. Keep this page open.",
        );
      else {
        phase();
        test = null;
        done = results.length === PH.length;
        resetPh();
        setProgress(
          1,
          done
            ? "100%. Test finished. Now tap Download results."
            : "Test ended early, run it again.",
        );
        setDl(done ? "ready" : "idle");
      }
    }
    if (stats.frames % 10 === 0 || test) show(avg, cam);
    requestAnimationFrame(loop);
  }
  function applyPh(k) {
    const p = PH[k];
    h = p.h;
    opt.poly = p.poly === 0 ? 0 : 1;
    opt.sea = p.sea === 0 ? 0 : 1;
    opt.walls = p.walls === undefined ? 1 : p.walls;
    const sc = p.sc ? Math.min(p.sc, SC0) : SC0;
    if (sc !== SC) setScale(sc);
  }
  function resetPh() {
    opt.poly = opt.sea = opt.walls = 1;
    if (SC !== SC0) setScale(SC0);
  }
  function phase() {
    const s = test.samples.slice(5);
    if (!s.length) return;
    const a = s.reduce((x, y) => x + y, 0) / s.length;
    results.push({
      h: PH[test.k].h,
      label: PH[test.k].l,
      canvasScale: SC,
      fps: Math.round(1000 / a),
      worst: Math.round(Math.max(...s)),
      drawn: stats.drawn,
    });
  }
  document.getElementById("go").onclick = () => go(1);
  document.getElementById("up").onclick = () => go(0);
  document.getElementById("hs").oninput = (e) => {
    cancelAnimationFrame(anim);
    h = e.target.value / 1000;
  };
  document.getElementById("auto").onclick = () => {
    cancelAnimationFrame(anim);
    results = [];
    done = false;
    setProgress(0, "Starting...");
    setDl("running");
    test = { k: -1, t0: 0, samples: [] };
  };
  let dlN = 0,
    dlLast = "";
  document.getElementById("dl").onclick = () => {
    if (!done || test) {
      setProgress(
        0,
        "The test is not finished. Tap Run test and wait for 100%.",
      );
      return;
    }
    const d = new Date(),
      B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
      stamp =
        String(d.getFullYear() % 10) +
        B62[d.getMonth() + 1] +
        B62[d.getDate()] +
        B62[d.getHours()] +
        B62[d.getMinutes()] +
        B62[d.getSeconds()];
    dlN = stamp === dlLast ? dlN + 1 : 1;
    dlLast = stamp;
    const out = {
      page: location.pathname,
      complete: done,
      note: "steps 4 and 5 are at height 0.9: old wall drawing, then no walls",
      tiles: N,
      results,
      canvas: [cv.width, cv.height],
      canvasScale: SC,
      devicePixelRatio,
      viewport: [innerWidth, innerHeight],
      userAgent: navigator.userAgent,
      time: d.toString(),
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }),
    );
    a.download = "b" + stamp + (dlN > 1 ? "-" + dlN : "") + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  let drag = null;
  cv.addEventListener("pointerdown", (e) => {
    drag = [e.clientX, e.clientY];
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const k = 0.22 * (1 - 0.8 * h);
    LON -= (e.clientX - drag[0]) * k;
    LAT = Math.max(-80, Math.min(80, LAT + (e.clientY - drag[1]) * k));
    drag = [e.clientX, e.clientY];
  });
  cv.addEventListener("pointerup", () => {
    drag = null;
  });
  if (qs.get("auto"))
    setTimeout(() => document.getElementById("auto").click(), 500);
  requestAnimationFrame(loop);
})();
