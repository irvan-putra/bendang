// bendang rules core: the realms over time, a review view for the Details map. Reads the realm
// data only (site/data-realm-*.js): each realm has a start year, an end with the record's year,
// and successors with their own years, so a year is enough to say who holds a site.
// Irvan, 10 December 2026: a map view, Tuju-style, pick a year and see which realms exist.
// The position of a hex on the map. This is the same arithmetic as hexLL in sim-state.js, kept
// here because this page loads the realm data only, never the game state.
function realmHexLL(h) {
  return [(HEXES[h][0] - WLON[1]) / WLON[0], (HEXES[h][1] - WLON[3]) / WLON[2]];
}
const REALM_VIEW_FROM = 400;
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
      // The realm's own identity, because its name is a function of the year: at 1400 the row that
      // began as Srivijaya is named Majapahit, and a caller that looked it up by name found nothing
      // (tools/unit_tests.js, 24 December 2026).
      id: K.id,
      realm: realmNameAt(K, y),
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
        realm: realmNameAt(K, y),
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

// The name a realm carries just before a handover, and the name it carries after it. Both go
// through realmNameAt, the one place the naming rule lives: Perlak's own file dates a `pred` to
// Samudera Pasai in 1297 and a `succ` to Aceh in 1524, so an arrow named from the realm's starting
// name drew "1524: Perlak passes to Aceh" - a handover the game does not have (Irvan, 24 December
// 2026).
function nameBefore(K, y) {
  return realmNameAt(K, y - 0.001);
}
function nameAfter(name, y) {
  const K = KINGDOMS.find((k) => k.name === name);
  return K ? realmNameAt(K, y) : name;
}

// The merges that have happened by this year, newest first, for the caption.
function realmMergesBy(y) {
  const out = [],
    seen = new Set();
  for (const K of KINGDOMS) {
    // A `pred` is a handover the realm's own file records the other way round: Perlak's file dates
    // its joining of Samudera Pasai to 1297 as a pred, so the list reads those as well as the
    // succs, or the 1297 handover is missing from the page while the map draws it.
    for (const p of K.pred || []) {
      const key = p.name + "|" + p.y + "|" + p.as;
      if (y < p.y || seen.has(key)) continue;
      seen.add(key);
      out.push({ realm: p.name, y: Math.floor(p.y), into: p.as, text: p.text });
    }
    // A join is a polity that came into this realm rather than one it passed to: Jambi into
    // Srivijaya in the 680s, Galuh's crown into Sunda's, the Papuan vassal Tidore installed. The
    // note gives a decade or a reign for each, so `when` is what the page prints.
    for (const j of K.joins || []) {
      const key = j.name + "|" + j.y + "|" + K.name;
      if (y < j.y || seen.has(key)) continue;
      seen.add(key);
      out.push({
        realm: j.name,
        y: j.y,
        when: j.when,
        into: K.name,
        join: true,
        text: j.text,
      });
    }
    for (const s of K.succ || []) {
      if (y < s.y) continue;
      const from = nameBefore(K, s.y);
      const into = nameAfter(s.name, s.y);
      // One line per handover: the Java chain is written on Medang's file and again on each realm
      // file it runs through, and both describe the same handover.
      const key = from + "|" + s.y + "|" + into;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        realm: from,
        y: Math.floor(s.y),
        into: into,
        text: s.text,
      });
    }
  }
  out.sort((a, b) => b.y - a.y);
  return out;
}

