// bendang rules core: the realms over time, a review view for the Details map. Reads the realm
// data only (site/data-realm-*.js): each realm has a start year, an end with the record's year,
// and successors with their own years, so a year is enough to say who holds a site.
// Irvan, 10 December 2026: a map view, Tuju-style, pick a year and see which realms exist.
// The position of a hex on the map. This is the same arithmetic as hexLL in sim-state.js, kept
// here because this page loads the realm data only, never the game state.
function realmHexLL(h) {
  return [(HEXES[h][0] - WLON[1]) / WLON[0], (HEXES[h][1] - WLON[3]) / WLON[2]];
}
const REALM_VIEW_FROM = 600;
const REALM_VIEW_TO = 2024;

// One realm at one year: whether it still stands, and what holds its sites if it does not.
function realmStateAt(K, y) {
  const until = K.end ? K.end.y : null;
  const own = y >= K.year && (until === null || y < until);
  const succ = own ? null : (K.succ || []).filter((s) => y >= s.y)[0];
  return { own, since: K.year, until, into: succ ? succ.name : null };
}

// Every realm at one year, in the realm data's order.
function realmStatesAt(y) {
  return KINGDOMS.map((K) => {
    const st = realmStateAt(K, y);
    return {
      realm: K.name,
      color: K.color,
      cap: K.cap,
      hex: K.hex,
      own: st.own,
      since: st.since,
      until: st.until,
      into: st.into,
    };
  });
}

// Every documented site at one year, with the position to draw it at.
function realmSitesAt(y) {
  const out = [];
  for (const K of KINGDOMS) {
    const st = realmStateAt(K, y);
    for (const nm of K.cities) {
      const s = K.sites[nm];
      if (s == null) continue;
      const ll = Array.isArray(s) ? s : realmHexLL(s);
      out.push({
        realm: K.name,
        name: nm,
        lon: ll[0],
        lat: ll[1],
        own: st.own,
        into: st.into,
        color: K.color,
      });
    }
  }
  return out;
}

// The merges that have happened by this year, newest first, for the caption.
function realmMergesBy(y) {
  const out = [];
  for (const K of KINGDOMS)
    for (const s of K.succ || [])
      if (y >= s.y)
        out.push({ realm: K.name, y: s.y, into: s.name, text: s.text });
  out.sort((a, b) => b.y - a.y);
  return out;
}

// The board-space box that holds every documented site, so one year is drawn at the same
// scale as the next.
function realmViewBounds() {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const K of KINGDOMS)
    for (const nm of K.cities) {
      const s = K.sites[nm];
      if (s == null) continue;
      const ll = Array.isArray(s) ? s : realmHexLL(s);
      const p = ll2xy(ll[0], ll[1]);
      x0 = Math.min(x0, p[0]);
      y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0]);
      y1 = Math.max(y1, p[1]);
    }
  return { x0, y0, x1, y1 };
}

// Draw one year on a canvas: a dot per documented site, in the realm's colour while it stands
// and grey once its successor holds it, plus a line from the old capital to the successor's
// capital for each merge that has happened.
// The borders of one year, from the derived layer (#43): every polity whose row covers the year,
// clipped and simplified by tools/build_borders.py from Cliopatria. A page that has no layer loaded
// still draws, with the sea and the dots as before.
function borderPolitiesAt(y) {
  const B = typeof globalThis !== "undefined" ? globalThis.BORDERS : null;
  if (!B || !Array.isArray(B.polities)) return [];
  const out = [];
  for (const p of B.polities) if (p[1] <= y && y <= p[2]) out.push(p);
  return out;
}
// What a year's land is drawn in. One fill for every polity, because the layer is there to show the
// shape of the world under the realm dots, not to colour empires bendang does not play.
const BORDER_FILL = "#e7e2d6",
  BORDER_EDGE = "rgba(120,112,96,0.55)";
function drawBorders(ctx, xy, y) {
  const ps = borderPolitiesAt(y);
  if (!ps.length) return 0;
  ctx.save();
  ctx.beginPath();
  for (const p of ps)
    for (const ring of p[3]) {
      if (ring.length < 3) continue;
      const a = xy(ring[0][0], ring[0][1]);
      ctx.moveTo(a[0], a[1]);
      for (let i = 1; i < ring.length; i++) {
        const q = xy(ring[i][0], ring[i][1]);
        ctx.lineTo(q[0], q[1]);
      }
      ctx.closePath();
    }
  ctx.fillStyle = BORDER_FILL;
  ctx.fill("nonzero");
  ctx.strokeStyle = BORDER_EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  return ps.length;
}

function drawRealms(cv, y) {
  const b = realmViewBounds();
  const pad = 26;
  const bw = b.x1 - b.x0,
    bh = b.y1 - b.y0;
  const W = 1000,
    H = Math.round((W * bh) / bw) + pad * 2;
  cv.width = W;
  cv.height = H;
  const s = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  const ox = (W - bw * s) / 2 - b.x0 * s,
    oy = (H - bh * s) / 2 - b.y0 * s;
  const ctx = cv.getContext("2d");
  const xy = (lon, lat) => {
    const p = ll2xy(lon, lat);
    return [p[0] * s + ox, p[1] * s + oy];
  };
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#dfeef7";
  ctx.fillRect(0, 0, W, H);
  // The land and the polities of the year, under everything else (#43)
  drawBorders(ctx, xy, y);
  for (const K of KINGDOMS) {
    const st = realmStateAt(K, y);
    const succ = st.into && KINGDOMS.find((k) => k.name === st.into);
    if (!succ || succ.hex == null || K.hex == null) continue;
    const a = realmHexLL(K.hex),
      c = realmHexLL(succ.hex);
    const p = xy(a[0], a[1]),
      q = xy(c[0], c[1]);
    ctx.strokeStyle = "rgba(40,60,70,0.4)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  }
  for (const site of realmSitesAt(y)) {
    const p = xy(site.lon, site.lat);
    ctx.beginPath();
    ctx.arc(p[0], p[1], site.own ? 5 : 3, 0, Math.PI * 2);
    ctx.fillStyle = site.own ? site.color : "rgba(90,100,105,0.45)";
    ctx.fill();
  }
  ctx.font = "600 17px system-ui, sans-serif";
  ctx.textAlign = "center";
  for (const K of KINGDOMS) {
    if (!realmStateAt(K, y).own || K.hex == null) continue;
    const ll = realmHexLL(K.hex);
    const p = xy(ll[0], ll[1]);
    ctx.fillStyle = K.color;
    ctx.fillText(K.name, p[0], p[1] - 12);
  }
}
