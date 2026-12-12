// morph-test.js: used only by morph-test.html (not by the game).
setTimeout(() => {
  // progress overlay: the fast-play below runs in chunks so phones stay responsive
  const ov = document.createElement("div");
  ov.style.cssText =
    "position:fixed;left:0;right:0;top:40%;z-index:60;text-align:center;" +
    "font:16px system-ui;color:#26332e;pointer-events:none";
  document.body.appendChild(ov);
  const say = (t) => {
    ov.textContent = t;
  };
  try {
    // keep the throwaway game away from the player's real save: no saving, and no Save/Load/End
    // buttons
    // eslint-disable-next-line no-empty-function -- this throwaway game must not save
    window.saveGame = function () {};
    const st = document.createElement("style");
    st.textContent = "#zsave,#zload,#zend{display:none!important}";
    document.head.appendChild(st);
    startGame(KINGDOMS.findIndex((k) => k.name === "Gowa"));
    let g = 0;
    const chunk = () => {
      try {
        let i = 0;
        while (i++ < 120 && g++ < 6000 && G.on && !G.ended && G.t < 2030) {
          if (G.pending) {
            const o = [];
            G.pending.opts.forEach((x, j) => {
              if (!gateReason(x)) o.push(j);
            });
            choose(o.length ? o[g % o.length] : 0);
            continue;
          }
          skipAhead();
        }
        if (g < 6000 && G.on && !G.ended && G.t < 2030) {
          say("Loading the test game... year " + G.t);
          setTimeout(chunk, 0);
          return;
        }
        setup();
      } catch (err) {
        say("Test page error: " + (err && err.message));
      }
    };
    const setup = () => {
      ov.remove();
      gameBar();
      const S = bendangView.state,
        bar = document.createElement("div");
      bar.style.cssText =
        "position:fixed;left:0;right:0;bottom:0;z-index:50;background:#fffdf8;" +
        "border-top:2px solid #156c60;padding:10px;font:14px system-ui," +
        "sans-serif;text-align:center";
      const btn =
        "font:700 20px system-ui;padding:14px 22px;border-radius:12px;border:2px solid #156c60;" +
        "background:#156c60;color:#fff;margin:0 6px";
      const alt = btn.replace("#156c60;color:#fff", "#fff;color:#156c60");
      bar.innerHTML =
        '<button id="mtgo" style="' +
        btn +
        '">Morph</button>' +
        '<button id="mtold" style="' +
        alt +
        '">Morph: new</button>' +
        '<button id="mtslow" style="' +
        alt +
        '">Speed: slow</button>' +
        '<div id="mtinfo" style="margin-top:8px;color:#444">Tap Morph ' +
        "to switch between the globe and the flat map. " +
        '"Morph: old" is the previous instant swap.</div>';
      document.body.appendChild(bar);
      let spd = 0,
        flat = false,
        old = false,
        last = null;
      // The Diagnostics button on this page also reports the morph's own state, so a frame
      // he screenshots can be replayed: direction, fraction, view, anchor, speed, build, canvas.
      const baseDiag = window.diagnostics;
      window.diagnostics = function () {
        const o = baseDiag ? baseDiag() : {},
          c = document.querySelector("canvas"),
          pan = window.bendangPan ? bendangPan.get() : null,
          r = (x) => (typeof x === "number" ? Math.round(x * 1000) / 1000 : x);
        o.morphTest = {
          build: typeof VERSION === "undefined" ? null : VERSION,
          staged: location.hash === "#next",
          url: location.href,
          direction: flat
            ? "globe to flat (last tapped)"
            : "flat to globe (last tapped)",
          lastRun: last,
          instantSwap: !!S.instant,
          speed: speeds[spd][1] + " (" + S.morphMs + " ms)",
          fraction: r(S.mph),
          phaseHint: S.mph <= 0 ? "globe" : S.mph >= 1 ? "flat" : "mid-morph",
          view: {
            mode: bendangView.mode(),
            tilt: r(S.tilt),
            yaw: r(S.yaw),
            zoom: r(S.zoom),
            span: S.span,
            cx: r(S.cx),
            cy: r(S.cy),
            ox: r(S.ox),
            oy: r(S.oy),
          },
          globeAnchor: { lon: r(S.glon), lat: r(S.glat) },
          pan: pan ? pan.map(r) : null,
          worldView: window.WORLD_VIEW || null,
          reproj:
            typeof PROJ === "undefined"
              ? null
              : { t: r(PROJ.t), lon0: r(PROJ.lon0), lat0: r(PROJ.lat0) },
          hexMoved:
            typeof HEXB === "undefined"
              ? null
              : HEXES.reduce(
                  (n, h, i) =>
                    n + (h[0] !== HEXB[i][0] || h[1] !== HEXB[i][1] ? 1 : 0),
                  0,
                ),
          canvas: c
            ? {
                pixels: [c.width, c.height],
                css: [c.clientWidth, c.clientHeight],
              }
            : null,
          devicePixelRatio: window.devicePixelRatio,
          viewport: [innerWidth, innerHeight],
          userAgent: navigator.userAgent,
          info: info.textContent,
        };
        return o;
      };
      const speeds = [
        [2400, "slow"],
        [9000, "very slow"],
        [600, "fast"],
      ];
      S.morphMs = speeds[0][0];
      const info = document.getElementById("mtinfo");
      document.getElementById("mtslow").onclick = (e) => {
        spd = (spd + 1) % speeds.length;
        S.morphMs = speeds[spd][0];
        e.target.textContent = "Speed: " + speeds[spd][1];
      };
      document.getElementById("mtold").onclick = (e) => {
        old = !old;
        S.instant = old;
        e.target.textContent = "Morph: " + (old ? "old (instant swap)" : "new");
      };
      document.getElementById("mtgo").onclick = () => {
        flat = !flat;
        const t0 = performance.now(),
          gaps = [];
        let last = /** @type {any} */ (t0),
          n = 0;
        const span = old ? 150 : (S.morphMs || 2400) + 3200;
        const tick = (now) => {
          gaps.push(now - last);
          last = now;
          n++;
          if (now - t0 < span) requestAnimationFrame(tick);
          else {
            const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length,
              worst = Math.max(...gaps);
            last = {
              direction: flat ? "globe to flat" : "flat to globe",
              frames: n,
              avgMs: +avg.toFixed(1),
              worstMs: Math.round(worst),
              at: new Date().toISOString(),
            };
            info.textContent =
              (flat ? "Globe to flat" : "Flat to globe") +
              ": " +
              n +
              " frames, " +
              avg.toFixed(1) +
              " ms average, " +
              worst.toFixed(0) +
              " ms worst.";
          }
        };
        requestAnimationFrame(tick);
        try {
          if (flat) bendangView.toFlat();
          else bendangView.toGlobe();
        } catch (err) {
          info.textContent = "Morph error: " + (err && err.message);
        }
      };
      window.scrollTo(0, 0);
    };
    say("Loading the test game...");
    chunk();
  } catch (err) {
    say("Test page error: " + (err && err.message));
  }
}, 800);
