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
    // A realm the source has no boundary for is said in words, with the year the source first
    // draws it, rather than drawn as a hole in the map (#43).
    var noBoundary = own
      .map(function (s) {
        return KINGDOMS.filter(function (k) {
          return k.name === s.realm;
        })[0];
      })
      .filter(function (k) {
        return k && !realmCoveredAt(k, y);
      })
      .map(function (k) {
        var first = realmFirstCovered(k, y);
        return (
          k.name +
          (first
            ? " (the source first draws it in " + first + ")"
            : " (the source never draws it)")
        );
      });
    // The source's own polities inside this picture's corner of the world at this year, from the
    // one function the map draws with. The caption names them first, because a reader who sees two
    // shapes on the map and reads "one realm stands" takes the extra shape for a mistake.
    var src = politiesHere(y).map(function (p) {
      return p[0];
    });
    function sayList(a) {
      return a.length < 2
        ? a.join("")
        : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
    }
    // Three lines, not one block (#43): the year and who stands, then the shape rule, then the
    // coast, so a reader on a phone can see where one statement ends and the next begins.
    var line =
      "<b>" +
      y +
      "</b> " +
      (src.length
        ? "the source draws " +
          src.length +
          (src.length === 1 ? " realm here, " : " realms here, ") +
          sayList(src) +
          ". "
        : "the source draws no realm here. ") +
      (names.length
        ? names.length +
          (names.length === 1
            ? " playable realm stands: "
            : " playable realms stand: ") +
          names.join(", ")
        : "no playable realm in this record stands.");
    cap.innerHTML =
      "<span class='ln'>" +
      line +
      "</span>" +
      (noBoundary.length
        ? "<span class='ln nb'>The source has no boundary for " +
          noBoundary.join(", ") +
          " in " +
          y +
          ". Its shape here is simulated: grown from its documented sites outward over land, " +
          "stopped at the coast and at ground a neighbour already holds, each site standing for " +
          "about six hexes of 25 km. Sourced shapes keep their source; a simulated one is drawn " +
          "by a different hand, dashed.</span>"
        : "") +
      "<span class='ln nb'>The coast is today's coast, drawn from the game's grid. " +
      "It does not change with the year: what changes as you drag is the realms and their sites.</span>";
    var ms = realmMergesBy(y);
    mg.innerHTML = ms.length
      ? ms
          .map(function (m) {
            return (
              "<li>" + m.y + ": " + m.realm + " passes to " + m.into + "</li>"
            );
          })
          .join("")
      : "";
  }
  yr.addEventListener("input", show);
  // The canvas is drawn at its own size, so a wider window or a rotation is a redraw rather than a
  // scaled-up picture (#43).
  var t = 0;
  function redraw() {
    drawRealms(cv, lastY);
  }
  window.addEventListener("resize", function () {
    clearTimeout(t);
    t = setTimeout(redraw, 120);
  });
  // The canvas is drawn at its own width, so anything that changes that width is a redraw: the
  // window, a rotation, and the first layout after the fonts settle, which is why this listens to
  // the element rather than only to the window (#43).
  if (typeof ResizeObserver === "function")
    new ResizeObserver(redraw).observe(cv);
  window.addEventListener("load", redraw);
  show();
})();
