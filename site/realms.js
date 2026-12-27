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
    // draws it, rather than drawn as a hole in the map (#43). Each realm is named once, in the
    // group its reason puts it in, because the same clause four times over read as a stutter and
    // left "its shape" with no owner.
    var neverDrawn = [],
      drawnLater = [];
    own.forEach(function (s) {
      var k = KINGDOMS.filter(function (k2) {
        return k2.name === s.realm;
      })[0];
      if (!k || realmCoveredAt(k, y)) return;
      var first = realmFirstCovered(k, y);
      if (first) drawnLater.push(realmNameAt(k, y) + " in " + first);
      else neverDrawn.push(realmNameAt(k, y));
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
    // The realms the source does not draw, in the caption's own words: one clause for the realms
    // it never draws, one for the realms it draws only later. Each clause is built by an if rather
    // than by a ternary with an empty side, so both answers are statements a coverage run counts.
    function sayMissing(never, later) {
      var out = "";
      if (never.length)
        out += "The source never draws a boundary for " + sayList(never) + ". ";
      if (later.length) out += "It first draws " + sayList(later) + ". ";
      return out;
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
      (neverDrawn.length || drawnLater.length
        ? "<span class='ln nb'>" +
          sayMissing(neverDrawn, drawnLater) +
          "</span>" +
          "<span class='ln nb'>A realm above with no source boundary is drawn simulated: its " +
          "shape is grown from its documented sites outward over land, stopped at the coast and " +
          "at ground a neighbour already holds, each site about six hexes of 25 km. A simulated " +
          "shape is dashed; a shape the source draws is solid.</span>"
        : "") +
      "<span class='ln nb'>The coast is today's coast, drawn from the game's grid. " +
      "It does not change with the year: what changes as you drag is the realms and their sites.</span>";
    var ms = realmMergesBy(y);
    mg.innerHTML = ms.length
      ? ms
          .map(function (m) {
            // A realm that keeps its own name through the change is not passing to anyone: Gowa
            // under the Company in 1669, Ternate and Tidore in 1683 and Raja Ampat in 1911 are
            // status changes, and the data's own sentence for the year says what changed. Nothing
            // here is written by the list (Irvan, 24 December 2026).
            return (
              "<li>" +
              (m.join
                ? m.when + ": " + m.realm + " joins " + m.into
                : m.realm === m.into
                  ? m.text
                  : m.y + ": " + m.realm + " passes to " + m.into) +
              "</li>"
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