// The board-space box that holds every documented site.
function realmSiteBounds() {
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

// The source's own polities inside this picture's corner of the world: the ones with a ring that
// enters the box the documented sites fill. Which polities those are does not depend on the year or
// on the frame, so it is worked out once, with each polity's name point, and every year filters it.
// The caption names these and the map draws and names the same set, so a name in the caption is
// always a shape with its name on it (#43). Funan is why: it lies just north of the sites, one
// sliver of it reached the old frame, and the caption named a realm the picture could not show.
let HERE = null;
function politiesHereIndex() {
  if (HERE) return HERE;
  HERE = [];
  const B = typeof globalThis !== "undefined" ? globalThis.BORDERS : null;
  if (!B || !Array.isArray(B.polities)) return HERE;
  const b = realmSiteBounds();
  for (const p of B.polities) {
    let here = false;
    for (const ring of p[3]) {
      for (const q of ring) {
        const r = ll2xy(q[0], q[1]);
        if (r[0] >= b.x0 && r[0] <= b.x1 && r[1] >= b.y0 && r[1] <= b.y1) {
          here = true;
          break;
        }
      }
      if (here) break;
    }
    if (here)
      HERE.push({ p, from: p[1], to: p[2], at: polityLabelPoint(p, ll2xy) });
  }
  return HERE;
}
function politiesHere(y) {
  const out = [];
  for (const e of politiesHereIndex())
    if (e.from <= y && y <= e.to) out.push(e.p);
  return out;
}

// The frame the year is drawn in: the documented sites, stretched to hold the name of every polity
// the caption names for that year, so a name in the caption is a shape with its name on it in the
// picture (#43). The frame is the year's own, because one late empire's centre would stretch every
// year's frame and shrink the islands to a strip. Room is left above the topmost name for the name.
function realmViewBounds(y) {
  const site = realmSiteBounds();
  const b = { x0: site.x0, y0: site.y0, x1: site.x1, y1: site.y1 };
  const at = y == null ? REALM_VIEW_TO : y;
  for (const e of politiesHereIndex()) {
    if (e.from > at || at > e.to || !e.at) continue;
    b.x0 = Math.min(b.x0, e.at[0]);
    b.y0 = Math.min(b.y0, e.at[1]);
    b.x1 = Math.max(b.x1, e.at[0]);
    b.y1 = Math.max(b.y1, e.at[1]);
  }
  b.y0 -= (b.y1 - b.y0) * 0.06;
  return b;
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
// What a year's land is drawn in. Two tones, alternating by polity: with one fill, two polities that
// share a border read as one area of land at any size, and a player cannot tell them apart (#43).
// Two tones a reader can see against the land (#43): the first fill was so close to LAND_FILL that
// the source's own polities were in the data and invisible on the screen, which reads as a map with
// nothing on it. A polity's fill is the darker territory tone and its edge is drawn at 1.2, so a
// sourced shape is a shape, not a slightly different shade of coast.
const BORDER_FILL = "#c9bb98",
  BORDER_FILL_ALT = "#bbac86",
  BORDER_EDGE = "rgba(84,76,58,0.85)";
// The land itself, at every year, under whatever the year's polities are (#51). Without it a year
// whose polities are a few small shapes reads as dots on open sea instead of as a map of the
// islands, which is what the early years looked like. One path for every land hex, filled once, so
// the base costs one fill rather than one per hex. Class 10 is "Coast and water", the only water
// class, the same test view-3d.js makes.
const LAND_FILL = "#e2dccb";
function drawLand(ctx, s, ox, oy) {
  ctx.save();
  ctx.beginPath();
  let any = false;
  for (let h = 0; h < HEXES.length && h < TERRAIN.length; h++) {
    if (TERRAIN.charCodeAt(h) - 97 === 10) continue;
    // Slightly over the hex radius, so neighbouring hexes overlap and the fill has no seams. The
    // outline of each hex is never stroked: stroking draws a mesh, and the coast is the edge of the
    // fill, not a line around every hex.
    hexPath(ctx, [HEXES[h][0] * s + ox, HEXES[h][1] * s + oy], s * 2.95);
    any = true;
  }
  if (any) {
    ctx.fillStyle = LAND_FILL;
    ctx.fill();
  }
  ctx.restore();
}
function drawBorders(ctx, xy, y) {
  const ps = politiesHere(y);
  if (!ps.length) return 0;
  ctx.save();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = BORDER_EDGE;
  ps.forEach((p, i) => {
    let any = false;
    ctx.beginPath();
    for (const ring of p[3]) {
      if (ring.length < 3) continue;
      const a = xy(ring[0][0], ring[0][1]);
      ctx.moveTo(a[0], a[1]);
      for (let k = 1; k < ring.length; k++) {
        const q = xy(ring[k][0], ring[k][1]);
        ctx.lineTo(q[0], q[1]);
      }
      ctx.closePath();
      any = true;
    }
    if (!any) return;
    ctx.fillStyle = i % 2 ? BORDER_FILL_ALT : BORDER_FILL;
    ctx.fill("nonzero");
    ctx.stroke();
  });
  ctx.restore();
  return ps.length;
}

// Where a polity's name goes: the middle of the box around its biggest ring. The layer holds a
// polity as one or more rings, and the biggest ring is the body of it; a name placed there sits on
// the shape, and placeLabel leaves it out when it would touch another name.
function polityLabelPoint(p, xy) {
  let best = null,
    bestArea = 0;
  for (const ring of p[3]) {
    if (ring.length < 3) continue;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const q of ring) {
      const r = xy(q[0], q[1]);
      x0 = Math.min(x0, r[0]);
      y0 = Math.min(y0, r[1]);
      x1 = Math.max(x1, r[0]);
      y1 = Math.max(y1, r[1]);
    }
    const area = (x1 - x0) * (y1 - y0);
    if (area > bestArea) {
      bestArea = area;
      best = [(x0 + x1) / 2, (y0 + y1) / 2];
    }
  }
  return best;
}

// The marker rule, the same one the game map keeps: a label shrinks while it would touch another,
// down to a readable floor, and hides rather than overlap; a dot shrinks the same way and then goes,
// since the caption below still names every realm that stands.
const LABEL_FLOOR = 0.55;
function boxIsFree(boxes, box) {
  for (const q of boxes)
    if (box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])
      return false;
  return true;
}
// A name that would run off the side of the canvas is moved inside it: "Samudera Pasai Sultanate"
// sits near the left edge of the frame, and half of it was cut off by the edge of the picture (#43).
function fitX(ctx, text, x, base, W) {
  ctx.font = "600 " + Math.round(base) + "px system-ui, sans-serif";
  const w = ctx.measureText(text).width;
  return Math.min(Math.max(x, w / 2 + 2), W - w / 2 - 2);
}
// Widths are measured rather than guessed, because the label is drawn at the size it is placed at.
function placeLabel(ctx, text, x, y, base, boxes) {
  for (let size = Math.round(base); size >= base * LABEL_FLOOR; size--) {
    ctx.font = "600 " + size + "px system-ui, sans-serif";
    const w = ctx.measureText(text).width,
      h = size * 1.25;
    const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
    if (!boxIsFree(boxes, box)) continue;
    boxes.push(box);
    return size;
  }
  return 0;
}
function placeDot(boxes, x, y, r) {
  for (const k of [1, 0.75, 0.55]) {
    const rr = r * k,
      box = [x - rr, y - rr, x + rr, y + rr];
    if (!boxIsFree(boxes, box)) continue;
    boxes.push(box);
    return rr;
  }
  return 0;
}

