// morph-test.js: used only by morph-test.html (not by the game).
setTimeout(() => {
  // keep the throwaway game away from the player's real save: no saving, and no Save/Load/End buttons
  window.saveGame = function () {};
  const st = document.createElement("style");
  st.textContent = "#zsave,#zload,#zend{display:none!important}"; document.head.appendChild(st);
  startGame(KINGDOMS.findIndex(k => k.name === "Gowa"));
  let g = 0;
  while (g++ < 6000 && G.on && !G.ended && G.t < 2030) {
    if (G.pending) { const o = []; G.pending.opts.forEach((x, i) => { if (!gateReason(x)) o.push(i); });
      choose(o.length ? o[g % o.length] : 0); continue; }
    skipAhead();
  }
  gameBar();
  const S = bendangView.state, bar = document.createElement("div");
  bar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:50;background:#fffdf8;" +
    "border-top:2px solid #156c60;padding:10px;font:14px system-ui,sans-serif;text-align:center";
  const btn = "font:700 20px system-ui;padding:14px 22px;border-radius:12px;border:2px solid #156c60;" +
    "background:#156c60;color:#fff;margin:0 6px";
  const alt = btn.replace("#156c60;color:#fff", "#fff;color:#156c60");
  bar.innerHTML = '<button id="mtgo" style="' + btn + '">Morph</button>' +
    '<button id="mtold" style="' + alt + '">Morph: new</button>' +
    '<button id="mtslow" style="' + alt + '">Speed: slow</button>' +
    '<div id="mtinfo" style="margin-top:8px;color:#444">Tap Morph to switch between the globe and the flat map. ' +
    '"Morph: old" is the previous instant swap.</div>';
  document.body.appendChild(bar);
  let slow = true, flat = false, old = false;
  S.morphMs = 2400;
  const info = document.getElementById("mtinfo");
  document.getElementById("mtslow").onclick = e => { slow = !slow; S.morphMs = slow ? 2400 : 600;
    e.target.textContent = "Speed: " + (slow ? "slow" : "fast"); };
  document.getElementById("mtold").onclick = e => { old = !old; S.instant = old;
    e.target.textContent = "Morph: " + (old ? "old (instant swap)" : "new"); };
  document.getElementById("mtgo").onclick = () => {
    flat = !flat;
    const t0 = performance.now(), gaps = []; let last = t0, n = 0;
    const span = old ? 150 : (S.morphMs || 2400) + 3200;
    const tick = now => { gaps.push(now - last); last = now; n++;
      if (now - t0 < span) requestAnimationFrame(tick);
      else { const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length, worst = Math.max(...gaps);
        info.textContent = (flat ? "Globe to flat" : "Flat to globe") + ": " + n + " frames, " +
          avg.toFixed(1) + " ms average, " + worst.toFixed(0) + " ms worst."; } };
    requestAnimationFrame(tick);
    if (flat) bendangView.toFlat(); else bendangView.toGlobe();
  };
  window.scrollTo(0, 0);
}, 800);
