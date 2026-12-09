// round-trip repro: settle, spin away from Indonesia, morph flat (very slow, frame snaps), morph back
const poll = setInterval(() => {
  if (!document.getElementById("mtgo")) return;
  clearInterval(poll);
  const S = bendangView.state;
  const cv = () => document.querySelector("canvas");
  const dbg = (tag) => {
    const p = document.createElement("pre");
    p.className = "dbg";
    p.textContent =
      tag +
      " " +
      JSON.stringify({
        mph: Math.round(S.mph * 1000) / 1000,
        glon: Math.round(S.glon * 10) / 10,
        glat: Math.round(S.glat * 10) / 10,
        tilt: Math.round(S.tilt * 100) / 100,
        cx: Math.round(S.cx),
        cy: Math.round(S.cy),
        span: S.span,
        zoom: Math.round(S.zoom * 100) / 100,
        mode: bendangView.mode(),
      });
    document.body.appendChild(p);
  };
  const snap = (tag) => {
    const c = cv();
    if (!c) return;
    const im = document.createElement("img");
    im.className = "snap";
    im.setAttribute("data-tag", tag + "_mph" + Math.round(S.mph * 1000) / 1000);
    im.src = c.toDataURL("image/png");
    document.body.appendChild(im);
  };
  dbg("settled");
  S.glon = -60;
  S.glat = 10;
  bendangView.draw();
  dbg("spun");
  snap("spun");
  S.morphMs = 9000;
  document.getElementById("mtgo").click();
  let k = 0;
  const iv = setInterval(() => {
    snap("go" + k);
    dbg("go" + k);
    if (++k >= 15) clearInterval(iv);
  }, 700);
  setTimeout(() => {
    dbg("flat");
    snap("flat");
    document.getElementById("mtgo").click();
    setTimeout(() => {
      dbg("back");
      snap("back");
    }, 1200);
  }, 11200);
}, 300);