// Whether the source has a boundary over a realm's capital in this year. Nine of the fifteen realms
// start in a year where it does not, Kutai most of all: its record begins in 400 and the layer's
// first row is 600, so for two centuries there is nothing there to draw. A page that draws the realm
// as an empty shape claims something the source does not say, so the caption says it in words and
// the sites stay as dots (#43).
// The first year at or after y where the source has a boundary over this realm's capital, or null.
function realmFirstCovered(K, y) {
  const until = K.end ? K.end.y : REALM_VIEW_TO;
  for (let t = y; t <= Math.min(until, REALM_VIEW_TO); t += 4)
    if (realmCoveredAt(K, t)) return t;
  return null;
}
function realmCoveredAt(K, y) {
  if (K.hex == null) return false;
  const ll = realmHexLL(K.hex);
  const pt = [ll[0], ll[1]];
  for (const p of borderPolitiesAt(y)) if (pointInPolity(pt, p)) return true;
  return false;
}

// One hexagon of the game's grid, centred on a point: the same cell the game draws, so a simulated
// area lands on real ground rather than on a blob near it.
function hexPath(ctx, c, r) {
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    const x = c[0] + r * Math.cos(a),
      y = c[1] + r * Math.sin(a);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  }
  ctx.closePath();
}
// The hex centres are stored to one decimal. Snap to the grid first, so two neighbours share
// exactly the same edge. Keep only exterior edges, then join them into closed rings. Islands and
// holes remain separate rings of the same area; no line bridges the water between them.
const HELD_X = 2.875 / 2;
const HELD_Y = Math.sqrt(3) * HELD_X;
const HELD_CORNERS = [
  [2, 0],
  [1, 1],
  [-1, 1],
  [-2, 0],
  [-1, -1],
  [1, -1],
];
function heldOutline(hexes) {
  const edges = new Map();
  for (const h of hexes) {
    const [x, y] = HEXES[h];
    const col = 3 * Math.round((x - HEXES[0][0]) / (3 * HELD_X));
    const row = Math.round((y - HEXES[0][1]) / HELD_Y);
    const corners = HELD_CORNERS.map(([u, v]) => [u + col, v + row]);
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i],
        b = corners[(i + 1) % corners.length];
      const forward = a.join(",") + ":" + b.join(",");
      const reverse = b.join(",") + ":" + a.join(",");
      if (!edges.delete(reverse)) edges.set(forward, [a, b]);
    }
  }
  const nextByStart = new Map();
  for (const [a, b] of edges.values()) nextByStart.set(a.join(","), b);
  const rings = [];
  while (nextByStart.size) {
    const first = nextByStart.keys().next().value;
    const ring = [first.split(",").map(Number)];
    let key = first;
    do {
      const next = nextByStart.get(key);
      nextByStart.delete(key);
      key = next.join(",");
      ring.push(next);
    } while (key !== first);
    rings.push(ring);
  }
  return rings;
}

