// This debug page's own code, moved out of its copy of the game page:
// a Gowa game, the globe camera, then flat and back to globe with the state
// printed afterwards.
setTimeout(() => {
  startGame(KINGDOMS.findIndex((k) => k.name == "Gowa"));
  G.fic = true;
  bendangView.draw();
  const S = bendangView.state;
  S.glon = -60;
  S.glat = 10;
  S.tilt = 0.6;
  S.mph = 0;
  const dbg = () => {
    const p = document.createElement("pre");
    p.id = "dbg";
    p.textContent = JSON.stringify({
      mph: S.mph,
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
  bendangView.draw();
  setTimeout(() => bendangView.toFlat(), 200);
  setTimeout(() => {
    if (window.bendangPan) bendangPan.set(1034, 775, 1250);
  }, 3200);
  setTimeout(() => {
    bendangView.toGlobe();
  }, 3400);
  setTimeout(dbg, 4400);
}, 700);
