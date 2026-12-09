const poll = setInterval(() => {
  if (!document.getElementById("mtgo")) return;
  clearInterval(poll);
  const S = bendangView.state;
  S.glon = -60;
  S.glat = 10;
  bendangView.draw();
  setTimeout(() => {
    const p = document.createElement("pre");
    p.id = "dg";
    p.textContent = JSON.stringify(diagnostics().morphTest);
    document.body.appendChild(p);
  }, 500);
}, 300);