function drawHeldOutline(ctx, hexes, s, ox, oy) {
  for (const ring of heldOutline(hexes)) {
    for (const [i, [x, y]] of ring.entries()) {
      const px = (HEXES[0][0] + x * HELD_X) * s + ox;
      const py = (HEXES[0][1] + y * HELD_Y) * s + oy;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }
}

// Whether a point falls inside one polity's rings.
function pointInPolity(pt, p) {
  for (const ring of p[3]) {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (
        a[1] > pt[1] !== b[1] > pt[1] &&
        pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]
      )
        c = !c;
    }
    if (c) return true;
  }
  return false;
}
function drawRealms(cv, y) {
  const b = realmViewBounds(y);
  const bw = b.x1 - b.x0,
    bh = b.y1 - b.y0;
  // Drawn at the size it is shown at. It used to be drawn at a fixed 1000 by 520 and scaled to a
  // third by CSS, which put every polity edge between pixels: at phone width the borders were there
  // in the data and invisible on the screen (#43).
  const W = Math.max(240, Math.round(cv.clientWidth || 1000));
  const pad = Math.max(8, Math.round(W * 0.03));
  const H = Math.round(((W - pad * 2) * bh) / bw) + pad * 2;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  cv.style.height = H + "px";
  const ctx = cv.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const s = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
  const ox = (W - bw * s) / 2 - b.x0 * s,
    oy = (H - bh * s) / 2 - b.y0 * s;
  const xy = (lon, lat) => {
    const p = ll2xy(lon, lat);
    return [p[0] * s + ox, p[1] * s + oy];
  };
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#dfeef7";
  ctx.fillRect(0, 0, W, H);
  // The land, then the polities of the year, under everything else (#43, #51)
  drawLand(ctx, s, ox, oy);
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
  // Simulated territory for the realms the source has no boundary for (#43): hexes grown from the
  // realm's centre, never over a sourced polity and never over another simulated realm, filled in
  // the realm's own colour with a dashed edge so it reads as the same kind of thing, drawn by a
  // different hand.
  const held = heldGround(y);
  for (const { K, hexes } of held) {
    ctx.save();
    ctx.beginPath();
    drawHeldOutline(ctx, hexes, s, ox, oy);
    ctx.fillStyle = K.color;
    ctx.globalAlpha = 0.18;
    ctx.fill("evenodd");
    ctx.globalAlpha = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = K.color;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }
  const boxes = [];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const base = Math.max(9, Math.min(12, Math.round(W / 36)));
  // The source's polities, named on the map (#43). A shape a reader cannot name reads as a mistake
  // or as nothing at all, and the caption names these first, so their names claim room before the
  // playable realms' names do.
  for (const p of politiesHere(y)) {
    const at = polityLabelPoint(p, xy);
    if (!at) continue;
    // The frame ends just above the topmost name, so the name is held inside the canvas rather
    // than cut in half by its top edge.
    const ly = Math.max(at[1], pad + base * 0.8);
    const lx = fitX(ctx, p[0], at[0], base, W);
    const size = placeLabel(ctx, p[0], lx, ly, base, boxes);
    if (!size) continue;
    ctx.font = "600 " + size + "px system-ui, sans-serif";
    ctx.lineWidth = Math.max(2, size * 0.3);
    ctx.strokeStyle = "#f7f3e6";
    ctx.strokeText(p[0], lx, ly);
    ctx.fillStyle = "#463f2e";
    ctx.fillText(p[0], lx, ly);
  }
  const rOwn = Math.max(2.5, W / 150);
  for (const site of realmSitesAt(y)) {
    const p = xy(site.lon, site.lat);
    const r = placeDot(boxes, p[0], p[1], site.own ? rOwn : rOwn * 0.7);
    if (!r) continue;
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fillStyle = site.own ? site.color : "rgba(90,100,105,0.45)";
    ctx.fill();
  }
  for (const K of KINGDOMS) {
    if (!realmStateAt(K, y).own || K.hex == null) continue;
    const ll = realmHexLL(K.hex);
    const p = xy(ll[0], ll[1]);
    const size = placeLabel(
      ctx,
      K.name,
      fitX(ctx, K.name, p[0], base, W),
      p[1] - base * 0.9,
      base,
      boxes,
    );
    if (!size) continue;
    ctx.fillStyle = K.color;
    ctx.fillText(K.name, p[0], p[1] - base * 0.9);
  }
}

