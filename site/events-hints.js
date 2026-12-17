// Ending hints (Irvan, 10 Dec 2026): one cue per ending, words and pictures only, no numbers,
// never over fogged hexes, and only when a realm leans clearly toward an ending. The lean is
// read from the same meters the ending gates use, so there is one source of truth.
const HINT_SHOW = 0.3; // the lean must reach this before any cue shows
const HINT_CLEAR = 0.7; // and this before it draws clear rather than faint
const HINT_WORDS = {
  invade: "the depots are filling and the talk turns to the sea",
  space: "the yard is busy and the talk turns upward",
  terms: "envoys keep coming and the talk turns to terms",
  sea: "the harbors are filling",
  garden: "the villages are quiet and the fields are in good heart",
  arch: "the claims are coming together",
  fade: "the stores are thin and the villages are thinning",
};
// How far each ending's gate is met, 0 to 1. A "at most" gate scores 1 while it holds and
// falls away above it; every other gate is the share of its floor that is met.
function hintScore() {
  const cl = (v) => Math.max(0, Math.min(1, v));
  const up = (v, n) => cl((v || 0) / n);
  const down = (v, n) => (v <= n ? 1 : cl(1 - (v - n) / (n + 1)));
  const happy = Math.round(G.happy),
    food = Math.round(G.food),
    cs = claimList(),
    held = cs.length ? cs.filter(claimHeld).length / cs.length : 0;
  return {
    invade: Math.min(up(gD(), 7), up(gF(), 5), up(gM(), 5)),
    space: Math.min(
      up(gO(), 8),
      down(gD(), 2),
      up(gG(), 5),
      up(happy, 30),
      up(food, 1),
    ),
    terms: Math.min(up(gH(), 6), up(gM(), 3), up(happy, 30), up(food, 1)),
    sea: Math.min(up(gH(), 4), up(happy, 30), up(food, 1)),
    garden: Math.min(down(gH(), 3), up(happy, 50), up(food, 3)),
    arch: held,
    fade: Math.min(up(30 - happy, 30), up(1 - Math.min(1, food), 1)),
  };
}
// The ending the realm leans toward, or null when it leans nowhere in particular.
function hintLean() {
  if (typeof G === "undefined" || !G || !G.on || G.ended) return null;
  const s = hintScore();
  let best = null,
    second = 0;
  for (const k in s) {
    if (best === null || s[k] > s[best]) {
      if (best !== null) second = Math.max(second, s[best]);
      best = k;
    } else second = Math.max(second, s[k]);
  }
  if (best === null || s[best] < HINT_SHOW) return null;
  return {
    k: best,
    s: s[best],
    clear: s[best] >= HINT_CLEAR && s[best] - second >= 0.1,
  };
}
// The quiet line under the realm summary, in words only.
function hintCaption() {
  const l = hintLean();
  return l ? HINT_WORDS[l.k] : "";
}
// The same line as markup, for the realm summary under the map.
function hintCaptionHTML() {
  const c = hintCaption();
  return c
    ? '<p style="margin:6px 0 0;font-size:12.5px;color:#5a6a63">' + c + ".</p>"
    : "";
}
// The cues, drawn on the map itself. Each one is a few shapes in the map's own layer, sized
// from the map's marker scale so it holds together at every zoom. The layer is handed in rather
// than read from the page, so a page with no map to draw on is a case a test can put to it.
function drawHints(uc, cr, layer, hostSvg) {
  if (!layer) return;
  const l = hintLean();
  const lay0 = document.getElementById("hintlayer");
  if (!l) {
    if (lay0) while (lay0.firstChild) lay0.removeChild(lay0.firstChild);
    return;
  }
  const op = l.clear ? 1 : 0.45;
  // The map is painted on a canvas over the old SVG layer, so the cues get an overlay of
  // their own, on top, sharing the map's view box.
  let lay = document.getElementById("hintlayer");
  if (!lay) {
    lay = document.createElementNS(svgNS, "svg");
    lay.id = "hintlayer";
    lay.setAttribute("aria-hidden", "true");
    lay.style.cssText =
      "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:3";
    mapBox.appendChild(lay);
  }
  // The cues share the map's own view box. The map svg is a page global every page with a map
  // loads; a host with no svg of its own is passed in as null, which is the state a test puts to
  // it rather than a page it has to pretend to be.
  const host = hostSvg === undefined ? svg : hostSvg;
  const vb = host ? host.getAttribute("viewBox") : null;
  if (vb) lay.setAttribute("viewBox", vb);
  while (lay.firstChild) lay.removeChild(lay.firstChild);
  const add = (el) => {
    el.setAttribute("pointer-events", "none");
    // Page styles reach every path inside the map, so the cue's colours win outright.
    const decl = (el.style.cssText || "").split(";");
    el.style.cssText = "";
    for (const d of decl) {
      const k = d.slice(0, d.indexOf(":")),
        v = d.slice(d.indexOf(":") + 1);
      if (k && v) el.style.setProperty(k.trim(), v.trim(), "important");
    }
    lay.appendChild(el);
    return el;
  };
  const townXY = () =>
    G.cities
      .filter((c) => c.hex != null && !(fogActive() && !fogKnown(c.hex)))
      .map((c) => HEXES[c.hex]);
  const cap = townXY()[0] || (G.cities.length ? townXY()[0] : null);
  if (!cap) return;
  const line = (x1, y1, x2, y2, css) => {
    const el = document.createElementNS(svgNS, "line");
    el.setAttribute("x1", x1);
    el.setAttribute("y1", y1);
    el.setAttribute("x2", x2);
    el.setAttribute("y2", y2);
    el.style.cssText = css;
    add(el);
  };
  const dot = (x, y, r, css) => {
    const el = document.createElementNS(svgNS, "circle");
    el.setAttribute("cx", x);
    el.setAttribute("cy", y);
    el.setAttribute("r", r);
    el.style.cssText = css;
    add(el);
  };
  const mark = (x, y, d, css) => {
    const el = document.createElementNS(svgNS, "path");
    el.setAttribute("d", d);
    el.style.cssText = css;
    add(el);
  };
  // Sized from the view's own width, so a cue reads the same at any zoom.
  const vbw = parseFloat((vb || "").split(/[ ,]+/)[2]) || cr * 40;
  const r = vbw * 0.014;
  if (l.k === "space") {
    // A launch tower at the seat: a slim mast on a base, brighter as the lean grows.
    const [x, y] = cap;
    mark(
      x,
      y,
      "M" +
        (x - r) +
        "," +
        (y + r) +
        "L" +
        (x + r) +
        "," +
        (y + r) +
        "L" +
        x +
        "," +
        (y - r * 1.6) +
        "Z",
      "fill:none;stroke:#4a6fa5;stroke-width:" + r * 0.13 + ";opacity:" + op,
    );
    line(
      x,
      y + r,
      x,
      y + r * 2.2,
      "stroke:#4a6fa5;stroke-width:" + r * 0.13 + ";opacity:" + op,
    );
  } else if (l.k === "invade") {
    // A depot block at the seat and an arrow toward the open sea.
    const [x, y] = cap;
    mark(
      x,
      y,
      "M" +
        (x - r) +
        "," +
        (y - r) +
        "h" +
        2 * r +
        "v" +
        2 * r +
        "h" +
        -2 * r +
        "Z",
      "fill:#7a4a4a;fill-opacity:" + 0.5 * op + ";stroke:#7a4a4a;opacity:" + op,
    );
    line(
      x + r,
      y,
      x + r * 3.4,
      y - r * 0.8,
      "stroke:#7a4a4a;stroke-width:" + r * 0.13 + ";opacity:" + op,
    );
    mark(
      x + r * 3.4,
      y - r * 0.8,
      "M" +
        (x + r * 3.4) +
        "," +
        (y - r * 0.8) +
        "l" +
        -r * 0.7 +
        "," +
        -r * 0.35 +
        "m" +
        r * 0.7 +
        "," +
        r * 0.35 +
        "l" +
        -r * 0.7 +
        "," +
        r * 0.35,
      "stroke:#7a4a4a;stroke-width:" + r * 0.13 + ";fill:none;opacity:" + op,
    );
  } else if (l.k === "sea") {
    // Ship marks gathering at the harbors: a small sail beside each town, set to the left of
    // the name so the label never covers it.
    for (const [x, y] of townXY()) {
      const sx = x - r * 1.9;
      mark(
        sx,
        y,
        "M" +
          sx +
          "," +
          (y - r * 0.5) +
          "l" +
          r * 0.9 +
          "," +
          r * 0.5 +
          "l" +
          -r * 0.9 +
          "," +
          r * 0.5 +
          "Z",
        "fill:#f7fbfa;stroke:#1f5c58;stroke-width:" +
          r * 0.13 +
          ";opacity:" +
          op,
      );
    }
  } else if (l.k === "terms") {
    // Treaty routes: thin dashed lines from the seat to the nearest neighbours' towns.
    const [cx, cy] = cap;
    const far = [];
    for (let k2 = 0; k2 < KINGDOMS.length; k2++) {
      if (k2 === G.k) continue;
      const K2 = KINGDOMS[k2];
      for (const nm of K2.cities) {
        const st = K2.sites[nm];
        if (st == null || Array.isArray(st)) continue;
        if (fogActive() && !fogKnown(st)) continue;
        far.push(HEXES[st]);
      }
    }
    far.sort(
      (a, b) =>
        Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy),
    );
    for (const [x, y] of far.slice(0, 3))
      line(
        cx,
        cy,
        x,
        y,
        "stroke:#6a5a2f;stroke-width:" +
          r * 0.13 +
          ";stroke-dasharray:3 2.4;opacity:" +
          op,
      );
  } else if (l.k === "garden") {
    // A soft green wash under the realm's towns and nothing at sea.
    for (const [x, y] of townXY())
      dot(
        x,
        y,
        cr * 1.5,
        "fill:#3f7a45;fill-opacity:" + 0.16 * op + ";stroke:none",
      );
  } else if (l.k === "fade") {
    // The towns thin: a grey ring around each one, thicker as the lean grows.
    for (const [x, y] of townXY())
      dot(
        x,
        y,
        cr * 1.25,
        "fill:none;stroke:#8a8a8a;stroke-width:" +
          (1.2 * (l.clear ? 2 : 1)).toFixed(1) +
          ";opacity:" +
          op,
      );
  } else if (l.k === "arch") {
    // A small flag on each held claim, and a faint outline joining them.
    const held = claimList().filter(claimHeld);
    let prev = null;
    for (const cl of held) {
      if (fogActive() && !fogKnown(cl.hex)) continue;
      const [x, y] = HEXES[cl.hex];
      line(
        x,
        y,
        x,
        y - r * 1.4,
        "stroke:#5a4a7a;stroke-width:" + r * 0.13 + ";opacity:" + op,
      );
      mark(
        x,
        y - r * 1.4,
        "M" +
          x +
          "," +
          (y - r * 1.4) +
          "l" +
          r +
          "," +
          r * 0.45 +
          "l" +
          -r +
          "," +
          r * 0.45 +
          "Z",
        "fill:#5a4a7a;fill-opacity:" + 0.5 * op + ";stroke:none",
      );
      if (prev)
        line(
          prev[0],
          prev[1],
          x,
          y,
          "stroke:#5a4a7a;stroke-width:" +
            r * 0.13 +
            ";stroke-dasharray:2 3;opacity:" +
            0.5 * op,
        );
      prev = [x, y];
    }
  }
}
