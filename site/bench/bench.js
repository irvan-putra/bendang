// bendang phone benchmark: draws stacked or flat hex tiles on a globe seen by one camera.
// Test page only: no game code, no save data. Stand-in grid (hex-shaped tiles on evenly spread
// points), made to measure drawing cost, not to be the game's tile grid.
(function () {
  const C0 = window.CFG,
    R = Math.PI / 180;
  const root = document.body;
  root.style.cssText =
    "margin:0;background:#0c1b2b;font:14px system-ui,sans-serif;color:#26332e";
  root.innerHTML =
    '<header style="padding:8px 12px;background:#fffdf8;border-bottom:2px solid #156c60">' +
    '<a href="./" style="color:#156c60;font-weight:700">bendang bench</a> · ' +
    C0.title +
    "</header>" +
    '<canvas id="cv" style="display:block;width:100%;touch-action:none"></canvas>' +
    '<pre id="st" style="margin:0;padding:6px 12px;color:#cfd8dc;font:12px/1.4 ' +
    'ui-monospace,monospace;white-space:pre-wrap"></pre>' +
    '<div id="bar" style="position:fixed;left:0;right:0;bottom:0;background:#fffdf8;border' +
    '-top:2px solid #156c60;padding:8px 10px">' +
    '<div id="msg" style="font:700 15px system-ui;margin-bottom:6px;color:#26332e">Tap ' +
    "Run test. It takes about 12 seconds.</div>" +
    '<div style="height:18px;background:#dfe7e3;border-radius:9px;overflow:hidden;margin-b' +
    'ottom:8px"><div id="pbar" style="height:100%;width:0;background:#156c60"></div></div>' +
    '<button id="auto">Run test</button> <button id="pz" class="g">Pause</button> ' +
    '<button id="dl" class="g" disabled>Run test first</button>' +
    '<input id="hs" type="range" min="0" max="1000" value="650" style="width:100%;margin:6' +
    'px 0 0"></div>' +
    "<style>button{font:700 15px system-ui;padding:9px 12px;border-radius:10px;border:2px " +
    "solid #156c60;background:#156c60;color:#fff}" +
    "button.g{background:#fff;color:#156c60}button:disabled{opacity:.45}</style>" +
    '<p style="padding:0 12px 110px;color:#9fb0b8;font-size:12px;margin:0">Built ' +
    "with AI assistance. Not everything by Irvan.</p>";
  const cv = document.getElementById("cv"),
    ctx = cv.getContext("2d"),
    st = document.getElementById("st");
  const W = Math.min(innerWidth, 520),
    H = Math.round(W * 1.15);
  const SC = C0.sharp ? Math.min(3, Math.max(1, devicePixelRatio || 1)) : 1;
  cv.width = Math.round(W * SC);
  cv.height = Math.round(H * SC);
  ctx.setTransform(SC, 0, 0, SC, 0, 0);
  // land mask from the real coast polygons
  const TW = 1440,
    TH2 = 720,
    tc = document.createElement("canvas");
  tc.width = TW;
  tc.height = TH2;
  const t = tc.getContext("2d");
  t.fillStyle = "#000";
  t.fillRect(0, 0, TW, TH2);
  t.fillStyle = "#fff";
  for (const poly of WORLD) {
    const pts = [];
    let pl = null,
      ux = 0;
    for (let i = 0; i < poly.length; i += 2) {
      const lo = (poly[i] - WLON[1]) / WLON[0],
        la = (poly[i + 1] - WLON[3]) / WLON[2];
      if (pl === null) ux = lo;
      else {
        let d = lo - pl;
        if (d > 180) d -= 360;
        if (d < -180) d += 360;
        ux += d;
      }
      pl = lo;
      pts.push([ux, la]);
    }
    for (const sh of [-360, 0, 360]) {
      t.beginPath();
      pts.forEach((p, k) => {
        const x = ((p[0] + sh + 180) / 360) * TW,
          y = ((90 - p[1]) / 180) * TH2;
        k ? t.lineTo(x, y) : t.moveTo(x, y);
      });
      t.closePath();
      t.fill();
    }
  }
  const md = t.getImageData(0, 0, TW, TH2).data;
  // tile levels: land tiles on an even spread of points (golden spiral)
  function level(nLand) {
    const t0 = performance.now(),
      est = Math.ceil(nLand / 0.29),
      X = [],
      Y = [],
      Z = [],
      K = [];
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < est; i++) {
      const y = 1 - (2 * (i + 0.5)) / est,
        rr = Math.sqrt(1 - y * y),
        th = ga * i;
      const x = Math.sin(th) * rr,
        z = Math.cos(th) * rr;
      const lat = Math.asin(y) / R,
        lon = Math.atan2(x, z) / R;
      const tx = Math.min(TW - 1, Math.floor(((lon + 180) / 360) * TW)),
        ty = Math.min(TH2 - 1, Math.floor(((90 - lat) / 180) * TH2));
      if (md[(ty * TW + tx) * 4] > 127) {
        X.push(x);
        Y.push(y);
        Z.push(z);
        K.push((Math.sin(lon * 0.35) * Math.cos(lat * 0.5) + 1) * 0.5);
      }
    }
    const n = X.length,
      r = Math.sqrt((4 * Math.PI) / est / 2.598) * 1.02;
    return {
      n,
      r,
      x: Float32Array.from(X),
      y: Float32Array.from(Y),
      z: Float32Array.from(Z),
      k: Float32Array.from(K),
      ms: Math.round(performance.now() - t0),
    };
  }
  const levels = [level(C0.tiles)];
  if (C0.lod) {
    levels.push(level(Math.round(C0.tiles / 4)));
    levels.push(level(Math.round(C0.tiles / 16)));
  }
  const totalTiles = levels.reduce((a, l) => a + l.n, 0),
    buildMs = levels.reduce((a, l) => a + l.ms, 0);
  let dlN = 0,
    dlLast = "",
    done = false,
    LON = 115,
    LAT = -16,
    h = 0.65,
    paused = false,
    test = null,
    results = [];
  const f = W / 2 / Math.tan(30 * R),
    HEX = [0, 1, 2, 3, 4, 5].map((i) => [
      Math.cos((i * Math.PI) / 3),
      Math.sin((i * Math.PI) / 3),
    ]);
  const COL = [
    ["#5f9a53", "#4a7d41", "#3b6434"],
    ["#c9b273", "#a8935b", "#8a784a"],
    ["#7a8f58", "#657847", "#51623a"],
  ];
  const stats = {
    frames: 0,
    drawSum: 0,
    worst: 0,
    last: performance.now(),
    win: [],
    drawn: 0,
  };
  const bucket = new Int32Array(64),
    order = levels.map((l) => new Int32Array(l.n));
  let camC, camF, camE, camU;
  function frame(now) {
    const t0 = performance.now();
    const e = h * h * (3 - 2 * h),
      D = 3.2 - 2.18 * Math.pow(e, 0.8),
      TH = Math.min(1.3, e * 1.3);
    const A = [
      Math.cos(LAT * R) * Math.sin(LON * R),
      Math.sin(LAT * R),
      Math.cos(LAT * R) * Math.cos(LON * R),
    ];
    let E = [A[2], 0, -A[0]],
      el = Math.hypot(...E) || 1;
    E = E.map((v) => v / el);
    const kk = A[1];
    let N = [-A[0] * kk, 1 - kk * A[1], -A[2] * kk];
    const nl = Math.hypot(...N) || 1;
    N = N.map((v) => v / nl);
    const cT = Math.cos(TH),
      sT = Math.sin(TH);
    const F = N.map((v, i) => v * sT - A[i] * cT),
      U = A.map((v, i) => v * sT + N[i] * cT),
      Cc = A.map((v) => v * D);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#4f87ad");
    g.addColorStop(0.55, "#16304a");
    g.addColorStop(1, "#0c1b2b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const P = (x, y, z) => {
      const rx = x - Cc[0],
        ry = y - Cc[1],
        rz = z - Cc[2];
      const zz = rx * F[0] + ry * F[1] + rz * F[2];
      return [
        W / 2 + (f * (rx * E[0] + ry * E[1] + rz * E[2])) / Math.max(zz, 0.02),
        H / 2 - (f * (rx * U[0] + ry * U[1] + rz * U[2])) / Math.max(zz, 0.02),
        zz,
      ];
    };
    // sea: the horizon circle
    {
      const cl = D,
        ch = 1 / D,
        rad = Math.sqrt(1 - ch * ch),
        ax = A,
        b1 = E,
        b2 = N;
      ctx.beginPath();
      for (let i = 0; i < 90; i++) {
        const a = (i / 90) * 2 * Math.PI,
          ca = Math.cos(a) * rad,
          sa = Math.sin(a) * rad;
        const p = P(
          ax[0] * ch + b1[0] * ca + b2[0] * sa,
          ax[1] * ch + b1[1] * ca + b2[1] * sa,
          ax[2] * ch + b1[2] * ca + b2[2] * sa,
        );
        i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
      }
      ctx.closePath();
      ctx.fillStyle = "#7ec8ec";
      ctx.fill();
    }
    let drawn = 0;
    const ext = C0.ext;
    // LOD bands: angular distance from the view centre (cos)
    const dA = [C0.lod ? 0.2 : 4, C0.lod ? 0.6 : 4];
    for (let li = levels.length - 1; li >= 0; li--) {
      const L = levels[li];
      bucket.fill(0);
      const keep = order[li];
      let m = 0;
      for (let i = 0; i < L.n; i++) {
        const x = L.x[i],
          y = L.y[i],
          z = L.z[i];
        if (x * Cc[0] + y * Cc[1] + z * Cc[2] < 1.0) continue;
        if (C0.lod) {
          const cd = x * A[0] + y * A[1] + z * A[2];
          const band = cd > 0.985 ? 0 : cd > 0.8 ? 1 : 2;
          if (band !== li) continue;
        }
        keep[m++] = i;
      }
      // painter's order: far to near in 64 depth buckets (only extruded tiles overlap)
      if (ext && m > 1) {
        const key = new Uint8Array(m);
        bucket.fill(0);
        for (let q = 0; q < m; q++) {
          const i = keep[q],
            d =
              (L.x[i] * Cc[0] + L.y[i] * Cc[1] + L.z[i] * Cc[2] - 1) /
              (D - 1 + 0.001);
          const b = Math.max(0, Math.min(63, Math.floor(d * 63)));
          key[q] = b;
          bucket[b]++;
        }
        let s2 = 0;
        for (let b = 0; b < 64; b++) {
          const c = bucket[b];
          bucket[b] = s2;
          s2 += c;
        }
        const sorted = new Int32Array(m);
        for (let q = 0; q < m; q++) sorted[bucket[key[q]]++] = keep[q];
        keep.set(sorted);
      }
      const r = L.r,
        hh = ext ? r * 1.1 : 0;
      for (let q = 0; q < m; q++) {
        const i = keep[q],
          x = L.x[i],
          y = L.y[i],
          z = L.z[i];
        const ex = z,
          ez = -x,
          en = Math.hypot(ex, ez) || 1,
          e0 = ex / en,
          e2 = ez / en; // east
        const c = P(x, y, z);
        if (c[0] < -20 || c[0] > W + 20 || c[1] < -40 || c[1] > H + 40)
          continue;
        // north in the tangent plane = p x east
        const nx = y * e2,
          ny = z * e0 - x * e2,
          nz = -y * e0,
          nn = Math.hypot(nx, ny, nz) || 1;
        const pe = P(x + e0 * r, y, z + e2 * r),
          pn = P(x + (nx / nn) * r, y + (ny / nn) * r, z + (nz / nn) * r);
        const ax = pe[0] - c[0],
          ay = pe[1] - c[1],
          bx = pn[0] - c[0],
          by = pn[1] - c[1];
        if (
          Math.abs(ax) + Math.abs(bx) < 0.3 &&
          Math.abs(ay) + Math.abs(by) < 0.3
        ) {
          ctx.fillStyle = COL[0][0];
          ctx.fillRect(c[0], c[1], 1, 1);
          drawn++;
          continue;
        }
        const pal = COL[L.k[i] < 0.33 ? 0 : L.k[i] < 0.66 ? 2 : 1];
        if (ext) {
          const lift = 1 + hh * (0.4 + L.k[i] * 2.2),
            pt = P(x * lift, y * lift, z * lift),
            sx = pt[0] - c[0],
            sy = pt[1] - c[1];
          for (let s = 0; s < 6; s++) {
            const a = HEX[s],
              b2 = HEX[(s + 1) % 6],
              mx = (a[0] + b2[0]) / 2,
              my = (a[1] + b2[1]) / 2;
            const ox = mx * ax + my * bx,
              oy = mx * ay + my * by;
            if (ox * sx + oy * sy < 0) {
              ctx.beginPath();
              ctx.moveTo(
                c[0] + a[0] * ax + a[1] * bx,
                c[1] + a[0] * ay + a[1] * by,
              );
              ctx.lineTo(
                c[0] + b2[0] * ax + b2[1] * bx,
                c[1] + b2[0] * ay + b2[1] * by,
              );
              ctx.lineTo(
                c[0] + sx + b2[0] * ax + b2[1] * bx,
                c[1] + sy + b2[0] * ay + b2[1] * by,
              );
              ctx.lineTo(
                c[0] + sx + a[0] * ax + a[1] * bx,
                c[1] + sy + a[0] * ay + a[1] * by,
              );
              ctx.closePath();
              ctx.fillStyle = pal[2];
              ctx.fill();
            }
          }
          ctx.beginPath();
          for (let s = 0; s < 6; s++) {
            const a = HEX[s];
            const X = c[0] + sx + a[0] * ax + a[1] * bx,
              Y = c[1] + sy + a[0] * ay + a[1] * by;
            s ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
          }
        } else {
          ctx.beginPath();
          for (let s = 0; s < 6; s++) {
            const a = HEX[s];
            const X = c[0] + a[0] * ax + a[1] * bx,
              Y = c[1] + a[0] * ay + a[1] * by;
            s ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
          }
        }
        ctx.closePath();
        ctx.fillStyle = pal[0];
        ctx.fill();
        drawn++;
      }
    }
    const dt = performance.now() - t0;
    stats.drawn = drawn;
    stats.frames++;
    stats.drawSum += dt;
    stats.worst = Math.max(stats.worst, dt);
    const gap = now - stats.last;
    stats.last = now;
    stats.win.push(gap);
    if (stats.win.length > 60) stats.win.shift();
    const avg = stats.win.reduce((a, b) => a + b, 0) / stats.win.length;
    if (test) {
      test.samples.push([dt, gap]);
    }
    if (!paused) LON += (0.04 * Math.min(gap, 100)) / 16;
    if (stats.frames % 15 === 0 || test) show(avg, dt);
    if (test) stepTest(now);
    requestAnimationFrame(frame);
  }
  function show(avg, dt) {
    st.textContent =
      C0.title +
      "\ncanvas " +
      cv.width +
      "x" +
      cv.height +
      " px (scale " +
      SC +
      ")\nland tiles built: " +
      totalTiles +
      " (" +
      buildMs +
      " ms)  drawn now: " +
      stats.drawn +
      "\nframe gap " +
      avg.toFixed(1) +
      " ms (" +
      (1000 / avg).toFixed(0) +
      " fps)  draw " +
      dt.toFixed(1) +
      " ms\n" +
      "camera height " +
      h.toFixed(2) +
      (test ? "  TEST RUNNING" : "") +
      (results.length
        ? "\n" +
          results
            .map(
              (r) =>
                "h" +
                r.h +
                ": " +
                r.fps +
                " fps, draw " +
                r.draw +
                " ms, worst " +
                r.worst +
                " ms, tiles " +
                r.drawn,
            )
            .join("\n")
        : "");
  }
  function setProgress(p, text, cls) {
    document.getElementById("pbar").style.width = (p * 100).toFixed(1) + "%";
    document.getElementById("msg").textContent = text;
  }
  function setDl(state) {
    const b = document.getElementById("dl");
    b.disabled = state !== "ready";
    b.textContent =
      state === "ready"
        ? "Download results"
        : state === "running"
          ? "Wait..."
          : "Run test first";
  }
  function stepTest(now) {
    if (!test.t0) {
      test.t0 = now;
      setDl("running");
      done = false;
      h = test.hs[0];
      document.getElementById("hs").value = h * 1000;
    }
    const k = Math.min(test.hs.length - 1, Math.floor((now - test.t0) / 4000));
    if (k !== test.k) {
      finishPhase();
      test.k = k;
      test.samples = [];
      h = test.hs[k];
      document.getElementById("hs").value = h * 1000;
    }
    const total = 4000 * test.hs.length,
      p = Math.min(1, (now - test.t0) / total);
    if (p < 1)
      setProgress(
        p,
        "Testing, step " +
          (test.k + 1) +
          " of " +
          test.hs.length +
          ": " +
          Math.round(p * 100) +
          "%. Keep this page open.",
      );
    else {
      finishPhase();
      test = null;
      paused = false;
      done = results.length === 3;
      setProgress(
        1,
        done
          ? "100%. Test finished. Now tap Download results."
          : "Test ended early, run it again.",
      );
      setDl(done ? "ready" : "idle");
      document.getElementById("pbar").style.width = "100%";
    }
  }
  function finishPhase() {
    const s = test.samples.slice(5);
    if (!s.length) return;
    const dr = s.map((x) => x[0]),
      ga = s.map((x) => x[1]),
      avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    results.push({
      h: test.hs[test.k],
      fps: Math.round(1000 / avg(ga)),
      draw: +avg(dr).toFixed(1),
      worst: Math.round(Math.max(...ga)),
      drawn: stats.drawn,
    });
  }
  document.getElementById("auto").onclick = () => {
    results = [];
    done = false;
    setProgress(0, "Starting...");
    setDl("running");
    paused = false;
    test = { hs: [0.25, 0.6, 0.9], k: -1, t0: 0, samples: [] };
  };
  document.getElementById("pz").onclick = (e) => {
    paused = !paused;
    e.target.textContent = paused ? "Run" : "Pause";
  };
  document.getElementById("hs").oninput = (e) => {
    h = e.target.value / 1000;
  };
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
      config: C0,
      builtTiles: totalTiles,
      buildMs,
      results,
      drawnNow: stats.drawn,
      canvas: [W, H],
      canvasScale: SC,
      canvasPixels: [cv.width, cv.height],
      devicePixelRatio: devicePixelRatio,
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
  const q = new URLSearchParams(location.search);
  if (q.get("h")) {
    h = +q.get("h");
    document.getElementById("hs").value = h * 1000;
  }
  if (q.get("pause")) paused = true;
  requestAnimationFrame(frame);
})();
if (new URLSearchParams(location.search).get("auto"))
  setTimeout(() => document.getElementById("auto").click(), 500);