// Where the source has no boundary, the page draws simulated territory rather than a hole (Irvan,
// 21 Dec 2026: "naming source isn't enough, so let's simulate the land"). The rule, in words, is the
// one the page prints beside the shapes:
//
//   grown from the realm's documented centre outward over land, stopped at the coast, stopped at
//   ground another realm already holds, and capped.
//
// The hex grid is land only, so the coast is where the hexes end. Sourced shapes are never touched:
// a realm with a boundary in the source keeps it, and only the ones without get a simulated area.
const SIM_HOP = 5.2; // hex centres 4.9 apart are neighbours; anything under this is one step
const SIM_CAP_HOPS = 7;
const SIM_CAP_HEXES = 90;
let hexNeighbourCache = null;
function hexNeighbourIndex() {
  if (hexNeighbourCache) return hexNeighbourCache;
  const out = HEXES.map(() => []);
  for (let i = 0; i < HEXES.length; i++)
    for (let j = i + 1; j < HEXES.length; j++) {
      const dx = HEXES[i][0] - HEXES[j][0],
        dy = HEXES[i][1] - HEXES[j][1];
      if (dx * dx + dy * dy <= SIM_HOP * SIM_HOP) {
        out[i].push(j);
        out[j].push(i);
      }
    }
  hexNeighbourCache = out;
  return out;
}
// The hex a realm's capital sits on, or -1.
function realmHexIndex(K) {
  if (K.hex == null) return -1;
  let best = -1,
    bd = 1e9;
  for (let i = 0; i < HEXES.length; i++) {
    const d = Math.hypot(
      HEXES[i][0] - HEXES[K.hex][0],
      HEXES[i][1] - HEXES[K.hex][1],
    );
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return bd <= SIM_HOP ? best : -1;
}
// Growth from every documented site at once, refusing hexes another realm already holds. The size
// comes from what is documented about the realm, not from a shared constant: each documented site
// stands for SIM_HEXES_PER_SITE hexes, about 3,750 square kilometres at 25 km a hex, so a realm with
// nine documented sites (Srivijaya) grows a larger area than one with a single site (Pajang) without
// either of them being told a number.
// The ground a realm holds in a year, one entry per realm that holds any, as the hexes it stands
// on. The layer is what decides it: a hex the source draws a polity over is not grown into, and a
// realm's own hexes are then held against the next realm, so the order KINGDOMS is in matters and
// is the order the map has always used. `withLayer` false removes the source
// from the same walk, including the test for a sourced capital. The record compares the two.
function heldGround(y, withLayer) {
  const useLayer = withLayer !== false;
  const blocked = new Set();
  if (useLayer)
    for (const p of borderPolitiesAt(y))
      for (let h = 0; h < HEXES.length; h++) {
        if (blocked.has(h)) continue;
        const pt = [
          (HEXES[h][0] - WLON[1]) / WLON[0],
          (HEXES[h][1] - WLON[3]) / WLON[2],
        ];
        if (pointInPolity(pt, p)) blocked.add(h);
      }
  const out = [];
  for (const K of KINGDOMS) {
    if (!realmStateAt(K, y).own || K.hex == null) continue;
    if (useLayer && realmCoveredAt(K, y)) continue;
    const hexes = simulatedHexes(K, blocked);
    for (const h of hexes) blocked.add(h);
    if (hexes.length) out.push({ K: K, hexes: hexes });
  }
  return out;
}
const SIM_HEXES_PER_SITE = 6;
function simSeeds(K) {
  const seeds = [];
  const add = (h) => {
    if (h >= 0 && h < HEXES.length && !seeds.includes(h)) seeds.push(h);
  };
  for (const v of Object.values(K.sites || {})) {
    if (typeof v === "number") {
      add(v);
      continue;
    }
    if (!Array.isArray(v)) continue;
    // A site given as a point seeds the nearest land hex within about 60 km; one that falls
    // outside the hex grid (a place on the Malay peninsula, say) seeds nothing.
    let best = -1,
      bd = 1e9;
    for (let i = 0; i < HEXES.length; i++) {
      const d = Math.hypot(
        HEXES[i][0] - (WLON[0] * v[0] + WLON[1]),
        HEXES[i][1] - (WLON[2] * v[1] + WLON[3]),
      );
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (bd <= SIM_HOP * 4) add(best);
  }
  add(realmHexIndex(K));
  return seeds;
}
function simulatedHexes(K, blocked) {
  const seeds = simSeeds(K);
  if (!seeds.length) return [];
  const budget = Math.max(4, seeds.length * SIM_HEXES_PER_SITE);
  const nb = hexNeighbourIndex();
  const seen = new Set(seeds);
  const out = [];
  let frontier = seeds.slice();
  for (
    let hop = 0;
    hop <= SIM_CAP_HOPS && frontier.length && out.length < budget;
    hop++
  ) {
    const next = [];
    for (const h of frontier) {
      if (blocked.has(h)) continue;
      out.push(h);
      if (out.length >= budget) break;
      for (const n of nb[h]) if (!seen.has(n)) (seen.add(n), next.push(n));
    }
    frontier = next;
  }
  return out;
}
