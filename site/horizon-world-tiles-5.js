// bendang horizon tiles (staged test page): one perspective camera over the globe, the real coast
// polygons with a horizon clip, and the game's 4,505 Indonesia hexes as stacked prisms.
// Reads tile data only (HX, HT, HE, HC); no game code, no save data.
(async function () {
  try {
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
      "horizon world tiles 5 (land cover, lakes, rivers, rail, roads)</header>" +
      '<canvas id="cv" style="display:block;width:100%;touch-action:none"></canvas>' +
      '<pre id="st" style="margin:0;padding:6px 12px;color:#cfd8dc;font:12px/1.4 ' +
      'ui-monospace,monospace;white-space:pre-wrap"></pre>' +
      '<div id="bar" style="position:fixed;left:0;right:0;bottom:0;background:#fffdf8;border' +
      '-top:2px solid #156c60;padding:8px 10px">' +
      '<div id="msg" style="font:700 15px system-ui;margin-bottom:6px">Drag ' +
      "to turn. Descend lowers the camera. Run test takes about 14 " +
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
      "test page, nothing here changes the game. Colours: ESA WorldCover " +
      "2021 (CC BY 4.0) plus height rule for mountains and hills, as " +
      "in Indonesia; heights NOAA ETOPO 2022 (CC0); rivers, lakes, " +
      "rail and roads Natural Earth (public domain). Rail and roads " +
      "are today\u0027s lines, undated. Built with AI assistance. Not " +
      "everything by Irvan.</p>";
    const cv = document.getElementById("cv"),
      ctx = cv.getContext("2d"),
      st = document.getElementById("st");
    const W = Math.min(innerWidth, 520),
      H = Math.round(W * 1.15),
      SC0 = Math.min(3, Math.max(1, devicePixelRatio || 1));
    let SC = SC0;
    const opt = {
      poly: +(new URLSearchParams(location.search).get("poly") || 0),
      sea: 1,
      walls: 1,
    };
    function setScale(k) {
      SC = k;
      cv.width = Math.round(W * SC);
      cv.height = Math.round(H * SC);
      ctx.setTransform(SC, 0, 0, SC, 0, 0);
    }
    setScale(SC);
    const PH = [
        { h: 0, l: "whole globe" },
        { h: 0.25, l: "low" },
        { h: 0.6, l: "mid" },
        { h: 0.9, l: "close" },
      ],
      PT = 3500;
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
    setProgress(0.02, "Building world tiles...");
    // ---- build the tiles: level 0 = the game's Indonesia hexes (12.5 km, real terrain), level
    // 1 = 25 km, level 2 = 50 km ----
    const tick = (() => {
      let last = performance.now();
      return async (p, t) => {
        if (performance.now() - last > 40) {
          setProgress(p, t);
          await new Promise((r) => setTimeout(r, 0));
          last = performance.now();
        }
      };
    })();
    const T0 = performance.now(),
      SQ3 = Math.sqrt(3),
      KM = 111.195,
      N0 = HX.length / 2;
    const PL = WORLD.map((p) => {
      const lo = [],
        la = [];
      let pl = null,
        ux = 0,
        x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      for (let i = 0; i < p.length; i += 2) {
        const a = (p[i] - WLON[1]) / WLON[0],
          b = (p[i + 1] - WLON[3]) / WLON[2];
        if (pl === null) ux = a;
        else {
          let d = a - pl;
          if (d > 180) d -= 360;
          if (d < -180) d += 360;
          ux += d;
        }
        pl = a;
        lo.push(ux);
        la.push(b);
        x0 = Math.min(x0, ux);
        x1 = Math.max(x1, ux);
        y0 = Math.min(y0, b);
        y1 = Math.max(y1, b);
      }
      if (Math.abs(lo[lo.length - 1] - lo[0]) > 180) {
        // an outline that circles a pole: close it through the pole
        const pole = la.reduce((a, b) => a + b, 0) < 0 ? -90 : 90;
        lo.push(lo[lo.length - 1], lo[0]);
        la.push(pole, pole);
        y0 = Math.min(y0, pole);
        y1 = Math.max(y1, pole);
      }
      return { lo, la, x0, x1, y0, y1, n: lo.length };
    });
    function isLand(lon, lat) {
      for (const p of PL) {
        if (lat < p.y0 || lat > p.y1) continue;
        for (let k = -360; k <= 360; k += 360) {
          const x = lon + k;
          if (x < p.x0 || x > p.x1) continue;
          let ins = false;
          for (let i = 0, j = p.n - 1; i < p.n; j = i++) {
            const yi = p.la[i],
              yj = p.la[j];
            if (
              yi > lat !== yj > lat &&
              x < ((p.lo[j] - p.lo[i]) * (lat - yi)) / (yj - yi) + p.lo[i]
            )
              ins = !ins;
          }
          if (ins) return true;
        }
      }
      return false;
    }
    // centres of the game tiles in lon/lat, hashed, to keep coarser tiles off Indonesia
    const L0lon = new Float32Array(N0),
      L0lat = new Float32Array(N0),
      L0g = new Map();
    for (let i = 0; i < N0; i++) {
      L0lon[i] = (HX[2 * i] - WLON[1]) / WLON[0];
      L0lat[i] = (HX[2 * i + 1] - WLON[3]) / WLON[2];
      const k = Math.floor(L0lon[i] * 2) * 1000 + Math.floor(L0lat[i] * 2);
      (L0g.get(k) || L0g.set(k, []).get(k)).push(i);
    }
    const nearL0 = (lon, lat, km) => {
      const cl = Math.cos(lat * R),
        a = Math.floor(lon * 2),
        b = Math.floor(lat * 2);
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++) {
          const l = L0g.get((a + u) * 1000 + b + v);
          if (!l) continue;
          for (const j of l) {
            const dx = (L0lon[j] - lon) * cl * KM,
              dy = (L0lat[j] - lat) * KM;
            if (dx * dx + dy * dy < km * km) return true;
          }
        }
      return false;
    };
    const BOX = { lat0: -25, lat1: 25, lon0: 80, lon1: 160 };
    const inBox = (lon, lat) =>
      lat >= BOX.lat0 && lat <= BOX.lat1 && lon >= BOX.lon0 && lon <= BOX.lon1;
    const lvl = [
      { R: 25, lat: [], lon: [], map: new Map() },
      { R: 50, lat: [], lon: [], map: new Map() },
    ];
    const rowInfo = (L, r) => {
      const dLat = (1.5 * L.R) / KM,
        lat = r * dLat,
        ncol = Math.max(
          3,
          Math.round((360 * Math.cos(lat * R) * KM) / (SQ3 * L.R)),
        );
      return { lat, ncol, dLon: 360 / ncol };
    };
    for (let li = 0; li < 2; li++) {
      const L = lvl[li],
        dLat = (1.5 * L.R) / KM,
        rA = Math.ceil(-88 / dLat),
        rB = Math.floor(88 / dLat);
      for (let r = rA; r <= rB; r++) {
        const ri = rowInfo(L, r);
        if (li === 0 && (ri.lat < BOX.lat0 || ri.lat > BOX.lat1)) continue;
        for (let c = 0; c < ri.ncol; c++) {
          const lon = -180 + (c + 0.5 * (r & 1)) * ri.dLon;
          if (li === 0 ? !inBox(lon, ri.lat) : inBox(lon, ri.lat)) continue;
          if (li === 0 && nearL0(lon, ri.lat, 30)) continue;
          if (!isLand(lon, ri.lat)) continue;
          L.map.set(r * 100003 + c, L.lat.length);
          L.lat.push(ri.lat);
          L.lon.push(lon);
        }
        if (r % 6 === 0)
          await tick(
            0.05 + 0.9 * ((li + (r - rA) / (rB - rA + 1)) / 2),
            "Building world tiles, level " +
              (li + 1) +
              " of 2 (" +
              L.R +
              " km)...",
          );
      }
    }
    const N1 = lvl[0].lat.length,
      N2 = lvl[1].lat.length,
      N = N0 + N1 + N2;
    const TC = new Float32Array(N * 3),
      TK = new Float32Array(N * 18),
      TH = new Float32Array(N),
      RT = new Float32Array(N),
      CLS = new Uint8Array(N),
      NB = new Int32Array(N * 6).fill(-1);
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
    // world elevation file present and in step with the tiles
    const HAVE_E = typeof WE !== "undefined" && WE_N1 === N1 && WE_N2 === N2;
    const TOP = HC.concat([
        "#8fae6c",
        "#6fa05a",
        "#a9b36a",
        "#b9a77a",
        "#a08c6a",
        "#8a7f73",
        "#cfcfcf",
        "#e6eef0",
      ]),
      SIDE = TOP.map((c) => shade(c, 0.62));
    for (let i = 0; i < N0; i++) {
      const x = HX[2 * i],
        y = HX[2 * i + 1],
        c = ll((x - WLON[1]) / WLON[0], (y - WLON[3]) / WLON[2]);
      TC[3 * i] = c[0];
      TC[3 * i + 1] = c[1];
      TC[3 * i + 2] = c[2];
      RT[i] = rT;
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
    {
      const cell = HEXR,
        g = new Map(),
        key = (a, b) => a * 4096 + b,
        cx = (x) => Math.floor(x / cell),
        cy = (y) => Math.floor(y / cell);
      for (let i = 0; i < N0; i++) {
        const k = key(cx(HX[2 * i]), cy(HX[2 * i + 1]));
        (g.get(k) || g.set(k, []).get(k)).push(i);
      }
      const dd = Math.sqrt(3) * HEXR;
      for (let i = 0; i < N0; i++)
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
    let base = N0;
    for (let li = 0; li < 2; li++) {
      const L = lvl[li],
        rt = L.R / 6371;
      for (let t = 0; t < L.lat.length; t++) {
        const i = base + t,
          lat = L.lat[t],
          lon = L.lon[t],
          cl = Math.cos(lat * R),
          c = ll(lon, lat);
        TC[3 * i] = c[0];
        TC[3 * i + 1] = c[1];
        TC[3 * i + 2] = c[2];
        RT[i] = rt;
        let el = 0;
        if (HAVE_E) {
          const k = (li ? N1 : 0) + t;
          el = parseInt(WE.substr(2 * k, 2), 36) * 20;
        }
        // same absolute height scale as the Indonesia tiles
        TH[i] = 0.3 * rt + (el / 1000) * ZK * rT;
        CLS[i] = !HAVE_E
          ? Math.abs(lat) > 66.5
            ? 19
            : 12
          : el >= 4800 || (el >= 1500 && Math.abs(lat) > 60)
            ? 19
            : el < 100
              ? 12
              : el < 300
                ? 13
                : el < 700
                  ? 14
                  : el < 1500
                    ? 15
                    : el < 2500
                      ? 16
                      : el < 4000
                        ? 17
                        : 18;
        for (let s = 0; s < 6; s++) {
          const a = (30 + 60 * s) * R,
            q = ll(
              lon + (L.R * Math.cos(a)) / (KM * cl),
              lat + (L.R * Math.sin(a)) / KM,
            );
          TK[18 * i + 3 * s] = q[0];
          TK[18 * i + 3 * s + 1] = q[1];
          TK[18 * i + 3 * s + 2] = q[2];
          const b = (60 + 60 * s) * R,
            nlat = lat + (SQ3 * L.R * Math.sin(b)) / KM,
            nlon = lon + (SQ3 * L.R * Math.cos(b)) / (KM * cl);
          const nr = Math.round(nlat / ((1.5 * L.R) / KM)),
            ri = rowInfo(L, nr);
          let nc = Math.round(
            ((((nlon + 180) % 360) + 360) % 360) / ri.dLon - 0.5 * (nr & 1),
          );
          nc = ((nc % ri.ncol) + ri.ncol) % ri.ncol;
          const j = L.map.get(nr * 100003 + nc);
          if (j !== undefined) NB[6 * i + s] = base + j;
        }
        if (t % 4000 === 0) await tick(0.95, "Packing tiles...");
      }
      base += L.lat.length;
    }
    // land cover for the world tiles (ESA WorldCover 2021, read once on the build machine,
    // majority of 7 points per tile)
    // class letters: 2..9 as in the game legend, a = coast and water, i = snow and ice, z = no
    // data (keeps the height colour)
    const HAVE_C = typeof WC !== "undefined" && WC_N === N1 + N2;
    let nCov = 0,
      nLake = 0;
    if (HAVE_C)
      for (let t = 0; t < N1 + N2; t++) {
        const ch = WC[t];
        if (ch === "z") continue;
        const i = N0 + t,
          el = HAVE_E ? parseInt(WE.substr(2 * t, 2), 36) * 20 : 0;
        let c = parseInt(ch, 36);
        if (c === 18) c = 19;
        else if (el >= 1500) c = 0;
        else if (el >= 600) c = 1; // same height rule as Indonesia
        CLS[i] = c;
        if (c === 10) TH[i] = 0.12 * RT[i];
        nCov++;
      }
    await tick(0.96, "Placing lakes and lines...");
    // tile positions and a one-degree lookup grid (used for lakes and to lift the lines onto
    // the tiles)
    const TLA = new Float32Array(N),
      TLO = new Float32Array(N),
      GRID = new Map(),
      gk = (la, lo) =>
        Math.floor(la + 90) * 400 +
        Math.floor((((lo + 180) % 360) + 360) % 360);
    for (let i = 0; i < N; i++) {
      TLA[i] = Math.asin(Math.max(-1, Math.min(1, TC[3 * i + 1]))) / R;
      TLO[i] = Math.atan2(TC[3 * i], TC[3 * i + 2]) / R;
      const k = gk(TLA[i], TLO[i]);
      (GRID.get(k) || GRID.set(k, []).get(k)).push(i);
    }
    const wvDec = (str) => {
      const a = str.split(","),
        P = [];
      let x = 0,
        y = 0;
      for (let k = 0; k + 1 < a.length; k += 2) {
        x += parseInt(a[k], 36);
        y += parseInt(a[k + 1], 36);
        P.push([x / WV_Q, y / WV_Q]);
      }
      return P;
    };
    const HAVE_V = typeof WV !== "undefined";
    if (HAVE_V)
      for (const str of WV.lakes) {
        const P = wvDec(str);
        let x0 = 999,
          x1 = -999,
          y0 = 999,
          y1 = -999;
        for (const p of P) {
          x0 = Math.min(x0, p[0]);
          x1 = Math.max(x1, p[0]);
          y0 = Math.min(y0, p[1]);
          y1 = Math.max(y1, p[1]);
        }
        for (let la = Math.floor(y0); la <= Math.floor(y1); la++)
          for (let lo = Math.floor(x0); lo <= Math.floor(x1); lo++) {
            const l = GRID.get(gk(la, lo));
            if (!l) continue;
            for (const i of l) {
              const px = TLO[i],
                py = TLA[i];
              if (px < x0 || px > x1 || py < y0 || py > y1) continue;
              let ins = false;
              for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
                if (
                  P[a][1] > py !== P[b][1] > py &&
                  px <
                    ((P[b][0] - P[a][0]) * (py - P[a][1])) /
                      (P[b][1] - P[a][1]) +
                      P[a][0]
                )
                  ins = !ins;
              }
              if (ins && CLS[i] !== 10) {
                CLS[i] = 10;
                TH[i] = 0.12 * RT[i];
                nLake++;
              }
            }
          }
      }
    // lines: each vertex sits just above the nearest tile
    const OV = {};
    const liftPt = (lo, la) => {
      const gx = Math.floor(la + 90),
        gy = Math.floor((((lo + 180) % 360) + 360) % 360);
      let best = -1,
        bd = 1e9;
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++) {
          const l = GRID.get((gx + u) * 400 + ((gy + v + 360) % 360));
          if (!l) continue;
          for (const i of l) {
            const d =
              (TLA[i] - la) * (TLA[i] - la) +
              (((TLO[i] - lo + 540) % 360) - 180) *
                (((TLO[i] - lo + 540) % 360) - 180) *
                Math.cos(la * R) *
                Math.cos(la * R);
            if (d < bd) {
              bd = d;
              best = i;
            }
          }
        }
      const hh = best >= 0 ? 1 + TH[best] + 0.15 * RT[best] : 1.0005;
      return ll(lo, la).map((v) => v * hh);
    };
    if (HAVE_V) {
      let nv = 0;
      for (const nm of ["rivers", "rail", "roads"]) {
        const pts = [],
          off = [0];
        for (const str of WV[nm]) {
          const P = wvDec(str);
          for (const p of P) {
            const q = liftPt(p[0], p[1]);
            pts.push(q[0], q[1], q[2]);
          }
          off.push(pts.length / 3);
        }
        OV[nm] = { pts: new Float32Array(pts), off: Int32Array.from(off) };
        nv += pts.length / 3;
        await tick(0.97, "Placing " + nm + "...");
      }
      OV.nv = nv;
    }
    const BUILD_MS = Math.round(performance.now() - T0);
    document.title =
      "horizon world tiles 5, cover " +
      nCov +
      ", lake tiles " +
      nLake +
      ", line points " +
      (OV.nv || 0) +
      ", " +
      N +
      " tiles built in " +
      BUILD_MS +
      " ms; " +
      N0 +
      "/" +
      N1 +
      "/" +
      N2;
    setProgress(
      0,
      "Built " +
        N +
        " tiles in " +
        (BUILD_MS / 1000).toFixed(1) +
        " s. Drag to turn. Run test takes about 14 seconds.",
    );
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
    // world tiles under this many px radius are drawn as flat squares
    const SQT = +(new URLSearchParams(location.search).get("sq") || 3);
    const SQX = new Float32Array(N),
      SQY = new Float32Array(N),
      SQR = new Float32Array(N),
      SQC = new Uint8Array(N),
      SQO = new Int32Array(N),
      CNT = new Int32Array(24);
    const KEY = new Float64Array(N),
      STK = +(new URLSearchParams(location.search).get("st") || 6);
    function render() {
      const e = h * h * (3 - 2 * h),
        D = 3.2 - 2.18 * Math.pow(e, 0.8),
        TH_ = Math.min(1.3, e * 1.3);
      // the point at 70 percent down the screen is (LON, LAT): the nadir sits south of it by
      // the ground
      // angle between the nadir and where that view ray lands
      const TF = Math.max(0, TH_ - Math.atan((0.2 * H) / f)),
        cT0 = Math.cos(TF),
        sT0 = Math.sin(TF),
        disc = D * D * cT0 * cT0 - D * D + 1;
      const sh = disc >= 0 ? D * cT0 - Math.sqrt(disc) : -1,
        dl =
          sh > 0
            ? Math.atan2(sh * sT0, D - sh * cT0) / R
            : Math.acos(1 / D) / R;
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
      let m = 0,
        ns = 0;
      const tA = performance.now();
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
          pr = (f * RT[i] * 1.4) / qz,
          sx = W / 2 + (f * qx) / qz,
          sy = H / 2 - (f * qy) / qz;
        if (
          sx < -pr - 30 ||
          sx > W + pr + 30 ||
          sy < -pr - 60 ||
          sy > H + pr + 30
        )
          continue;
        const tw0 = (f * RT[i]) / qz;
        if (tw0 < (i >= N0 ? SQT : 1.6)) {
          // tiny: collected into a batch, drawn later with its colour class
          const hh0 = 1 + TH[i],
            r2x = x * hh0 - C[0],
            r2y = y * hh0 - C[1],
            r2z = z * hh0 - C[2],
            z2 = r2x * fx + r2y * fy + r2z * fz;
          if (z2 < ZN) continue;
          SQX[ns] = W / 2 + (f * (r2x * ex + r2y * ey + r2z * ez)) / z2;
          SQY[ns] = H / 2 - (f * (r2x * ux + r2y * uy + r2z * uz)) / z2;
          SQR[ns] = Math.max(tw0, 0.5);
          SQC[ns++] = CLS[i];
          continue;
        }
        KEY[m++] = Math.round(qz * 1e5) * 65536 + i;
      }
      const tB = performance.now();
      KEY.subarray(0, m).sort();
      const tC = performance.now();
      let drawn = 0,
        lastFill = -1;
      {
        CNT.fill(0);
        for (let k = 0; k < ns; k++) CNT[SQC[k] + 1]++;
        for (let c = 1; c < 22; c++) CNT[c] += CNT[c - 1];
        for (let k = 0; k < ns; k++) SQO[CNT[SQC[k]]++] = k;
        let a = 0;
        for (let c = 0; c < 21; c++) {
          const e = CNT[c];
          if (e === a) continue;
          ctx.fillStyle = TOP[c];
          ctx.beginPath();
          for (; a < e; a++) {
            const k = SQO[a],
              r = SQR[k];
            ctx.rect(SQX[k] - r, SQY[k] - r, 2 * r, 2 * r);
          }
          ctx.fill();
        }
        drawn += ns;
      }
      const SBX = new Float64Array(6),
        SBY = new Float64Array(6),
        STX = new Float64Array(6),
        STY = new Float64Array(6);
      for (let k = m - 1; k >= 0; k--) {
        const key = KEY[k],
          i = key % 65536,
          qz0 = Math.floor(key / 65536) / 1e5;
        const cx = TC[3 * i],
          cy = TC[3 * i + 1],
          cz = TC[3 * i + 2],
          hh = 1 + TH[i],
          cl = CLS[i],
          tw = (f * RT[i]) / qz0;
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
          if (lastFill !== cl) {
            ctx.fillStyle = TOP[cl];
            lastFill = cl;
          }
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
        lastFill = -1;
        ctx.fill();
        if (tw >= STK) {
          ctx.strokeStyle = "rgba(0,0,0,.18)";
          ctx.lineWidth = 0.5;
          ctx.stroke();
        }
        drawn++;
      }
      if (qs.get("ov") !== "0" && HAVE_V && h > 0.1) {
        const ov = (nm, col, lw) => {
          const O = OV[nm];
          if (!O) return;
          ctx.beginPath();
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          for (let l = 0; l + 1 < O.off.length; l++) {
            let pen = false;
            for (let k = O.off[l]; k < O.off[l + 1]; k++) {
              const x = O.pts[3 * k],
                y = O.pts[3 * k + 1],
                z = O.pts[3 * k + 2],
                rx = x - C[0],
                ry = y - C[1],
                rz = z - C[2],
                qz = rx * fx + ry * fy + rz * fz;
              if (x * C[0] + y * C[1] + z * C[2] < 1.003 || qz < ZN) {
                pen = false;
                continue;
              }
              const sx = W / 2 + (f * (rx * ex + ry * ey + rz * ez)) / qz,
                sy = H / 2 - (f * (rx * ux + ry * uy + rz * uz)) / qz;
              if (pen) ctx.lineTo(sx, sy);
              else {
                ctx.moveTo(sx, sy);
                pen = true;
              }
            }
          }
          ctx.stroke();
        };
        ov("rivers", "#2f86c0", 1);
        if (h > 0.2) {
          ov("roads", "#e0a030", 0.6);
          ov("rail", "#b03048", 0.7);
        }
      }
      stats.drawn = drawn;
      stats.tp = tB - tA;
      stats.ts = tC - tB;
      stats.td = performance.now() - tC;
      stats.sq = ns;
      stats.pr = drawn - ns;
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
        "tiles: " +
        N +
        " (" +
        N0 +
        " Indonesia 12.5 km, " +
        N1 +
        " at 25 km, " +
        N2 +
        " at 50 km), built in " +
        BUILD_MS +
        " ms. drawn now: " +
        stats.drawn +
        " (" +
        stats.sq +
        " squares, " +
        stats.pr +
        " prisms; project " +
        stats.tp.toFixed(1) +
        ", sort " +
        stats.ts.toFixed(1) +
        ", draw " +
        stats.td.toFixed(1) +
        " ms)" +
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
        test.acc.push([stats.tp, stats.ts, stats.td, stats.sq, stats.pr]);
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
          test.acc = [];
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
      const sc = p.sc ? Math.min(p.sc, SC0) : SC0;
      if (sc !== SC) setScale(sc);
    }
    function resetPh() {
      if (SC !== SC0) setScale(SC0);
    }
    function phase() {
      const s = test.samples.slice(5),
        ac = test.acc.slice(5),
        av = (j) =>
          ac.length ? ac.reduce((x, y) => x + y[j], 0) / ac.length : 0;
      if (!s.length) return;
      const a = s.reduce((x, y) => x + y, 0) / s.length;
      results.push({
        h: PH[test.k].h,
        label: PH[test.k].l,
        canvasScale: SC,
        fps: Math.round(1000 / a),
        worst: Math.round(Math.max(...s)),
        drawn: stats.drawn,
        squares: av(3),
        prisms: av(4),
        msProject: +av(0).toFixed(1),
        msSort: +av(1).toFixed(1),
        msDraw: +av(2).toFixed(1),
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
      test = { acc: [], k: -1, t0: 0, samples: [] };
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
        tiles: N,
        levels: { indonesia_12_5km: N0, neighbours_25km: N1, rest_50km: N2 },
        buildMs: BUILD_MS,
        note: "whole world as hexes, test page",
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
  } catch (e) {
    document.getElementById("msg").textContent = "Error: " + e.message;
  }
})();
