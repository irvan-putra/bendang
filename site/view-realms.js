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

// Draw one year on a canvas: a dot per documented site, in the realm's colour while it stands
// and grey once its successor holds it, plus a line from the old capital to the successor's
// capital for each merge that has happened.
function drawRealms(cv, y) {
  const ctx = cv.getContext("2d");
  const W = cv.width,
    H = cv.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#dfeef7";
  ctx.fillRect(0, 0, W, H);
  const xy = (lon, lat) => {
    const p = ll2xy(lon, lat);
    return [p[0] * W, p[1] * H];
  };
  const caps = new Map();
  for (const K of KINGDOMS) {
    const st = realmStateAt(K, y);
    const succ = st.into && KINGDOMS.find((k) => k.name === st.into);
    if (succ && succ.hex != null) {
      const a = realmHexLL(K.hex),
        b = realmHexLL(succ.hex);
      const p = xy(a[0], a[1]),
        q = xy(b[0], b[1]);
      ctx.strokeStyle = "rgba(40,60,70,0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.stroke();
    }
  }
  for (const s of realmSitesAt(y)) {
    const p = xy(s.lon, s.lat);
    ctx.beginPath();
    ctx.arc(p[0], p[1], s.own ? 3.4 : 2.2, 0, Math.PI * 2);
    ctx.fillStyle = s.own ? s.color : "rgba(90,100,105,0.5)";
    ctx.fill();
  }
  for (const K of KINGDOMS) {
    const st = realmStateAt(K, y);
    if (!st.own || K.hex == null) continue;
    const ll = realmHexLL(K.hex);
    caps.set(K.name, xy(ll[0], ll[1]));
  }
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  for (const [name, p] of caps) {
    const K = KINGDOMS.find((k) => k.name === name);
    ctx.fillStyle = K.color;
    ctx.fillText(name, p[0], p[1] - 7);
  }
}
