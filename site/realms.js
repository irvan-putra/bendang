// Page for the realms-over-time view: draws one year and lists the merges so far.
(function () {
  var cv = document.getElementById("cv"),
    yr = document.getElementById("yr"),
    yrl = document.getElementById("yrl"),
    cap = document.getElementById("cap"),
    mg = document.getElementById("mg");
  var lastY = 1300;
  function show() {
    var y = parseInt(yr.value, 10);
    lastY = y;
    yrl.textContent = y;
    drawRealms(cv, y);
    var own = realmStatesAt(y).filter(function (s) {
      return s.own;
    });
    var names = own.map(function (s) {
      return s.realm;
    });
    cap.innerHTML =
      "<b>" +
      y +
      "</b> " +
      (names.length
        ? names.length +
          (names.length === 1 ? " realm stands: " : " realms stand: ") +
          names.join(", ")
        : "no realm in this record stands.");
    var ms = realmMergesBy(y);
    mg.innerHTML = ms.length
      ? ms
          .map(function (m) {
            return (
              "<li>" + m.y + ": " + m.realm + " passes to " + m.into + "</li>"
            );
          })
          .join("")
      : "<li>no merge yet</li>";
  }
  yr.addEventListener("input", show);
  // The canvas is drawn at its own size, so a wider window or a rotation is a redraw rather than a
  // scaled-up picture (#43).
  var t = 0;
  window.addEventListener("resize", function () {
    clearTimeout(t);
    t = setTimeout(function () {
      drawRealms(cv, lastY);
    }, 120);
  });
  show();
})();
