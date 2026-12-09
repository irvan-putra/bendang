const poll = setInterval(() => {
  if (!document.getElementById("mtgo")) return;
  clearInterval(poll);
  const S = bendangView.state,
    q = new URLSearchParams(location.search);
  setTimeout(() => {
    S.glon = 19;
    S.glat = 57;
    bendangView.draw();
    S.morphMs = 2400;
    document.getElementById("mtgo").click();
    setTimeout(() => {
      const a = (q.get("p") || "").split(",");
      if (a[0]) bendangPan.set(+a[0], +a[1], +a[2]);
    }, 6500);
  }, 1500);
}, 300);
