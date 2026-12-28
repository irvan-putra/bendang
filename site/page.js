// bendang game page: map drawing, views, bars and start-up (moved out of index.html, same
// order, same globals).
const svgNS = "http://www.w3.org/2000/svg";
const svg = document.createElementNS(svgNS, "svg");
svg.setAttribute("viewBox", "-170 -330 1670 890");
svg.setAttribute("role", "img");
svg.setAttribute("aria-label", "Choropleth map of Indonesia's 38 provinces");
// Deep-zoom world projection state: t blends plate-carree/Robinson into an
// azimuthal equidistant projection centred on the current view. Declared before
// the land build, which reads it through landPt().
var PROJ = { t: 0, lon0: 115, lat0: -2, cx0: 0, cy0: 0 };
// Land paths, rebuilt by reprojApply() when the azimuthal blend is active.
let wpEl = null,
  landGridEl = null;
function worldLandD() {
  return WORLD.concat(WORLD2)
    .map(
      (p) =>
        "M" +
        Array.from({ length: p.length / 2 }, (_, i) =>
          landPt(p[2 * i], p[2 * i + 1])
            .map((c) => c.toFixed(1))
            .join(","),
        ).join("L") +
        "Z",
    )
    .join("");
}
function landPt(x, y) {
  const b = worldProj(x, y);
  if (PROJ.t <= 0) return b;
  return projBlend(
    b[0],
    b[1],
    (x - WLON[1]) / WLON[0],
    (y - WLON[3]) / WLON[2],
  );
}
{
  const wd = worldLandD();
  const sea = document.createElementNS(svgNS, "rect");
  sea.setAttribute("x", -9000);
  sea.setAttribute("y", -5000);
  sea.setAttribute("width", 22000);
  sea.setAttribute("height", 10000);
  sea.style.fill = "#7ec8ec";
  svg.appendChild(sea);
  const seaGrid = document.createElementNS(svgNS, "rect");
  seaGrid.setAttribute("x", -170);
  seaGrid.setAttribute("y", -330);
  seaGrid.setAttribute("width", 1670);
  seaGrid.setAttribute("height", 890);
  seaGrid.setAttribute("fill", "url(#hexpatW)");
  seaGrid.classList.add("vbgrid");
  svg.appendChild(seaGrid);
  const wp = document.createElementNS(svgNS, "path");
  wp.setAttribute("d", wd);
  wpEl = wp;
  wp.style.fill = "#c6c8c5"; // muted world: grey so Indonesia stays the vivid focus
  wp.setAttribute("stroke", "#f4f1eb");
  wp.setAttribute("stroke-width", "1");
  svg.appendChild(wp);
  const landGrid = document.createElementNS(svgNS, "path");
  landGrid.setAttribute("d", wd);
  landGridEl = landGrid;
  landGrid.style.fill = "url(#hexpatL)";
  landGrid.classList.add("vbgrid");
  landGrid.setAttribute("pointer-events", "none");
  svg.appendChild(landGrid);
}
const byName = {};
for (const p of PATHS) {
  const el = document.createElementNS(svgNS, "path");
  el.setAttribute("d", p.d);
  el.setAttribute("fill-rule", "evenodd");
  el.setAttribute("tabindex", "0");
  el.dataset.name = p.name;
  svg.appendChild(el);
  byName[p.name] = el;
}
const defs = document.createElementNS(svgNS, "defs");
const cell = document.createElementNS(svgNS, "path");
cell.setAttribute("id", "hexcell");
cell.setAttribute("stroke", "#f4f1eb");
cell.setAttribute("stroke-width", "0.5");
cell.setAttribute(
  "d",
  (() => {
    const h = (Math.sqrt(3) * HEXR) / 2;
    const pts = [
      [HEXR, 0],
      [HEXR / 2, h],
      [-HEXR / 2, h],
      [-HEXR, 0],
      [-HEXR / 2, h * -1],
      [HEXR / 2, h * -1],
    ];
    return (
      "M" +
      pts.map((p) => p[0].toFixed(2) + "," + p[1].toFixed(2)).join("L") +
      "Z"
    );
  })(),
);
const cellD = cell.getAttribute("d");
function hexPattern(id, stroke) {
  const pat = document.createElementNS(svgNS, "pattern");
  pat.setAttribute("id", id);
  pat.setAttribute("patternUnits", "userSpaceOnUse");
  pat.setAttribute("x", "3.40");
  pat.setAttribute("y", "2.40");
  pat.setAttribute("width", "8.60");
  pat.setAttribute("height", "9.80");
  for (const tr of [
    "translate(0,0)",
    "translate(0,4.90)",
    "translate(4.30,2.45)",
    "translate(4.30,7.35)",
  ]) {
    const h = document.createElementNS(svgNS, "path");
    h.setAttribute("d", cellD);
    h.setAttribute("transform", tr + " scale(0.997,0.984)");
    h.style.fill = "none";
    h.style.stroke = stroke;
    h.style.strokeWidth = "0.5";
    pat.appendChild(h);
  }
  return pat;
}
defs.appendChild(hexPattern("hexpatW", "#5fb2de"));
defs.appendChild(hexPattern("hexpatL", "#93bd67"));
defs.appendChild(cell);
svg.appendChild(defs);
const provNames = Object.keys(DATA);
const hexLayer = document.createElementNS(svgNS, "g");
const hexEls = [];
const hexCount = {};
for (const [hx, hy, pi] of HEXES) {
  const u = document.createElementNS(svgNS, "use");
  u.setAttribute("href", "#hexcell");
  u.setAttribute("x", hx);
  u.setAttribute("y", hy);
  u.dataset.prov = String(pi);
  u.dataset.i = String(hexEls.length);
  {
    const t = document.createElementNS(svgNS, "title");
    const k = hexEls.length;
    t.textContent =
      TCLASS[TERRAIN.charCodeAt(k) - 97] +
      ", mean elevation about " +
      ELEV[k] +
      " m";
    u.appendChild(t);
  }
  u.style.cursor = "pointer";
  hexLayer.appendChild(u);
  hexEls.push(u);
  hexCount[pi] = (hexCount[pi] || 0) + 1;
}
hexLayer.style.display = "none";
svg.appendChild(hexLayer);
const riverLayer = document.createElementNS(svgNS, "g");
riverLayer.setAttribute("pointer-events", "none");
riverLayer.style.display = "none";
const riverEls = [];
for (const [, str] of RIVERS) {
  const pl = document.createElementNS(svgNS, "path");
  riverPath(pl, str);
  pl.style.cssText =
    "fill:none;stroke:#4aa3d8;stroke-width:1.6;stroke-linecap:rou" +
    "nd;stroke-linejoin:round;opacity:0.95";
  riverLayer.appendChild(pl);
  riverEls.push([pl, str]);
}
function riverPath(pl, str) {
  const pts = str.split(";").map((q) => {
    const [lo, la] = q.split(",").map(Number);
    return projLL(lo, la);
  });
  pl.setAttribute(
    "d",
    "M" + pts.map((q) => q[0].toFixed(1) + "," + q[1].toFixed(1)).join("L"),
  );
}
svg.appendChild(riverLayer);

const outlineLayer = document.createElementNS(svgNS, "g");
outlineLayer.setAttribute("pointer-events", "none");
const outlineEls = [];
for (const rings of HEXOUTLINES) {
  const p = document.createElementNS(svgNS, "path");
  outlinePath(p, rings);
  p.setAttribute("fill", "none");
  p.style.fill = "none";
  p.style.transition = "none";
  p.setAttribute("stroke", "#202b29");
  p.setAttribute("stroke-opacity", "0.25");
  p.setAttribute("stroke-width", "0.6");
  outlineLayer.appendChild(p);
  outlineEls.push([p, rings]);
}
function outlinePath(p, rings) {
  p.setAttribute(
    "d",
    rings
      .map(
        (r) =>
          "M" +
          r
            .map((pt) => {
              if (PROJ.t <= 0) return pt[0] + "," + pt[1];
              const q = projBlend(
                pt[0],
                pt[1],
                (pt[0] - WLON[1]) / WLON[0],
                (pt[1] - WLON[3]) / WLON[2],
              );
              return q[0].toFixed(1) + "," + q[1].toFixed(1);
            })
            .join("L") +
          "Z",
      )
      .join(""),
  );
}
outlineLayer.style.display = "none";
svg.appendChild(outlineLayer);
// Historical context under the game's own marks (#51): the polities of the year the game is in,
// from the layer #43 derived and tools/build_borders.py rebuilt for the whole world. Fetched after
// the first paint, because the files are 254 KB and 77 KB gzipped and the map must not wait for
// them: until they land the map draws exactly as it did before. Nothing here is clickable, and it
// is added before the fog layer, so an unexplored hex stays unexplored and the player's own marks
// stay on top.
//
// Two treatments, because one does not work at both ends of the zoom. At globe scale a 1.2 degree
// polity edge is under a pixel and 8,153 separate shapes read as noise, so the world draws as one
// stronger tone over every documented polity: a player can tell at a glance which land the layer
// knows about. Down at the archipelago the fine file draws polity by polity in two alternating
// tones with edges, which is where a shared border has to read (#43). The change of treatment is a
// switch at a stated zoom, not a fade: a fade is a layer nobody notices is there.
const borderLayer = document.createElementNS(svgNS, "g");
borderLayer.setAttribute("pointer-events", "none");
// Named on the element so a check can find the layer without guessing at its position among the
// map's groups (bendang #9).
borderLayer.dataset.layer = "borders";
borderLayer.style.display = "none";
svg.appendChild(borderLayer);
const BORDER_TONES = ["#e6e1d4", "#d8d2c0"];
// The view is that many degrees of longitude wide before the fine file is used. The archipelago is
// about 55 degrees across; 70 leaves a margin so the fine layer is in place before the box's edge.
const BORDER_FINE_DEG = 70;
const borderState = { asked: {}, key: "" };
function bordersAt(y, global) {
  const B = globalThis[global];
  if (!B || !Array.isArray(B.polities)) return [];
  const out = [];
  for (const p of B.polities) if (p[1] <= y && y <= p[2]) out.push(p);
  return out;
}
// The last year the layer has a row for. Past it the map keeps drawing that year rather than going
// blank (#51): a game in the fictional era still needs to see where the polities are, and a blank
// map says "nothing was there", which the source does not say. The page states it in words.
function bordersLastYear(global) {
  const B = globalThis[global];
  if (!B || !Array.isArray(B.polities)) return null;
  let last = -Infinity;
  for (const p of B.polities) if (p[2] > last) last = p[2];
  return Number.isFinite(last) ? last : null;
}
function bordersEnsure(global, file) {
  if (borderState.asked[global]) return;
  borderState.asked[global] = true;
  const s = document.createElement("script");
  s.src = file;
  s.onload = function () {
    borderState.key = "";
    drawGame();
  };
  document.head.appendChild(s);
}
function bordersVisibleDegrees() {
  return WLON[0] ? VB_ID.w / WLON[0] : 360;
}
function borderPaths(ps, step) {
  const d = [];
  for (const p of ps)
    for (const ring of p[3]) {
      if (ring.length < 3) continue;
      let path = "";
      for (let k = 0; k < ring.length; k += step) {
        const q = projLL(ring[k][0], ring[k][1]);
        path += (k ? "L" : "M") + q[0].toFixed(1) + "," + q[1].toFixed(1);
      }
      d.push(path + "Z");
    }
  return d.join("");
}
function bordersPaint() {
  if (typeof G === "undefined" || !G.on || view !== "terrain") {
    borderLayer.style.display = "none";
    const off = document.getElementById("bordernote");
    if (off) off.style.display = "none";
    return;
  }
  const fine = bordersVisibleDegrees() <= BORDER_FINE_DEG;
  const tier = fine ? "fine" : "world";
  bordersEnsure(
    fine ? "BORDERS" : "BORDERS_WORLD",
    fine ? "data-borders.js" : "data-borders-world.js",
  );
  const y = Math.round(G.t);
  const file = fine ? "BORDERS" : "BORDERS_WORLD";
  const last = bordersLastYear(file);
  const yDoc = last == null ? y : Math.min(y, last);
  const note = document.getElementById("bordernote");
  if (note) {
    if (last != null && y > last) {
      note.textContent =
        "The source stops at " + last + ", so the map keeps drawing that year.";
      note.style.display = "";
    } else {
      note.style.display = "none";
    }
  }
  const key = tier + "|" + yDoc + "|" + PROJ.t.toFixed(3) + "|" + VB_ID.w;
  if (key === borderState.key) return;
  borderState.key = key;
  borderLayer.innerHTML = "";
  const ps = bordersAt(yDoc, file);
  if (!ps.length) {
    borderLayer.style.display = "none";
    return;
  }
  if (fine) {
    ps.forEach(function (p, i) {
      const d = borderPaths([p], 1);
      if (!d) return;
      const el = document.createElementNS(svgNS, "path");
      el.setAttribute("d", d);
      el.setAttribute("fill", BORDER_TONES[i % 2]);
      el.setAttribute("fill-opacity", "0.55");
      el.setAttribute("stroke", "#8d8471");
      el.setAttribute("stroke-opacity", "0.35");
      el.setAttribute("stroke-width", "0.5");
      borderLayer.appendChild(el);
    });
  } else {
    // One shape, every documented polity, in one stronger tone: at globe scale the point is which
    // land the layer knows, not which empire held it.
    const el = document.createElementNS(svgNS, "path");
    el.setAttribute("d", borderPaths(ps, 2));
    el.setAttribute("fill", "#b9ad8e");
    el.setAttribute("fill-opacity", "0.55");
    el.setAttribute("fill-rule", "evenodd");
    el.setAttribute("stroke", "#8d8471");
    el.setAttribute("stroke-opacity", "0.4");
    el.setAttribute("stroke-width", "0.6");
    borderLayer.appendChild(el);
  }
  borderLayer.style.display = "";
}
// Fog of war: one dark hex per Unknown hex over the terrain (events-fog.js owns the state).
const fogLayer = document.createElementNS(svgNS, "g");
fogLayer.setAttribute("pointer-events", "none");
fogLayer.style.display = "none";
svg.appendChild(fogLayer);
let fogEls = null,
  fogSeenVer = -1;
const MARKHX = [];
// Land that is in view and held by nobody carries its own wash, so "nobody holds this, it is
// open" cannot be mistaken for "you cannot see this yet" (Irvan, 21 Dec 2026). The terrain stays
// readable under it, and the same colour is what the 3D board paints.
const openLayer = document.createElementNS(svgNS, "g");
openLayer.setAttribute("pointer-events", "none");
openLayer.style.display = "none";
// Under the fog, never over it: fog is what the realm cannot see, and it has to stay on top.
svg.insertBefore(openLayer, fogLayer);
let openEls = null;
function openPaint() {
  if (typeof G === "undefined" || !G.on || view !== "terrain") {
    openLayer.style.display = "none";
    return;
  }
  if (!openEls) {
    openEls = [];
    for (let i = 0; i < HEXES.length; i++) {
      if (TERRAIN.charCodeAt(i) - 97 === WATER_CLASS) {
        openEls.push(null);
        continue;
      }
      const u = document.createElementNS(svgNS, "use");
      u.setAttribute("href", "#hexcell");
      u.setAttribute("x", HEXES[i][0]);
      u.setAttribute("y", HEXES[i][1]);
      u.style.fill = OPEN_LAND;
      u.style.opacity = String(OPEN_LAND_ALPHA);
      openLayer.appendChild(u);
      openEls.push(u);
    }
  }
  openLayer.style.display = "";
}
function fogPaint() {
  openPaint();
  if (typeof fogActive !== "function" || !fogActive() || view !== "terrain") {
    fogLayer.style.display = "none";
    return;
  }
  fogEnsure();
  if (!fogEls) {
    fogEls = [];
    for (let i = 0; i < HEXES.length; i++) {
      const u = document.createElementNS(svgNS, "use");
      u.setAttribute("href", "#hexcell");
      u.setAttribute("x", HEXES[i][0]);
      u.setAttribute("y", HEXES[i][1]);
      u.style.fill = FOG_HEX;
      fogLayer.appendChild(u);
      fogEls.push(u);
    }
  }
  fogLayer.style.display = "";
  if (fogSeenVer === fogVer) return;
  fogSeenVer = fogVer;
  for (let i = 0; i < HEXES.length; i++)
    fogEls[i].style.display = G.fog.charAt(i) === "0" ? "" : "none";
}
function fogProvUnknown() {
  const s = new Set();
  if (typeof fogActive === "function" && fogActive()) {
    fogEnsure();
    for (let i = 0; i < HEXES.length; i++)
      if (G.fog.charAt(i) === "0") s.add(provNames[HEXES[i][2]]);
  }
  return s;
}
document.getElementById("map").appendChild(svg);
const mapBox = document.getElementById("map");
const zoomCtl = document.createElement("div");
zoomCtl.className = "zoomctl";
zoomCtl.innerHTML =
  "<button type='button' class='gameonly' id='zsave' " +
  "title='Save game: download a save file (the game also " +
  "auto-saves in this browser)'>Save</button><button " +
  "type='button' id='zload' title='Load a saved game from a " +
  "save file'>Load</button><button type='button' " +
  "class='gameonly' id='zend' title='End game'>End " +
  "game</button>";
document.querySelector("#maptop nav").appendChild(zoomCtl);
const VB0 = { x: -170, y: -330, w: 1670, h: 890 };
let vw = VB0.w,
  cx = VB0.x + VB0.w / 2,
  cy = VB0.y + VB0.h / 2;
// Country names: about 11 px on screen, none in the fictional era, and a name that would touch a
// bigger country's name or a place label is hidden.
// This guard is declared up here, not beside the label code below, because the page's first
// onResize() runs at load and reaches worldLabelsFit through applyVB: declared lower down it is
// still in its temporal dead zone at that first fit, and the page puts "Cannot access 'wlPend'"
// on the status line where a player reads it (harness: a reload with the autosave in place).
let wlPend = false;
function applyVB() {
  const r = mapBox.getBoundingClientRect();
  if (!r.width || !r.height) return;
  vw = Math.min(VB0.w, Math.max(80, vw));
  const h = (vw * r.height) / r.width,
    hw = vw / 2,
    hh = h / 2;
  // the map repeats east, so it pans freely
  if (worldOn) cx = Math.min(WORLD_X1 - hw, Math.max(WORLD_X0 + hw, cx));
  else
    cx =
      vw >= VB0.w
        ? VB0.x + VB0.w / 2
        : Math.min(VB0.x + VB0.w - hw, Math.max(VB0.x + hw, cx));
  cy =
    h >= VB0.h
      ? VB0.y + VB0.h / 2
      : Math.min(VB0.y + VB0.h - hh, Math.max(VB0.y + hh, cy));
  svg.setAttribute(
    "viewBox",
    (cx - hw).toFixed(1) +
      " " +
      (cy - hh).toFixed(1) +
      " " +
      vw.toFixed(1) +
      " " +
      h.toFixed(1),
  );
  try {
    drawStart();
  } catch (err) {
    G.note = "The map could not draw its start: " + err.message;
  }
  try {
    worldLabelsFit();
  } catch (err) {
    G.note = "The world labels could not be fitted: " + err.message;
  }
}
// The fictional era shows the whole world (Irvan, 5 Dec: "full world on map ... in fictional era").
const VB_ID = { x: VB0.x, y: VB0.y, w: VB0.w, h: VB0.h };
// 180 W to 540 E
var WORLD_X0 = WLON[1] - 180 * WLON[0],
  WORLD_X1 = WLON[1] + 540 * WLON[0];
const VB_WORLD = { x: -4176, y: -1900, w: 9400, h: 4100 }; // Indonesia (115 E) in the middle
var worldOn = false;
function worldSync() {
  const want = !!(G.on && G.fic);
  if (want === worldOn) return;
  worldOn = want;
  // The world map is drawn only in the fictional era, and that is the only era with names out there
  // (#7): the table is fetched now, once, rather than at load.
  if (want && typeof worldNamesLoad === "function") worldNamesLoad();
  Object.assign(VB0, want ? VB_WORLD : VB_ID);
  for (const r of svg.querySelectorAll(".vbgrid"))
    r.style.display = want ? "none" : "";
  vw = VB0.w;
  cx = VB0.x + VB0.w / 2;
  cy = VB0.y + VB0.h / 2;
  applyVB();
}
window.bendangPan = {
  get: () => [cx, cy, vw],
  set: (x, y, w) => {
    cx = x;
    cy = y;
    vw = w;
    applyVB();
  },
};
// --- deep-zoom azimuthal blend (whole-world view only) ---
// Past ~2x zoom the flat projection bends toward an azimuthal equidistant one
// centred on whatever the player is looking at; past ~4x it is fully azimuthal.
// HEXES coordinates are rewritten in place from the HEXB base copy, so taps,
// routes, rails and labels all keep agreeing without call-site changes.
const HEXB = HEXES.map((h) => [h[0], h[1]]);
const R2D = Math.PI / 180;
function aziXY(lon, lat) {
  const lo = (lon - PROJ.lon0) * R2D,
    la = lat * R2D,
    la0 = PROJ.lat0 * R2D;
  const cl = Math.cos(la);
  const cc = Math.sin(la0) * Math.sin(la) + Math.cos(la0) * cl * Math.cos(lo);
  const c = Math.acos(Math.max(-1, Math.min(1, cc)));
  const k = c < 1e-9 ? 1 : c / Math.sin(c);
  return [
    PROJ.cx0 + (k * cl * Math.sin(lo) * WLON[0]) / R2D,
    PROJ.cy0 +
      (k *
        (Math.cos(la0) * Math.sin(la) - Math.sin(la0) * cl * Math.cos(lo)) *
        WLON[2]) /
        R2D,
  ];
}
function projBlend(bx, by, lon, lat) {
  const a = aziXY(lon, lat),
    t = PROJ.t;
  return [bx + (a[0] - bx) * t, by + (a[1] - by) * t];
}
function projLL(lon, lat) {
  if (PROJ.t <= 0) return ll2xy(lon, lat);
  const b = ll2xy(lon, lat);
  return projBlend(b[0], b[1], lon, lat);
}
// Where a world tile is drawn: its latitude and longitude through the same projection the hexes use,
// so at the deep-zoom blend a town on a world tile stays on its tile (#7). nodeXY is the flat
// position, which is right for the core's routes and wrong once the map bends.
function tileXY(i) {
  const p = WR.pos(i);
  return projLL(p[1], p[0]);
}
function reprojApply() {
  if (wpEl) {
    const wd = worldLandD();
    wpEl.setAttribute("d", wd);
    landGridEl.setAttribute("d", wd);
  }
  for (let i = 0; i < HEXES.length; i++) {
    let x = HEXB[i][0],
      y = HEXB[i][1];
    if (PROJ.t > 0) {
      const q = projBlend(
        x,
        y,
        (x - WLON[1]) / WLON[0],
        (y - WLON[3]) / WLON[2],
      );
      x = q[0];
      y = q[1];
    }
    HEXES[i][0] = x;
    HEXES[i][1] = y;
    hexEls[i].setAttribute("x", x);
    hexEls[i].setAttribute("y", y);
    if (fogEls) {
      fogEls[i].setAttribute("x", x);
      fogEls[i].setAttribute("y", y);
    }
    if (openEls && openEls[i]) {
      openEls[i].setAttribute("x", x);
      openEls[i].setAttribute("y", y);
    }
  }
  for (const [pl, str] of riverEls) riverPath(pl, str);
  for (const [p, rings] of outlineEls) outlinePath(p, rings);
  for (const [t, lo, la] of worldLabelEls) {
    const q = projLL(lo, la);
    t.setAttribute("x", q[0]);
    t.setAttribute("y", q[1]);
  }
  try {
    if (G.on) drawGame();
  } catch (err) {
    G.note = "The game could not be drawn: " + err.message;
  }
}
let projT = 0;
function reproj() {
  if (!worldOn) {
    if (PROJ.t > 0) {
      PROJ.t = 0;
      reprojApply();
    }
    return;
  }
  const z = VB_WORLD.w / vw;
  let t = z <= 2 ? 0 : z >= 4 ? 1 : (z - 2) / 2;
  t = t * t * (3 - 2 * t);
  const lon0 = (cx - WLON[1]) / WLON[0];
  const lat0 = Math.max(-80, Math.min(80, (cy - WLON[3]) / WLON[2]));
  if (
    Math.abs(t - PROJ.t) < 0.004 &&
    (t === 0 ||
      (Math.abs(lon0 - PROJ.lon0) < 0.5 && Math.abs(lat0 - PROJ.lat0) < 0.5))
  )
    return;
  PROJ.t = t;
  PROJ.lon0 = lon0;
  PROJ.lat0 = lat0;
  PROJ.cx0 = cx;
  PROJ.cy0 = cy;
  reprojApply();
}
function reprojSoon() {
  if (pts.size > 0) return; // mid-gesture: pointerup reprojects
  clearTimeout(projT);
  projT = setTimeout(reproj, 120);
}
function defaultView() {
  vw = VB0.w;
  cx = VB0.x + VB0.w / 2;
  cy = VB0.y + VB0.h / 2;
}
function pinchDist() {
  const a = [...pts.values()];
  return Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
}
svg.addEventListener("pointerdown", (e) => {
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  moved = 0;
  pinchD = pts.size === 2 ? pinchDist() : 0;
});
svg.addEventListener("pointermove", (e) => {
  if (!pts.has(e.pointerId)) return;
  const prev = pts.get(e.pointerId);
  pts.set(e.pointerId, [e.clientX, e.clientY]);
  const r = mapBox.getBoundingClientRect();
  if (pts.size === 1) {
    const h = (vw * r.height) / r.width;
    cx -= ((e.clientX - prev[0]) / r.width) * vw;
    cy -= ((e.clientY - prev[1]) / r.height) * h;
    applyVB();
  } else if (pts.size === 2) {
    const d = pinchDist();
    if (pinchD > 0 && d > 0) {
      vw *= pinchD / d;
      applyVB();
    }
    pinchD = d;
  }
  moved += Math.abs(e.clientX - prev[0]) + Math.abs(e.clientY - prev[1]);
  if (moved > 6) {
    try {
      svg.setPointerCapture(e.pointerId);
    } catch (err) {
      // A refused capture is survivable: the drag carries on without it, and the bar says so.
      G.note = "The map could not take the pointer: " + err.message;
    }
  }
});
const endPt = (e) => {
  pts.delete(e.pointerId);
  if (pts.size < 2) pinchD = 0;
  if (pts.size === 0) reproj();
};
svg.addEventListener("pointerup", endPt);
svg.addEventListener("pointercancel", endPt);
mapBox.addEventListener(
  "click",
  (e) => {
    if (moved > 8) {
      e.stopPropagation();
      e.preventDefault();
    }
    moved = 0;
  },
  true,
);
const origApplyVB = applyVB;
window.applyVB = function () {
  origApplyVB();
  reprojSoon();
  try {
    if (G.on) drawGame();
  } catch (err) {
    G.note = "The game could not be drawn: " + err.message;
  }
};
function zoomAt(px, py, f) {
  const r = mapBox.getBoundingClientRect();
  const h = (vw * r.height) / r.width;
  const sx = cx - vw / 2 + (px / r.width) * vw,
    sy = cy - h / 2 + (py / r.height) * h;
  vw *= f;
  cx = sx + (cx - sx) * f;
  cy = sy + (cy - sy) * f;
  applyVB();
}
svg.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const r = mapBox.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY > 0 ? 1.2 : 1 / 1.2);
  },
  { passive: false },
);
function cityHexes() {
  const a = [];
  if (fogActive() && G.fog) {
    // the opened part of the map counts too, as its four corners
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9;
    for (let i = 0; i < HEXES.length; i++)
      if (G.fog.charAt(i) !== "0") {
        const h = HEXES[i];
        x0 = Math.min(x0, h[0]);
        x1 = Math.max(x1, h[0]);
        y0 = Math.min(y0, h[1]);
        y1 = Math.max(y1, h[1]);
      }
    if (x0 < 1e9) a.push([x0, y0], [x1, y1]);
  }
  if (G.cities)
    for (const c of G.cities)
      if (c.hex != null && HEXES[c.hex]) a.push(HEXES[c.hex]);
  if (G.cities && G.k != null)
    for (const c of G.cities)
      if (c.hex == null) {
        const st = KINGDOMS[G.k].sites[c.name];
        if (Array.isArray(st)) a.push(projLL(st[0], st[1]));
      }
  if (G.units)
    for (const u of G.units) {
      if (u.path && u.cum) unitPlace(u);
      if (u.x != null) a.push([u.x, u.y]);
      else if (u.hex != null && HEXES[u.hex]) a.push(HEXES[u.hex]);
    }
  return a;
}
function fitCities() {
  const a = cityHexes();
  if (!a.length) return;
  const r = mapBox.getBoundingClientRect();
  if (!r.width) return;
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const h of a) {
    x0 = Math.min(x0, h[0]);
    x1 = Math.max(x1, h[0]);
    y0 = Math.min(y0, h[1]);
    y1 = Math.max(y1, h[1]);
  }
  y0 -= Math.max(6, (y1 - y0) * 0.06);
  if (G.on && G.era && G.era !== "early") {
    const w =
      G.era === "colonial"
        ? Math.min(1, Math.max(0, (G.t - 1602) / (1945.62 - 1602)))
        : 1;
    x0 += (VB0.x - x0) * w;
    x1 += (VB0.x + VB0.w - x1) * w;
    y0 += (VB0.y - y0) * w;
    y1 += (VB0.y + VB0.h - y1) * w;
  }
  vw = Math.max(
    80,
    (x1 - x0) * 1.6 + 20,
    (((y1 - y0) * 1.6 + 20) * r.width) / r.height,
  );
  cx = (x0 + x1) / 2;
  cy = (y0 + y1) / 2;
  applyVB();
}
function ensureVisible() {
  if (worldOn) return; // the whole-world view is the player's to pan
  const a = cityHexes();
  const r = mapBox.getBoundingClientRect();
  if (!a.length || !r.width) return;
  const h = (vw * r.height) / r.width,
    m = vw * 0.06;
  const out = a.some(
    (p) =>
      p[0] < cx - vw / 2 + m ||
      p[0] > cx + vw / 2 - m ||
      p[1] < cy - h / 2 + m + vw * 0.02 ||
      p[1] > cy + h / 2 - m,
  );
  if (out) fitCities();
}
let wasNarrow = null;
function onResize() {
  const narrow = matchMedia("(max-width: 650px)").matches;
  if (narrow !== wasNarrow) {
    wasNarrow = narrow;
    defaultView();
  }
  applyVB();
}
if (window.ResizeObserver) new ResizeObserver(onResize).observe(mapBox);
window.addEventListener("resize", onResize);
window.addEventListener("load", onResize);

let lens = "pop";

function breaksFor(key) {
  const vals = Object.values(DATA)
    .map((d) => d[key])
    .sort((a, b) => a - b);
  const b = [];
  for (let i = 1; i < 5; i++) b.push(vals[Math.floor((vals.length * i) / 5)]);
  return b;
}
const BREAKS = {
  pop: breaksFor("pop"),
  area: breaksFor("area"),
  density: breaksFor("density"),
  gold: breaksFor("gold"),
};

function colorFor(key, v) {
  const b = BREAKS[key];
  let i = 0;
  while (i < 4 && v >= b[i]) i++;
  return STEPS[key][i];
}

function paint() {
  if (view === "reg") {
    if (regLayer) regPaint();
    return;
  }
  if (view === "prov") {
    const fu = fogProvUnknown();
    for (const [name, el] of Object.entries(byName)) {
      if (fu.has(name)) {
        el.style.fill = "none";
        el.style.stroke = "#8b9794";
        el.style.strokeWidth = "1";
      } else {
        el.style.fill = colorFor(lens, DATA[name][lens]);
        el.style.stroke = "";
      }
    }
  } else if (view === "terrain") {
    for (const u of hexEls) {
      u.style.fill = TCOLOR[TERRAIN.charCodeAt(+u.dataset.i) - 97];
      u.style.stroke = "";
    }
    {
      const _lg = document.getElementById("legend");
      if (_lg)
        _lg.innerHTML =
          "<strong style='width:100%'>Terrain (25 km hex; elevation: " +
          "Mapzen terrain tiles on AWS (USGS SRTM and GMTED2010, NOAA ETOPO1); land cover: ESA " +
          "WorldCover 2021, CC BY 4.0)</strong>" +
          TCLASS.map(
            (n, i) =>
              "<span><span class='sw' style='background:" +
              TCOLOR[i] +
              "'></span> " +
              n +
              "</span>",
          ).join("") +
          "<span style='width:100%'>Classes are rules over per-hex " +
          "samples: mountain = mean elevation 1,500 m or more, hills = " +
          "600 m or more; otherwise the dominant land cover. Crop " +
          "field = cropland below 100 m mean elevation (WorldCover has " +
          "no rice-field class, so this is a rule of thumb and " +
          "unverified; upland and dryland crops stay cropland). " +
          "WorldCover counts tree gardens as tree cover, so Java still " +
          "reads greener than its farmland suggests. (c) ESA " +
          "WorldCover project / Contains modified Copernicus Sentinel " +
          "data (2021) processed by ESA WorldCover consortium.</span>" +
          "<span style='width:100%'>In play, pale land is in view with no holder shown. " +
          "Dark land is still unseen.</span>";
    }
    return;
  } else {
    const fa = typeof fogActive === "function" && fogActive();
    if (fa) fogEnsure();
    for (const u of hexEls) {
      if (fa && G.fog.charAt(+u.dataset.i) === "0") {
        u.style.fill = "none";
        u.style.stroke = "#8b9794";
        u.style.strokeWidth = "0.8";
      } else {
        u.style.fill = colorFor(lens, DATA[provNames[u.dataset.prov]][lens]);
        u.style.stroke = "";
      }
    }
  }
  const L = LENSES[lens];
  const b = BREAKS[lens];
  const ranges = [
    [null, b[0]],
    [b[0], b[1]],
    [b[1], b[2]],
    [b[2], b[3]],
    [b[3], null],
  ];
  {
    const _lg = document.getElementById("legend");
    if (_lg)
      _lg.innerHTML =
        "<strong style='width:100%'>" +
        L.label +
        "</strong>" +
        ranges
          .map((r, i) => {
            const txt =
              r[0] === null
                ? "< " + L.fmt(r[1])
                : r[1] === null
                  ? "≥ " + L.fmt(r[0])
                  : L.fmt(r[0]) + " – " + L.fmt(r[1]);
            return (
              "<span><span class='sw' style='background:" +
              STEPS[lens][i] +
              "'></span> " +
              txt +
              "</span>"
            );
          })
          .join("");
  }
}

const REGLENS = {
  regency: "area",
  "regency-pop": "pop",
  "regency-gold": "gold",
};
let view = "terrain";
const PARAMS = new URLSearchParams(location.search);
const EMBED = PARAMS.get("embed") === "1";
if (EMBED) {
  document.body.classList.add("embed");
  const rv = PARAMS.get("view");
  if (rv && rv !== "terrain" && LENSES[rv]) {
    view = "hex";
    lens = rv;
  }
  if (rv && rv.indexOf("regency") === 0) {
    view = "reg";
    lens = REGLENS[rv] || "area";
  }
}
// Regency view (embed only): 514 regency outlines coloured by land area, population or money,
// quintile breaks over the regencies that have a figure. The data file loads only for this view.
const REGCOL = { area: 2, pop: 4, gold: 5 },
  REGNOTE = {
    area:
      "Land area of each regency (kabupaten and kota; boundaries from BIG data via an " +
      "MIT-licensed GeoJSON)",
    pop:
      "Population of each regency (Kemendagri administrative data, Kepmendagri 2025; not the " +
      "BPS estimate the province view uses)",
    gold: "Money of each regency (BPS regency PDRB 2024, trillion Rp; the province view uses 2025)",
  };
let regLayer = null,
  regBreaks = null;
function regDraw() {
  if (regLayer || typeof REGENCY === "undefined") return;
  regLayer = document.createElementNS(svgNS, "g");
  regBreaks = {};
  for (const k of ["area", "pop", "gold"]) {
    const v = REGENCY.map((r) => r[REGCOL[k]])
      .filter((x) => x != null)
      .sort((a, b) => Number(a) - Number(b));
    regBreaks[k] = v.length
      ? [1, 2, 3, 4].map((i) => v[Math.floor((v.length * i) / 5)])
      : null;
  }
  REGENCY.forEach((r) => {
    const el = document.createElementNS(svgNS, "path");
    el.setAttribute("d", r[3]);
    el.setAttribute("fill-rule", "evenodd");
    el.style.stroke = "#fff";
    el.style.strokeWidth = "0.25";
    el.__r = r;
    const t = document.createElementNS(svgNS, "title");
    t.textContent =
      r[0] +
      ", " +
      r[1] +
      ": " +
      Math.round(Number(r[2])).toLocaleString("en-US") +
      " km²";
    el.appendChild(t);
    regLayer.appendChild(el);
  });
  svg.appendChild(regLayer);
}
function regPaint() {
  const k = lens,
    b = regBreaks && regBreaks[k],
    c = REGCOL[k];
  for (const el of regLayer.children) {
    const v = el.__r[c];
    let i = 0;
    if (v == null || !b) {
      el.style.fill = "#e4e1da";
      continue;
    }
    while (i < 4 && v >= b[i]) i++;
    el.style.fill = STEPS[k][i];
  }
  const _lg = document.getElementById("legend");
  if (_lg && b) {
    const f = LENSES[k].fmt;
    _lg.innerHTML =
      "<strong style='width:100%'>" +
      REGNOTE[k] +
      "</strong>" +
      [
        "< " + f(b[0]),
        f(b[0]) + " – " + f(b[1]),
        f(b[1]) + " – " + f(b[2]),
        f(b[2]) + " – " + f(b[3]),
        "≥ " + f(b[3]),
      ]
        .map(
          (t, i) =>
            "<span><span class='sw' " +
            "style='background:" +
            STEPS[k][i] +
            "'></span> " +
            t +
            "</span>",
        )
        .join("");
  }
}
// One load in flight at a time: a second call before the first script has run appends it again,
// and the second copy throws "Identifier 'REGENCY_MISSING' has already been declared", which the
// property-based run over the site found on 26 December 2026 by clicking into the regency view
// twice in a row. The flag goes back to false in onload, so a script that never loaded is tried
// again on the next switch rather than leaving the view empty for good.
let regLoading = false;
function regLoad() {
  if (typeof REGENCY !== "undefined") {
    regDraw();
    return;
  }
  if (regLoading) return;
  regLoading = true;
  const sc = document.createElement("script");
  sc.src = "data-regency.js";
  sc.onload = () => {
    regLoading = false;
    regDraw();
    applyView();
  };
  document.head.appendChild(sc);
}
function applyView() {
  const pv = view === "prov",
    rg = view === "reg";
  for (const el of Object.values(byName)) el.style.display = pv ? "" : "none";
  hexLayer.style.display = !pv && !rg ? "" : "none";
  riverLayer.style.display = !pv && !rg ? "" : "none";
  outlineLayer.style.display = !pv && !rg ? "" : "none";
  if (rg) regLoad();
  if (regLayer) regLayer.style.display = rg ? "" : "none";
  paint();
  fogPaint();
}
applyView();
{
  const s3 = document.createElement("script");
  s3.src = "view-3d.js";
  document.body.appendChild(s3);
}

// --- Game layer: v0.4 minimal loop ---
function nextCityName(hex) {
  const K = KINGDOMS[G.k];
  const used = G.cities.map((c) => c.name);
  if (hex != null)
    for (const nm of K.cities)
      if (!used.includes(nm) && K.sites[nm] === hex) return nm;
  for (const nm of K.cities) if (!used.includes(nm)) return nm;
  return K.cap + " " + (G.cities.length + 1);
}
function adjustBudget(key, d) {
  const B = G.budget;
  if (d > 0) {
    let src = null;
    for (const k in B)
      if (k !== key && B[k] >= 10 && (src == null || B[k] > B[src])) src = k;
    if (src == null) return;
    B[src] -= 10;
    B[key] += 10;
  } else {
    if (key === "keep" || B[key] < 10) return;
    B[key] -= 10;
    B.keep += 10;
  }
  saveGame();
}
const WORLD_D =
  "M6.0,188.9L5.7,189.5L5.4,190.0L3.0,189.8L0.6,189.9L-0.8,189.5L-1.4,189.2L1.1,189.2L3.5,189" +
  ".3L4.3,188.9L4.9,188.5L6.0,188.9ZM-104.7,188.3L-106.8,188.5L-108.3,188.1L-108.9,187.7L-109" +
  ".0,187.6L-109.7,187.3L-109.0,186.9L-106.9,187.1L-105.8,187.4L-105.0,187.8L-104.7,188.3ZM22" +
  ".1,186.7L23.4,187.2L23.9,187.9L24.0,188.4L24.1,188.9L22.4,189.3L20.5,189.5L18.5,189.8L16.1" +
  ",190.0L13.5,190.0L12.0,189.6L12.2,189.1L14.6,188.8L15.6,188.5L16.3,188.0L16.8,187.6L17.4,1" +
  "87.2L18.2,186.7L18.7,186.7L20.4,186.5L22.1,186.7ZM-62.5,181.7L-61.0,181.8L-59.7,181.6L-60." +
  "3,182.0L-61.4,182.3L-62.9,182.2L-64.0,181.8L-63.8,181.5L-62.5,181.7ZM-67.3,181.6L-65.6,182" +
  ".1L-66.2,182.0L-67.7,181.9L-69.2,181.6L-68.4,181.4L-67.3,181.6ZM-37.8,179.9L-36.5,180.1L-3" +
  "5.3,179.9L-34.7,180.6L-35.5,180.5L-36.9,180.5L-38.3,180.5L-39.8,180.6L-40.9,180.3L-41.5,17" +
  "9.9L-40.8,179.7L-39.4,179.8L-37.8,179.9ZM-3.8,178.8L-3.7,179.3L-3.9,179.8L-4.2,180.2L-5.5," +
  "180.3L-6.8,180.6L-8.2,180.5L-7.7,180.1L-9.0,180.3L-10.2,180.4L-11.1,180.1L-11.1,179.6L-9.9" +
  ",179.2L-9.1,179.1L-7.9,179.1L-7.5,178.5L-7.5,178.1L-7.5,177.2L-6.9,176.7L-5.8,176.5L-5.2,1" +
  "76.9L-5.0,177.4L-4.5,177.9L-4.1,178.3L-3.8,178.8ZM7.1,171.3L6.6,171.5L5.8,171.3L4.9,171.5L" +
  "4.1,171.7L3.3,172.0L2.8,172.3L2.6,172.8L2.7,173.2L3.2,173.5L2.4,173.8L1.4,173.9L0.8,174.3L" +
  "0.1,174.6L-0.6,175.1L-0.7,175.5L-0.3,176.0L0.2,176.3L1.2,176.6L2.0,176.9L2.5,177.4L2.7,177" +
  ".8L3.0,178.2L3.5,178.6L3.9,179.0L4.0,180.0L4.4,180.4L4.4,180.9L4.8,181.3L4.6,181.9L4.0,182" +
  ".3L3.4,182.7L1.9,182.9L1.4,183.3L0.7,183.6L-1.0,184.0L-2.4,184.2L-3.8,184.5L-5.3,184.7L-6." +
  "2,185.1L-8.0,185.2L-10.0,185.1L-11.7,185.2L-13.6,185.2L-13.3,185.7L-11.6,185.9L-10.3,186.2" +
  "L-9.6,186.6L-10.9,186.9L-12.8,186.8L-14.4,187.1L-14.4,187.5L-14.5,188.0L-13.2,188.3L-12.9," +
  "188.8L-11.5,189.2L-9.2,189.4L-7.2,189.7L-5.6,190.0L-3.5,190.4L-0.8,190.5L1.9,190.8L3.8,191" +
  ".2L5.9,191.5L7.0,192.1L7.5,192.5L8.9,192.1L10.7,191.7L12.6,191.4L15.0,191.1L16.9,190.8L19." +
  "7,190.8L22.4,190.9L24.7,191.2L25.4,190.7L26.9,190.4L29.7,190.4L31.9,190.1L34.0,189.9L36.3," +
  "189.7L38.8,189.5L40.5,189.3L39.7,188.9L39.2,188.5L39.2,188.1L37.1,188.1L34.8,188.3L32.6,18" +
  "8.3L32.3,187.9L32.5,187.0L33.0,186.8L34.6,186.5L36.4,186.3L37.8,186.0L39.1,185.6L40.1,185." +
  "2L41.7,185.0L43.2,184.8L43.9,184.8L45.6,184.7L47.3,184.6L48.6,184.3L50.0,184.1L51.2,183.8L" +
  "52.8,183.5L53.7,183.1L54.8,182.8L55.1,182.3L53.9,182.1L54.3,181.6L55.1,181.3L56.2,181.1L57" +
  ".4,180.8L58.6,180.4L59.4,180.0L60.0,179.5L60.8,179.2L62.1,179.2L62.7,179.6L64.0,179.7L64.0" +
  ",179.2L64.6,178.8L65.8,178.9L66.1,179.3L67.4,179.4L68.8,179.2L70.2,179.1L71.5,179.1L72.0,1" +
  "79.6L73.2,179.2L74.3,179.0L75.6,178.9L76.8,178.7L78.0,178.5L79.2,178.3L80.2,178.1L80.8,177" +
  ".7L81.7,177.9L82.8,177.8L83.6,178.3L84.2,178.7L85.5,178.5L86.0,178.1L87.1,177.7L88.6,177.8" +
  "L89.0,178.2L89.9,177.8L91.1,177.7L92.4,177.6L93.6,177.7L94.9,177.8L96.1,177.9L96.6,178.2L9" +
  "7.3,178.6L98.5,178.4L99.8,178.3L101.1,178.3L102.3,178.3L103.4,178.1L104.6,178.0L105.6,177." +
  "7L106.6,177.5L107.8,177.4L108.6,177.1L109.2,176.5L109.9,176.1L111.0,176.3L111.4,176.7L112." +
  "4,176.9L113.6,176.9L114.3,177.2L115.2,177.5L116.3,177.3L116.7,176.8L117.7,176.6L118.8,176." +
  "2L119.9,176.1L121.2,175.9L122.1,175.6L123.0,175.4L123.9,175.1L124.9,175.2L125.9,174.9L126." +
  "7,174.5L127.7,174.6L128.6,174.3L128.8,173.9L129.8,173.6L130.7,173.4L131.8,173.2L132.8,173." +
  "1L133.8,173.2L134.8,173.3L135.7,173.6L135.8,174.1L136.8,174.5L137.5,174.8L138.8,174.9L139." +
  "6,175.2L140.5,175.5L141.5,175.6L142.4,175.4L143.4,174.9L144.4,175.1L145.5,175.3L146.6,175." +
  "4L147.7,175.5L148.8,175.5L149.7,176.6L149.6,176.9L149.5,177.4L148.4,177.7L147.6,178.1L147." +
  "7,178.6L149.0,178.5L148.8,179.0L148.2,179.4L147.7,179.8L148.6,180.2L149.9,180.3L151.1,180." +
  "1L151.7,179.7L152.1,179.2L152.7,178.9L153.4,178.6L153.7,178.2L154.3,177.6L155.0,177.5L156." +
  "3,177.5L157.4,177.4L158.5,177.2L159.0,176.7L159.4,176.3L160.1,175.9L161.2,175.6L162.2,175." +
  "4L162.8,175.0L163.4,174.9L164.2,174.7L165.3,174.8L166.3,174.7L167.4,174.5L168.6,174.6L169." +
  "4,174.3L170.0,173.6L170.4,173.9L170.9,174.4L171.9,174.6L172.9,174.7L174.0,174.6L175.1,174." +
  "7L176.2,174.7L176.9,174.6L177.8,174.6L178.6,174.9L179.6,174.7L180.8,174.7L181.9,174.6L183." +
  "0,174.7L183.8,174.4L184.3,174.0L185.1,173.7L186.5,172.8L187.2,173.0L188.0,173.3L188.8,173." +
  "7L190.2,174.4L191.3,174.4L192.3,174.4L193.5,174.3L194.7,174.1L195.6,173.8L196.4,173.5L197." +
  "6,173.4L198.4,173.2L199.3,173.4L199.9,173.8L200.7,174.1L201.9,174.1L202.6,174.4L204.0,174." +
  "6L205.4,174.7L206.5,174.7L207.4,174.3L208.1,174.0L209.1,173.9L210.1,174.0L211.3,174.1L212." +
  "3,174.0L213.3,174.0L214.3,174.1L215.3,174.2L216.3,174.0L217.5,173.8L218.7,173.8L219.9,173." +
  "8L221.0,173.7L222.0,173.6L222.3,173.0L222.3,172.6L223.0,172.9L223.2,173.4L223.6,173.8L224." +
  "0,174.2L225.0,174.4L226.2,174.3L227.7,174.3L228.7,174.2L230.1,174.2L231.2,174.2L232.6,174." +
  "3L233.9,174.4L234.7,174.7L234.4,175.1L235.2,175.4L236.4,175.7L237.6,176.0L239.0,176.2L240." +
  "5,176.4L241.7,176.5L242.9,176.5L243.6,176.2L244.6,176.5L245.5,176.8L246.5,177.1L247.8,177." +
  "2L249.1,177.3L249.6,177.8L250.9,178.0L251.7,178.4L253.0,178.6L254.3,178.6L255.5,178.6L256." +
  "8,178.6L258.1,178.7L259.4,178.9L260.5,179.1L261.7,179.3L262.5,179.7L262.3,180.1L261.7,180." +
  "5L261.2,181.0L260.8,181.4L260.3,181.8L258.9,182.0L258.2,182.4L256.8,182.6L256.3,183.1L255." +
  "5,183.5L254.7,183.8L254.2,184.3L254.0,184.7L253.9,185.2L253.9,185.6L254.5,186.1L254.7,186." +
  "5L255.3,186.9L257.3,187.0L257.8,187.5L255.8,187.7L254.1,187.9L252.0,188.0L251.0,188.6L250." +
  "8,189.1L250.4,189.5L249.8,189.9L251.2,190.3L251.8,190.8L252.8,191.2L254.1,191.6L255.7,191." +
  "9L257.3,192.2L259.9,192.6L260.4,193.1L263.6,193.4L263.9,193.5L264.7,193.8L267.8,193.5L270." +
  "3,193.9L272.2,194.1L272.2,200.0L-127.8,200.0L-127.8,194.1L-127.7,194.1L-126.7,193.5L-124.7" +
  ",193.8L-124.6,193.8L-124.3,193.7L-123.9,193.6L-123.6,193.5L-123.4,193.4L-123.3,193.4L-123." +
  "1,193.5L-121.5,193.9L-120.1,193.5L-119.9,193.4L-116.6,193.2L-115.6,193.5L-115.0,193.6L-113" +
  ".4,194.0L-110.2,194.3L-107.7,194.6L-103.4,194.9L-100.2,194.6L-95.5,194.8L-92.8,195.1L-89.9" +
  ",194.8L-86.8,194.5L-86.5,194.0L-90.9,193.9L-94.5,193.7L-95.4,193.2L-98.4,193.0L-98.2,192.5" +
  "L-97.8,192.0L-97.4,191.6L-97.6,191.2L-99.5,190.9L-100.3,190.5L-102.0,190.1L-99.3,190.2L-96" +
  ".8,190.0L-95.2,190.4L-93.2,190.0L-91.4,189.6L-90.5,189.3L-90.9,188.8L-92.3,188.5L-93.9,188" +
  ".2L-96.2,188.1L-98.2,188.0L-100.4,187.8L-101.1,187.4L-102.5,187.1L-103.4,186.7L-103.7,185." +
  "4L-103.2,185.5L-102.2,185.9L-100.4,185.8L-98.6,185.6L-97.7,186.1L-95.9,186.0L-94.4,185.8L-" +
  "93.1,185.5L-91.8,185.1L-90.1,185.0L-90.2,184.6L-90.6,184.1L-90.2,183.8L-88.8,183.6L-88.1,1" +
  "83.9L-86.4,183.7L-85.2,183.4L-83.6,183.4L-82.1,183.3L-80.6,183.0L-79.4,182.8L-78.0,182.6L-" +
  "77.1,182.6L-76.4,182.7L-74.7,182.6L-73.3,182.8L-71.7,182.7L-70.3,182.6L-68.8,182.7L-67.1,1" +
  "82.8L-65.6,182.8L-64.0,182.8L-62.3,182.8L-60.8,182.8L-59.6,182.4L-58.3,182.3L-56.9,182.5L-" +
  "55.6,182.3L-54.4,181.9L-53.7,182.3L-53.3,182.6L-52.6,183.0L-51.4,182.7L-50.1,183.1L-48.6,1" +
  "83.2L-47.3,183.5L-45.7,183.5L-44.3,183.3L-42.6,183.3L-41.1,183.5L-39.6,183.7L-39.0,183.2L-" +
  "39.7,182.8L-40.3,182.4L-41.7,182.3L-42.3,181.9L-42.6,181.5L-43.0,180.7L-42.1,180.8L-40.7,1" +
  "80.9L-39.2,180.8L-37.9,181.0L-36.8,181.3L-36.3,181.7L-34.8,181.8L-33.4,181.6L-31.9,181.4L-" +
  "30.5,181.3L-29.4,181.6L-27.9,181.5L-26.9,180.6L-26.0,181.1L-24.7,181.3L-23.3,181.2L-22.4,1" +
  "81.6L-21.0,181.7L-19.6,181.8L-18.3,182.1L-17.4,181.6L-17.0,181.3L-15.9,181.7L-14.4,181.6L-" +
  "13.2,181.8L-12.5,182.2L-11.0,182.1L-9.8,181.8L-8.7,181.6L-7.4,181.4L-5.8,181.3L-4.4,181.1L" +
  "-3.3,180.9L-2.6,180.5L-2.4,180.1L-2.5,179.6L-2.8,179.2L-3.2,178.7L-3.6,178.3L-3.9,177.9L-3" +
  ".9,177.5L-3.8,177.0L-3.3,176.6L-2.9,176.2L-2.7,175.7L-2.9,175.2L-3.0,174.8L-2.5,174.3L-1.9" +
  ",174.0L-1.2,173.6L-0.4,173.2L0.5,172.9L0.9,172.4L1.5,172.1L2.2,171.8L3.3,171.8L4.0,171.4L4" +
  ".8,171.2L5.7,171.1L6.5,170.8L7.1,170.4L8.0,170.3L8.6,170.6L8.2,171.0L7.1,171.3ZM-3.1,159.8" +
  "L-1.6,160.5L-0.1,160.8L-0.6,161.3L-1.6,161.4L-2.2,161.0L-2.5,161.4L-3.5,161.8L-4.7,161.7L-" +
  "5.5,161.3L-6.7,161.2L-8.1,160.6L-9.2,160.0L-10.7,158.7L-9.8,158.9L-8.3,159.7L-6.8,160.1L-6" +
  ".2,159.6L-5.9,158.8L-4.8,158.4L-4.0,158.5L-3.6,159.0L-3.1,159.8ZM7.2,156.8L8.1,157.3L7.7,1" +
  "57.7L6.2,158.0L5.7,157.6L4.8,158.1L4.2,157.6L5.6,156.9L6.5,157.2L7.2,156.8ZM150.3,155.2L14" +
  "8.6,155.3L148.6,154.7L148.7,154.3L148.8,154.0L149.5,154.4L150.6,154.5L150.6,154.7L150.3,15" +
  "5.2ZM233.8,145.3L234.8,145.7L235.5,145.6L236.3,145.3L237.0,145.4L237.1,146.7L236.7,147.1L2" +
  "36.6,148.0L236.2,147.7L235.4,148.5L235.2,148.4L234.5,148.4L233.8,147.4L233.7,146.7L233.0,1" +
  "45.7L233.0,145.2L233.8,145.3ZM264.5,145.5L264.7,145.9L265.5,145.5L265.8,145.9L265.8,146.4L" +
  "265.4,146.9L264.7,147.7L264.1,148.2L264.5,148.7L263.7,148.7L262.7,149.2L262.4,149.9L261.8," +
  "151.0L260.9,151.5L260.4,151.8L259.3,151.8L258.6,151.4L257.4,151.4L257.2,150.9L257.8,150.1L" +
  "259.2,149.0L259.9,148.8L260.7,148.4L261.7,147.8L262.4,147.2L262.9,146.4L263.3,146.1L263.4," +
  "145.5L264.2,145.0L264.5,145.5ZM266.2,140.2L267.0,141.3L267.1,140.6L267.6,140.9L267.7,141.7" +
  "L268.6,142.1L269.4,142.2L270.0,141.8L270.6,141.9L270.3,142.9L270.0,143.5L269.1,143.5L268.8" +
  ",143.8L268.9,144.3L268.8,144.5L268.3,145.1L267.8,145.9L266.9,146.3L266.7,146.0L266.3,145.9" +
  "L266.9,145.0L266.6,144.3L265.4,143.9L265.4,143.5L266.2,143.1L266.4,142.3L266.3,141.5L265.9" +
  ",140.8L265.9,140.6L265.4,140.1L264.5,139.2L264.0,138.4L264.5,138.3L265.1,138.9L265.9,139.2" +
  "L266.2,140.2ZM257.9,124.6L257.5,124.9L256.9,124.6L256.1,124.1L255.4,123.5L254.6,122.7L254." +
  "5,122.3L255.0,122.4L255.6,122.7L256.1,123.1L256.4,123.4L257.3,124.1L257.9,124.6ZM270.4,119" +
  ".3L270.8,119.6L270.6,120.2L269.9,120.3L269.3,120.2L269.2,119.7L269.6,119.3L270.1,119.4L270" +
  ".4,119.3ZM271.5,118.7L270.8,118.9L270.7,118.5L271.2,118.3L271.6,118.2L272.2,117.9L272.2,11" +
  "8.4L271.5,118.7ZM-127.7,118.3L-127.8,118.4L-127.8,117.9L-127.5,117.8L-127.7,118.3ZM258.7,1" +
  "18.3L258.4,118.4L258.0,118.0L258.0,117.7L258.7,118.3ZM257.9,116.6L258.1,117.5L257.8,117.3L" +
  "257.5,117.4L257.4,117.1L257.4,116.3L257.9,116.6ZM127.8,115.1L128.0,116.4L128.3,116.9L128.2" +
  ",117.5L128.0,117.8L127.6,117.1L127.4,117.5L127.6,118.3L127.5,118.8L127.2,119.0L127.2,119.9" +
  "L126.7,121.2L126.2,122.8L125.5,124.9L125.1,126.4L124.6,127.7L123.6,128.0L122.7,128.4L122.0" +
  ",128.2L121.2,127.8L120.8,127.2L120.8,126.2L120.4,125.3L120.3,124.5L120.5,123.7L121.0,123.5" +
  "L121.0,123.1L121.5,122.3L121.6,121.6L121.4,121.1L121.2,120.4L121.1,119.3L121.5,118.7L121.6" +
  ",118.0L122.2,118.0L122.8,117.7L123.2,117.5L123.7,117.5L124.3,116.9L125.2,116.2L125.6,115.7" +
  "L125.4,115.2L125.9,115.3L126.5,114.5L126.5,113.9L126.9,113.4L127.3,113.9L127.6,114.3L127.8" +
  ",115.1ZM231.7,115.3L232.1,116.2L232.8,115.7L233.2,116.2L233.7,116.6L233.6,117.1L233.9,118." +
  "1L234.0,118.6L234.3,118.8L234.6,119.7L234.5,120.3L234.9,121.1L236.1,121.6L236.9,122.2L237." +
  "6,122.7L237.5,122.9L238.1,123.6L238.5,124.8L239.0,124.6L239.4,125.1L239.7,124.9L239.9,126." +
  "1L240.7,126.8L241.2,127.2L242.1,128.1L242.4,129.0L242.4,129.6L242.3,130.3L242.9,131.2L242." +
  "8,132.2L242.6,132.7L242.3,133.7L242.3,134.4L242.1,135.2L241.6,136.2L240.8,136.7L240.4,137." +
  "6L240.0,138.1L239.7,139.1L239.3,139.6L239.0,140.5L238.8,141.2L238.9,141.6L238.2,142.0L237." +
  "0,142.0L236.0,142.5L235.5,142.9L234.8,143.4L233.9,142.9L233.2,142.7L233.4,142.1L232.8,142." +
  "3L231.8,143.1L230.8,142.8L230.2,142.6L229.6,142.6L228.5,142.2L227.8,141.6L227.6,140.7L227." +
  "3,140.2L226.8,139.7L225.7,139.6L226.1,139.0L225.8,138.2L225.2,139.0L224.3,139.2L224.8,138." +
  "6L225.0,137.9L225.4,137.4L225.3,136.6L224.4,137.5L223.7,137.9L223.3,138.8L222.5,138.3L222." +
  "5,137.7L221.8,136.9L221.2,136.5L221.4,136.2L220.0,135.6L219.2,135.5L218.1,135.0L216.2,135." +
  "1L214.7,135.5L213.4,135.9L212.4,135.8L211.2,136.4L210.2,136.6L210.0,137.2L209.6,137.7L208." +
  "7,137.7L208.0,137.8L207.0,137.6L206.2,137.7L205.4,137.8L204.8,138.3L204.5,138.3L203.9,138." +
  "6L203.4,139.0L202.6,138.9L201.8,138.9L200.6,138.2L200.0,138.0L200.1,137.4L200.6,137.2L200." +
  "8,137.0L200.8,136.6L200.9,135.8L200.8,135.1L200.2,134.0L200.0,133.4L200.0,132.7L199.6,132." +
  "0L199.6,131.7L199.1,131.2L198.9,130.4L198.3,129.5L198.2,129.0L198.6,129.5L198.3,128.5L198." +
  "8,128.8L199.1,129.2L199.1,128.7L198.6,127.8L198.5,127.4L198.2,127.1L198.3,126.5L198.6,126." +
  "2L198.7,125.6L198.6,125.0L199.1,124.2L199.1,125.0L199.6,124.3L200.5,123.9L201.1,123.4L201." +
  "9,123.0L202.4,122.9L202.7,123.1L203.6,122.6L204.3,122.5L204.4,122.3L204.7,122.2L205.3,122." +
  "2L206.5,121.9L207.1,121.4L207.4,120.8L208.0,120.2L208.1,119.8L208.1,119.2L208.9,118.2L209." +
  "4,119.2L209.8,119.0L209.4,118.4L209.8,117.9L210.3,118.1L210.4,117.3L211.0,116.8L211.3,116." +
  "3L211.9,116.1L211.9,115.8L212.4,115.9L212.4,115.7L212.9,115.5L213.4,115.4L214.2,115.9L214." +
  "8,116.5L215.5,116.5L216.2,116.6L216.0,116.0L216.5,115.1L217.0,114.8L216.9,114.6L217.4,113." +
  "9L218.0,113.5L218.6,113.7L219.5,113.5L219.5,112.9L218.7,112.5L219.3,112.4L220.0,112.6L220." +
  "6,113.1L221.5,113.4L221.9,113.3L222.6,113.6L223.2,113.3L223.6,113.4L223.9,113.2L224.4,113." +
  "7L224.1,114.3L223.7,114.8L223.3,114.8L223.4,115.2L223.1,115.8L222.7,116.4L222.8,116.7L223." +
  "7,117.3L224.5,117.6L225.1,118.0L225.9,118.7L226.2,118.7L226.8,119.0L227.0,119.3L228.0,119." +
  "7L228.8,119.3L229.0,118.7L229.2,118.2L229.3,117.6L229.7,116.7L229.5,116.2L229.6,115.9L229." +
  "5,115.2L229.6,114.4L229.8,114.2L229.7,113.8L229.9,113.2L230.1,112.6L230.2,112.3L230.6,111." +
  "9L230.9,112.4L231.0,113.1L231.2,113.2L231.3,113.7L231.7,114.3L231.8,114.9L231.7,115.3ZM252" +
  ".4,111.6L252.7,112.0L251.9,112.0L251.5,111.3L252.1,111.6L252.4,111.6ZM206.4,111.4L205.9,11" +
  "1.4L204.4,110.6L205.4,110.4L206.0,110.7L206.4,111.1L206.4,111.4ZM250.9,111.0L250.5,111.0L2" +
  "49.8,110.9L249.6,110.7L249.7,110.3L250.4,110.4L250.8,110.7L250.9,111.0ZM251.9,110.7L251.7," +
  "110.9L250.9,109.9L250.6,109.2L251.0,109.2L251.4,110.1L251.9,110.7ZM210.5,111.3L209.5,111.5" +
  "L209.4,111.4L209.5,111.0L210.0,110.3L211.1,109.9L211.2,109.6L212.2,109.4L212.9,109.3L213.3" +
  ",109.2L213.7,109.3L213.3,109.6L212.1,110.1L211.2,110.4L210.5,111.3ZM203.2,109.0L203.6,109." +
  "3L204.3,109.2L204.6,109.7L203.3,109.9L202.5,110.0L201.9,110.0L202.3,109.4L202.9,109.4L203." +
  "2,109.0ZM208.8,109.0L208.6,109.6L206.9,109.9L205.5,109.8L205.5,109.4L206.4,109.2L207.0,109" +
  ".5L207.8,109.4L208.8,109.0ZM249.9,109.3L249.9,109.5L249.0,109.0L248.4,108.6L248.0,108.2L24" +
  "8.2,108.1L248.7,108.4L249.6,108.9L249.9,109.3ZM247.3,108.2L247.0,108.2L246.6,108.0L246.1,1" +
  "07.5L246.2,107.3L246.8,107.8L247.3,108.2ZM192.9,107.5L195.0,107.6L195.3,107.2L197.3,107.7L" +
  "197.8,108.4L199.4,108.6L200.8,109.3L199.5,109.7L198.3,109.3L197.3,109.3L196.1,109.2L195.1," +
  "109.0L193.8,108.6L193.0,108.5L192.5,108.6L190.5,108.2L190.3,107.7L189.3,107.6L190.1,106.6L" +
  "191.4,106.6L192.3,107.1L192.8,107.1L192.9,107.5ZM221.9,106.9L221.3,107.7L221.2,106.8L221.4" +
  ",106.4L221.7,106.1L221.9,106.4L221.9,106.9ZM245.4,107.6L245.1,107.7L244.6,107.3L244.1,106." +
  "6L243.9,105.7L244.1,105.6L244.2,105.9L244.5,106.2L245.1,106.9L245.6,107.3L245.4,107.6ZM241" +
  ".1,106.1L240.5,106.2L240.3,106.5L239.7,106.8L239.2,107.0L238.6,107.0L237.7,106.7L237.0,106" +
  ".4L237.1,106.0L238.1,106.2L238.7,106.1L238.9,105.6L239.0,105.6L239.2,106.1L239.8,106.1L240" +
  ".1,105.7L240.7,105.3L240.6,104.6L241.3,104.6L241.5,104.8L241.5,105.4L241.1,106.1ZM213.6,10" +
  "3.8L213.2,104.2L212.4,104.0L212.2,103.5L213.3,103.5L213.6,103.8ZM217.2,103.4L217.6,104.3L2" +
  "16.7,103.8L215.7,103.7L215.1,103.8L214.3,103.8L214.6,103.2L216.0,103.1L217.2,103.4ZM242.4," +
  "105.0L242.0,105.3L241.8,104.6L241.6,104.2L241.1,103.8L240.4,103.4L239.6,103.0L239.9,102.8L" +
  "240.5,103.1L240.9,103.3L241.4,103.6L241.8,104.1L242.2,104.4L242.4,105.0ZM221.3,101.3L221.6" +
  ",103.1L222.7,103.7L223.7,102.6L224.9,101.9L225.9,101.9L226.9,102.3L227.7,102.7L228.9,102.9" +
  "L230.8,103.7L232.9,104.3L233.6,104.9L234.3,105.4L234.4,106.1L236.3,106.8L236.5,107.3L235.5" +
  ",107.5L235.8,108.2L236.8,108.9L237.5,110.1L238.1,110.1L238.1,110.6L238.9,110.8L238.6,111.0" +
  "L239.8,111.4L239.7,111.8L238.9,111.8L238.6,111.5L237.7,111.4L236.6,111.3L235.7,110.5L235.1" +
  ",109.9L234.5,109.0L233.0,108.5L232.1,108.8L231.4,109.2L231.6,110.0L230.7,110.4L230.1,110.2" +
  "L228.9,110.1L227.9,109.2L226.8,109.0L226.5,109.3L225.1,109.3L225.6,108.4L226.3,108.1L226.0" +
  ",106.9L225.5,106.0L223.3,105.1L222.4,105.0L220.7,103.9L220.4,104.5L220.0,104.6L219.7,104.2" +
  "L219.7,103.7L218.9,103.1L220.1,102.7L220.9,102.8L220.8,102.5L219.1,102.5L218.7,101.8L217.7" +
  ",101.6L217.2,101.0L218.7,100.8L219.3,100.4L221.1,100.9L221.3,101.3ZM211.4,98.4L210.5,99.5L" +
  "209.7,99.7L208.6,99.5L206.7,99.6L205.8,99.7L205.6,100.6L206.6,101.6L207.2,101.1L209.3,100." +
  "7L209.2,101.2L208.7,101.0L208.2,101.7L207.2,102.1L208.3,103.5L208.1,103.9L209.1,105.2L209." +
  "1,105.9L208.5,106.3L208.0,105.9L208.6,105.0L207.5,105.4L207.2,105.1L207.4,104.7L206.6,104." +
  "0L206.6,102.9L205.9,103.3L206.0,104.6L206.0,106.1L205.3,106.3L204.9,106.0L205.2,105.0L205." +
  "0,103.9L204.5,103.9L204.2,103.1L204.6,102.4L204.8,101.5L205.4,99.8L205.6,99.4L206.5,98.5L2" +
  "07.4,98.9L208.8,99.0L210.1,99.0L211.2,98.2L211.4,98.4ZM215.2,98.7L215.2,99.7L214.6,99.6L21" +
  "4.4,100.3L214.9,100.9L214.6,101.0L214.1,100.3L213.8,98.9L214.0,98.0L214.4,97.6L214.4,98.2L" +
  "215.1,98.3L215.2,98.7ZM189.8,106.5L188.6,106.5L187.6,105.6L186.2,104.7L185.7,104.0L184.9,1" +
  "03.1L184.3,102.3L183.5,100.7L182.5,99.8L182.2,98.8L181.8,98.0L180.8,97.3L180.2,96.3L179.4," +
  "95.7L178.2,94.5L178.1,93.9L178.8,94.0L180.5,94.2L181.5,95.3L182.4,96.0L183.0,96.5L184.0,97" +
  ".7L185.2,97.7L186.1,98.4L186.8,99.4L187.6,99.9L187.2,100.8L187.8,101.2L188.2,101.2L188.4,1" +
  "02.0L188.8,102.6L189.6,102.7L190.1,103.4L189.8,104.8L189.8,106.5ZM203.2,98.0L204.4,99.0L20" +
  "3.1,99.1L202.8,99.9L202.8,100.9L201.7,101.7L201.7,102.8L201.3,104.5L201.1,104.1L199.8,104." +
  "6L199.4,103.9L198.6,103.8L198.1,103.5L196.7,103.9L196.3,103.3L195.6,103.4L194.7,103.3L194." +
  "5,101.8L194.0,101.5L193.4,100.5L193.3,99.5L193.4,98.5L194.1,97.8L194.9,98.2L195.7,97.9L196" +
  ".0,97.0L196.4,96.8L197.8,96.6L198.6,95.7L199.1,95.0L199.6,94.6L200.5,93.9L201.4,93.2L201.9" +
  ",92.3L202.4,92.3L202.9,92.9L203.0,93.3L203.7,93.7L204.6,94.0L204.6,94.4L203.8,94.5L204.0,9" +
  "5.0L203.2,95.4L202.6,96.4L203.4,97.5L203.2,98.0ZM212.6,90.7L212.8,91.4L212.8,92.0L212.4,93" +
  ".0L212.0,91.9L211.5,92.5L211.9,93.3L211.6,93.8L210.2,93.2L209.9,92.3L210.3,91.8L209.6,91.3" +
  "L209.2,91.8L208.7,91.7L207.9,92.3L207.7,92.0L208.1,91.1L208.8,90.8L209.4,90.3L209.8,90.8L2" +
  "10.7,90.5L210.8,90.0L211.6,90.0L211.6,89.2L212.5,89.7L212.6,90.2L212.6,90.7ZM162.5,93.1L16" +
  "1.5,93.4L161.0,92.5L160.8,90.9L161.3,89.1L162.0,89.7L162.6,90.5L163.1,91.6L162.9,92.8L162." +
  "5,93.1ZM4.5,88.8L3.6,88.9L3.4,88.8L3.7,88.5L3.7,88.0L4.3,87.9L4.6,87.9L4.5,88.8ZM210.0,88." +
  "6L209.6,88.9L209.2,89.6L208.9,90.0L208.2,89.2L208.4,88.9L208.7,88.6L208.8,87.9L209.4,87.8L" +
  "209.3,88.6L210.1,87.5L210.0,88.6ZM203.9,89.6L202.4,90.7L203.0,89.9L203.8,89.2L204.4,88.5L2" +
  "05.0,87.4L205.2,88.3L204.5,88.9L203.9,89.6ZM207.6,86.8L208.3,87.1L209.0,87.1L209.0,87.6L20" +
  "8.5,88.1L207.8,88.4L207.7,87.9L207.8,87.3L207.6,86.8ZM211.7,86.5L212.0,87.7L211.1,87.4L211" +
  ".1,87.8L211.4,88.5L210.9,88.7L210.8,88.0L210.5,87.9L210.3,87.2L211.0,87.3L211.0,86.9L210.3" +
  ",86.0L211.4,86.1L211.7,86.5ZM207.3,85.5L207.0,86.4L206.5,85.9L205.9,85.0L206.9,85.1L207.3," +
  "85.5ZM207.0,79.4L207.7,79.8L208.1,79.5L208.2,79.8L208.0,80.2L208.4,81.0L208.1,81.9L207.4,8" +
  "2.3L207.2,83.2L207.5,84.1L208.1,84.2L208.6,84.1L209.9,84.7L209.8,85.3L210.2,85.6L210.1,86." +
  "1L209.2,85.5L208.8,84.9L208.5,85.3L207.8,84.7L206.8,84.8L206.3,84.6L206.3,84.1L206.7,83.9L" +
  "206.3,83.6L206.2,84.0L205.6,83.4L205.5,82.9L205.4,81.8L205.9,82.2L206.0,80.4L206.4,79.4L20" +
  "7.0,79.4ZM-0.7,79.7L-0.9,80.0L-1.8,80.0L-2.4,80.1L-2.5,79.6L-2.3,79.4L-1.4,79.4L-0.9,79.5L" +
  "-0.7,79.7ZM-13.2,80.1L-13.6,80.3L-14.2,80.2L-14.8,79.7L-14.7,79.5L-14.2,79.4L-14.0,79.5L-1" +
  "3.2,79.6L-12.6,79.8L-12.4,80.1L-13.2,80.1ZM-8.4,77.9L-7.5,78.1L-7.3,77.9L-6.5,77.9L-5.8,78" +
  ".2L-5.5,78.2L-5.3,78.6L-4.7,78.5L-4.7,78.9L-4.2,78.9L-3.7,79.3L-4.1,79.8L-4.6,79.5L-5.1,79" +
  ".6L-5.5,79.5L-5.7,79.7L-6.1,79.8L-6.3,79.5L-6.7,79.7L-7.1,80.4L-7.4,80.3L-7.5,80.0L-8.2,79" +
  ".8L-8.7,79.8L-9.4,79.8L-9.9,80.0L-10.5,79.6L-10.4,79.3L-9.4,79.4L-8.5,79.5L-8.1,79.3L-8.7," +
  "78.8L-8.6,78.4L-9.4,78.2L-9.1,77.9L-8.4,77.9ZM194.8,79.2L193.9,79.8L193.0,79.4L192.9,78.5L" +
  "193.5,78.0L194.7,77.7L195.3,77.7L195.6,78.1L195.1,78.6L194.8,79.2ZM-100.6,78.8L-100.8,79.0" +
  "L-101.0,78.8L-101.0,78.5L-101.2,78.1L-101.1,78.0L-100.9,77.8L-101.0,77.6L-101.0,77.5L-100." +
  "9,77.5L-100.4,77.7L-100.2,77.8L-100.1,77.9L-99.8,78.3L-99.8,78.4L-100.2,78.6L-100.6,78.8ZM" +
  "-101.2,77.1L-101.6,77.1L-101.8,76.9L-101.9,76.8L-101.9,76.7L-101.8,76.7L-101.4,76.8L-101.1" +
  ",76.9L-101.2,77.1ZM-102.0,76.5L-102.0,76.6L-102.6,76.6L-102.5,76.4L-102.0,76.5ZM-102.9,76." +
  "3L-103.0,76.4L-103.1,76.4L-103.5,76.3L-103.6,76.1L-103.7,76.0L-103.4,75.9L-103.3,75.9L-102" +
  ".9,76.3ZM-104.8,75.6L-105.0,75.7L-105.3,75.5L-105.3,75.4L-105.1,75.3L-104.9,75.3L-104.8,75" +
  ".6ZM-16.3,74.7L-15.9,75.1L-14.8,75.0L-14.4,75.2L-13.5,75.9L-12.8,76.4L-12.4,76.4L-11.8,76." +
  "6L-11.9,77.0L-11.0,77.0L-10.2,77.5L-10.3,77.7L-11.1,77.9L-11.8,77.9L-12.6,77.8L-14.2,77.9L" +
  "-13.4,77.3L-13.9,77.0L-14.6,77.0L-15.0,76.6L-15.2,76.0L-15.9,76.0L-16.9,75.7L-17.2,75.5L-1" +
  "8.7,75.3L-19.1,75.1L-18.7,74.8L-19.8,74.8L-20.5,75.4L-21.0,75.4L-21.2,75.7L-21.7,75.8L-22." +
  "2,75.7L-21.6,75.3L-21.4,74.9L-20.9,74.7L-20.3,74.5L-19.5,74.4L-19.2,74.2L-18.2,74.3L-17.4," +
  "74.3L-16.3,74.7ZM-13.9,73.6L-14.2,73.7L-14.5,73.0L-14.9,72.7L-14.7,72.0L-14.3,72.0L-13.9,7" +
  "3.0L-13.9,73.6ZM206.9,74.7L206.4,75.6L205.8,74.7L205.7,73.8L206.3,72.7L207.2,71.9L207.7,72" +
  ".2L207.5,72.9L206.9,74.7ZM-14.2,70.5L-15.5,70.6L-15.5,70.2L-15.0,70.1L-14.3,70.2L-14.2,70." +
  "5ZM-13.3,70.5L-13.5,71.2L-13.7,71.1L-13.7,70.5L-14.2,70.1L-14.2,70.0L-13.3,70.5ZM221.8,62." +
  "1L222.0,62.4L221.3,63.1L220.9,62.8L220.3,63.0L220.0,63.7L219.3,63.3L219.3,62.8L219.9,62.2L" +
  "220.5,62.3L221.0,61.8L221.8,62.1ZM110.6,60.4L109.9,60.8L110.0,61.0L110.0,61.1L108.9,61.6L1" +
  "08.3,61.4L108.1,61.0L108.6,61.0L108.7,60.9L108.8,60.7L109.6,60.7L110.6,60.4ZM98.6,60.3L99." +
  "2,60.7L100.0,60.6L100.9,60.7L100.8,60.9L101.4,60.8L101.3,61.1L99.7,61.2L99.7,61.0L98.3,60." +
  "8L98.6,60.3ZM89.5,57.5L89.1,58.4L89.2,58.7L89.0,59.3L88.2,58.9L87.6,58.8L86.0,58.2L86.2,57" +
  ".6L87.5,57.7L88.6,57.6L89.5,57.5ZM82.5,54.2L83.1,55.0L83.0,56.5L82.5,56.4L82.0,56.8L81.6,5" +
  "6.5L81.5,55.1L81.3,54.5L81.9,54.6L82.5,54.2ZM228.9,58.7L228.4,59.6L228.6,60.2L228.1,61.0L2" +
  "26.6,61.5L224.7,61.5L223.1,62.8L222.4,62.4L222.3,61.6L220.4,61.8L219.1,62.3L217.8,62.3L218" +
  ".9,63.2L218.1,65.1L217.4,65.5L216.9,65.1L217.2,64.1L216.5,63.8L216.0,63.0L217.1,62.7L217.6" +
  ",62.0L218.8,61.4L219.6,60.6L221.8,60.3L223.0,60.5L224.1,58.6L224.9,59.1L226.5,58.0L227.1,5" +
  "7.5L227.8,56.2L227.6,54.9L228.1,54.2L229.3,54.0L229.9,55.6L229.9,56.5L228.8,57.6L228.9,58." +
  "7ZM82.8,53.2L82.5,54.0L82.0,53.8L81.7,53.0L81.9,52.6L82.7,52.2L82.8,53.2ZM232.1,50.9L232.9" +
  ",51.2L233.7,50.7L233.9,51.9L232.3,52.2L231.3,53.3L229.6,52.6L229.0,53.8L227.7,53.8L227.6,5" +
  "2.7L228.1,51.9L229.3,51.8L229.6,50.3L230.0,49.4L231.3,50.5L232.1,50.9ZM1.5,48.3L2.3,48.4L3" +
  ".3,48.4L2.8,48.9L2.4,48.9L1.0,48.5L0.7,48.1L1.1,47.7L1.5,48.3ZM3.5,45.4L3.0,45.5L1.6,45.1L" +
  "0.5,44.6L0.9,44.5L2.4,44.8L3.5,45.2L3.5,45.4ZM-65.0,46.1L-65.6,46.3L-67.4,45.7L-67.7,45.4L" +
  "-68.7,45.0L-68.9,44.7L-70.1,44.5L-70.5,43.8L-70.4,43.6L-69.2,43.8L-68.6,44.0L-67.5,44.1L-6" +
  "7.1,44.5L-66.6,45.0L-65.5,45.5L-65.0,46.1ZM9.9,43.7L9.1,44.7L9.8,44.3L10.6,44.5L10.2,44.9L" +
  "11.2,45.2L11.7,44.9L12.8,45.3L12.5,46.1L13.2,45.9L13.4,46.5L13.7,47.2L13.3,48.2L12.8,48.2L" +
  "12.0,48.0L12.3,47.1L12.0,46.9L10.7,47.9L10.0,47.9L10.8,47.3L9.7,47.1L8.5,47.1L6.4,47.1L6.2" +
  ",46.8L6.9,46.4L6.4,46.1L7.3,45.4L8.5,43.6L9.2,43.0L10.1,42.6L10.7,42.7L10.4,43.0L9.9,43.7Z" +
  "M-75.2,40.0L-74.2,39.9L-74.5,41.1L-73.5,42.0L-74.0,42.0L-74.6,41.5L-75.1,41.0L-75.6,40.7L-" +
  "75.8,40.2L-75.8,39.8L-75.2,40.0ZM231.8,43.6L232.9,45.6L231.3,45.2L230.6,46.8L231.7,48.0L23" +
  "1.7,48.7L230.8,48.1L230.1,48.9L229.9,48.0L230.0,46.9L229.9,45.7L230.2,44.9L230.2,43.4L229." +
  "5,42.3L229.6,40.8L230.7,40.3L230.2,39.7L230.7,39.6L231.0,40.3L231.4,41.4L231.4,42.5L231.8," +
  "43.6ZM64.7,41.9L62.7,42.6L61.1,42.4L62.0,41.3L61.5,40.1L63.0,39.3L63.8,38.7L64.7,38.7L65.9" +
  ",39.4L65.3,40.1L65.5,40.9L64.7,41.9ZM86.3,38.2L85.7,39.1L84.5,38.5L84.3,38.0L86.0,37.7L86." +
  "3,38.2ZM-97.8,36.5L-98.9,37.0L-99.5,36.7L-99.6,36.2L-98.6,35.8L-98.0,35.6L-97.3,35.7L-96.8" +
  ",36.0L-97.8,36.5ZM68.9,34.8L67.7,36.1L68.8,35.9L70.0,35.9L69.8,36.8L68.8,37.8L69.9,37.9L71" +
  ".0,39.3L71.7,39.5L72.4,40.7L72.7,41.2L74.1,41.4L74.0,42.1L73.4,42.4L73.8,43.0L72.8,43.6L71" +
  ".3,43.6L69.5,43.9L68.9,43.7L68.2,44.2L67.2,44.1L66.4,44.5L65.8,44.3L67.4,43.1L68.4,42.9L66" +
  ".7,42.7L66.4,42.2L67.5,41.9L66.9,41.3L67.1,40.6L68.8,40.7L68.9,40.0L68.2,39.3L66.8,39.1L66" +
  ".6,38.8L67.0,38.3L66.6,38.0L66.0,38.5L66.0,37.5L65.4,36.9L65.8,35.8L66.7,34.9L67.5,34.9L68" +
  ".9,34.8ZM-111.8,33.4L-112.4,33.6L-113.2,33.4L-113.8,33.1L-112.7,32.9L-111.9,33.0L-111.8,33" +
  ".4ZM-15.9,30.9L-16.3,31.5L-16.8,31.4L-17.1,31.1L-17.0,31.0L-16.6,30.7L-16.1,30.7L-15.9,30." +
  "9ZM-18.8,30.3L-20.1,30.9L-20.9,30.9L-21.1,30.6L-20.3,30.1L-18.8,30.1L-18.8,30.3ZM-118.6,29" +
  ".1L-117.9,29.3L-117.2,29.2L-116.3,29.5L-115.2,29.7L-115.3,29.8L-116.1,30.0L-117.0,29.8L-11" +
  "7.4,29.6L-118.4,29.6L-118.7,29.5L-118.6,29.1ZM-22.4,27.0L-22.2,27.5L-21.6,27.4L-21.0,27.7L" +
  "-19.8,28.0L-18.5,28.4L-18.4,28.9L-17.6,28.8L-16.8,29.2L-17.8,29.5L-19.5,29.3L-20.1,28.8L-2" +
  "1.2,29.4L-22.8,29.9L-23.2,29.3L-24.7,29.4L-23.7,28.8L-23.6,28.0L-23.2,27.0L-22.4,27.0ZM56." +
  "1,26.2L55.8,26.9L57.1,27.6L55.7,28.5L52.5,29.2L51.5,29.4L50.0,29.3L46.9,28.9L48.0,28.4L45." +
  "6,27.9L47.6,27.7L47.5,27.4L45.2,27.1L45.9,26.4L47.6,26.2L49.4,27.0L51.0,26.4L52.4,26.7L54." +
  "3,26.1L56.1,26.2ZM-12.1,25.4L-13.3,25.4L-13.6,24.9L-13.1,24.3L-12.1,24.1L-11.2,24.4L-11.2," +
  "24.9L-11.4,25.1L-12.1,25.4ZM-122.2,26.0L-121.5,26.3L-121.7,25.5L-118.7,25.7L-116.6,26.7L-1" +
  "17.7,27.2L-119.5,27.3L-119.5,28.4L-120.0,28.6L-121.0,28.6L-121.8,28.2L-123.3,27.9L-123.6,2" +
  "7.4L-124.7,27.2L-126.0,27.3L-126.6,27.0L-126.3,26.5L-127.6,26.8L-127.1,27.3L-127.8,27.8L-1" +
  "27.8,23.4L-125.1,24.2L-122.1,25.3L-122.2,26.0ZM-34.1,23.2L-34.7,23.6L-36.2,23.3L-37.1,23.4" +
  "L-38.7,22.9L-37.7,22.5L-36.9,22.1L-35.7,22.4L-35.1,22.6L-34.7,22.8L-34.1,23.2ZM272.2,21.3L" +
  "271.0,21.4L270.8,21.0L272.2,20.5L272.2,21.3ZM-126.3,21.2L-127.8,21.3L-127.8,20.5L-127.6,20" +
  ".5L-126.7,20.5L-125.1,20.8L-125.2,21.0L-126.3,21.2ZM-28.4,22.8L-28.4,23.9L-26.9,23.0L-25.6" +
  ",23.8L-25.9,24.6L-24.8,25.3L-23.7,24.5L-22.9,23.6L-22.8,22.4L-21.2,22.4L-19.6,22.6L-18.1,2" +
  "3.2L-18.0,23.7L-18.8,24.3L-18.1,24.9L-18.2,25.4L-20.4,26.2L-21.9,26.4L-23.1,26.0L-23.4,26." +
  "6L-24.5,27.5L-24.8,28.0L-26.1,28.8L-27.7,28.9L-28.6,29.3L-28.6,30.0L-29.9,30.2L-31.3,31.1L" +
  "-32.5,32.3L-32.9,33.2L-33.0,34.5L-31.4,34.7L-30.8,35.7L-30.3,36.6L-28.8,36.4L-26.7,36.8L-2" +
  "5.6,37.3L-24.8,37.8L-23.4,38.1L-22.2,38.6L-20.4,38.6L-19.2,38.7L-19.4,39.7L-19.0,40.8L-18." +
  "2,42.0L-16.6,43.1L-15.7,42.7L-15.1,41.6L-15.7,39.8L-16.5,39.3L-14.7,38.7L-13.4,38.0L-12.8," +
  "37.2L-12.9,36.4L-13.7,35.5L-15.0,34.7L-13.7,33.5L-14.2,32.5L-14.6,30.8L-13.8,30.5L-11.9,30" +
  ".8L-10.7,30.9L-9.8,30.6L-8.8,31.0L-7.4,31.6L-7.1,32.1L-5.1,32.2L-5.1,33.1L-4.8,34.5L-3.7,3" +
  "4.7L-2.9,35.3L-1.3,34.7L-0.3,33.5L0.5,33.0L1.3,34.0L2.8,35.4L4.0,36.7L3.6,37.4L5.0,38.0L6." +
  "0,38.7L7.8,38.9L8.5,39.3L9.0,40.2L9.8,40.4L10.3,40.8L10.4,42.1L9.5,42.5L8.7,42.9L6.9,43.3L" +
  "5.5,44.2L3.6,44.4L1.3,44.1L-0.4,44.1L-1.6,44.2L-2.5,45.0L-3.9,45.5L-5.5,47.0L-6.8,48.0L-5." +
  "8,47.8L-4.1,46.3L-1.7,45.4L-0.1,45.3L0.9,45.8L-0.1,46.6L0.2,47.8L0.6,48.6L2.0,49.2L3.9,49." +
  "0L5.0,47.8L5.1,48.6L5.8,49.0L4.4,49.7L1.9,50.4L0.8,50.8L-0.4,51.6L-1.2,51.5L-1.3,50.6L0.6," +
  "49.7L-1.1,49.7L-2.4,49.8L-2.2,50.2L-3.4,50.7L-4.5,51.1L-5.7,51.5L-6.3,52.2L-6.5,52.4L-6.5," +
  "53.0L-6.1,53.5L-5.6,53.6L-5.8,53.2L-5.4,53.4L-5.5,53.7L-6.3,53.9L-6.8,53.9L-7.6,54.1L-8.1," +
  "54.1L-8.8,54.2L-9.7,54.5L-8.0,54.3L-7.7,54.5L-9.3,54.9L-10.0,54.9L-9.9,54.7L-10.3,55.0L-10" +
  ".0,55.1L-10.2,55.9L-11.0,56.7L-11.1,56.4L-11.3,56.4L-11.7,56.1L-11.5,56.7L-11.2,56.9L-11.2" +
  ",57.3L-11.5,57.8L-12.2,58.6L-12.3,58.6L-11.9,57.8L-12.5,57.4L-12.6,56.5L-12.8,57.0L-12.6,5" +
  "7.7L-13.3,57.5L-12.6,57.9L-12.5,58.9L-12.2,59.0L-12.1,59.4L-11.9,60.5L-12.6,61.3L-13.8,61." +
  "7L-14.5,62.3L-15.1,62.4L-15.6,62.8L-15.8,63.2L-17.0,63.9L-17.6,64.4L-18.2,65.1L-18.3,65.9L" +
  "-18.1,66.6L-17.8,67.6L-17.3,68.4L-17.3,68.8L-16.7,70.1L-16.8,70.9L-16.8,71.3L-17.1,72.0L-1" +
  "7.4,72.1L-18.0,72.0L-18.1,71.5L-18.6,71.3L-19.2,70.3L-19.7,69.4L-19.8,69.0L-19.6,68.3L-19." +
  "9,67.7L-20.8,66.7L-21.2,66.6L-22.3,67.1L-22.5,67.0L-23.1,66.5L-23.8,66.2L-25.0,66.4L-26.0," +
  "66.2L-26.9,66.3L-27.3,66.5L-27.1,66.8L-27.1,67.2L-26.9,67.5L-27.1,67.6L-27.5,67.4L-27.9,67" +
  ".6L-28.8,67.6L-29.6,67.0L-30.6,67.2L-31.4,66.9L-32.1,67.0L-33.0,67.2L-34.0,68.1L-35.1,68.5" +
  "L-35.7,69.1L-36.0,69.6L-36.0,70.3L-35.9,70.9L-35.7,71.3L-36.1,72.2L-36.3,73.0L-36.4,74.5L-" +
  "36.5,75.1L-36.3,75.7L-36.0,76.2L-35.8,77.1L-35.0,77.9L-34.8,78.5L-34.3,79.1L-33.2,79.4L-32" +
  ".7,79.8L-31.7,79.5L-30.9,79.4L-30.0,79.2L-29.3,79.0L-28.6,78.6L-28.4,77.9L-28.3,77.0L-28.1" +
  ",76.7L-27.3,76.4L-26.2,76.1L-25.2,76.2L-24.5,76.1L-24.2,76.3L-24.3,76.8L-24.9,77.5L-25.1,7" +
  "8.2L-24.9,78.4L-25.1,78.8L-25.4,79.7L-25.7,79.4L-25.9,79.4L-25.9,79.6L-25.7,79.6L-25.7,79." +
  "9L-25.9,80.4L-25.8,80.6L-25.9,81.0L-25.8,81.1L-26.0,81.6L-26.2,81.9L-26.4,82.0L-26.6,82.3L" +
  "-26.2,82.5L-26.1,82.4L-25.8,82.5L-25.7,82.6L-25.4,82.4L-25.1,82.4L-25.0,82.4L-24.9,82.4L-2" +
  "4.3,82.5L-23.8,82.5L-23.5,82.3L-23.3,82.2L-23.0,82.3L-22.7,82.3L-22.4,82.3L-22.2,82.2L-21." +
  "7,82.4L-21.5,82.4L-21.2,82.6L-20.9,82.9L-20.5,83.0L-20.2,83.3L-20.3,83.4L-20.3,83.7L-20.2," +
  "84.1L-20.5,84.5L-20.6,84.9L-20.6,85.4L-20.6,85.7L-20.5,86.2L-20.7,86.3L-20.8,86.8L-20.7,87" +
  ".1L-21.0,87.4L-20.9,87.7L-20.7,87.8L-20.4,88.4L-20.0,88.9L-19.5,89.4L-19.1,89.8L-19.1,90.0" +
  "L-18.7,90.1L-18.6,90.0L-18.3,90.2L-17.7,90.2L-17.2,89.9L-16.6,89.7L-16.2,89.3L-15.6,89.4L-" +
  "15.6,89.5L-15.0,89.5L-14.5,89.7L-14.1,90.1L-13.7,90.4L-13.2,90.4L-12.3,89.6L-11.9,89.5L-11" +
  ".8,89.1L-11.6,88.2L-11.0,87.7L-10.3,87.7L-10.2,87.4L-9.3,87.5L-8.5,87.0L-8.0,86.7L-7.5,86." +
  "2L-7.1,86.2L-6.8,86.5L-7.0,86.9L-7.1,87.2L-7.7,87.3L-7.4,87.8L-7.4,88.4L-7.9,89.0L-7.4,89." +
  "9L-7.0,89.8L-6.7,89.0L-7.1,88.7L-7.1,87.8L-5.7,87.4L-5.9,86.8L-5.5,86.5L-5.1,87.3L-4.3,87." +
  "3L-3.6,87.9L-3.5,88.3L-2.6,88.3L-1.4,88.2L-0.7,88.7L0.1,88.8L0.7,88.5L0.8,88.2L2.1,88.1L3." +
  "5,88.1L2.5,88.4L2.9,88.9L3.8,89.0L4.6,89.6L4.8,90.5L5.4,90.4L5.8,90.7L6.6,91.1L7.2,91.8L7." +
  "3,92.4L7.7,92.4L8.3,93.0L8.7,93.4L10.1,93.6L10.2,93.4L11.1,93.3L12.3,93.6L12.6,93.7L13.5,9" +
  "4.0L14.6,94.9L14.8,95.4L15.2,95.3L15.5,95.9L16.1,97.9L16.7,98.1L16.7,98.8L15.9,99.8L16.2,1" +
  "00.1L18.2,100.3L18.2,101.4L19.1,100.6L20.5,101.0L22.3,101.7L22.9,102.4L22.7,103.0L24.0,102" +
  ".6L26.1,103.2L27.8,103.2L29.4,104.1L30.9,105.4L31.7,105.7L32.7,105.7L33.1,106.1L33.4,107.5" +
  "L33.6,108.2L33.2,110.0L32.6,110.7L31.1,112.3L30.4,113.5L29.5,114.5L29.3,114.5L28.9,115.3L2" +
  "9.0,117.4L28.7,119.1L28.6,119.9L28.2,120.3L28.0,121.8L26.9,123.2L26.7,124.4L25.8,124.9L25." +
  "6,125.5L24.4,125.5L22.6,125.9L21.8,126.4L20.6,126.8L19.3,127.7L18.3,128.8L18.2,129.6L18.4," +
  "130.2L18.2,131.3L17.9,131.9L17.1,132.5L15.9,134.4L14.9,135.3L14.2,135.8L13.7,136.9L12.9,13" +
  "7.5L12.4,138.2L11.2,138.8L10.4,138.6L9.8,138.7L8.7,138.3L8.0,138.3L7.3,137.7L7.2,138.3L8.6" +
  ",139.2L8.5,140.0L9.2,140.5L9.1,141.0L8.1,142.4L6.4,143.0L4.2,143.3L3.0,143.1L3.2,143.8L3.0" +
  ",144.6L3.2,145.2L2.5,145.6L1.4,145.7L0.3,145.3L-0.1,145.6L0.0,146.7L0.8,147.1L1.4,146.7L1." +
  "7,147.3L0.7,147.6L-0.2,148.3L-0.4,149.4L-0.6,150.0L-1.7,150.0L-2.5,150.6L-2.9,151.4L-1.8,1" +
  "52.3L-0.7,152.5L-1.1,153.5L-2.4,154.1L-3.1,155.4L-4.1,155.8L-4.6,156.4L-4.2,157.5L-3.5,158" +
  ".2L-4.0,158.1L-5.0,158.1L-5.5,158.4L-6.5,158.8L-6.7,159.8L-7.1,159.8L-8.4,159.5L-9.7,158.7" +
  "L-11.1,158.1L-11.4,157.4L-11.1,156.7L-11.6,156.0L-11.8,154.1L-11.3,153.0L-10.1,152.2L-11.8" +
  ",151.8L-10.8,150.8L-10.4,149.0L-9.2,149.4L-8.6,147.1L-9.3,146.8L-9.7,148.2L-10.4,148.0L-10" +
  ".0,146.4L-9.6,144.4L-9.1,143.6L-9.5,142.5L-9.5,141.3L-9.1,141.2L-8.4,139.5L-7.6,137.7L-7.2" +
  ",136.0L-7.4,134.4L-7.1,133.4L-7.2,132.1L-6.6,130.7L-6.4,128.6L-6.0,126.3L-5.7,123.8L-5.7,1" +
  "22.0L-6.0,120.4L-7.1,119.7L-7.2,119.3L-9.4,118.2L-11.4,117.0L-12.2,116.3L-12.7,115.4L-12.5" +
  ",115.0L-13.5,113.6L-14.5,111.5L-15.6,109.3L-16.1,108.8L-16.4,108.0L-17.3,107.3L-18.1,106.8" +
  "L-17.7,106.3L-18.2,105.3L-17.9,104.5L-17.0,103.8L-16.4,103.0L-16.7,102.5L-17.1,103.0L-17.7" +
  ",102.5L-17.5,102.2L-17.7,101.2L-17.3,101.0L-17.1,100.3L-16.7,99.6L-16.8,99.1L-16.2,98.9L-1" +
  "5.4,98.5L-15.5,98.1L-15.1,98.0L-15.2,97.5L-14.9,97.1L-14.4,97.0L-13.9,96.3L-13.5,95.7L-13." +
  "9,95.5L-13.7,94.8L-13.9,93.8L-13.7,93.5L-13.9,92.6L-14.3,92.0L-14.7,91.7L-14.9,91.1L-14.6," +
  "90.8L-14.9,90.7L-15.1,90.3L-15.7,90.0L-16.2,90.1L-16.4,90.5L-16.8,90.7L-17.1,90.8L-17.2,91" +
  ".0L-16.7,91.6L-17.0,91.8L-17.1,91.9L-17.7,92.0L-17.8,91.3L-18.0,91.5L-18.4,91.4L-18.6,91.0" +
  "L-19.0,90.9L-19.3,90.8L-19.8,90.8L-19.8,91.0L-20.0,90.9L-20.6,90.6L-20.8,90.4L-20.7,90.2L-" +
  "20.7,89.9L-21.0,89.7L-21.4,89.5L-21.8,89.3L-21.9,89.0L-22.2,88.8L-22.1,89.1L-22.3,89.4L-22" +
  ".6,89.1L-23.0,89.0L-23.1,88.7L-23.1,88.4L-23.0,88.1L-23.3,87.9L-23.0,87.7L-23.4,87.3L-23.9" +
  ",86.9L-24.2,86.5L-24.6,86.2L-25.2,85.7L-25.1,85.5L-24.9,85.7L-24.8,85.6L-25.0,85.2L-25.3,8" +
  "5.1L-25.4,85.4L-26.1,85.4L-26.5,85.3L-27.0,85.0L-27.6,85.0L-27.9,84.7L-28.5,84.5L-29.1,84." +
  "5L-29.7,84.3L-30.3,83.8L-31.5,82.6L-32.1,82.3L-33.0,82.0L-33.6,82.1L-34.5,82.5L-35.1,82.6L" +
  "-35.8,82.3L-36.7,82.1L-37.7,81.6L-38.6,81.4L-39.8,80.9L-40.7,80.4L-41.0,80.1L-41.6,80.0L-4" +
  "2.8,79.7L-43.2,79.2L-44.4,78.5L-45.0,77.8L-45.3,77.3L-44.9,77.2L-45.0,76.9L-44.7,76.6L-44." +
  "7,76.2L-45.1,75.7L-45.2,75.3L-45.6,74.7L-46.6,73.6L-47.7,72.7L-48.2,72.0L-49.2,71.6L-49.4," +
  "71.3L-49.2,70.6L-49.8,70.4L-50.4,69.8L-50.7,69.0L-51.3,69.0L-52.0,68.4L-52.5,67.8L-52.5,67" +
  ".5L-53.1,66.6L-53.5,65.8L-53.5,65.4L-54.3,64.9L-54.7,65.0L-55.3,64.7L-55.5,65.1L-55.3,65.7" +
  "L-55.2,66.5L-54.8,66.9L-54.0,67.7L-53.8,68.0L-53.6,68.1L-53.5,68.4L-53.3,68.4L-53.1,69.1L-" +
  "52.7,69.4L-52.5,69.8L-51.8,70.4L-51.4,71.4L-51.1,71.9L-50.8,72.4L-50.7,73.0L-50.2,73.0L-49" +
  ".7,73.5L-49.3,74.0L-49.4,74.2L-49.8,74.6L-50.0,74.6L-50.3,74.0L-51.1,73.3L-51.9,72.8L-52.4" +
  ",72.5L-52.4,71.7L-52.6,71.1L-53.1,70.8L-53.8,70.3L-54.0,70.4L-54.3,70.1L-55.0,69.8L-55.6,6" +
  "9.2L-55.5,69.1L-55.1,69.2L-54.7,68.8L-54.6,68.3L-55.5,67.5L-56.1,67.2L-56.5,66.5L-57.0,65." +
  "7L-57.5,64.8L-57.9,63.8L-58.1,63.3L-58.8,62.6L-59.3,62.5L-59.5,62.2L-60.1,62.1L-60.5,61.8L" +
  "-61.5,61.7L-61.8,61.5L-61.9,60.9L-63.0,59.8L-63.9,58.3L-63.9,58.0L-64.4,57.7L-65.3,56.7L-6" +
  "5.4,55.8L-66.0,55.2L-65.8,54.3L-65.8,53.3L-66.1,52.5L-65.7,51.4L-65.4,49.4L-65.6,47.9L-66." +
  "0,47.0L-66.3,46.5L-66.2,46.2L-64.6,46.6L-64.0,47.7L-63.7,47.4L-63.9,46.5L-64.3,45.6L-64.4," +
  "45.6L-66.6,44.5L-67.4,44.0L-69.4,43.5L-70.0,42.5L-69.8,41.9L-71.3,41.4L-71.5,40.5L-72.8,39" +
  ".7L-72.8,39.1L-73.4,38.7L-74.4,38.3L-74.7,37.4L-76.2,36.5L-76.8,35.4L-77.8,35.3L-79.6,35.3" +
  "L-80.9,35.0L-83.2,33.8L-84.3,33.6L-86.2,33.2L-87.7,33.3L-89.9,32.8L-91.2,32.4L-92.5,32.6L-" +
  "92.2,33.4L-92.9,33.4L-94.1,33.7L-95.1,34.0L-96.4,34.3L-96.5,33.6L-96.0,32.5L-94.8,32.2L-95" +
  ".1,31.9L-96.6,32.5L-97.3,33.3L-98.9,34.1L-98.1,34.6L-99.1,35.4L-100.3,35.9L-101.5,36.2L-10" +
  "1.7,36.7L-103.5,37.3L-103.8,37.8L-105.1,38.3L-105.9,38.2L-106.9,38.5L-108.0,38.9L-109.0,39" +
  ".2L-110.9,39.6L-111.0,39.4L-109.8,38.8L-108.7,38.5L-107.6,37.9L-106.2,37.8L-105.6,37.3L-10" +
  "4.1,36.6L-103.8,36.4L-103.0,36.0L-102.8,35.2L-102.3,34.5L-103.5,34.9L-103.9,34.7L-104.5,35" +
  ".1L-105.2,34.5L-105.5,34.9L-106.0,34.4L-107.1,34.8L-107.7,34.8L-107.8,34.1L-107.6,33.7L-10" +
  "8.4,33.3L-109.8,33.6L-110.7,33.0L-111.5,32.8L-111.5,32.1L-112.4,31.7L-111.9,31.0L-111.0,30" +
  ".4L-110.6,29.8L-109.7,29.8L-109.0,29.9L-108.1,29.4L-107.3,29.5L-106.4,29.1L-106.6,28.6L-10" +
  "7.2,28.4L-106.4,28.0L-107.1,28.0L-108.3,28.3L-108.6,28.5L-109.5,28.3L-111.1,28.4L-112.7,28" +
  ".1L-113.2,27.7L-114.6,27.0L-113.0,26.6L-110.5,26.0L-109.6,26.0L-109.8,26.6L-107.4,26.5L-10" +
  "8.3,25.8L-109.7,25.4L-110.5,24.9L-111.5,24.4L-113.1,24.0L-112.4,23.5L-110.5,23.4L-109.1,22" +
  ".9L-108.8,22.4L-107.7,21.9L-106.6,21.7L-104.5,21.2L-103.5,21.3L-101.8,20.7L-100.1,20.9L-99" +
  ".3,21.4L-98.8,21.2L-96.9,21.3L-97.0,21.6L-95.3,21.7L-94.1,21.6L-91.8,22.0L-89.7,22.1L-88.8" +
  ",22.2L-87.3,22.1L-85.6,22.4L-84.4,22.5L-82.4,22.8L-80.6,23.3L-79.4,23.4L-78.5,23.0L-77.1,2" +
  "2.6L-75.5,22.8L-73.8,22.3L-72.0,22.0L-71.2,22.5L-70.4,22.2L-70.2,21.7L-69.4,21.8L-67.5,22." +
  "8L-66.0,22.0L-65.9,22.9L-64.5,22.7L-64.1,22.4L-62.7,22.4L-61.0,22.9L-58.4,23.3L-56.9,23.5L" +
  "-55.8,23.4L-54.3,24.0L-55.9,24.6L-53.9,24.8L-50.9,24.7L-49.9,24.5L-48.8,25.1L-47.5,24.6L-4" +
  "8.7,24.1L-48.0,23.7L-46.6,23.7L-45.7,23.6L-44.8,23.8L-43.7,24.4L-42.5,24.3L-40.5,24.8L-38." +
  "8,24.7L-37.2,24.7L-37.3,24.0L-36.3,23.8L-34.6,24.2L-34.6,25.2L-33.9,24.3L-33.0,24.4L-32.5," +
  "23.3L-33.7,22.6L-35.0,22.1L-34.9,20.9L-33.6,20.1L-32.1,20.3L-31.0,20.8L-29.5,22.0L-30.5,22" +
  ".6L-28.4,22.8ZM-54.6,18.8L-55.2,19.3L-52.7,18.9L-51.2,19.5L-49.9,18.9L-48.9,19.3L-48.0,20." +
  "4L-47.4,19.9L-48.2,18.8L-47.2,18.6L-46.1,18.8L-44.9,19.3L-44.2,20.3L-43.8,21.1L-42.0,21.7L" +
  "-40.0,22.2L-40.1,22.7L-41.9,22.8L-41.2,23.2L-41.6,23.6L-43.6,23.4L-45.5,23.1L-46.8,23.2L-4" +
  "8.9,23.6L-52.2,23.8L-53.7,23.8L-54.3,23.3L-55.8,23.0L-56.8,23.1L-58.2,22.3L-57.4,22.1L-55." +
  "7,22.0L-54.1,22.0L-52.7,21.8L-54.8,21.6L-57.2,21.6L-58.8,21.6L-59.4,21.2L-56.8,20.8L-58.5," +
  "20.8L-60.4,20.5L-59.5,19.7L-58.7,19.2L-55.8,18.5L-54.6,18.8ZM-43.9,18.4L-44.9,19.2L-46.6,1" +
  "8.4L-46.2,18.2L-44.7,18.2L-43.9,18.4ZM-12.6,18.8L-12.5,19.1L-13.7,19.0L-14.9,19.0L-16.1,19" +
  ".2L-16.4,19.1L-17.6,18.5L-17.6,18.1L-17.1,18.0L-14.5,18.2L-12.6,18.8ZM-24.0,18.7L-23.1,19." +
  "4L-22.1,18.5L-19.2,18.1L-17.3,19.2L-17.5,19.9L-15.3,19.6L-14.2,19.2L-11.8,19.7L-10.3,20.3L" +
  "-10.1,20.7L-8.0,20.5L-6.9,21.2L-4.2,21.6L-3.2,22.1L-2.2,23.1L-4.2,23.6L-1.6,24.4L0.2,24.6L" +
  "1.8,25.6L3.5,25.7L3.2,26.5L1.2,27.8L-0.2,27.3L-1.9,26.2L-3.4,26.4L-3.5,27.0L-2.3,27.7L-0.8" +
  ",28.2L-0.4,28.5L0.4,29.6L-0.0,30.4L-1.4,30.1L-4.2,29.2L-2.6,30.1L-1.5,30.8L-1.3,31.2L-4.3," +
  "30.7L-6.7,30.1L-8.0,29.6L-7.7,29.2L-9.3,28.7L-10.9,28.1L-10.9,28.5L-14.1,28.6L-15.1,28.3L-" +
  "14.3,27.4L-12.2,27.4L-10.0,27.3L-10.3,26.9L-9.9,26.3L-8.5,25.2L-8.8,24.7L-9.2,24.4L-10.9,2" +
  "3.8L-13.2,23.5L-12.5,23.2L-13.7,22.5L-14.6,22.4L-15.5,22.0L-16.1,22.4L-18.1,22.5L-22.2,22." +
  "3L-24.5,21.9L-26.3,21.8L-27.2,21.4L-26.1,20.9L-27.7,20.9L-28.0,19.7L-27.2,18.7L-26.0,18.3L" +
  "-23.1,18.0L-24.0,18.7ZM-39.3,18.0L-38.0,18.2L-36.0,18.0L-35.7,18.4L-36.7,18.9L-35.0,19.4L-" +
  "35.2,20.4L-37.1,20.8L-38.1,20.7L-38.9,20.3L-41.7,19.4L-41.6,19.1L-39.4,19.2L-40.6,18.5L-39" +
  ".3,18.0ZM231.8,18.7L230.1,18.7L227.8,18.5L227.6,18.5L228.7,18.0L230.1,17.9L231.6,18.4L231." +
  "8,18.7ZM-31.3,19.1L-32.5,20.0L-33.8,19.9L-34.5,19.0L-34.5,18.4L-33.9,17.9L-32.8,17.6L-30.5" +
  ",17.7L-28.3,17.9L-30.0,18.9L-31.3,19.1ZM-61.6,20.7L-64.5,21.2L-65.1,20.7L-67.7,20.1L-67.3," +
  "19.8L-66.5,18.9L-65.5,18.1L-66.6,17.5L-62.8,17.3L-61.2,17.5L-58.4,17.6L-57.3,17.9L-56.1,18" +
  ".4L-57.5,18.6L-60.2,19.4L-61.6,20.2L-61.6,20.7ZM239.7,16.6L238.4,17.0L236.6,16.9L234.6,16." +
  "5L234.8,16.1L236.9,16.3L239.7,16.6ZM-31.8,16.7L-32.4,17.1L-34.0,17.0L-35.4,16.7L-34.8,16.2" +
  "L-33.2,15.9L-32.2,16.3L-31.8,16.7ZM233.4,16.0L232.6,16.9L228.5,16.8L226.6,17.1L224.4,16.4L" +
  "225.0,15.6L226.5,15.4L229.4,15.5L233.4,16.0ZM-37.2,14.8L-36.4,15.3L-36.3,15.8L-36.8,16.7L-" +
  "38.7,16.8L-39.9,16.6L-39.8,16.0L-41.7,16.0L-41.7,15.2L-40.5,15.2L-38.9,14.8L-37.3,14.9L-37" +
  ".2,14.8ZM-48.0,15.3L-47.6,15.7L-46.6,15.5L-45.4,15.6L-45.2,16.1L-45.9,16.7L-49.7,16.8L-52." +
  "5,17.3L-54.2,17.3L-54.3,17.0L-52.0,16.5L-57.0,16.6L-58.6,16.4L-57.1,15.3L-56.0,15.0L-52.9," +
  "15.4L-50.9,16.1L-49.0,16.1L-50.6,15.1L-49.5,14.7L-48.4,14.8L-48.0,15.3ZM136.2,21.4L135.5,2" +
  "1.5L131.9,21.4L131.6,20.9L129.6,20.6L129.4,20.0L130.5,19.7L130.5,19.1L132.7,18.2L131.7,18." +
  "1L134.3,17.1L134.0,16.6L136.5,16.0L140.2,15.3L143.9,15.1L145.8,14.7L148.0,14.5L148.7,15.0L" +
  "148.0,15.3L144.0,15.8L140.6,16.4L137.2,17.4L135.5,18.5L133.8,19.6L134.0,20.5L136.2,21.4ZM-" +
  "33.0,14.3L-31.7,14.7L-29.6,14.7L-28.6,15.1L-28.9,15.5L-27.6,15.7L-26.9,16.0L-25.4,16.0L-23" +
  ".8,16.1L-22.0,15.9L-19.7,15.8L-17.9,15.9L-16.7,16.3L-16.5,16.8L-17.2,17.0L-18.8,17.3L-20.3" +
  ",17.2L-23.4,17.3L-25.7,17.3L-27.5,17.2L-30.5,16.8L-30.9,16.2L-31.0,15.7L-32.1,15.2L-34.4,1" +
  "5.1L-35.7,14.7L-35.3,14.3L-33.0,14.3ZM-56.9,13.7L-57.0,14.6L-57.9,15.0L-58.9,15.0L-61.0,15" +
  ".5L-62.8,15.7L-64.3,15.4L-62.4,14.6L-60.1,13.9L-58.4,13.9L-56.9,13.7ZM191.1,14.5L191.4,15." +
  "0L192.4,14.8L195.6,14.8L198.1,15.3L199.0,15.7L198.8,16.3L197.5,16.6L194.6,17.2L193.8,17.6L" +
  "195.2,17.7L196.8,18.0L197.8,17.8L198.4,18.5L198.9,18.2L200.6,18.1L204.2,18.2L204.5,18.8L20" +
  "9.1,18.9L209.2,18.1L211.5,18.3L213.3,18.3L215.1,18.8L215.6,19.6L215.0,20.0L216.4,20.9L218." +
  "1,21.3L219.2,20.2L221.0,20.7L222.8,20.4L225.0,20.7L225.8,20.4L227.6,20.6L226.8,19.5L228.3," +
  "19.1L238.3,19.8L239.3,20.4L242.2,21.3L246.7,21.1L248.9,21.3L249.8,21.7L249.7,22.5L251.0,22" +
  ".8L252.5,22.6L254.5,22.6L256.6,22.8L258.7,22.7L260.6,23.7L262.0,23.3L261.1,22.6L261.6,22.1" +
  "L265.2,22.4L267.5,22.4L270.7,22.9L272.2,23.4L272.2,27.8L270.8,28.3L269.3,28.2L270.3,28.8L2" +
  "71.0,29.7L271.5,30.0L271.7,30.5L271.4,30.8L269.3,30.5L266.2,31.4L265.2,31.5L263.5,32.3L261" +
  ".9,33.0L261.5,33.5L259.9,32.7L257.0,33.6L256.5,33.2L255.4,33.6L253.9,33.5L253.6,34.2L252.2" +
  ",35.3L252.3,35.7L253.5,36.0L253.4,37.6L252.4,37.6L251.9,38.6L252.4,39.0L250.4,39.6L250.0,4" +
  "0.9L248.4,41.2L248.0,42.3L246.4,43.3L246.0,42.6L245.5,40.9L244.9,38.5L245.5,36.9L246.4,36." +
  "3L246.5,35.7L248.2,35.5L250.2,34.1L252.1,33.0L254.1,32.1L255.0,30.5L253.6,30.6L253.0,31.5L" +
  "250.1,32.7L249.2,31.4L246.4,31.7L243.6,33.6L244.5,34.3L242.0,34.6L240.3,34.7L240.4,33.9L23" +
  "8.6,33.7L237.3,34.3L233.9,34.1L230.2,34.4L226.6,36.6L222.4,39.2L224.1,39.3L224.7,40.0L225." +
  "7,40.3L226.4,39.7L227.7,39.8L229.3,41.0L229.3,42.0L228.4,43.1L228.3,44.4L227.8,46.2L226.2," +
  "47.8L225.8,48.5L224.3,49.8L222.8,51.1L222.1,51.8L220.6,52.4L219.9,52.4L219.2,51.9L217.7,52" +
  ".7L217.5,53.1L217.1,53.0L216.6,53.4L216.3,53.8L216.3,54.6L215.8,54.8L215.6,55.0L215.1,55.3" +
  "L214.4,55.5L213.9,55.8L213.9,56.3L213.8,56.4L214.2,56.6L214.8,57.1L215.8,58.4L216.1,59.1L2" +
  "16.1,60.4L215.7,61.0L214.7,61.2L213.8,61.7L212.8,61.8L212.6,61.2L212.8,60.4L212.4,59.2L213" +
  ".2,59.0L212.4,58.1L211.9,57.8L211.7,58.1L211.4,58.1L211.4,57.9L211.1,57.8L210.8,57.7L211.1" +
  ",57.2L211.4,57.0L211.3,56.8L211.5,56.2L211.5,56.1L210.8,55.9L210.3,55.6L208.7,56.0L207.9,5" +
  "6.5L206.7,56.8L207.3,56.3L207.1,55.8L208.0,55.1L207.4,54.5L206.4,54.9L205.2,55.7L204.5,56." +
  "4L203.4,56.4L202.8,57.0L203.4,57.7L204.3,57.9L204.3,58.4L205.2,58.7L206.5,57.9L207.5,58.4L" +
  "208.2,58.4L208.4,59.0L206.8,59.3L206.3,59.9L205.2,60.4L204.6,61.2L205.8,61.8L206.2,62.9L20" +
  "6.9,63.9L207.7,64.8L207.7,65.6L207.0,65.9L207.2,66.5L207.9,66.9L207.7,67.8L207.4,68.6L206." +
  "8,68.7L206.0,69.9L205.1,71.4L204.1,72.7L202.5,73.8L201.0,74.7L199.7,74.8L199.1,75.3L198.7," +
  "74.9L198.0,75.5L196.5,76.1L195.3,76.2L194.9,77.4L194.3,77.5L194.0,76.7L194.3,76.2L192.8,75" +
  ".9L192.3,76.1L190.8,77.0L189.9,78.1L189.6,78.8L190.5,80.0L191.5,81.4L192.5,82.1L193.2,83.0" +
  "L193.7,85.1L193.6,87.0L192.6,87.8L191.4,88.5L190.5,89.4L189.1,90.4L188.7,89.7L189.0,89.0L1" +
  "88.1,88.3L187.2,88.2L186.8,87.6L186.2,86.5L185.2,85.9L184.3,86.0L184.4,85.1L183.4,85.1L183" +
  ".4,86.3L182.8,87.9L182.4,88.9L182.5,89.7L183.2,89.8L183.6,90.8L183.8,91.7L184.5,92.4L185.1" +
  ",92.5L185.7,93.1L186.0,93.2L186.6,93.9L187.1,94.6L187.2,95.4L187.0,95.9L187.1,96.2L187.2,9" +
  "6.9L187.6,97.2L188.1,98.2L188.0,98.6L187.2,98.6L186.2,97.8L184.9,96.9L184.7,96.4L184.1,95." +
  "6L184.0,94.7L183.6,94.1L183.7,93.3L183.4,92.8L183.0,92.4L182.8,91.8L182.2,91.2L181.7,90.7L" +
  "181.5,91.3L181.3,90.7L181.4,90.0L181.7,89.0L181.6,88.1L182.0,87.3L181.6,86.6L181.7,85.4L18" +
  "1.2,84.8L180.9,83.5L180.7,82.1L180.2,81.2L179.5,81.7L178.2,82.5L177.6,82.4L176.9,82.2L177." +
  "3,80.8L177.0,79.8L176.2,78.5L176.3,78.1L175.6,77.9L174.9,77.0L174.5,76.5L174.5,75.9L174.3," +
  "75.4L173.8,74.7L172.8,74.7L172.9,75.1L172.5,75.7L172.1,75.5L171.9,75.7L171.6,75.6L171.1,75" +
  ".5L171.0,75.9L170.2,75.9L168.9,76.1L168.9,77.0L168.3,77.6L166.7,78.4L165.5,79.7L164.7,80.4" +
  "L163.5,81.1L163.5,81.6L163.0,81.9L162.0,82.3L161.5,82.3L161.1,83.2L161.4,84.6L161.4,85.5L1" +
  "61.0,86.6L161.0,88.5L160.4,88.5L159.9,89.4L160.2,89.8L159.2,90.1L158.8,90.8L158.4,91.1L157" +
  ".3,90.1L156.8,88.6L156.4,87.4L156.0,86.9L155.4,85.8L155.1,84.5L154.9,83.8L153.9,82.2L153.5" +
  ",80.1L153.1,78.7L153.1,77.3L152.9,76.3L151.3,76.9L150.5,76.8L149.1,75.5L149.6,75.1L149.3,7" +
  "4.6L148.0,73.7L147.2,73.4L146.8,72.6L146.0,71.7L143.9,72.0L142.1,72.0L140.6,72.1L138.5,71." +
  "8L137.3,71.5L136.0,71.4L135.5,70.0L135.0,69.8L134.1,70.0L133.0,70.6L131.7,70.2L130.5,69.4L" +
  "129.5,69.0L128.7,68.0L127.9,66.5L127.3,66.7L126.6,66.3L126.2,66.7L125.5,66.7L125.8,67.2L12" +
  "5.7,67.4L126.0,68.3L126.5,69.2L127.0,69.5L127.2,69.9L127.9,70.3L128.0,70.8L127.9,71.2L128." +
  "0,71.5L128.4,71.9L128.5,72.2L128.7,72.5L128.6,71.7L128.9,71.1L129.2,71.0L129.5,71.3L129.6," +
  "72.0L129.3,72.6L129.5,73.1L129.7,73.0L129.8,73.3L130.6,73.1L131.6,73.2L132.2,73.2L133.0,72" +
  ".4L133.8,71.7L134.5,71.0L134.8,70.7L135.0,70.8L134.9,71.2L134.7,71.4L134.9,72.3L135.4,73.1" +
  "L136.0,73.5L136.8,73.6L137.5,73.8L138.0,74.5L138.3,74.8L138.7,75.0L138.7,75.2L138.3,75.9L1" +
  "38.1,76.2L137.6,76.5L137.2,77.3L136.7,77.2L136.5,77.5L136.3,78.1L136.4,78.8L136.3,79.0L135" +
  ".8,78.9L135.1,79.4L135.0,79.9L134.8,80.1L134.1,80.1L133.6,80.4L133.6,80.9L133.1,81.2L132.5" +
  ",81.1L131.7,81.4L131.2,81.5L130.4,81.8L130.2,82.3L130.2,82.7L129.1,83.1L127.3,83.7L126.3,8" +
  "4.4L125.8,84.5L125.5,84.4L124.8,84.9L124.1,85.1L123.2,85.2L122.9,85.2L122.7,85.5L122.4,85." +
  "6L122.2,85.9L121.7,85.9L121.3,86.0L120.5,86.0L120.2,85.3L120.3,84.7L120.1,84.4L119.9,83.6L" +
  "119.6,83.1L119.8,83.0L119.7,82.5L119.8,82.3L119.8,81.8L119.6,81.4L119.3,81.0L119.2,80.6L11" +
  "8.6,80.2L118.0,79.3L117.7,78.3L116.9,77.6L116.4,77.4L115.7,76.3L115.6,75.6L115.6,74.9L115." +
  "0,73.7L114.5,73.2L113.9,73.0L113.5,72.4L113.6,72.1L113.3,71.6L112.9,71.3L112.5,70.5L111.8," +
  "69.6L111.3,68.8L110.7,68.8L110.9,68.2L110.9,67.8L111.1,67.4L111.0,67.2L110.7,67.7L110.5,68" +
  ".5L110.2,69.1L109.9,69.3L109.5,68.9L109.0,68.4L108.2,66.8L108.1,66.9L108.6,68.1L109.3,69.2" +
  "L110.1,71.0L110.5,71.6L110.9,72.2L111.9,73.4L111.7,73.6L111.7,74.3L113.0,75.3L113.2,75.6L1" +
  "13.5,76.6L113.3,76.8L113.5,78.0L113.9,79.3L114.3,79.6L114.9,80.0L115.5,81.3L115.9,82.3L116" +
  ".5,82.8L118.0,83.9L118.6,84.5L119.2,85.2L119.5,85.6L120.1,85.9L120.4,86.2L120.3,86.7L119.7" +
  ",87.0L120.2,87.3L120.5,87.5L120.7,87.9L121.2,88.4L121.8,88.4L122.8,88.1L124.1,88.0L125.0,8" +
  "7.6L125.6,87.6L126.0,87.4L126.6,87.3L127.0,87.3L127.5,87.1L128.1,87.0L128.6,86.6L129.0,86." +
  "6L129.0,86.9L128.9,87.6L128.9,88.2L128.7,88.6L128.4,89.8L127.9,91.0L127.2,92.4L126.2,94.1L" +
  "125.3,95.3L124.0,96.8L122.8,97.7L121.2,98.8L120.2,99.7L118.9,101.0L118.7,101.6L118.4,101.9" +
  "L117.6,102.3L117.4,102.8L117.0,102.9L116.8,103.6L116.4,104.1L116.2,104.8L115.8,105.2L115.3" +
  ",106.6L115.3,107.2L116.0,107.6L116.1,107.9L115.8,108.6L115.8,108.9L115.8,109.4L116.2,110.1" +
  "L116.6,111.2L117.0,111.5L117.2,112.0L117.2,113.1L117.3,114.0L117.3,115.8L117.5,116.3L117.2" +
  ",117.1L116.8,117.9L116.1,118.6L115.0,119.0L113.8,119.5L112.5,120.7L112.1,120.9L111.3,121.7" +
  "L110.9,122.0L110.8,122.8L111.3,123.6L111.5,124.3L111.5,124.6L111.7,124.5L111.7,125.6L111.5" +
  ",126.2L111.8,126.3L111.6,126.8L111.2,127.2L110.2,127.6L108.9,128.2L108.4,128.6L108.5,129.1" +
  "L108.8,129.1L108.7,129.7L108.4,130.5L108.3,131.4L108.0,131.9L107.2,132.5L107.0,132.7L106.6" +
  ",133.2L106.2,133.8L105.6,134.6L104.4,135.7L103.6,136.4L102.7,136.9L101.6,137.3L101.0,137.4" +
  "L100.9,137.7L100.2,137.6L99.6,137.8L98.4,137.5L97.8,137.7L97.3,137.6L96.2,138.1L95.2,138.2" +
  "L94.5,138.7L94.0,138.7L93.5,138.3L93.2,138.3L92.7,137.8L92.6,137.9L92.5,137.6L92.5,137.0L9" +
  "2.1,136.2L92.5,136.0L92.5,135.2L91.7,134.1L91.2,133.2L90.4,131.8L89.6,130.9L89.1,130.1L88." +
  "9,129.0L88.6,128.2L88.2,126.5L88.2,125.2L88.1,124.6L87.6,124.1L87.1,123.2L86.5,121.9L86.2," +
  "121.2L85.3,120.1L85.3,119.2L85.2,118.5L85.3,117.5L85.7,116.5L85.8,116.1L86.1,115.1L86.4,11" +
  "4.6L87.0,113.9L87.4,113.4L87.5,112.6L87.4,111.9L87.1,111.5L86.8,110.9L86.5,110.2L86.6,110." +
  "0L86.9,109.5L86.6,108.4L86.4,107.7L85.8,107.0L85.9,106.8L85.8,106.4L85.5,105.6L84.5,104.4L" +
  "83.4,103.3L82.7,102.4L82.0,101.2L82.0,100.9L82.3,100.5L82.5,99.7L82.8,98.9L82.6,98.7L82.9," +
  "97.5L83.1,96.6L82.7,95.9L82.2,95.7L81.9,95.2L81.7,95.0L81.7,94.7L80.5,95.1L80.1,95.0L79.7," +
  "95.3L78.8,95.3L78.2,94.6L77.8,93.8L77.0,93.0L76.2,93.0L75.2,93.0L74.3,93.2L73.4,93.4L71.7," +
  "94.1L71.0,94.4L70.0,94.8L69.0,94.5L68.5,94.5L67.8,94.2L67.1,94.3L65.7,94.5L65.0,94.8L63.9," +
  "95.2L63.7,95.2L63.4,95.2L62.2,94.6L61.2,93.8L60.3,93.2L59.5,92.5L59.2,92.4L58.4,91.9L57.8," +
  "91.3L57.6,90.9L57.5,90.1L57.0,89.5L56.6,89.0L56.3,88.9L56.0,88.7L55.9,88.2L55.7,87.9L55.4," +
  "87.7L54.8,87.3L54.3,87.2L54.1,86.9L54.1,86.7L53.8,86.5L53.7,86.2L53.5,85.4L53.7,84.9L53.2," +
  "84.0L52.6,83.6L53.1,83.4L53.7,82.6L53.9,82.1L53.8,81.5L54.1,80.9L54.3,79.9L54.2,78.8L54.0," +
  "78.2L54.1,77.7L53.8,77.1L53.3,76.7L53.3,76.2L53.4,75.7L53.8,75.4L54.2,74.8L54.1,74.4L54.5," +
  "73.6L55.1,72.9L55.5,72.8L55.8,72.1L55.8,71.5L56.2,70.8L56.9,70.4L57.6,69.3L58.2,68.8L59.2," +
  "68.7L60.1,68.0L60.7,67.7L61.6,66.7L61.3,65.4L61.7,64.4L61.9,63.8L62.6,63.1L63.7,62.6L64.5," +
  "62.1L65.3,60.9L65.6,60.3L66.5,60.3L67.1,60.7L68.2,60.7L69.3,60.9L69.8,60.9L70.9,60.3L72.1," +
  "60.1L72.8,59.7L73.9,59.3L75.7,59.1L77.6,59.0L78.1,59.2L79.2,58.8L80.4,58.8L80.8,59.0L81.6," +
  "58.9L82.8,58.5L83.6,58.6L83.5,59.2L84.5,58.8L84.6,59.0L84.0,59.5L84.0,60.1L84.4,60.3L84.2," +
  "61.3L83.5,61.9L83.7,62.5L84.3,62.5L84.6,63.0L85.0,63.2L86.3,63.6L86.8,63.5L87.7,63.7L89.2," +
  "64.1L89.7,65.1L90.7,65.4L92.2,65.8L93.4,66.4L94.0,66.1L94.5,65.6L94.2,64.7L94.6,64.2L95.4," +
  "63.7L96.2,63.5L97.7,63.7L98.0,64.2L98.5,64.2L98.8,64.4L99.9,64.6L100.2,64.9L101.7,64.9L102" +
  ".7,65.2L103.8,65.5L104.3,65.7L105.2,65.3L105.7,65.0L106.6,64.9L107.4,65.1L107.7,65.6L108.0" +
  ",65.3L108.9,65.5L109.7,65.6L110.3,65.3L110.6,64.9L110.5,64.9L110.8,64.4L111.1,63.5L111.2,6" +
  "3.2L111.3,63.2L111.6,62.3L112.2,61.5L112.1,60.7L112.4,60.2L112.0,59.7L112.4,59.3L111.7,59." +
  "4L110.8,59.1L110.0,59.8L108.3,59.9L107.4,59.3L106.2,59.2L106.0,59.7L105.2,59.8L104.1,59.2L" +
  "102.9,59.3L102.3,58.2L101.5,57.5L102.0,56.7L101.3,56.2L102.5,55.1L104.2,55.0L104.7,54.2L10" +
  "6.8,54.3L108.2,53.6L109.5,53.3L111.3,53.3L113.2,54.1L114.8,54.5L116.1,54.3L117.1,54.4L118." +
  "4,53.8L118.6,53.4L118.3,52.6L117.6,52.2L117.0,52.1L116.6,51.7L115.2,50.8L113.9,50.4L113.0," +
  "49.7L113.8,49.6L114.7,48.6L114.1,48.2L115.7,47.7L115.7,47.5L114.7,47.7L113.8,47.8L113.1,48" +
  ".1L112.0,48.2L111.1,48.6L111.1,49.3L111.7,49.5L112.8,49.5L112.6,49.9L111.4,50.1L109.9,50.7" +
  "L109.3,50.5L109.5,50.0L108.3,49.6L108.5,49.4L109.5,49.1L109.2,48.8L107.5,48.5L107.4,48.1L1" +
  "06.4,48.2L106.0,48.9L105.1,49.7L105.1,50.0L104.6,50.2L104.3,50.1L104.0,51.4L103.4,51.9L103" +
  ".0,52.7L103.3,53.3L103.5,53.8L104.4,54.1L104.2,54.4L102.9,54.4L102.4,54.8L101.5,55.4L101.2" +
  ",54.9L101.2,54.6L100.5,54.6L99.9,54.5L98.6,54.8L99.3,55.4L98.8,55.6L98.2,55.6L97.6,55.0L97" +
  ".4,55.3L97.6,55.9L98.2,56.5L97.7,56.7L98.4,57.2L98.9,57.5L98.9,58.2L97.9,57.9L98.2,58.4L97" +
  ".5,58.5L97.9,59.5L97.2,59.5L96.3,59.1L95.9,58.2L95.7,57.4L95.3,56.9L94.7,56.3L94.6,56.0L94" +
  ".4,55.9L94.4,55.6L93.8,55.3L93.7,54.7L93.8,54.0L93.9,53.6L93.7,53.5L93.5,53.4L93.2,53.0L92" +
  ".7,52.8L91.7,52.4L91.0,52.0L90.0,51.7L89.1,50.8L89.3,50.8L88.8,50.3L88.8,49.9L88.1,49.7L87" +
  ".7,50.2L87.4,49.8L87.4,49.5L87.5,49.4L87.7,49.3L86.8,49.2L85.9,49.6L86.0,50.1L85.8,50.4L86" +
  ".2,51.0L87.3,51.6L87.8,52.5L89.0,53.4L89.9,53.4L90.2,53.6L89.9,53.8L90.9,54.2L91.7,54.6L92" +
  ".6,55.2L92.8,55.4L92.5,55.8L91.9,55.2L91.0,55.1L90.5,55.8L91.3,56.2L91.2,56.8L90.7,56.8L90" +
  ".1,57.8L89.6,57.9L89.7,57.5L89.9,56.9L90.1,56.7L89.7,56.1L89.3,55.5L88.9,55.4L88.6,54.9L87" +
  ".8,54.7L87.4,54.2L86.5,54.2L85.7,53.7L84.7,52.9L83.9,52.3L83.6,51.2L83.0,51.1L82.1,50.7L81" +
  ".6,50.9L80.9,51.4L80.5,51.5L79.5,52.1L77.3,51.8L75.7,52.1L75.5,52.8L75.6,53.5L74.5,54.2L73" +
  ".1,54.4L73.0,54.8L72.3,55.4L71.9,56.3L72.3,57.0L71.7,57.5L71.5,58.2L70.6,58.4L69.8,59.3L68" +
  ".4,59.3L67.4,59.2L66.7,59.6L66.2,60.1L65.7,60.0L65.3,59.6L65.0,59.0L63.9,58.8L63.5,59.1L62" +
  ".9,58.9L62.3,59.0L62.5,58.2L62.4,57.5L61.9,57.4L61.6,57.0L61.7,56.2L62.2,55.8L62.2,55.4L62" +
  ".5,54.7L62.5,54.2L62.2,53.8L62.2,53.5L62.2,52.7L61.8,52.2L63.4,51.4L64.7,51.6L66.2,51.6L67" +
  ".4,51.8L68.3,51.7L70.1,51.8L70.7,51.1L70.9,48.9L69.7,47.7L68.9,47.1L67.2,46.7L67.1,45.9L68" +
  ".6,45.7L70.4,46.0L70.1,44.7L71.1,45.2L73.7,44.3L74.0,43.4L75.0,43.2L75.9,42.9L76.5,42.6L77" +
  ".5,41.0L79.0,40.5L79.9,40.6L80.1,40.3L81.0,40.3L81.2,40.5L82.0,40.0L81.7,39.6L81.7,38.9L81" +
  ".2,38.3L81.2,37.2L81.4,36.9L81.7,36.5L82.7,36.5L83.1,36.2L84.0,35.9L83.9,36.4L83.6,36.8L83" +
  ".7,37.1L84.3,37.3L84.1,37.7L83.7,37.6L82.9,38.4L83.2,38.9L83.3,39.3L84.4,39.6L84.4,40.0L85" +
  ".5,39.8L86.1,39.5L87.4,39.9L87.9,40.3L88.7,39.9L90.4,39.4L91.8,39.1L92.9,39.2L93.0,39.5L94" +
  ".1,39.5L94.3,39.0L95.9,38.7L95.6,37.7L95.7,36.9L96.2,36.2L97.2,35.8L98.1,36.7L99.0,36.6L99" +
  ".2,35.8L99.4,35.1L99.0,35.3L98.3,34.9L98.2,34.2L99.6,33.9L101.0,33.8L102.2,33.9L103.3,33.9" +
  "L104.6,33.3L103.4,32.8L101.4,32.9L99.4,33.3L97.6,33.5L97.0,32.9L95.9,32.5L96.2,31.4L95.6,3" +
  "0.4L96.2,29.8L97.2,29.1L99.7,27.9L100.4,27.7L100.3,27.2L98.8,26.7L96.9,27.0L95.8,27.7L96.0" +
  ",28.4L94.2,29.3L92.1,30.3L91.2,31.8L92.0,32.6L93.1,33.2L92.1,34.5L90.9,34.8L90.5,36.6L89.9" +
  ",37.7L88.5,37.6L87.9,38.4L86.6,38.5L86.3,37.4L85.3,36.2L84.5,34.6L83.7,33.9L81.5,35.2L80.1" +
  ",35.5L78.5,34.9L78.1,33.7L77.8,31.1L78.8,30.4L81.7,29.5L83.9,28.3L86.0,26.8L88.6,24.7L90.5" +
  ",23.8L93.5,22.4L96.0,21.9L97.8,22.0L99.5,21.1L101.5,21.1L103.5,20.9L107.0,21.7L105.6,22.0L" +
  "106.8,22.7L107.9,22.3L109.8,23.0L112.8,23.3L117.0,24.5L117.8,25.0L117.9,25.8L116.7,26.4L11" +
  "4.9,26.7L109.9,25.8L109.1,26.0L110.9,26.8L111.0,28.4L112.5,28.8L113.3,29.1L113.5,28.5L112." +
  "8,28.0L113.5,27.6L116.2,28.3L117.2,28.0L116.4,27.2L119.0,26.1L120.0,26.2L121.1,26.6L121.7," +
  "25.8L120.8,25.2L121.3,24.5L120.5,23.8L123.6,24.2L124.2,24.8L122.8,24.9L122.8,25.5L123.7,25" +
  ".9L125.4,25.7L125.7,25.0L128.0,24.4L131.9,23.5L132.7,23.5L131.7,24.2L133.0,24.3L133.8,24.0" +
  "L135.9,23.9L137.6,23.5L138.8,24.1L140.1,23.4L138.9,22.8L139.5,22.4L142.8,22.7L144.3,23.1L1" +
  "48.3,24.3L149.1,23.8L148.0,23.2L147.9,22.9L146.6,22.8L147.0,22.3L146.4,21.4L146.3,21.1L148" +
  ".4,20.1L149.1,19.1L149.9,18.8L152.9,19.1L153.1,19.8L152.1,20.7L152.7,21.0L153.1,21.8L152.8" +
  ",23.3L154.1,24.0L153.6,24.7L151.4,26.3L152.7,26.5L153.1,26.1L154.4,25.8L154.7,25.2L155.6,2" +
  "4.7L155.0,24.1L155.5,23.3L154.3,23.3L154.0,22.6L154.9,21.5L153.4,20.6L155.4,19.9L155.2,19." +
  "1L155.7,19.0L156.3,19.7L155.9,20.7L157.1,20.9L156.6,20.1L158.4,19.7L160.7,19.6L162.8,20.3L" +
  "161.8,19.4L161.7,18.2L163.6,17.9L166.3,18.0L168.7,17.8L167.8,17.3L169.1,16.5L170.4,16.5L17" +
  "2.5,16.0L175.4,15.8L175.8,15.5L178.7,15.4L179.6,15.6L182.1,15.1L184.2,15.1L184.5,14.6L185." +
  "5,14.1L188.2,13.7L190.1,14.0L188.6,14.3L191.1,14.5ZM126.8,54.1L127.4,54.9L127.9,55.0L128.2" +
  ",55.3L127.3,55.4L127.1,56.2L126.9,56.6L126.5,56.9L126.5,57.4L126.9,58.2L127.9,58.5L128.7,5" +
  "9.0L130.3,59.2L132.0,58.9L132.1,58.7L131.9,57.9L132.1,56.7L131.2,56.3L131.5,55.6L130.8,55." +
  "5L131.0,54.6L132.1,54.9L133.0,54.5L132.2,53.8L131.9,53.2L131.0,53.5L130.9,54.3L130.6,53.6L" +
  "130.5,53.3L130.8,52.8L130.6,52.5L129.3,52.1L128.8,51.1L128.2,50.8L128.1,50.4L129.2,50.5L12" +
  "9.2,49.7L130.2,49.5L131.2,49.7L131.4,48.6L131.2,47.9L130.0,48.0L129.1,47.7L127.8,48.2L126." +
  "8,48.4L126.3,49.1L125.2,49.3L124.1,50.4L125.1,51.5L125.0,52.2L126.2,53.5L126.8,54.1ZM-32.0" +
  ",13.9L-32.6,13.9L-34.6,13.8L-34.9,13.5L-32.7,13.5L-31.9,13.7L-32.0,13.9ZM-50.2,13.7L-52.3," +
  "14.0L-53.9,13.6L-53.0,13.3L-51.4,13.2L-49.8,13.3L-50.2,13.7ZM99.7,13.5L97.2,14.0L95.3,13.7" +
  "L96.0,13.4L95.3,13.1L97.6,12.8L98.1,13.2L99.7,13.5ZM-49.6,12.7L-51.0,12.9L-52.8,12.9L-52.8" +
  ",12.7L-51.7,12.4L-51.1,12.4L-49.6,12.7ZM-34.3,13.3L-35.9,13.5L-36.8,13.2L-37.3,12.8L-37.4," +
  "12.4L-35.9,12.4L-35.3,12.5L-34.0,12.9L-34.3,13.3ZM-39.0,13.0L-38.5,13.4L-40.3,13.3L-42.2,1" +
  "3.0L-44.6,12.9L-43.6,12.6L-44.9,12.3L-45.0,11.9L-42.8,12.0L-39.8,12.4L-39.0,13.0ZM189.0,13" +
  ".0L182.7,13.4L184.7,12.0L185.7,11.8L186.5,11.9L189.3,12.5L189.0,13.0ZM92.5,11.4L96.2,12.3L" +
  "93.4,12.7L92.7,13.5L91.8,13.7L91.2,14.7L89.9,14.7L87.5,14.0L88.5,13.6L86.9,13.3L84.7,12.4L" +
  "83.8,11.5L86.9,11.1L87.5,11.5L89.0,11.5L89.5,11.1L91.1,11.1L92.5,11.4ZM100.5,10.7L102.7,11" +
  ".0L101.0,11.6L97.8,11.8L94.5,11.6L94.3,11.3L92.7,11.3L91.5,10.8L95.0,10.4L96.6,10.7L97.7,1" +
  "0.4L100.5,10.7ZM129.0,10.5L127.5,10.6L126.5,10.7L126.4,10.9L125.1,11.1L123.9,10.8L124.5,10" +
  ".5L122.1,10.5L124.2,10.3L125.9,10.2L126.1,10.5L126.8,10.3L127.8,10.1L129.5,10.3L129.0,10.5" +
  "ZM183.3,12.4L180.8,12.5L177.7,12.2L175.9,11.7L175.1,11.0L173.5,10.7L176.4,10.0L178.8,9.7L1" +
  "81.0,10.3L183.5,11.4L183.3,12.4ZM-24.5,11.5L-23.1,11.8L-24.7,12.2L-26.7,13.0L-28.7,13.1L-3" +
  "1.0,13.0L-32.2,12.5L-32.2,12.1L-31.3,11.8L-33.3,11.8L-34.5,11.4L-35.2,10.9L-34.5,10.4L-33." +
  "7,10.1L-32.6,10.0L-33.0,9.8L-30.5,9.7L-29.0,10.3L-27.2,10.5L-25.3,10.8L-24.5,11.5ZM-3.9,7." +
  "7L-0.9,7.7L1.5,7.9L3.5,8.2L3.5,8.5L0.7,9.0L-1.9,9.2L-3.0,9.4L-0.5,9.4L-3.2,10.1L-5.0,10.4L" +
  "-6.9,11.3L-9.2,11.5L-9.9,11.7L-13.2,11.9L-11.7,12.0L-12.5,12.2L-11.5,12.7L-12.6,13.1L-14.3" +
  ",13.4L-14.8,13.9L-16.4,14.2L-16.2,14.5L-14.3,14.4L-14.3,14.7L-17.3,15.4L-20.2,15.1L-23.5,1" +
  "5.2L-25.1,15.1L-27.2,15.0L-27.4,14.5L-25.3,14.2L-25.8,13.4L-25.2,13.4L-22.2,13.8L-23.7,13." +
  "1L-25.5,12.9L-24.6,12.5L-22.6,12.2L-22.3,11.8L-23.9,11.4L-24.4,10.8L-21.3,10.9L-20.5,11.0L" +
  "-18.7,10.6L-21.2,10.5L-25.1,10.5L-27.1,10.2L-28.0,9.7L-29.3,9.4L-29.5,9.0L-27.9,8.8L-26.6," +
  "8.8L-24.4,8.6L-22.8,8.2L-21.4,8.2L-20.2,8.5L-19.4,7.9L-17.9,7.8L-15.9,7.6L-12.5,7.6L-11.9," +
  "7.7L-8.7,7.5L-6.3,7.6L-3.9,7.7ZM42.1,7.2L49.1,8.1L47.0,8.5L42.8,8.6L36.8,8.7L37.3,8.9L41.3" +
  ",8.7L44.6,9.1L46.8,8.8L47.7,9.2L46.5,9.8L49.3,9.4L54.7,9.0L58.0,9.2L58.7,9.7L54.1,10.5L53." +
  "5,10.7L49.9,10.9L52.5,11.0L51.2,11.8L50.3,12.5L50.4,13.7L51.7,14.5L50.0,14.5L48.1,14.9L50." +
  "2,15.4L50.4,16.4L49.3,16.5L50.7,17.4L48.2,17.5L49.5,18.0L49.2,18.4L47.6,18.5L46.0,18.5L47." +
  "4,19.3L47.4,19.8L45.2,19.3L44.7,19.6L46.2,19.9L47.6,20.6L48.1,21.5L46.1,21.7L45.2,21.3L43." +
  "8,20.6L44.2,21.4L42.9,22.0L45.9,22.0L47.4,22.1L44.4,23.0L41.4,23.9L38.1,24.3L36.9,24.3L35." +
  "8,24.7L34.2,25.9L31.8,26.7L31.1,26.7L29.6,27.0L28.0,27.3L27.0,28.0L27.0,28.7L26.5,29.5L24." +
  "6,30.4L25.1,31.2L24.6,32.1L24.0,33.2L22.5,33.3L20.8,32.4L18.6,32.4L17.5,31.8L16.8,30.7L14." +
  "9,29.3L14.3,28.6L14.1,27.6L12.6,26.6L13.0,25.7L12.3,25.3L13.4,24.0L15.0,23.6L15.5,23.2L15." +
  "7,22.3L14.4,22.7L13.8,22.9L12.8,23.0L11.5,22.7L11.4,21.9L11.8,21.3L12.9,21.3L15.1,21.6L13." +
  "2,20.9L12.2,20.5L11.1,20.7L10.2,20.4L11.4,19.3L10.7,18.9L9.9,18.2L8.5,17.0L7.1,16.6L7.1,16" +
  ".1L4.1,15.4L1.8,15.4L-1.2,15.4L-3.9,15.5L-5.2,15.1L-7.1,14.4L-4.2,14.1L-2.0,14.0L-6.7,13.7" +
  "L-9.2,13.3L-9.1,12.9L-4.9,12.3L-0.8,11.8L-0.4,11.4L-3.4,11.0L-2.4,10.5L1.5,9.8L3.1,9.6L2.6" +
  ",9.1L5.2,8.9L8.7,8.7L12.1,8.7L13.3,9.0L16.2,8.4L18.9,8.8L20.4,8.9L22.8,9.3L20.1,8.7L20.3,8" +
  ".2L24.0,7.5L27.9,7.6L29.3,7.2L33.2,7.1L42.1,7.2Z";
// The sort that keeps the home point last among a map's named points, on its own so a test can
// call it with the home point at any position in the list.
function worldPtOrder(pts, a, b) {
  return (pts[b][2] === true ? 1 : 0) - (pts[a][2] === true ? 1 : 0);
}
function worldMapEl(w) {
  const ns = svgNS,
    H = (v) => ((90 - v) * 200) / 180;
  // the whole world, Indonesia (115 E) in the middle of the frame
  const W = (v) => (((((v - 115 + 180) % 360) + 360) % 360) * 400) / 360;
  // zoom to the region the card needs (all places and route points), never past the full world view
  const xs = [W(w.from.ll[0])],
    ys = [H(w.from.ll[1])];
  for (const q of w.dests) {
    xs.push(W(q.ll[0]));
    ys.push(H(q.ll[1]));
  }
  for (const r of w.routes || [])
    for (const q of r.pts) {
      xs.push(W(q[0]));
      ys.push(H(q[1]));
    }
  let x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  let vw = Math.max((x1 - x0) * 1.35 + 40, 50),
    vh = Math.max((y1 - y0) * 1.35 + 30, 50);
  const asp = 400 / 200;
  if (vw / vh < asp) vw = vh * asp;
  else vh = vw / asp;
  if (vw >= 400) {
    vw = 400;
    vh = 200;
  }
  let vx = (x0 + x1) / 2 - vw / 2,
    vy = (y0 + y1) / 2 - vh / 2;
  vx = Math.max(0, Math.min(400 - vw, vx));
  vy = Math.max(0, Math.min(200 - vh, vy));
  const K = vw / 400;
  const d = document.createElement("div");
  d.style.cssText = "margin-top:8px;width:100%;flex:0 0 100%";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", vx + " " + vy + " " + vw + " " + vh);
  svg.style.cssText =
    "width:100%;height:auto;background:#cfe6f2;border-radius:6px;" +
    "display:bloc" +
    "k";
  const land = document.createElementNS(ns, "path");
  land.setAttribute("d", WORLD_D);
  land.style.cssText = "fill:#e7e2cf;stroke:#9b9578;stroke-width:" + 0.4 * K;
  svg.appendChild(land);
  {
    const l2 = land.cloneNode();
    l2.setAttribute("transform", "translate(400,0)");
    svg.appendChild(l2);
  }
  const pts = [[w.from, "#202b29", true]].concat(
    w.dests.map((x) => [x, "#1d4e89", x.noLine ? "nl" : false]),
  );
  for (const r of w.routes || []) {
    const pl = document.createElementNS(ns, "polyline");
    pl.setAttribute(
      "points",
      r.pts.map((q) => W(q[0]) + "," + H(q[1])).join(" "),
    );
    pl.style.cssText =
      "fill:none;stroke:" +
      r.col +
      ";stroke-width:" +
      1 * K +
      ";stroke-dasharray:" +
      4 * K +
      " " +
      2 * K;
    svg.appendChild(pl);
    for (const q of r.pts)
      if (q[2]) pts.push([{ n: q[2], ll: [q[0], q[1]] }, r.col, "wp"]);
  }
  for (const [p, , home] of pts) {
    if (home === false) {
      const ln = document.createElementNS(ns, "line");
      ln.setAttribute("x1", W(w.from.ll[0]));
      ln.setAttribute("y1", H(w.from.ll[1]));
      ln.setAttribute("x2", W(p.ll[0]));
      ln.setAttribute("y2", H(p.ll[1]));
      ln.style.cssText =
        "stroke:#1d4e89;stroke-width:" +
        0.8 * K +
        ";stroke-dasharray:" +
        3 * K +
        " " +
        2 * K;
      svg.appendChild(ln);
    }
  }
  for (const [p, col, home] of pts) {
    const c = document.createElementNS(ns, "circle");
    c.setAttribute("cx", W(p.ll[0]));
    c.setAttribute("cy", H(p.ll[1]));
    c.setAttribute("r", (home === true ? 3.2 : 2.6) * K);
    c.style.cssText = "fill:" + col + ";stroke:#fff;stroke-width:" + 0.8 * K;
    svg.appendChild(c);
  }
  // label placement: try several spots around each point, keep the first that hits no placed
  // label or point
  const boxes = pts.map(([p]) => ({
    x0: W(p.ll[0]) - 4 * K,
    x1: W(p.ll[0]) + 4 * K,
    y0: H(p.ll[1]) - 4 * K,
    y1: H(p.ll[1]) + 4 * K,
  }));
  const hit = (a, b) =>
    a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const order = pts.map((_, k) => k).sort((a, b) => worldPtOrder(pts, a, b));
  const lx0 = vx + 2 * K,
    lx1 = vx + vw - 2 * K,
    ly0 = vy + 2 * K,
    ly1 = vy + vh - 2 * K;
  for (const k of order) {
    const [p, , home] = pts[k],
      px = W(p.ll[0]),
      py = H(p.ll[1]),
      tw = (p.n.length * 5.4 + 2) * K,
      th = 10 * K;
    const cand =
      home === true
        ? [
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
            [0, 1],
            [0, -1],
          ]
        : [
            [1, -1],
            [-1, -1],
            [1, 1],
            [-1, 1],
            [0, -1],
            [0, 1],
            [1, 0],
            [-1, 0],
          ];
    let best = null;
    for (const dd of [6, 13, 22, 32]) {
      const dist = dd * K;
      for (const [sx, sy] of cand) {
        let bx =
          sx > 0
            ? px + dist * 0.8
            : sx < 0
              ? px - dist * 0.8 - tw
              : px - tw / 2;
        const by =
          sy > 0
            ? py + dist * 0.7 + th
            : sy < 0
              ? py - dist * 0.7
              : py + th / 2 - K;
        if (bx < lx0) bx = lx0;
        if (bx + tw > lx1) bx = lx1 - tw;
        const b = { x0: bx, x1: bx + tw, y0: by - th, y1: by };
        if (b.y0 < ly0 || b.y1 > ly1) continue;
        if (!boxes.some((o, m) => m !== k && hit(b, o))) {
          best = { b, dist: dd };
          break;
        }
      }
      if (best) break;
    }
    if (!best)
      best = {
        b: {
          x0: Math.min(px + 6 * K, lx1 - tw),
          x1: px + 6 * K + tw,
          y0: py - 14 * K,
          y1: py - 4 * K,
        },
        dist: 6,
      };
    const b = best.b;
    boxes.push(b);
    const t = document.createElementNS(ns, "text");
    t.setAttribute("x", b.x0);
    t.setAttribute("y", b.y1 - 1.5 * K);
    t.textContent = p.n;
    t.style.cssText =
      "font-size:" +
      9 * K +
      "px;font-weight:700;fill:#202b29;paint-order:stroke;stroke:#f" +
      "4f1eb;stroke-width:" +
      2.4 * K +
      "px";
    svg.appendChild(t);
    if (best.dist > 13) {
      const ln = document.createElementNS(ns, "line");
      ln.setAttribute("x1", px);
      ln.setAttribute("y1", py);
      ln.setAttribute("x2", Math.max(b.x0, Math.min(b.x1, px)));
      ln.setAttribute("y2", b.y1 - 4 * K);
      ln.style.cssText = "stroke:#202b29;stroke-width:" + 0.5 * K;
      svg.appendChild(ln);
    }
  }
  d.appendChild(svg);
  if (w.routes && w.routes.length) {
    const lg = document.createElement("div");
    lg.style.cssText =
      "font-size:12px;margin-top:4px;display:flex;flex-wrap:wrap;ga" +
      "p:2px 14px";
    lg.innerHTML = w.routes
      .map(
        (r) =>
          '<span style="color:' +
          r.col +
          ';font-weight:600;white-space:nowrap">\u2504\u00a0' +
          r.n.replace(/ /g, "\u00a0") +
          "</span>",
      )
      .join(" ");
    d.appendChild(lg);
  }
  return d;
}
// design settings (unverified): how decisions and settlements move Fate drift
const worldLabels = document.createElementNS(svgNS, "g");
worldLabels.setAttribute("pointer-events", "none");
const worldLabelEls = [];
for (const [nm, lon, lat, rk, alt] of COUNTRY_LABELS) {
  const t = document.createElementNS(svgNS, "text");
  t.setAttribute("text-anchor", "middle");
  t.setAttribute("font-style", "italic");
  t.setAttribute("fill", "#7d8a7a");
  t.setAttribute("stroke", "#c6c8c5");
  t.setAttribute("paint-order", "stroke");
  t.dataset.rank = String(rk);
  t.textContent = String(nm);
  worldLabelEls.push([t, lon, lat, alt]);
  const [wx, wy] = projLL(lon, lat);
  t.setAttribute("x", wx);
  t.setAttribute("y", wy);
  worldLabels.appendChild(t);
}
// The label order rule on its own, so a test can hand it a pair of names in the order that
// breaks it without having to make the map place them that way first.
function worldLabelOrderOk(t, b, shown, SOUTH) {
  return SOUTH.every(([s, n]) => {
    const o =
      t.textContent === s ? shown[n] : t.textContent === n ? shown[s] : null;
    if (!o) return true;
    const cy = (b[1] + b[3]) / 2,
      oy = (o[1] + o[3]) / 2;
    return t.textContent === s ? cy > oy : cy < oy;
  });
}
function worldLabelsFit() {
  if (wlPend) return;
  wlPend = true;
  requestAnimationFrame(() => {
    wlPend = false;
    try {
      const r = mapBox.getBoundingClientRect();
      if (!r.width) return;
      const fs = (Math.max(7, 11 * Math.min(1, r.width / 700)) * vw) / r.width,
        off = !!(G && G.on && G.fic);
      worldLabels.style.display = off ? "none" : "";
      if (off) return;
      const taken = [];
      for (const g of [gameLayer, startLayer])
        for (const e of g.children) {
          const q = e.getBBox();
          if (q.width && q.width < vw * 0.4)
            taken.push([q.x, q.y, q.x + q.width, q.y + q.height]);
        }
      const els = worldLabelEls
        .map((a) => a[0])
        .sort((p, q) => p.dataset.rank - q.dataset.rank);
      const vh = (vw * r.height) / r.width,
        x0 = cx - vw / 2,
        y0 = cy - vh / 2,
        pad = fs * 0.3;
      // Geographic order: the first name must sit south of the second when both are shown.
      const SOUTH = [
          ["Singapore", "Malaysia"],
          ["Malaysia", "Thailand"],
          ["Cambodia", "Thailand"],
        ],
        shown = {};
      const orderOk = (t, b) => worldLabelOrderOk(t, b, shown, SOUTH);
      const free = (b) =>
        b[0] >= x0 + pad &&
        b[2] <= x0 + vw - pad &&
        b[1] >= y0 + pad &&
        b[3] <= y0 + vh - pad &&
        !taken.some(
          (o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1],
        );
      for (const t of els) {
        t.setAttribute("font-size", fs.toFixed(2));
        t.setAttribute("stroke-width", (fs * 0.25).toFixed(2));
        t.style.display = "";
        const el = worldLabelEls.find((a) => a[0] === t),
          alts = el[3] || [];
        const [bx, by] = projLL(el[1], el[2]);
        const spots = [[bx, by]];
        for (const al of alts) spots.push(projLL(al[0], al[1]));
        let ok = false;
        for (const [sx, sy] of spots) {
          if (ok) break;
          for (const [ux, uy] of [
            [0, 0],
            [0, -1],
            [0, 1],
            [-1, 0],
            [1, 0],
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
            [0, -2],
            [0, 2],
            [-2, 0],
            [2, 0],
          ]) {
            t.setAttribute("x", sx + ux * fs * 1.3);
            t.setAttribute("y", sy + uy * fs * 1.1);
            const q = t.getBBox(),
              b = [q.x, q.y, q.x + q.width, q.y + q.height];
            let dx = 0,
              dy = 0;
            if (b[0] < x0 + pad) dx = x0 + pad - b[0];
            else if (b[2] > x0 + vw - pad) dx = x0 + vw - pad - b[2];
            if (b[1] < y0 + pad) dy = y0 + pad - b[1];
            else if (b[3] > y0 + vh - pad) dy = y0 + vh - pad - b[3];
            if (Math.abs(dx) > fs * 3 || Math.abs(dy) > fs * 2) continue;
            if (dx || dy) {
              t.setAttribute("x", sx + ux * fs * 1.3 + dx);
              t.setAttribute("y", sy + uy * fs * 1.1 + dy);
            }
            const q2 = t.getBBox(),
              b2 = [q2.x, q2.y, q2.x + q2.width, q2.y + q2.height];
            if (free(b2) && orderOk(t, b2)) {
              taken.push(b2);
              shown[t.textContent] = b2;
              ok = true;
              break;
            }
          }
        }
        if (!ok) t.style.display = "none";
      }
    } catch (err) {
      G.note = "A map label could not be placed: " + err.message;
    }
  });
}
svg.appendChild(worldLabels);
worldLabelsFit();
const gameLayer = document.createElementNS(svgNS, "g");
gameLayer.setAttribute("pointer-events", "none");
svg.appendChild(gameLayer);
const startLayer = document.createElementNS(svgNS, "g");
startLayer.setAttribute("pointer-events", "none");
svg.appendChild(startLayer);
// The page's first fit runs here, once the layers it draws into exist. Called at the top of the
// script it reached drawStart and worldLabelsFit before they were created, and the page loaded
// with a temporal dead zone ReferenceError on its status line.
onResize();
function hexRing(x, y, stroke, w) {
  const p = document.createElementNS(svgNS, "path");
  p.setAttribute("d", cell.getAttribute("d"));
  p.setAttribute("transform", "translate(" + x + "," + y + ")");
  p.setAttribute("fill", "none");
  p.style.fill = "none";
  p.setAttribute("stroke", stroke);
  p.setAttribute("stroke-width", w);
  return p;
}
function hexText(x, y, ch, size, fill) {
  const t = document.createElementNS(svgNS, "text");
  t.setAttribute("x", x);
  t.setAttribute("y", y);
  t.setAttribute("text-anchor", "middle");
  t.setAttribute("dominant-baseline", "central");
  t.setAttribute("font-size", size);
  t.setAttribute("fill", fill);
  t.textContent = ch;
  return t;
}
// A settlement's star sits inside its ring, and the star's own box decides whether it does: a
// star glyph is wider than the circle at the same number on most fonts, and the font is the
// phone's, not ours, which is why it fitted on some devices and not others (Irvan, 20 Dec 2026,
// still open on 24 Dec). Measure the glyph and scale it to the ring's inner square instead of
// trusting a constant, so it holds at every zoom and every font.
function fitStarToRing(t, r) {
  if (!r || typeof t.getBBox !== "function") return;
  const b = t.getBBox();
  const box = Math.max(b.width, b.height);
  if (!box) return;
  // The inner square of a circle of radius r, with a little air on each side.
  const want = r * 1.4;
  // No branch here: a star that already fits is scaled by 1, which is the size it had, so the
  // drawing has no arm a test cannot reach.
  const fits = Math.min(1, want / box);
  const size = parseFloat(t.getAttribute("font-size")) || box;
  t.setAttribute("font-size", size * fits);
  // Centred on the ring, not only fitted in it: a font's star does not sit symmetrically in the
  // box the page anchors on, so the ink leans a little to one side of the ring's centre (0.04 of a
  // map unit at Medang's first view, 0.09 at Ternate's, and it grows with the ring). Measure the
  // ink once the size is settled and move the glyph by the difference, so the star a player sees
  // is centred on every font rather than on the ones whose star happens to be symmetric
  // (bendang #5, Irvan 24 December 2026; measured by tools/first_view_marker_check.js).
  const ink = t.getBBox();
  const x = parseFloat(t.getAttribute("x")),
    y = parseFloat(t.getAttribute("y"));
  t.setAttribute("x", x - (ink.x + ink.width / 2 - x));
  t.setAttribute("y", y - (ink.y + ink.height / 2 - y));
}
function hexNeighbors(i) {
  const x = HEXES[i][0],
    y = HEXES[i][1];
  const out = [];
  for (let j = 0; j < HEXES.length; j++) {
    const dx = HEXES[j][0] - x,
      dy = HEXES[j][1] - y;
    const d2 = dx * dx + dy * dy;
    if (d2 > 1 && d2 < 30) out.push(j);
  }
  return out;
}
// Expedition travel: real distance (map units are about 5 km) at the speed of the vehicle used.
// Older vehicles stay in use after newer ones appear, so each journey draws its land and water
// vehicles from an era mix (plain defaults). Speeds are km per day; the sailing figure follows
// Yijing's 20-day voyage from Guangzhou to Srivijaya (about 3,000 km).
function dottedLine(pts, uw, col) {
  if (!pts || pts.length < 2) return;
  const pl = document.createElementNS(svgNS, "polyline");
  pl.setAttribute(
    "points",
    pts.map((q) => q[0].toFixed(2) + "," + q[1].toFixed(2)).join(" "),
  );
  pl.style.cssText =
    "fill:none;stroke:" +
    (col || "#7a1f1f") +
    ";stroke-width:" +
    1.5 * uw +
    "px;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:0 " +
    3.6 * uw +
    "px;pointer-events:none;opacity:0.95";
  gameLayer.appendChild(pl);
}
function voyagePts(e) {
  if (!e || !e.route || !G.cities.length || G.cities[0].hex == null)
    return null;
  const o = HEXES[G.cities[0].hex];
  return e.route.map((q) =>
    q[0] === null ? [o[0], o[1]] : projLL(q[0], q[1]),
  );
}
function alongPts(P, f) {
  // A journey of one point has no leg to walk along: it sits at that point rather than dividing
  // by a leg it does not have. An expedition planned to the hex it already stands on is one.
  if (P.length < 2) return P[0];
  let tot = 0;
  const L = [];
  for (let i = 0; i < P.length - 1; i++) {
    const d = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    L.push(d);
    tot += d;
  }
  let r = Math.min(1, Math.max(0, f)) * tot,
    i = 0;
  while (i < L.length - 1 && r > L[i]) {
    r -= L[i];
    i++;
  }
  const g = L[i] > 0 ? Math.min(1, r / L[i]) : 0;
  return [
    P[i][0] + (P[i + 1][0] - P[i][0]) * g,
    P[i][1] + (P[i + 1][1] - P[i][1]) * g,
  ];
}
const VEH_P = {
  horse:
    "M-1.4,-0.1 Q-1.3,-0.5 -0.8,-0.4 L0.2,-0.4 L0.45,-1.0 " +
    "L0.6,-1.05 L0.7,-1.35 L0.85,-1.1 L1.45,-0.75 L1.5,-0.55 " +
    "L1.15,-0.5 L0.8,-0.65 L0.65,-0.3 L0.7,0.1 L0.85,0.95 " +
    "L0.65,0.95 L0.35,0.2 L0.25,0.95 L0.05,0.95 L0.05,0.2 " +
    "L-0.5,0.2 L-0.7,0.95 L-0.9,0.95 L-0.95,0.15 L-1.1,0.0 " +
    "Q-1.2,0.35 -1.5,0.45 Q-1.35,0.15 -1.3,-0.05 Z",
  ship: "M-1.2,0.3 L1.2,0.3 L0.7,0.9 L-0.7,0.9 Z M0,0.3 L0,-1.2 M0,-1.1 L0.9,0.1 L0,0.1 Z",
  steam:
    "M-1.3,0.3 L1.3,0.3 L0.8,0.9 L-0.8,0.9 Z M-0.6,0.3 " +
    "L-0.6,-0.3 L0.6,-0.3 L0.6,0.3 M-0.2,-0.3 L-0.2,-0.9 " +
    "L0.2,-0.9 L0.2,-0.3",
  train:
    "M-1.3,-0.7 L1.1,-0.7 L1.4,0 L1.4,0.5 L-1.3,0.5 Z M-0.9,-0.4 " +
    "L-0.4,-0.4 L-0.4,-0.1 L-0.9,-0.1 Z M0,-0.4 L0.5,-0.4 " +
    "L0.5,-0.1 L0,-0.1 Z",
  car: "M-1.3,0.4 L-1.3,-0.1 L-0.8,-0.2 L-0.4,-0.7 L0.5,-0.7 L0.9,-0.2 L1.3,-0.1 L1.3,0.4 Z",
  plane:
    "M1.6,0 L1.1,-0.18 L0.3,-0.2 L-0.5,-1.1 L-0.9,-1.1 " +
    "L-0.5,-0.2 L-1.2,-0.2 L-1.5,-0.6 L-1.8,-0.6 L-1.5,0 " +
    "L-1.8,0.6 L-1.5,0.6 L-1.2,0.2 L-0.5,0.2 L-0.9,1.1 L-0.5,1.1 " +
    "L0.3,0.2 L1.1,0.18 Z",
};
window.VEH_P = VEH_P;
function vehicleIcon(veh, x, y, s) {
  const g = document.createElementNS(svgNS, "g");
  g.setAttribute(
    "transform",
    "translate(" + x + "," + y + ") scale(" + s * 0.5 + ")",
  );
  const P = VEH_P;
  const ink = veh === "horse";
  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("d", P[veh] || P.horse);
  path.setAttribute("fill", ink ? "#202b29" : "#ffffff");
  path.setAttribute("stroke", "#202b29");
  path.setAttribute("stroke-width", "0.3");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("stroke-linecap", "round");
  path.style.cssText =
    "fill:" +
    (ink ? "#202b29" : "#ffffff") +
    ";stroke:#202b29;stroke-width:" +
    (ink ? 0.12 : 0.26) +
    ";stroke-linejoin:round;stroke-linecap:round;opacity:1";
  const halo = path.cloneNode();
  halo.style.cssText =
    "fill:none;stroke:#ffffff;stroke-width:0.7;stroke-linejoin:ro" +
    "und;stroke-l" +
    "inecap:round;opacity:1";
  g.appendChild(halo);
  g.appendChild(path);
  if (veh === "train" || veh === "car")
    for (const cx of veh === "car" ? [-0.7, 0.7] : [-0.8, 0.6]) {
      const w = document.createElementNS(svgNS, "circle");
      w.setAttribute("cx", cx);
      w.setAttribute("cy", 0.5);
      w.setAttribute("r", 0.27);
      w.style.cssText =
        "fill:#202b29;stroke:#ffffff;stroke-width:0.1;opacity:1";
      g.appendChild(w);
    }
  return g;
}
function hexFlag(x, y, fill, s) {
  const g = document.createElementNS(svgNS, "g");
  const pole = document.createElementNS(svgNS, "line");
  pole.setAttribute("x1", x);
  pole.setAttribute("y1", y + s);
  pole.setAttribute("x2", x);
  pole.setAttribute("y2", y - s);
  pole.setAttribute("stroke", "#202b29");
  pole.setAttribute("stroke-width", s * 0.16);
  const fl = document.createElementNS(svgNS, "path");
  fl.setAttribute(
    "d",
    "M" +
      x +
      "," +
      (y - s) +
      " L" +
      (x + s * 1.2) +
      "," +
      (y - s * 0.58) +
      " L" +
      x +
      "," +
      (y - s * 0.16) +
      " Z",
  );
  fl.setAttribute("fill", fill);
  fl.setAttribute("stroke", "#202b29");
  fl.setAttribute("stroke-width", s * 0.09);
  const base = document.createElementNS(svgNS, "circle");
  base.setAttribute("cx", x);
  base.setAttribute("cy", y + s);
  base.setAttribute("r", s * 0.2);
  base.setAttribute("fill", "#202b29");
  g.appendChild(pole);
  g.appendChild(fl);
  g.appendChild(base);
  return g;
}
function hexDot(x, y, r, fill) {
  const c = document.createElementNS(svgNS, "circle");
  c.setAttribute("cx", x);
  c.setAttribute("cy", y);
  c.setAttribute("r", r);
  c.setAttribute("fill", fill);
  c.setAttribute("stroke", "#ffffff");
  c.setAttribute("stroke-width", "0.5");
  return c;
}
let moveOpts = [];
function drawStart() {
  startLayer.innerHTML = "";
  if (G.on || EMBED) return;
  const mw = Math.min(vw, 1200),
    r = mw * 0.02,
    fs = mw * 0.032,
    hw = mw * 0.006;
  KINGDOMS.forEach((k, i) => {
    if (k.nostart) return;
    const x = HEXES[k.hex][0],
      y = HEXES[k.hex][1];
    const dot = hexDot(x, y, r, k.color);
    dot.setAttribute("stroke", "#202b29");
    dot.setAttribute("stroke-width", hw);
    startLayer.appendChild(dot);
    // The label a player picks by, named the way the run will name it at its first turn rather
    // than off the realm file: realmNameAt is the one place that rule lives (site/realm-name.js).
    // No realm's start year falls after a handover today, so this changes nothing on screen; it
    // removes the last static read of a realm's name from a surface that has a year to give it.
    const lbl = hexText(
      x + (k.lab ? k.lab[0] * r : 0),
      y + (k.lab ? k.lab[1] * r : -r * 1.9),
      realmNameAt(k, k.year, {}),
      fs,
      k.color,
    );
    lbl.style.paintOrder = "stroke";
    lbl.style.stroke = "#f4f1eb";
    lbl.style.strokeWidth = hw * 1.6 + "px";
    lbl.style.fontWeight = "600";
    startLayer.appendChild(lbl);
  });
}
let placed = [];
// A label shrinks while it would touch another, down to a readable floor (6 of 11 px), then hides.
// The size that fit is left in lastFit for the caller.
let lastFit = 0;
function labelFits(lx, ly, nm, fs) {
  for (let s = fs; s >= (fs * 6) / 11 - 1e-9; s *= 0.9) {
    const w = nm.length * s * 0.62,
      h = s * 1.2;
    const b = [lx - w / 2, ly - h / 2, lx + w / 2, ly + h / 2];
    let hit = false;
    for (const p of placed)
      if (b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1]) {
        hit = true;
        break;
      }
    if (!hit) {
      placed.push(b);
      lastFit = s;
      return true;
    }
  }
  return false;
}
// Where a settlement's own name goes: never under its own marker, never past the map's edge, and
// on the first side that is free. Right, left, below, above, each tried again a little further
// out, and the name hides only when all four are blocked (Irvan, 23 Dec 2026: Pasai's name sat
// under its star, and Medang's were clipped by the edge of the map).
// A place the record gives two names to is drawn with both: the Melayu kingdom sat in what is
// now West Sumatra and Jambi, and the exact centre is disputed, so the label carries both names
// rather than picking one (Irvan, 25 December 2026). The internal name stays the site's own.
const PLACE_LABEL = { Melayu: "Melayu/Jambi" };
function placeLabel(nm) {
  return PLACE_LABEL[nm] || nm;
}
function townLabel(x, y, nm, fs, gap) {
  const vb = svg.viewBox.baseVal,
    h = fs * 1.2,
    w = nm.length * fs * 0.62;
  for (const d of [0, gap * 0.6, gap * 1.3, gap * 2]) {
    for (const t of [
      [x + gap + d + w / 2, y],
      [x - gap - d - w / 2, y],
      [x, y + gap + d + h / 2],
      [x, y - gap - d - h / 2],
    ]) {
      const b = [t[0] - w / 2, t[1] - h / 2, t[0] + w / 2, t[1] + h / 2];
      if (
        b[0] < vb.x ||
        b[1] < vb.y ||
        b[2] > vb.x + vb.width ||
        b[3] > vb.y + vb.height
      )
        continue;
      if (labelFits(t[0], t[1], nm, fs)) return [t[0], t[1], lastFit];
    }
  }
  return null;
}
function runAnims(uw, fs, extra) {
  extra = extra || [];
  const list = ANIMS.concat(extra),
    tok = ++animTok,
    t0 = performance.now();
  let dur = 8000;
  for (const a of list) {
    let L = 0;
    for (let i = 0; i < a.pts.length - 1; i++)
      L += Math.hypot(
        a.pts[i + 1][0] - a.pts[i][0],
        a.pts[i + 1][1] - a.pts[i][1],
      );
    dur = Math.max(dur, Math.min(24000, L * 450));
  }

  const grp = document.createElementNS(svgNS, "g");
  gameLayer.appendChild(grp);
  const at = (a, f) => {
    const el = f * a.total;
    let k = 0;
    while (k < a.cum.length - 1 && a.cum[k] <= el) k++;
    const lo = k ? a.cum[k - 1] : 0,
      hi = a.cum[k],
      g = hi > lo ? Math.min(1, Math.max(0, (el - lo) / (hi - lo))) : 1;
    const A = a.pts[k],
      B = a.pts[k + 1];
    return [A[0] + (B[0] - A[0]) * g, A[1] + (B[1] - A[1]) * g, a.vehs[k]];
  };
  const step = (now) => {
    if (tok !== animTok || !G.on) return;
    const raw = (now - t0) / dur,
      loop = (!!G.arr && !G.pending) || extra.length > 0,
      f = loop ? raw % 1 : Math.min(1, raw);
    grp.innerHTML = "";
    for (const a of list) {
      const [x, y, v] = at(a, f);
      grp.appendChild(vehicleIcon(v, x, y, fs));
    }
    if (loop || raw < 1) requestAnimationFrame(step);
    else {
      ANIMS = [];
      drawGame();
    }
  };
  requestAnimationFrame(step);
}
// Rail (dashed crimson line) and roads (amber line) open at the current year, under the cities.
function drawLayers() {
  hexGrid();
  const mk = (paths, css, halo) => {
    for (const p of paths) {
      if (p.y > G.t || p.hs.length < 2) continue;
      const el = document.createElementNS(svgNS, "path");
      el.setAttribute(
        "d",
        "M" +
          p.hs
            .map((h) => HEXES[h][0].toFixed(1) + "," + HEXES[h][1].toFixed(1))
            .join("L"),
      );
      el.setAttribute("pointer-events", "none");
      el.style.cssText = css;
      if (halo) {
        const hl = el.cloneNode();
        hl.style.cssText = halo;
        gameLayer.appendChild(hl);
      }
      gameLayer.appendChild(el);
    }
  };
  const halo =
    "fill:none;stroke:#ffffff;stroke-width:2.8;opacity:0.9;stroke-linejoin:round";
  mk(ROADPATHS, "fill:none;stroke:#e0a030;stroke-width:1.2;opacity:1", halo);
  mk(
    RAILPATHS,
    "fill:none;stroke:#d6336c;stroke-width:1.2;stroke-dasharray:2.6 1.6;opacity:1",
    halo,
  );
}
function drawGame(seed) {
  worldLabelsFit();
  gameLayer.innerHTML = "";
  moveOpts = [];
  bordersPaint();
  fogPaint();
  drawStart();
  if (!G.on) return;
  drawLayers();
  const uw = vw / (mapBox.getBoundingClientRect().width || 400);
  // circles keep one size on the map (so they grow and shrink with the zoom, like the geography);
  // text stays readable on screen. A floor keeps them visible on the whole-world view.
  const uc = Math.max(uw * 0.4, Math.min(VB_ID.w / 411, uw * 0.75));
  // no two markers overlap: a circle is at most 0.45 of the gap to the nearest marker
  const mp = [];
  for (const c of G.cities) {
    const st = c.hex == null ? KINGDOMS[G.k].sites[c.name] : null;
    if (c.hex != null) mp.push(HEXES[c.hex]);
    else if (c.tile != null) mp.push(tileXY(c.tile));
    else if (Array.isArray(st)) mp.push(projLL(st[0], st[1]));
  }
  for (const m of MARKS) if (G.t >= m[2]) mp.push(projLL(m[1][0], m[1][1]));
  {
    const K0 = KINGDOMS[G.k];
    for (const nm of K0.cities) {
      const st = K0.sites[nm];
      if (st == null || G.cities.some((c) => c.name === nm)) continue;
      mp.push(Array.isArray(st) ? projLL(st[0], st[1]) : HEXES[st]);
    }
    if (typeof rivalList === "function")
      for (const rv of rivalList()) mp.push(HEXES[rv.hex]);
  }
  let dmin = 1e9;
  for (let i = 0; i < mp.length; i++)
    for (let j = i + 1; j < mp.length; j++) {
      const d = Math.hypot(mp[i][0] - mp[j][0], mp[i][1] - mp[j][1]);
      if (d > 0.5 && d < dmin) dmin = d;
    }
  const fit = Math.min(1, (0.45 * dmin) / (7 * uc));
  const cr = 7 * uc * fit,
    ss = 9 * uc * fit,
    fs = 11 * uw;
  placed = seed ? seed.slice() : [];
  for (const c of G.cities) {
    const aSite = c.hex == null ? KINGDOMS[G.k].sites[c.name] : null;
    if (c.hex == null && c.tile == null && !Array.isArray(aSite)) continue;
    // A town on a world tile (#7) is drawn where its tile is, and named, so the picture shows the
    // place the player chose rather than a holding with no place on the map.
    const [x, y] =
      c.tile != null
        ? tileXY(c.tile)
        : c.hex == null
          ? projLL(aSite[0], aSite[1])
          : [HEXES[c.hex][0], HEXES[c.hex][1]];
    const dot = hexDot(x, y, cr, KINGDOMS[G.k].color);
    dot.setAttribute("stroke", "#202b29");
    dot.setAttribute("stroke-width", 1.6 * uc * fit);
    gameLayer.appendChild(dot);
    const star = hexText(x, y, "\u2605", ss, "#ffffff");
    gameLayer.appendChild(star);
    fitStarToRing(star, cr);
    placed.push([x - cr * 1.6, y - cr * 1.6, x + cr * 1.6, y + cr * 1.6]);
    if (c.hex == null) {
      const spot = townLabel(x, y, c.name, fs, cr + fs * 0.45);
      if (spot) {
        const lb = hexText(
          spot[0],
          spot[1],
          placeLabel(c.name),
          spot[2],
          "#202b29",
        );
        lb.style.paintOrder = "stroke";
        lb.style.stroke = "#f4f1eb";
        lb.style.strokeWidth = 2.6 * uw + "px";
        lb.style.fontWeight = "700";
        gameLayer.appendChild(lb);
      }
    }
  }
  if (typeof drawHints === "function") drawHints(cr, cr, gameLayer);
  // A first view shows no mark at all, ring or label (Irvan, 27 December 2026: "why do we want
  // non settlement city label in first view map, it is too confusing"). A mark is a documented
  // place with no realm of its own, and it belongs to the maps a player has explored, not to the
  // picture that opens a realm: its ring alone reads as a town the realm does not have.
  const markList = G.pv ? [] : MARKS;
  for (let mi = 0; mi < markList.length; mi++) {
    const m = markList[mi];
    if (G.t < m[2]) continue;
    if (typeof fogActive === "function" && fogActive()) {
      const mh =
        MARKHX[mi] === undefined
          ? (MARKHX[mi] = fogHexAt(projLL(m[1][0], m[1][1])))
          : MARKHX[mi];
      const mst = G.fog ? G.fog.charAt(mh) : "2";
      if (mh >= 0 && mst !== "2") continue;
    }
    const [x, y] = projLL(m[1][0], m[1][1]);
    const d = hexDot(x, y, cr * 0.7, "none");
    d.setAttribute("stroke", "#202b29");
    d.setAttribute("stroke-width", 1.2 * uc * fit);
    gameLayer.appendChild(d);
    placed.push([x - cr, y - cr, x + cr, y + cr]);
    // A mark is a documented place with no realm of its own, and its label carries the year the
    // record first names it. Two rules it now shares with a settlement's own name (Irvan, 24
    // December 2026: "Ternate 1522" and "Solor 1566" on the Ternate first view, one off the left
    // edge and one naming a place already labelled): the label may not cross the edge of the map,
    // and a place whose settlement name is already on the map gets no second label. The dot stays
    // either way: it marks the place, the label is what would repeat or run off.
    const place = m[0].replace(/\s+\d{3,4}$/, "");
    if (G.cities.some((c) => c.name === place)) continue;
    const wEst = m[0].length * fs * 0.62;
    const vb = svg.viewBox.baseVal,
      hEst = fs * 1.2,
      inside = (tx, ty) =>
        tx - wEst / 2 >= vb.x &&
        tx + wEst / 2 <= vb.x + vb.width &&
        ty - hEst / 2 >= vb.y &&
        ty + hEst / 2 <= vb.y + vb.height;
    let lx = x,
      ly = 0;
    if (labelFits(x, y + cr * 2.4, m[0], fs) && inside(x, y + cr * 2.4))
      ly = y + cr * 2.4;
    else if (labelFits(x, y - cr * 2.4, m[0], fs) && inside(x, y - cr * 2.4))
      ly = y - cr * 2.4;
    else if (
      labelFits(x + cr * 1.5 + wEst / 2, y, m[0], fs) &&
      inside(x + cr * 1.5 + wEst / 2, y)
    ) {
      lx = x + cr * 1.5 + wEst / 2;
      ly = y;
    } else if (
      labelFits(x - cr * 1.5 - wEst / 2, y, m[0], fs) &&
      inside(x - cr * 1.5 - wEst / 2, y)
    ) {
      lx = x - cr * 1.5 - wEst / 2;
      ly = y;
    }
    if (!ly) continue;
    const lb = hexText(lx, ly, m[0], lastFit, "#202b29");
    lb.style.paintOrder = "stroke";
    lb.style.stroke = "#f4f1eb";
    lb.style.strokeWidth = 2.6 * uw + "px";
    lb.style.fontWeight = "700";
    gameLayer.appendChild(lb);
  }
  {
    const K = KINGDOMS[G.k];
    const r = 5 * uc * fit;
    for (const nm of K.cities) {
      const site = K.sites[nm];
      if (site == null || G.cities.some((c) => c.name === nm)) continue;
      const hx = Array.isArray(site) ? -1 : site;
      if (typeof fogActive === "function" && fogActive()) {
        const fh = hx >= 0 ? hx : fogHexAt(projLL(site[0], site[1]));
        const fst = G.fog ? G.fog.charAt(fh) : "2";
        if (fh >= 0 && fst !== "2") continue;
      }
      const [x, y] = Array.isArray(site)
        ? projLL(site[0], site[1])
        : [HEXES[hx][0], HEXES[hx][1]];
      const ring = document.createElementNS(svgNS, "circle");
      ring.setAttribute("cx", x);
      ring.setAttribute("cy", y);
      ring.setAttribute("r", r);
      ring.setAttribute("fill", "none");
      ring.setAttribute("stroke", "#202b29");
      ring.setAttribute("stroke-width", 0.9 * uc * fit);
      ring.setAttribute("stroke-dasharray", 2.4 * uc + " " + 1.7 * uc);
      gameLayer.appendChild(ring);
      const spot = townLabel(x, y, nm, fs, r + fs * 0.45);
      if (spot) {
        const lbl = hexText(
          spot[0],
          spot[1],
          placeLabel(nm),
          spot[2],
          "#202b29",
        );
        lbl.style.paintOrder = "stroke";
        lbl.style.stroke = "#f4f1eb";
        lbl.style.strokeWidth = 2.6 * uw + "px";
        lbl.style.fontWeight = "700";
        gameLayer.appendChild(lbl);
      }
    }
  }
  if (typeof rivalList === "function") {
    const rr = 6 * uc * fit;
    for (const rv of rivalList()) {
      const st = G.fog ? G.fog.charAt(rv.hex) : "2";
      if (fogActive() && st !== "1" && st !== "2") continue;
      const x = HEXES[rv.hex][0],
        y = HEXES[rv.hex][1];
      const ring = document.createElementNS(svgNS, "circle");
      ring.setAttribute("cx", x);
      ring.setAttribute("cy", y);
      ring.setAttribute("r", rr);
      ring.setAttribute("fill", "none");
      ring.setAttribute("stroke", rv.color);
      ring.setAttribute("stroke-width", 1.5 * uc);
      gameLayer.appendChild(ring);
      if (fogActive() && st !== "2") continue;
      if (labelFits(x, y + rr * 2.2, rv.name, fs)) {
        const lbl = hexText(x, y + rr * 2.2, rv.name, lastFit, rv.color);
        lbl.style.paintOrder = "stroke";
        lbl.style.stroke = "#f4f1eb";
        lbl.style.strokeWidth = 2.6 * uw + "px";
        lbl.style.fontWeight = "700";
        gameLayer.appendChild(lbl);
      }
    }
  }
  if (G.era === "modern" && typeof claimList === "function") {
    const r = 5 * uw;
    let ci = 0;
    for (const cl of claimList()) {
      if (claimHeld(cl)) continue;
      if (
        typeof fogActive === "function" &&
        fogActive() &&
        (G.fog ? G.fog.charAt(cl.hex) : "2") !== "2"
      )
        continue;
      const x = HEXES[cl.hex][0],
        y = HEXES[cl.hex][1];
      const ring = document.createElementNS(svgNS, "circle");
      ring.setAttribute("cx", x);
      ring.setAttribute("cy", y);
      ring.setAttribute("r", r);
      ring.setAttribute("fill", "none");
      ring.setAttribute("stroke", "#8a5a2b");
      ring.setAttribute("stroke-width", 0.9 * uc * fit);
      ring.setAttribute("stroke-dasharray", 2.4 * uc + " " + 1.7 * uc);
      gameLayer.appendChild(ring);
      const ang = ci * 2.4;
      const lx = x + Math.cos(ang) * r * 3.2,
        ly = y + Math.sin(ang) * r * 3.2;
      if (labelFits(lx, ly, cl.name, fs)) {
        const lbl = hexText(lx, ly, cl.name, lastFit, "#8a5a2b");
        lbl.style.paintOrder = "stroke";
        lbl.style.stroke = "#f4f1eb";
        lbl.style.strokeWidth = 2.6 * uw + "px";
        lbl.style.fontWeight = "700";
        gameLayer.appendChild(lbl);
      }
      ci++;
    }
  }
  if (
    G.pending &&
    G.pending.exp &&
    G.cities.length &&
    G.cities[0].hex != null
  ) {
    const o = HEXES[G.cities[0].hex];
    if (!G.pending.pv) {
      const mix = G.pending.expLand ? landMix(G.t) : seaMix(G.t);
      G.pending.pv = mix.reduce((a2, b2) => (b2[1] > a2[1] ? b2 : a2))[0];
    }
    // deterministic: the era's commonest mode (Irvan, 3 Dec),
    // until the Expedition Design review picks the full rules
    gameLayer.appendChild(
      vehicleIcon(G.pending.pv, o[0] + 16 * uw, o[1] - 9 * uw, fs),
    );
  }
  for (const u of G.units) {
    if (!u.path) planUnit(u);
    dottedLine(
      u.path.map((h) => [HEXES[h][0], HEXES[h][1]]),
      uw,
    );
  }
  if (G.arr && G.arr.pts) dottedLine(G.arr.pts, uw);
  {
    const vp = voyagePts(G.exp);
    if (vp) {
      dottedLine(vp, uw);
      const f = Math.min(
          1,
          Math.max(0, (G.t - G.exp.t0) / Math.max(1e-6, G.exp.dueT - G.exp.t0)),
        ),
        g = f < 0.5 ? f * 2 : (1 - f) * 2,
        q = alongPts(vp, g);
      if (f >= 0.05)
        gameLayer.appendChild(
          vehicleIcon("ship", q[0] + 16 * uw, q[1] - 9 * uw, fs),
        );
    }
  }
  const dep = [];
  for (const u of G.units) {
    if (
      u.path &&
      u.path.length > 1 &&
      u.cum &&
      u.total > 0 &&
      (G.t - u.t0) * 365.25 < 0.05 * u.total
    )
      dep.push({
        pts: u.path.map((h) => [HEXES[h][0], HEXES[h][1]]),
        vehs: legVehs(u),
        // A save written before a route was shortened can carry more cumulative steps than its
        // path has legs; the stepper walks the path, so the list is cut to it here.
        cum: u.cum.slice(0, u.path.length - 1),
        total: u.total,
      });
  }
  {
    const vp = voyagePts(G.exp);
    // A voyage of one point has no leg to step along, so it is not a journey to animate; the
    // dotted line above draws nothing for it too.
    if (
      vp &&
      vp.length > 1 &&
      G.t - G.exp.t0 < 0.05 * (G.exp.dueT - G.exp.t0)
    ) {
      let c = 0;
      const cum = [];
      for (let i = 0; i < vp.length - 1; i++) {
        c += Math.hypot(vp[i + 1][0] - vp[i][0], vp[i + 1][1] - vp[i][1]);
        cum.push(c);
      }
      dep.push({ pts: vp, vehs: vp.slice(1).map(() => "ship"), cum, total: c });
    }
  }
  if (ANIMS.length || dep.length) runAnims(uw, fs, dep);
  {
    const ap = G.arr && (G.arr.xy || HEXES[G.arr.hex]);
    if (!ANIMS.length && ap)
      gameLayer.appendChild(
        vehicleIcon(G.arr.veh, ap[0] + 16 * uw, ap[1] - 9 * uw, fs),
      );
  }
  for (const u of G.units) {
    // Every unit was planned by the loop above, so there is no unplanned unit to plan here.
    unitPlace(u);
    // unitPlace() above always sets u.x and u.y from the unit's own route, so there is no
    // fallback to the hex centre here.
    let x = u.x,
      y = u.y;
    if (
      G.cities.some(
        (c) =>
          c.hex === u.hex &&
          Math.hypot(HEXES[c.hex][0] - x, HEXES[c.hex][1] - y) < 1,
      )
    ) {
      x += 16 * uw;
      y -= 9 * uw;
    }
    if (!((G.t - u.t0) * 365.25 < 0.05 * u.total))
      gameLayer.appendChild(vehicleIcon(u.veh || "horse", x, y, fs));
  }
}
function toolRow(bar) {
  const names = ["lens", "lantern", "compass"].filter(toolHeld),
    T = toolSt();
  if (!names.length) return;
  const row = document.createElement("div");
  row.style.cssText =
    "display:flex;flex-wrap:wrap;gap:6px;width:100%;flex:0 0 100%";
  names.forEach((n) => {
    const why = toolWhy(n),
      b = document.createElement("button");
    b.type = "button";
    b.textContent =
      n[0].toUpperCase() + n.slice(1) + (why ? " (" + why + ")" : "");
    b.disabled = !!why;
    b.style.cssText =
      "font-size:.8rem;padding:4px 8px;background:#ece8dd;" +
      "color:#3b3a34;border:1px solid #b9b19c;border-radius:6px";
    b.addEventListener("click", () => {
      if (toolUse(n)) gameBar();
    });
    row.appendChild(b);
  });
  if (T.msg) {
    const m = document.createElement("div");
    m.textContent = T.msg;
    m.style.cssText = "width:100%;font-size:.85rem";
    row.appendChild(m);
  }
  bar.appendChild(row);
}
function budgetTarget() {
  if (G.era === "modern") return budgetDoc();
  if (!fateFull()) return null;
  if (G.era === "early") return BUDGET_HIST[KINGDOMS[G.k].id];
  if (G.era === "colonial") return BUDGET_HIST.colonial;
  return null;
}
function budgetBar() {
  const KEYS = [
    ["pros", "Prosperity", "#1b6e34"],
    ["mil", "Military", "#b3261e"],
    ["sci", "Science", "#1f4fc4"],
    ["keep", "Kept", "#7a4f00"],
  ];
  const wrap = document.createElement("div");
  wrap.style.cssText = "width:100%;margin:4px 0";
  const cap = document.createElement("div");
  cap.className = "gstat";
  cap.textContent = "Budget split (drag the dividers)";
  wrap.appendChild(cap);
  const track = document.createElement("div");
  track.style.cssText =
    "position:relative;display:flex;height:56px;border-radius:10p" +
    "x;overflow:hidden;margin-top:6px;touch-action:none;user-sele" +
    "ct:none;-webkit-user-select:none";
  const segs = KEYS.map((k) => {
    const d = document.createElement("div");
    d.style.cssText =
      "background:" +
      k[2] +
      ";color:#fff;display:flex;flex-direction:column;align-items:c" +
      "enter;justify-content:center;overflow:hidden;font-size:13px;" +
      "line-height:1.2;font-weight:600;min-width:0";
    track.appendChild(d);
    return d;
  });
  const knobs = [0, 1, 2].map(() => {
    const h = document.createElement("div");
    h.style.cssText =
      "position:absolute;top:0;bottom:0;width:36px;margin-left:-18p" +
      "x;cursor:ew-resize;touch-action:none;display:flex;align-item" +
      "s:center;justify-content:center";
    const g = document.createElement("div");
    g.style.cssText =
      "width:6px;height:34px;border-radius:3px;background:#fff;box-" +
      "shadow:0 0 0 2px #1d1d1d";
    h.appendChild(g);
    track.appendChild(h);
    return h;
  });
  const B = G.budget;
  const pos = () => {
    const a = B.pros,
      b = a + B.mil,
      c = b + B.sci;
    return [a, b, c];
  };
  function paint() {
    KEYS.forEach((k, i) => {
      const v = B[k[0]];
      segs[i].style.width = v + "%";
      segs[i].innerHTML =
        v >= 24
          ? "<span>" + k[1] + "</span><span>" + v + "%</span>"
          : v > 0
            ? "<span>" + v + "%</span>"
            : "";
    });
    const p = pos();
    knobs.forEach((h, i) => {
      h.style.left = p[i] + "%";
    });
    const m = yields()[2],
      sk2 = sinksNow(),
      f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
    const netT = (m * B.keep) / 100 - sk2.up - sk2.tribute;
    fb.innerHTML =
      "Gains per turn: " +
      [
        ["happy", "Happiness", ((m * B.pros) / 100) * 0.3],
        ["str", "Strength", ((m * B.mil) / 100) * 0.3],
        ["tech", "Tech", ((m * B.sci) / 100) * 0.3],
        ["money", "Treasury", netT],
      ]
        .map(
          (r) =>
            '<span style="white-space:nowrap">' +
            ic(
              r[0],
              r[1],
              r[0] === "money"
                ? (Number(r[2]) >= 0 ? "+" : "-") +
                    fmtMoney(Math.abs(Number(r[2])), true)
                : "+" + f1(r[2]),
            ) +
            "</span>",
        )
        .join(" &nbsp;");
    leg.innerHTML = KEYS.map(
      (k) =>
        '<span style="color:' +
        k[2] +
        ';font-weight:600">\u25A0 ' +
        k[1] +
        " " +
        B[k[0]] +
        "%</span>",
    ).join(" &nbsp; ");
    const T = budgetTarget(),
      away = T ? budgetAway(B, T) : 0;
    const pen = Math.min(
      BUDGET_PEN.cap,
      (away / BUDGET_PEN.step) * BUDGET_PEN.per,
    );
    pn.style.color = pen ? "#b3261e" : "#1b6e34";
    pn.textContent = !T
      ? ""
      : pen
        ? "Away from the documented split (gold strip) by " +
          away +
          " points: -" +
          Math.round(pen * 10) / 10 +
          " happiness per turn."
        : "On the documented split (gold strip): no happiness cost.";
  }
  const leg = document.createElement("div");
  leg.style.cssText = "margin-top:6px;font-size:13px";
  const fb = document.createElement("div");
  fb.style.cssText = "margin-top:4px;font-size:13px";
  const pn = document.createElement("div");
  pn.style.cssText = "margin-top:4px;font-size:13px;font-weight:600";
  knobs.forEach((h, i) => {
    h.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try {
        h.setPointerCapture(e.pointerId);
      } catch (err) {
        G.note = "The slider could not take the pointer: " + err.message;
      }
      const move = (ev) => {
        const r = track.getBoundingClientRect();
        let v = Math.round(((ev.clientX - r.left) / r.width) * 20) * 5;
        const p = pos();
        const lo = i > 0 ? p[i - 1] : 0,
          hi = i < 2 ? p[i + 1] : 100;
        v = Math.max(lo, Math.min(hi, v));
        p[i] = v;
        B.pros = p[0];
        B.mil = p[1] - p[0];
        B.sci = p[2] - p[1];
        B.keep = 100 - p[2];
        paint();
      };
      const up = () => {
        h.removeEventListener("pointermove", move);
        h.removeEventListener("pointerup", up);
        h.removeEventListener("pointercancel", up);
        gameBar();
      };
      h.addEventListener("pointermove", move);
      h.addEventListener("pointerup", up);
      h.addEventListener("pointercancel", up);
    });
  });
  paint();
  wrap.appendChild(track);
  const tg = budgetTarget();
  if (tg) {
    const band = document.createElement("div");
    band.style.cssText =
      "display:flex;height:12px;margin-top:4px;border:3px solid " +
      "#d4a017;border-radius:8px;overflow:hidden;box-sizing:content" +
      "-box";
    KEYS.forEach((k, i) => {
      const d = document.createElement("div");
      d.style.cssText =
        "background:" +
        k[2] +
        ";opacity:.55;width:" +
        tg[k[0]] +
        "%" +
        (i ? ";border-left:2px solid #d4a017" : "");
      band.appendChild(d);
    });
    wrap.appendChild(band);
  }
  wrap.appendChild(leg);
  wrap.appendChild(fb);
  wrap.appendChild(pn);
  return wrap;
}
function gameYear(turn) {
  return G.t;
}
const VERSION = "v1.3.584";
{
  const mv = document.getElementById("maptitlever");
  if (mv) mv.textContent = VERSION;
}
// The order a card draws its options in comes from the card, never from the clock: the realm
// and the card id seed a small generator, so the same card always draws the same order and two
// playthroughs with the same clicks end in the same state.
function lookRand(key) {
  let a = 0x811c9dc5;
  for (let i = 0; i < key.length; i++)
    a = Math.imul(a ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function lookKey(p) {
  const k = KINGDOMS[G.k];
  return (k ? k.name : "") + "|" + (p.exp || !p.cid ? "expedition" : p.cid);
}
Object.assign(UI, {
  version: VERSION,
  fit() {
    fitCities();
  },
  ensure() {
    ensureVisible();
  },
  started() {
    view = "terrain";
    applyView();
    document.body.classList.add("playing");
    vw = 45;
    cx = HEXES[G.cities[0].hex][0];
    cy = HEXES[G.cities[0].hex][1];
    applyVB();
    drawGame();
    gameBar();
  },
  ended() {
    document.getElementById("statstrip").innerHTML = "";
    {
      const lg = document.getElementById("glegend");
      if (lg) {
        lg.style.display = "none";
        delete lg.dataset.ok;
      }
      const rp = document.getElementById("realmpanel");
      if (rp) {
        rp.style.display = "none";
        rp.innerHTML = "";
      }
    }
    document.body.classList.remove("playing");
    vw = VB0.w;
    cx = VB0.x + VB0.w / 2;
    cy = VB0.y + VB0.h / 2;
    applyVB();
    applyView();
    drawGame();
    gameBar();
  },
  afterSkip() {
    refitView();
    drawGame();
    gameBar();
  },
});
// One refit for all three views: the flat map fits itself,
// the tilted views hand over to it and take it back.
function refitView() {
  const f = () => {
    try {
      G.era && G.era !== "early" ? fitCities() : ensureVisible();
    } catch (err) {
      G.note = "The view could not be fitted: " + err.message;
    }
  };
  if (window.bendangView && bendangView.mode() !== "2d" && !G.fic) {
    // A prototype view can be swapped in for the shipped one without its refit, which is what
    // the morph repro pages do. Fit the flat map here rather than throwing out of a turn.
    if (typeof bendangView.refit === "function") bendangView.refit(f);
    else f();
  } else f();
}
let fogFitVer = -1;
function fogFit() {
  // fog opened (new town, voyage, tech ring): refit
  if (typeof fogVer === "undefined" || fogVer === fogFitVer) return;
  fogFitVer = fogVer;
  if (G.on && !G.fic && fogActive()) refitView();
}
function eraYear(n) {
  return n < 1 ? 1 - n + " before common era" : n + " common era";
}
function yearBand(y, s) {
  if (s === undefined) s = stepNow().step;
  if (s < 0.08 && y >= 1) {
    const yy = Math.floor(y),
      dt = new Date(Date.UTC(yy, 0, 1) + (y - yy) * 365.25 * 86400000);
    return (
      (s < 0.01 ? dt.getUTCDate() + " " : "") +
      MON[dt.getUTCMonth()] +
      " " +
      yy +
      " common era"
    );
  }
  return "~" + eraYear(Math.floor(y));
}
function fateLine() {
  const d = G.drift;
  if (d >= 60 || G.alt) return "Fate: diverged";
  if (d >= 25)
    return (
      "Fate: drifting" + (G.dpeak > d + 0.5 ? ", history pulling back" : "")
    );
  return "Fate: history holds";
}
// The five named eras (display only, design settings on Details): the name follows the clock year,
// and a realm that belongs to a later era starts in it (by realm, Irvan 4 Dec).
const ERAS = [
  "Early",
  "Classical",
  "Sultanates",
  "Trading-Company Age",
  "Cultivation Age",
  "Awakening Age",
  "Independence Era",
  "Reform Era",
  "Unwritten Era",
];
const ERA_NOTES = [
  "Rice, shipping lanes and the first kingdoms.",
  "Great inland and island kingdoms trade across the archipelago.",
  "Port sultanates rise along the spice routes.",
  "Foreign trading companies set the terms of the coast.",
  "Export crops reshape the land. The Cultivation System of 1830 is the marker.",
  "Schools, railways and the first national organisations. " +
    "The Ethical Policy of 1901 is the marker.",
  "Independence is won and the nation is built.",
  "Elections, regional autonomy and open markets.",
  "Fictional story, not real history.",
];
const ERA_REALM = {
  Singhasari: 1,
  Majapahit: 1,
  Perlak: 2,
  Demak: 2,
  Pajang: 2,
  "Mataram Sultanate": 2,
  Aceh: 2,
  Banten: 2,
  Gowa: 2,
  "Ternate & Tidore": 2,
  "Raja Ampat": 2,
};
function eraIdx(rn, y) {
  if (G.era === "modern") return G.fic ? 8 : y < 1999 ? 6 : 7;
  if (G.era === "war") return y < 1945.62 ? 5 : 6;
  let i =
    y < 1200
      ? 0
      : y < 1527
        ? 1
        : y < 1602
          ? 2
          : y < 1830
            ? 3
            : y < 1901
              ? 4
              : 5;
  const b = ERA_REALM[rn];
  if (b != null) i = b === 2 && y >= 1602 && y < 1700 ? 2 : Math.max(i, b);
  return i;
}
function eraLadder(i) {
  return (
    '<span style="display:flex;flex-wrap:wrap;gap:2px 8px;width:100%;font-size:11px;' +
    'line-height:1.5" title="' +
    ERA_NOTES[i] +
    '">' +
    ERAS.map(
      (n, k) =>
        '<span style="' +
        (k === i
          ? "font-weight:700;color:#1f4d3f;background:#e3efe8;border-radius:8px;padding:0 6px"
          : k < i
            ? "color:#7d8a85"
            : "color:#aab2ae") +
        '">' +
        n +
        "</span>",
    ).join("") +
    '</span><span style="width:100%;font-size:10px;color:#7d8a85;line-height:1.3">' +
    ERA_NOTES[i] +
    "</span>"
  );
}
function meterLine() {
  if (!G.mon) return "";
  const capped = (G.mD || 0) >= 6 && (G.mO || 0) >= 6;
  const cell = (label, v, note, tint) =>
    '<span style="flex:1 1 0;min-width:0;text-align:center;' +
    "background:" +
    tint +
    ";border:1px solid #d6d1bf;border-radius:10px;padding:3px 4px;" +
    'line-height:1.2"><span style="display:block;font-size:11px;color:#5d6764">' +
    label +
    '</span><strong style="font-size:16px">' +
    v +
    "</strong>" +
    (note
      ? '<span style="display:block;font-size:10px;color:#8a5a14">' +
        note +
        "</span>"
      : "") +
    "</span>";
  const row = (cells) =>
    '<span style="display:flex;gap:6px;width:100%">' +
    cells.join("") +
    "</span>";
  const top = METERS.map((m) =>
    cell(
      m[1],
      G[m[0]] || 0,
      m[0] === "mO" && capped ? "capped by Depots" : "",
      "#eef3ea",
    ),
  );
  const low = [
    cell("Fear", G.fear || 0, "", "#f6efe4"),
    cell("Greed", G.greed || 0, "", "#f6efe4"),
    cell("Ledger", G.marks || 0, "", "#f6efe4"),
  ];
  return (
    '<span style="display:flex;flex-direction:column;gap:6px;width:100%">' +
    row(top) +
    row(low) +
    "</span>"
  ); // two rows of three equal cells
}
function frontBars() {
  if (G.era !== "war" || !G.war) return [];
  const F = G.war.f || {},
    rows = [
      ["military", "Military", KIND_COLOR.military],
      ["diplomatic", "Diplomatic", KIND_COLOR.diplomacy],
      ["home", "Home", KIND_COLOR.people],
    ];
  return rows.map((r) => {
    const pct = Math.round((((F[r[0]] || 0) + 5) / 10) * 100);
    return (
      '<strong style="width:88px;font-weight:600;white-space:nowrap">' +
      r[1] +
      '</strong><span role="img" aria-label="' +
      r[1] +
      ' front" style="display:block;position:relative;' +
      "flex:1;" +
      'height:10px;background:#e4ddd2;border-radius:5px;overflow:hidden">' +
      '<span style="position:absolute;left:0;' +
      "top:0;bottom:0;width:" +
      pct +
      "%;background:" +
      r[2] +
      ';transition:width .4s"></span><span ' +
      'style="position:absolute;' +
      'left:50%;top:0;bottom:0;width:1px;background:#fffdf8">' +
      "</span></span>"
    );
  });
}
function fateBar() {
  const d = Math.max(G.drift, G.alt ? 60 : 0),
    hp = Math.max(0, Math.min(100, 100 - d));
  const col = d >= 60 ? "#b3261e" : d >= 25 ? "#d98a00" : "#1f7a3d";
  return (
    '<strong>Fate</strong><span role="img" ' +
    'aria-label="' +
    fateLine() +
    '" style="display:block;position:relative;' +
    "flex:1;height:12px;" +
    'background:#e4ddd2;border-radius:6px;overflow:hidden">' +
    '<span style="position:absolute;left:0;' +
    "top:0;bottom:0;width:" +
    hp +
    "%;background:" +
    col +
    ';transition:width .4s"></span><span ' +
    'style="position:absolute;' +
    'left:40%;top:0;bottom:0;width:1px;background:#fffdf8">' +
    '</span><span style="position:absolute;left:75%;top:0;bottom:0;' +
    'width:1px;background:#fffdf8"></span></span>'
  );
}
function yearsAhead(t) {
  const per = baseStep();
  const n = Math.round((t * per) / 5) * 5;
  return n < 5 ? "within a few years" : "in " + n + " more years";
}
const ICON = {
  happy:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><circle cx="8" cy="8" ' +
    'r="6.2"/><path d="M5 9.5c.8 1.4 2 2 3 2s2.2-.6 3-2"/>' +
    '<circle cx="5.8" cy="6.3" r=".6" fill="currentColor"/>' +
    '<circle cx="10.2" cy="6.3" r=".6" fill="currentColor"/>' +
    "</svg>",
  str:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><path d="M8 1.5 13.5 ' +
    '3.5v4c0 3.2-2.3 5.7-5.5 7-3.2-1.3-5.5-3.8-5.5-7v-4z"/>' +
    "</svg>",
  tech:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><path d="M5.2 10.3A4.5 ' +
    '4.5 0 1 1 10.8 10.3c-.6.5-.8 1-.8 1.7H6c0-.7-.2-1.2-.8-1.7z"/>' +
    '<path d="M6.2 14h3.6"/></svg>',
  unrest:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><path d="M8 1.8 14.5 ' +
    '13.5h-13z"/><path d="M8 6.5v3.2"/><circle cx="8" cy="11.6" ' +
    'r=".6" fill="currentColor"/></svg>',
  alt:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><path d="M2 8h4l3-4.5h4.5M6 ' +
    '8l3 4.5h4.5"/><path d="M12 2l1.8 1.5L12 5M12 11l1.8 1.5L12 ' +
    '14"/></svg>',
  food:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><path d="M8 14V6"/>' +
    '<path d="M8 6c-2.2 0-3-1.6-3-3.2 2.2 0 3 1.6 3 3.2zM8 ' +
    "6c2.2 0 3-1.6 3-3.2-2.2 0-3 1.6-3 3.2zM8 10c-2.2 0-3-1.6-3-3.2 " +
    "2.2 0 3 1.6 3 3.2zM8 10c2.2 0 3-1.6 3-3.2-2.2 0-3 1.6-3 " +
    '3.2z"/></svg>',
  prod:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><path d="M2.5 13.5h11M4 ' +
    '13.5V8l4-3 4 3v5.5"/><path d="M7 13.5v-3h2v3"/></svg>',
  pressure:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><path d="M8 1.8v8"/>' +
    '<path d="M4.6 6.4 8 9.8l3.4-3.4"/><path d="M2.8 14h10.4"/></svg>',
  money:
    '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" ' +
    'stroke="currentColor" stroke-width="1.5" stroke-linecap="round" ' +
    'stroke-linejoin="round" style="vertical-align:-2px;width:13px;' +
    'height:13px;display:inline-block"><circle cx="8" cy="8" ' +
    'r="6.2"/><path d="M8 4.5v7M6.2 6.2c0-.9.8-1.4 1.8-1.4s1.8.5 ' +
    '1.8 1.4c0 2-3.6 1-3.6 3 0 .9.8 1.4 1.8 1.4s1.8-.5 1.8-1.4"/>' +
    "</svg>",
};
function ic(k, label, n) {
  return (
    '<span role="img" aria-label="' +
    label +
    (n === undefined ? "" : " " + n) +
    '" title="' +
    label +
    '">' +
    ICON[k] +
    (n === undefined ? "" : " " + n) +
    "</span>"
  );
}
function fitStrip(full, core) {
  const el = document.getElementById("statstrip");
  const mk = (x) =>
    "<div style='white-space:nowrap;overflow:hidden'>" + x + "</div>";
  const over = () =>
    [...el.children].some((c) => c.scrollWidth > c.clientWidth + 1);
  el.style.fontSize = "";
  el.innerHTML = mk(full);
  const base = parseFloat(getComputedStyle(el).fontSize) || 12.5;
  let f = base;
  while (over() && f > base * 0.8) {
    f -= 0.5;
    el.style.fontSize = f + "px";
  }
  if (over()) {
    el.style.fontSize = "";
    f = base;
    el.innerHTML = mk(core);
    while (over() && f > base * 0.7) {
      f -= 0.5;
      el.style.fontSize = f + "px";
    }
  }
}
let headLine = "";
function fillLegend() {
  const el = document.getElementById("glegend");
  if (!el || el.dataset.ok || !G.on) return;
  const it = [
    ["happy", "happiness"],
    ["str", "strength"],
    ["tech", "tech"],
    ["unrest", "unrest"],
    ["food", "food"],
    ["prod", "production"],
    ["money", "treasury"],
    ["alt", "alternative timeline"],
    ["pressure", "pressure (colonial pressure, then the war's toll)"],
  ];
  el.innerHTML =
    it
      .map(
        (x) =>
          '<span style="white-space:nowrap;margin-right:10px">' +
          ICON[x[0]] +
          " " +
          x[1] +
          "</span>",
      )
      .join(" ") +
    '<div style="margin-top:6px">You are the unknown factor: you nudge, you do not command.</div>';
  el.style.display = "block";
  el.dataset.ok = "1";
}
const KIND_COLOR = {
  military: "#a3281f",
  diplomacy: "#2b50b0",
  economy: "#8a5a00",
  people: "#1f6b3a",
  learning: "#6a4c93",
  rest: "#455a64",
};
let focusOn = false;
function focusEffects() {
  const m = document.getElementById("map"),
    dc = document.getElementById("datecard");
  if (!m || !dc) return;
  const w = FOCUS.find((w) => G.t >= w.a - 1 && G.t <= w.b + 1);
  const on = !!(G.on && G.zoom && w && !w.sober);
  m.classList.toggle("focus", on);
  if (on && !focusOn) {
    dc.textContent = w.title;
    dc.style.display = "block";
    dc.style.opacity = "1";
    setTimeout(() => {
      dc.style.opacity = "0";
    }, 2200);
    setTimeout(() => {
      dc.style.display = "none";
    }, 3100);
  }
  if (!on) dc.style.display = "none";
  focusOn = on;
}
// Real-number display layer. Internal numbers stay small; what the player reads is scaled by
// era (design settings, documented on Details).
function eraKey() {
  return G.era === "war"
    ? G.t < 1946.83
      ? "japan"
      : "ori"
    : G.era === "early"
      ? "early"
      : G.era;
}
const MONEYK = {
  early: 100,
  colonial: 1e6,
  japan: 1e7,
  ori: 1e7,
  modern: 2e12,
};
const FOODK = { early: 60, colonial: 400, japan: 600, ori: 600, modern: 20000 };
function bigNum(v, compact) {
  const a = Math.abs(v),
    sg = v < 0 ? "-" : "";
  /** @type {[number, string, string][]} */
  const units = [
    [1e12, "trillion", "T"],
    [1e9, "billion", "B"],
    [1e6, "million", "M"],
    [1e3, "thousand", "k"],
  ];
  for (const [d, w, c] of units)
    if (a >= d && !(d === 1e3 && !compact)) {
      const x = a / d;
      const r = x >= 100 ? Math.round(x) : Math.round(x * 10) / 10;
      return sg + r + (compact ? c : " " + w);
    }
  return (
    sg +
    (a >= 1000 ? Math.round(a / 10) * 10 : Math.round(a)).toLocaleString(
      "en-US",
    )
  );
}
function fmtMoney(n, compact) {
  const k = eraKey(),
    v = n * MONEYK[k],
    b = bigNum(v, compact);
  if (k === "early") return compact ? b : b + " treasury units";
  if (k === "colonial") return compact ? "fl " + b : b + " guilders";
  if (k === "modern") return "Rp " + b;
  return b + (k === "japan" ? " Japanese money" : " ORI");
}
function fmtFood(n, compact) {
  const b = bigNum(n * FOODK[eraKey()], compact);
  return compact ? b : b + " tonnes of food";
}
function fmtProd(n, compact) {
  const b = bigNum((n * FOODK[eraKey()]) / 2, compact);
  return compact ? b : b + " work-years";
}
function realText(t) {
  return String(t)
    .replace(/(\d+(?:\.\d+)?) money/g, (m, n) => fmtMoney(+n))
    .replace(/(\d+(?:\.\d+)?) food/g, (m, n) => fmtFood(+n))
    .replace(/(\d+(?:\.\d+)?) production/g, (m, n) => fmtProd(+n));
}
// The settlement count the summary prints. A test hook, and only that: the page harness's self
// test sets `globalThis.__bendangTestSettlementLie` to put the page in the one state the harness's
// check for a summary that disagrees with its state exists to report. No page sets it in a normal
// run, and the name says what it is.
const shownSettlements = () =>
  G.cities.length + (globalThis.__bendangTestSettlementLie || 0);

function settlementPanel(y, hideRows) {
  const rows = hideRows
    ? ""
    : G.cities
        .map((c) => {
          if (c.hex == null)
            return (
              "<div>" +
              c.name +
              " (holding abroad) \u00b7 pop " +
              fmtPop(c.pop) +
              " \u00b7 treasury +" +
              fmtMoney(2, true) +
              "</div>"
            );
          const b = cityYield(c);
          return (
            "<div>" +
            c.name +
            " \u00b7 pop " +
            fmtPop(c.pop) +
            " \u00b7 " +
            ic("food", "Food", "+" + fmtFood(b[0] + 1, true)) +
            " " +
            ic("prod", "Production", "+" + fmtProd(b[1] + 1, true)) +
            " " +
            ic(
              "money",
              "Treasury",
              "+" + fmtMoney((b[2] + 1) * moneyRatio(c), true),
            ) +
            "</div>"
          );
        })
        .join("");
  const tot = G.cities.reduce((a, c) => a + c.pop, 0);
  const skR = sinksNow(),
    netR = (y[2] * budgetNow().keep) / 100 - skR.up - skR.tribute;
  return (
    '<span style="display:block">' +
    rows +
    '<div style="margin-top:' +
    (hideRows ? "0" : "3px") +
    '"><strong>' +
    (hideRows ? "Influenced realm" : "Realm") +
    "</strong> \u00b7 " +
    shownSettlements() +
    (G.cities.length === 1 ? " settlement" : " settlements") +
    " \u00b7 pop " +
    fmtPop(tot) +
    " \u00b7 stock: " +
    fmtFood(G.food) +
    ", " +
    fmtProd(G.prod) +
    ", treasury " +
    fmtMoney(Math.round(G.gold)).replace(" treasury units", " units") +
    " (" +
    "food +" +
    fmtFood(y[0], true) +
    ", production +" +
    fmtProd(y[1], true) +
    ", treasury " +
    (netR >= 0 ? "+" : "-") +
    fmtMoney(Math.abs(netR), true) +
    " a turn after upkeep and drains)</div>" +
    (G.boons.length
      ? '<div style="margin-top:3px">Boons: ' + G.boons.join(", ") + ".</div>"
      : "") +
    (districtLines()
      ? '<div style="margin-top:3px">' + realText(districtLines()) + "</div>"
      : "") +
    abroadLine() +
    regencyNote() +
    yieldNote() +
    archaeoNote() +
    "</span>"
  );
}
// 8 Dec 2026: the "Holdings abroad" line lives with the realm lines below the cards, not in the
// card
function abroadLine() {
  const K = KINGDOMS[G.k],
    abroad = G.cities.filter((c) => c.hex == null);
  if (!abroad.length) return "";
  // A holding on a world tile is not off the map: it stands on a named tile and earns that tile's
  // yield, so it is listed by its name rather than counted as one of the minor holdings (#7).
  const far = abroad.filter((c) => c.tile != null);
  const rest = abroad.filter((c) => c.tile == null);
  const real = rest.filter((c) => K.cities.includes(c.name)).map((c) => c.name);
  const minor = rest.length - real.length;
  let txt = "Holdings abroad: ";
  if (real.length) txt += real.join(", ");
  if (minor)
    txt +=
      (real.length ? " and " : "") +
      minor +
      " minor holding" +
      (minor > 1 ? "s" : "");
  txt += " (off the map, +2 money each).";
  if (far.length) {
    if (real.length || minor) txt += " ";
    txt +=
      "On the world map: " +
      far
        .map((c) => {
          const nm = worldTileName(c.tile);
          return c.name + nameMark(nm && nm.source);
        })
        .join(", ") +
      " (" +
      far.length +
      (far.length > 1 ? " towns" : " town") +
      ", each earning its own tile).";
  }
  return '<div style="margin-top:3px">' + realText(txt) + "</div>";
}
// Rule 6: one line saying what the regency data is doing for this realm (Details lists the rules)
function regencyNote() {
  const hx = G.cities.filter((c) => c.hex != null);
  if (!hx.length) return "";
  const dense = hx.filter((c) => WR.reg(c.hex)[1] === 2).length;
  const rich = hx.filter((c) => moneyRatio(c) > 1).length;
  return (
    '<div style="margin-top:3px;opacity:.8">Regency data: ' +
    dense +
    " of " +
    hx.length +
    " dense (+5% food, wider sight), " +
    rich +
    " money-rich. " +
    "</div>"
  );
}
// Rules 7 to 9: one line with what the BPS province data does for this realm (Details lists them)
// The ArchaeoGLOBE estimate (bendang #50). The levels are expert assessments of how the land was
// used, the multiplier that turns them into a yield is ours, and the slice's own year is printed
// beside the figure so a reader can see which year the statement belongs to, never the played year.
function archaeoNote() {
  const hexes = G.cities.filter((c) => c.hex != null).map((c) => c.hex);
  const mults = [...new Set(hexes.map((h) => WR.agMult(h, G.t)))].filter(
    (m) => m !== 1,
  );
  if (!mults.length) return "";
  const s = WR.agSlice(G.t);
  const when = s.year < 0 ? Math.abs(s.year) + " BCE" : s.year + " CE";
  const pc = (m) =>
    (m >= 1 ? "+" : "-") + Math.abs((m - 1) * 100).toFixed(0) + "%";
  return (
    '<div style="margin-top:3px;opacity:.8">Land use (estimate): ArchaeoGLOBE ' +
    s.slice +
    ", " +
    when +
    ": " +
    mults.map(pc).join(", ") +
    " on the tile's yield. The levels are expert assessments; the multiplier is ours.</div>"
  );
}
function yieldNote() {
  const s = ypSummary();
  if (!s) return "";
  const pc = (x) =>
    (x >= 1 ? "+" : "-") + Math.abs((x - 1) * 100).toFixed(1) + "%";
  return (
    '<div style="margin-top:3px;opacity:.8">Province data: food ' +
    pc(s.food) +
    ", production " +
    pc(s.prod) +
    ", science +" +
    s.tech.toFixed(2) +
    " tech a turn. " +
    "</div>"
  );
}
// 8 Dec 2026: when a new turn starts the page scrolls back to the top, so the new card is in
// view. Only
// a change of turn does it, so a manual scroll within a turn and other redraws are left alone.
// A new card within a turn (an event, a pick) does it too: the card is a new object, a redraw
// is not.
let scrolledTurn = null,
  scrolledCard = null;
function gameBar() {
  if (G.on) {
    const nt = G.turn !== scrolledTurn,
      nc = !!G.pending && G.pending !== scrolledCard;
    scrolledTurn = G.turn;
    scrolledCard = G.pending;
    if (nt || nc) requestAnimationFrame(() => window.scrollTo(0, 0));
  }
  fogFit();
  worldSync();
  focusEffects();
  fillLegend();
  const bar = document.getElementById("gamebar");
  if (!G.on) {
    // The picker opens straight into the list: the line that told a player to choose a realm by
    // its name said what the list already says (Irvan, 24 December 2026). The one message kept is
    // the one a player cannot get from the list, that a dropped save will not continue here.
    bar.innerHTML = oldSaveDropped
      ? "<span class='gstat'>This version starts a new game. " +
        "Your old game can't continue here.</span>"
      : "";
    const tl = document.createElement("div");
    // The list follows the line directly: the bar's own flex gap is the whole space between them,
    // so the list carries no top margin and its first row carries no top margin either (Irvan,
    // 24 December 2026: the gap under "Choose a realm by its name below" was too wide).
    tl.style.cssText =
      "width:100%;flex:0 0 100%;margin-top:0;font-size:13px;line-height:1.35";
    [
      "Perlak",
      "Kutai",
      "Srivijaya",
      "Pajajaran",
      "Medang",
      "Bali",
      "Gowa",
      "Ternate & Tidore",
      "Raja Ampat",
    ]
      .map((n) => KINGDOMS.findIndex((k) => k.name === n))
      .forEach((i, n) => {
        const k = KINGDOMS[i];
        if (!k || k.nostart || !TRAITS[k.id]) return;
        const row = document.createElement("div"),
          a2 = document.createElement("a");
        row.style.margin = n === 0 ? "0 0 7px" : "7px 0";
        a2.href = "#";
        a2.textContent = k.name;
        a2.style.fontWeight = "600";
        a2.addEventListener("click", (e) => {
          e.preventDefault();
          openFirstView(i);
        });
        row.appendChild(a2);
        row.appendChild(
          document.createTextNode(" \u00b7 " + (INTROS[k.id] || "")),
        );
        const tr = document.createElement("div");
        tr.style.cssText = "color:#555;font-size:12.5px";
        tr.textContent = TRAITS[k.id];
        row.appendChild(tr);
        tl.appendChild(row);
      });
    bar.appendChild(tl);
    return;
  }
  const K = KINGDOMS[G.k];
  const y = yields();
  // The name the realm carries in this year, from the one function every surface reads
  // (site/realm-name.js): a predecessor's name from the year of the join, a successor's from the
  // handover, Indonesia once it is sovereign. The save's file name and the diagnostics file read
  // the same helper, so no surface names a realm the header does not.
  const rname = realmNameNow(G);
  const col = G.era === "colonial",
    war = G.era === "war";
  const unrest = G.unrest > 0 && (col || war) ? Math.round(G.unrest) : 0;
  const sep = " &nbsp;";
  const l1 =
    ic("food", "Food", fmtFood(G.food, true)) +
    sep +
    ic("prod", "Production", fmtProd(G.prod, true)) +
    sep +
    ic("money", "Treasury", fmtMoney(Math.round(G.gold), true));
  const l2 =
    ic("happy", "Happiness", Math.round(G.happy)) +
    sep +
    ic("str", "Strength", Math.round(G.str)) +
    sep +
    ic("tech", "Tech", Math.round(G.tech)) +
    (unrest ? sep + ic("unrest", "Unrest", unrest) : "") +
    sep +
    ic(
      "pressure",
      G.era === "war" ? "War toll" : "Colonial pressure",
      Math.round(G.pressure),
    );
  fitStrip(l2 + sep + l1, l2);
  const eraNow = eraIdx(rname, gameYear(G.turn));
  headLine =
    '<strong style="font-size:1.05em">' +
    rname +
    "</strong> · " +
    yearBand(gameYear(G.turn)) +
    " · " +
    ERAS[eraNow] +
    (G.fic
      ? " · fictional"
      : war && eraNow === 6
        ? " · independence struggle"
        : "") +
    (G.alt
      ? " · " + ic("alt", "Alternative timeline") + " alternative timeline"
      : "");
  let html =
    "<span>" +
    headLine +
    "</span>" +
    eraLadder(eraNow) +
    (typeof hintCaptionHTML === "function" ? hintCaptionHTML() : "") +
    '<span style="display:flex;align-items:center;gap:8px;width:100%">' +
    (G.fic ? "" : fateBar()) +
    "</span>" +
    meterLine() +
    frontBars()
      .map(
        (x) =>
          '<span style="display:flex;align-items:center;' +
          'gap:8px;width:100%">' +
          x +
          "</span>",
      )
      .join("");
  {
    const rp = document.getElementById("realmpanel");
    if (rp) {
      rp.innerHTML = settlementPanel(
        y,
        G.era === "modern" || G.t >= sovereigntyT(K),
      );
      rp.style.display = "block";
    }
  }
  const etas = [];
  if (rname !== "Indonesia" && G.cities.length && y[0] > 0) {
    let best = null,
      anyRoom = false;
    for (const c of G.cities) {
      const cap = capOf(c);
      if (c.pop >= cap) continue;
      anyRoom = true;
      const need = (6 + 4 * c.pop) * (1 + c.pop / cap);
      const t = Math.max(
        1,
        Math.ceil((need - G.food) / Math.max(0.1, y[0] - eatNow())),
      );
      if (!best || t < best.t)
        best = {
          name: K.cities.includes(c.name) ? c.name : "holdings abroad",
          t: t,
        };
    }
    if (best)
      etas.push(
        "growth: " +
          best.name +
          " grows " +
          yearsAhead(best.t) +
          (stepNow().zoom
            ? ", at the usual pace (this moment runs a day at a time)"
            : ""),
      );
    else if (!anyRoom)
      etas.push("growth: the land supports no more people here");
  }
  if (G.exp)
    etas.push(
      "expedition returns " +
        whenText(Math.max(0, (G.exp.dueT == null ? G.t : G.exp.dueT) - G.t)) +
        ", +" +
        G.exp.pay +
        " money" +
        // The line the voyage is lost below, with the stores it is being kept above (Irvan,
        // 23 Dec 2026): a player watching the bar can see it coming.
        (G.exp.line == null
          ? ""
          : ", lost below " +
            G.exp.line +
            " food (at " +
            Math.round(G.food) +
            ")"),
    );
  if (etas.length) html += "<span>Next up - " + etas.join(" · ") + "</span>";
  if (G.note) html += "<span>" + G.note + "</span>";
  bar.innerHTML = realText(html);
  if (G.pending) {
    const p = document.createElement("span");
    p.textContent = realText(G.pending.text);
    p.style.cssText = "display:block;width:100%;flex:0 0 100%";
    bar.appendChild(p);

    // Order is drawn from the realm and the card, never from the clock: the same card always
    // draws the same order, so the same clicks end in the same state and a reload shows the
    // buttons where they were. Color shows the type of decision.
    if (!G.pending.look) {
      // A card that names its own order keeps it: the expedition card orders its rows by each
      // voyage's own days, which is a fact about the voyage and not a presentation choice
      // (bendang #53, Irvan 22 Dec 2026). Every other card is drawn from the seeded shuffle.
      const ids =
        G.pending.order && G.pending.order.length === G.pending.opts.length
          ? G.pending.order.slice()
          : G.pending.opts.map((o, i) => i);
      if (!(
        G.pending.order && G.pending.order.length === G.pending.opts.length
      )) {
        const rnd = lookRand(lookKey(G.pending));
        for (let i = ids.length - 1; i > 0; i--) {
          const j = Math.floor(rnd() * (i + 1)),
            sw = ids[i];
          ids[i] = ids[j];
          ids[j] = sw;
        }
      }
      G.pending.look = ids.map((i) => [
        i,
        KIND_COLOR[kindOf(G.pending, G.pending.opts[i][0])],
      ]);
    }
    G.pending.look.forEach(([i]) => {
      const o = G.pending.opts[i];
      const fx = fxOf(G.pending, o[0]),
        col = FX_COLOR[fx];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "primary";
      const gr = gateReason(o);
      // A row of a table, not a button: the swap mark in one narrow leading column, the option's
      // name and then what it does and what it costs in the column beside it (bendang #53, Irvan
      // 22 Dec 2026: "i actually prefer the settlement claims UI that feels like table, rather
      // than these unordered buttons"). Rows sit on the card's own background with a thin rule
      // between them, so they read as one table; the only fixed width is the short mark column,
      // and the text columns wrap, so nothing is ever cut.
      const full = gr ? o[0] + " (" + gr + ")" : o[0] + softSuffix(o);
      const split = full.match(/^(.*?)\s\(([^()]*)\)$/);
      const rowName = split ? split[1] : full;
      const rowDetail = split ? split[2] : "";
      const cell = (extra) =>
        '<span style="display:block;white-space:normal;overflow-wrap:anywhere;line-height:1.3;' +
        extra +
        '">';
      // The record line belongs inside the text column, as the founding row's third line; putting
      // it after the row's own cells would land it in the mark column instead.
      const recordHTML =
        G.pending.record &&
        G.pending.recordSite &&
        o[0].indexOf("settlers") >= 0 &&
        o[0].indexOf(G.pending.recordSite) >= 0
          ? cell("font-size:11.5px;margin-top:2px;color:#4a5a52") +
            '<span style="color:' +
            G.pending.record.colour +
            '">\u25cf</span> Settling ' +
            realText(G.pending.recordSite + " " + G.pending.record.word) +
            "</span>"
          : "";
      b.innerHTML =
        '<span style="display:block;width:100%;text-align:left">' +
        cell("font-size:13px") +
        realText(rowName) +
        "</span>" +
        (rowDetail
          ? cell("font-size:11.5px;opacity:.8;margin-top:1px") +
            realText(rowDetail) +
            "</span>"
          : "") +
        recordHTML;
      // The row's own words are split across two lines, so the option's full label is kept on the
      // element for anything that has to find this button by what the card offers.
      // The label the card offers, without the gate reason: a row that cannot be taken still says
      // why on its second line, and anything looking for the option finds it by what the card
      // offers rather than by what stopped it.
      b.dataset.label = realText(o[0] + softSuffix(o));
      // A row has no fill to look pressable with, so it answers the finger itself: the moment one
      // lands it takes a wash, and the wash stays until the turn resolves (Irvan, 22 Dec 2026:
      // "i wonder if players know where to click to choose the option").
      b.className = "row";
      b.addEventListener("pointerdown", () => {
        if (!b.disabled) b.classList.add("pressed");
      });
      for (const ev of ["pointerup", "pointercancel", "pointerleave"])
        b.addEventListener(ev, () => b.classList.remove("pressed"));
      b.style.display = "grid";
      // Three columns: the mark, the text, and the edge the chevron sits in. The edge column is
      // the same width on every row, so a name starts where it always started and a row that
      // cannot be taken simply leaves that column empty (bendang #53, Irvan 22 Dec 2026:
      // "show me the chevron", and main's shape: inside the row's own right edge, on rows that
      // can be taken only).
      b.style.gridTemplateColumns = "46px minmax(0, 1fr) 14px";
      b.style.columnGap = "8px";
      b.style.alignItems = "start";
      b.style.width = "100%";
      b.style.height = "auto";
      b.style.textAlign = "left";
      b.style.padding = "7px 2px";
      b.style.borderRadius = "0";
      b.style.border = "0";
      b.style.borderTop = "1px solid rgba(44,58,52,0.16)";
      b.style.background = "transparent";
      b.style.color = gr ? "#6b6a63" : "#22302a";
      if (gr) b.disabled = true;

      b.insertAdjacentHTML(
        "afterbegin",
        '<span style="font-size:10px;font-weight:700;letter-spacing:.04em;' +
          "text-transform:uppercase;color:" +
          col +
          '">' +
          (gr ? "" : realText(FX_NAME[fx])) +
          // The documented option is marked in the same column as the swap badge, under it, so the
          // mark repeats down a straight line: a small gold star, because the record line already
          // uses coloured dots and a second dot would read as part of that set (Irvan, 22 Dec 2026:
          // "i prefer the golden mark as a symbol below the swap").
          (G.pending.hist === i && (fateFull() || toolSt().lensOn)
            ? '<span style="display:block;color:#d4a017;font-size:12px;line-height:1">\u2605</span>'
            : "") +
          "</span>",
      );
      // The chevron: the row's own right edge, on a row that can be taken. It is a column of the
      // row rather than an overlay, so it cannot sit over the text, and a row that cannot be
      // taken keeps the column empty so unavailable still reads as unavailable without a fill.
      b.insertAdjacentHTML(
        "beforeend",
        '<span aria-hidden="true" style="grid-column:3;justify-self:end;align-self:center;' +
          "font-size:15px;line-height:1;color:" +
          (gr ? "transparent" : "#7d8a83") +
          '">' +
          (gr ? "" : "\u203a") +
          "</span>",
      );
      b.addEventListener("click", () => {
        if (choose(i)) {
          feel.pick();
          gameBar();
        }
      });
      bar.appendChild(b);
    });
    {
      // One line under the table, in the voice of the map hints, saying how a row is chosen.
      const hint = document.createElement("span");
      hint.style.cssText =
        "display:block;width:100%;flex:0 0 100%;font-size:11.5px;color:#66706a;margin-top:6px";
      hint.textContent = realText("Tap a row to choose it.");
      bar.appendChild(hint);
    }
    {
      const lg = document.createElement("div");
      lg.className = "fxleg";
      lg.innerHTML =
        Object.keys(FX_NAME)
          .map(
            (k) =>
              '<span><i style="background:' +
              FX_COLOR[k] +
              '"></i><b>' +
              FX_NAME[k] +
              "</b> " +
              FX_MEAN[k] +
              "</span>",
          )
          .join("") +
        // The documented option's mark is stated in the legend rather than assumed (Irvan, 22 Dec
        // 2026). It is a word and a star, so it wraps like the rest of the legend and never cuts.
        (G.pending.hist >= 0
          ? '<span><b style="color:#d4a017">\u2605</b> the documented option</span>'
          : "");
      bar.appendChild(lg);
    }
    toolRow(bar);
    if (G.pending.world && G.pending.world.dests.length) {
      bar.appendChild(worldMapEl(G.pending.world));
    }
    return;
  }
  if (G.units.length) {
    const wk = document.createElement("span");
    wk.textContent =
      "Expeditions on the way: " +
      G.units.map((u) => u.target).join(", ") +
      ".";
    bar.appendChild(wk);
  }
  if (
    !stepNow().zoom &&
    G.era === "modern" &&
    !G.ended &&
    typeof claimList === "function"
  ) {
    const cls = claimList().filter((cl) => !claimHeld(cl));
    if (cls.length) {
      const box = document.createElement("div");
      box.style.cssText = "margin-top:6px";
      const hd = document.createElement("div");
      hd.style.cssText = "font-size:13px;font-weight:700";
      hd.textContent =
        "Claims (support " +
        Math.round(G.support) +
        " of " +
        CLAIM_THRESHOLD +
        "):";
      box.appendChild(hd);
      // 8 Dec 2026: the button wording that was the same on every row is said once here, and
      // each row carries two short icon buttons. Display only; the same actions and numbers.
      const weak = G.support < CLAIM_THRESHOLD,
        poor = G.gold < CLAIM_COST;
      const svg = (d) =>
        '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" ' +
        'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="width:14px;' +
        'height:14px;vertical-align:-2px"><path d="' +
        d +
        '"/></svg>';
      const iCase = svg("M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z");
      const iPress = svg("M4 14V2.5M4 3h8l-2 2.5 2 2.5H4");
      const key = document.createElement("div");
      key.style.cssText = "font-size:12.5px;margin-top:3px;line-height:1.45";
      key.innerHTML =
        iCase +
        " " +
        realText(
          "Make the case: " +
            (poor ? "needs " : "-") +
            CLAIM_COST +
            " money" +
            (poor ? "" : ", +" + CLAIM_GAIN + " support") +
            ".",
        ) +
        "<br>" +
        iPress +
        " " +
        (weak
          ? "Press the claim: the people are not convinced yet (unrest, happiness, the course)."
          : "Press the claim: needs strength at least the hold.");
      box.appendChild(key);
      for (const cl of cls) {
        const row = document.createElement("div");
        row.style.cssText =
          "display:flex;gap:6px;align-items:center;margin-top:4px";
        const short = G.str < claimHold(cl);
        const nm = document.createElement("span");
        nm.style.cssText = "font-size:13px;flex:1;min-width:0;line-height:1.3";
        const n1 = document.createElement("div"),
          n2 = document.createElement("div");
        // Nothing on this row is cut (bendang #53, Irvan 22 Dec 2026: "make sure you fix the
        // truncation problem with the tables, so it should not truncate"): the name and its realm
        // wrap, the row grows to fit them, and no fixed width is set anywhere.
        n1.style.cssText = "white-space:normal;overflow-wrap:anywhere";
        n1.textContent =
          cl.name + " (" + KINGDOMS.find((k) => k.id === cl.realmId).name + ")";
        n2.textContent = claimRowLine(cl, weak, short);
        n2.style.cssText = "opacity:.8;white-space:normal";
        nm.append(n1, n2);
        row.appendChild(nm);
        const cb = document.createElement("button");
        cb.type = "button";
        cb.innerHTML = iCase + " Case";
        cb.setAttribute("aria-label", "Make the case for " + cl.name);
        if (poor) cb.disabled = true;
        else
          cb.addEventListener("click", () => {
            G.exNote = claimCampaign(cl);
            feel.pick();
            gameBar();
          });
        if (!poor) {
          cb.style.cssText =
            "background:" +
            FX_COLOR.invest +
            ";color:#fff;border-color:" +
            FX_COLOR.invest;
        }
        row.appendChild(cb);
        const pb = document.createElement("button");
        pb.type = "button";
        pb.innerHTML = iPress + " Press";
        pb.setAttribute("aria-label", "Press the claim on " + cl.name);
        pb.addEventListener("click", () => {
          G.exNote = claimPress(cl);
          feel.pick();
          gameBar();
          drawGame();
        });
        pb.style.cssText =
          "background:" +
          FX_COLOR.swap +
          ";color:#fff;border-color:" +
          FX_COLOR.swap;
        row.appendChild(pb);
        box.appendChild(row);
      }
      bar.appendChild(box);
    }
  }
  if (!stepNow().zoom && G.era === "modern" && G.bOpen)
    bar.appendChild(budgetBar());
  else if (!stepNow().zoom) {
    const gl = document.createElement("div"),
      mm = yields()[2],
      B0 = budgetNow(),
      f1 = (x) => (Math.round(x * 10) / 10).toFixed(1),
      sk0 = sinksNow();
    gl.style.cssText = "margin-top:6px;font-size:13px";
    gl.innerHTML =
      "Gains per turn: " +
      [
        ["happy", "Happiness", ((mm * B0.pros) / 100) * 0.3],
        ["str", "Strength", ((mm * B0.mil) / 100) * 0.3],
        ["tech", "Tech", ((mm * B0.sci) / 100) * 0.3],
        ["money", "Treasury", (mm * B0.keep) / 100 - sk0.up - sk0.tribute],
      ]
        .map(
          (r) =>
            '<span style="white-space:nowrap">' +
            ic(
              r[0],
              r[1],
              r[0] === "money"
                ? (Number(r[2]) >= 0 ? "+" : "-") +
                    fmtMoney(Math.abs(Number(r[2])), true)
                : "+" + f1(r[2]),
            ) +
            "</span>",
        )
        .join(" &nbsp;");
    bar.appendChild(gl);
  }
  // The button is not drawn while a card is open: a card is answered on the card, and Advance
  // would walk the clock past a decision nobody made.
  if (G.cities.length && !G.ended && !G.pending) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "primary";
    {
      const sz = stepNow();
      b.textContent = sz.zoom
        ? sz.step < 0.01
          ? "Advance a day"
          : "Advance in small steps"
        : G.era === "modern" && G.bOpen
          ? "Approve Budget"
          : "Advance";
    }
    b.title = "Time runs until something happens";
    b.addEventListener("click", () => {
      feel.tick();
      skipAhead();
    });
    bar.appendChild(b);
    if (
      !stepNow().zoom &&
      (G.era === "early" || G.era === "colonial" || G.fic)
    ) {
      const eb = document.createElement("button");
      eb.type = "button";
      eb.className = "primary";
      const why = expeditionState();
      if (why) {
        eb.disabled = true;
        eb.textContent = "Outfit an expedition (" + why + ")";
        eb.title = why;
      } else {
        eb.textContent = "Outfit an expedition";
        eb.title =
          "Settle the next documented site, a holding abroad, or a trade voyage";
        eb.addEventListener("click", () => {
          if (openExpedition()) gameBar();
        });
        if ((nextTarget() || nextOffmap()) && fateFull()) {
          eb.style.border = "3px solid #d4a017";
          eb.style.boxShadow = "0 0 0 2px #f3d675";
        }
      }
      bar.appendChild(eb);
    }
  }
  saveGame();
  feel.watch(G);
  // The view's card takes the bar, but only after the game's own bar and the panel are drawn: the
  // panel is read from the peak state, and skipping the draw left it showing the fresh start's
  // numbers, which coverage-core c caught on 24 December 2026 ("the first view says 1 settlements,
  // the state it is showing has 5"). A redraw while the view is up ends the same way now, so the
  // card cannot be replaced by the game's own bar either.
  if (G.pv) firstViewBar();
}
document.getElementById("zend").addEventListener("click", endGame);
{
  const zf = document.getElementById("zfeel");
  // A toggle, not a label that has to be read: filled and pressed when the sound is on,
  // outlined when it is off. aria-pressed carries the same state to a screen reader.
  const paint = () => {
    const on = feel.isOn();
    zf.textContent = "Sound";
    zf.setAttribute("aria-pressed", on ? "true" : "false");
    zf.style.background = on ? "#156c60" : "none";
    zf.style.color = on ? "#fffdf8" : "#156c60";
  };
  zf.addEventListener("click", () => {
    feel.set(!feel.isOn());
    paint();
  });
  paint();
}
function downloadSave() {
  saveGame();
  const blob = new Blob([saveText(saveStateFor(G))], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download =
    "bendang-save-" +
    realmNameNow(G).toLowerCase().replace(/\s+/g, "-") +
    "-turn-" +
    G.turn +
    ".json";
  a.click();
  URL.revokeObjectURL(a.href);
  G.note = "Save data downloaded; this browser still keeps its own copy.";
  gameBar();
}
// The realm whose first view is on screen, so a reload comes back to it rather than to a started
// game. Cleared by Start from the beginning, which is the only way out of the view.
const FIRST_VIEW_KEY = "bendang-first-view";
const SLOTS = [1, 2, 3];
const slotKey = (n) => "bendang-slot-" + n;
function slotInfo(n) {
  try {
    const s = loadText(localStorage.getItem(slotKey(n)) || "null");
    if (
      s &&
      s.state &&
      KINGDOMS[s.state.k] &&
      Array.isArray(s.state.cities) &&
      s.state.cities.length
    )
      return s;
  } catch (err) {
    // A slot that will not read is not an empty slot, and the player should hear why.
    G.note = "Save slot " + n + " could not be read: " + err.message;
  }
  return null;
}
const describeState = (st) => KINGDOMS[st.k].name + ", turn " + st.turn;
const dlg = document.createElement("dialog");
dlg.id = "savedlg";
document.body.appendChild(dlg);
function openSlots(mode) {
  dlg.innerHTML = "";
  const h = document.createElement("p");
  h.textContent =
    mode === "save" ? "Save to a browser slot:" : "Load from a browser slot:";
  dlg.appendChild(h);
  SLOTS.forEach((n) => {
    const info = slotInfo(n);
    const b = document.createElement("button");
    b.type = "button";
    b.textContent =
      "Slot " +
      n +
      " - " +
      (info
        ? describeState(info.state) + ", " + info.when
        : "empty" + (mode === "load" ? ", nothing to load" : ""));
    if (mode === "load" && !info) b.disabled = true;
    b.addEventListener("click", () => {
      if (mode === "save") {
        G.sv = SAVE_FORMAT;
        try {
          localStorage.setItem(
            slotKey(n),
            saveText({
              when: new Date().toLocaleString("en-GB", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              }),
              state: saveStateFor(G),
            }),
          );
          G.note = "Saved to slot " + n + ".";
        } catch (_) {
          G.note = "Could not save: browser storage is full or blocked.";
        }
      } else {
        restoreGameState(info.state);
        view = "terrain";
        applyView();
        document.body.classList.add("playing");
        vw = 45;
        cx = HEXES[G.cities[0].hex][0];
        cy = HEXES[G.cities[0].hex][1];
        applyVB();
        G.note = "Loaded slot " + n + ": " + describeState(G) + ".";
        saveGame();
      }
      dlg.close();
      drawGame();
      gameBar();
    });
    dlg.appendChild(b);
  });
  const fb = document.createElement("button");
  fb.type = "button";
  fb.textContent = mode === "save" ? "Save file" : "Load file";
  fb.addEventListener("click", () => {
    dlg.close();
    if (mode === "save") downloadSave();
    else loadInput.click();
  });
  dlg.appendChild(fb);
  const cb = document.createElement("button");
  cb.type = "button";
  cb.textContent = "Cancel";
  cb.addEventListener("click", () => dlg.close());
  dlg.appendChild(cb);
  dlg.showModal();
}
document
  .getElementById("zsave")
  .addEventListener("click", () => openSlots("save"));
const loadInput = document.createElement("input");
loadInput.type = "file";
loadInput.accept = "application/json,.json";
loadInput.style.display = "none";
document.body.appendChild(loadInput);
document
  .getElementById("zload")
  .addEventListener("click", () => openSlots("load"));
loadInput.addEventListener("change", () => {
  const f = loadInput.files && loadInput.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const s = loadText(String(r.result));
      // The shape is checked before any of the file reaches G, so a refusal below leaves the
      // running game exactly as it was rather than replaced by the file that was refused.
      const bad = s && s.on ? saveShapeProblem(s) : null;
      if (s && s.on && s.sv !== SAVE_FORMAT) {
        G.note = "That file is from an older version and cannot be loaded.";
        gameBar();
      } else if (s && s.on && !bad) {
        restoreGameState(s);
        view = "terrain";
        applyView();
        document.body.classList.add("playing");
        vw = 45;
        cx = HEXES[G.cities[0].hex][0];
        cy = HEXES[G.cities[0].hex][1];
        applyVB();
        G.note =
          "Save file loaded: " +
          realmNameNow(G) +
          ", " +
          yearBand(gameYear(G.turn)) +
          ".";
        saveGame();
        drawGame();
        gameBar();
      } else {
        G.note = bad
          ? "That file, " + f.name + ", is not a bendang save: " + bad + "."
          : "That file, " + f.name + ", is not a bendang save.";
        gameBar();
      }
    } catch (_) {
      G.note = "That file is not a bendang save.";
      gameBar();
    }
    loadInput.value = "";
  };
  r.readAsText(f);
});
document.querySelectorAll(".moredetails").forEach((d) => {
  const sum = d.querySelector("summary");
  const closed = sum.textContent;
  const opened = closed
    .replace("More details", "Hide details")
    .replace("Map legend", "Hide legend");
  d.addEventListener("toggle", () => {
    sum.textContent = d.open ? opened : closed;
  });
});
if (!EMBED) dropOldSaves();
if (!EMBED)
  try {
    const fv = localStorage.getItem(FIRST_VIEW_KEY);
    const fvi = fv == null ? -1 : Number(fv);
    if (fv != null && Number.isInteger(fvi) && KINGDOMS[fvi]) {
      // A player who left while the first view was open comes back to it, with nothing started:
      // the view is not a game, so it is not resumed as one.
      openFirstView(fvi);
    }
    const sv = loadText(localStorage.getItem("bendang-save") || "null");
    if (fv == null && sv && sv.on && KINGDOMS[sv.k]) {
      restoreGameState(sv);
      view = "terrain";
      applyView();
      document.body.classList.add("playing");
      vw = 45;
      cx = HEXES[G.cities[0].hex][0];
      cy = HEXES[G.cities[0].hex][1];
      applyVB();
      try {
        UI.fit();
      } catch (err) {
        G.note =
          "The loaded game could not be fitted to the screen: " + err.message;
      }
    }
  } catch (err) {
    G.note = "That save could not be loaded: " + err.message;
  }
// Test page cases (phone-checks.html): ?check=scroll, kedah or oldsave. A test game never
// saves, so a
// real autosave is not touched.
// The first view (bendang #39). After a realm is picked, the real map is loaded read-only at the
// realm's recorded peak state, with the card and a Start from the beginning button. The state
// comes from site/data-first-view.js, which tools/build_peak_state.js writes from normal play;
// tools/first_view_check.js fails when normal play can no longer reach it, so the picture can
// never drift away from what the game can produce.
function openFirstView(i) {
  const k = KINGDOMS[i];
  const rec = k ? FIRST_VIEW[k.id] : null;
  if (!rec) {
    startGame(i);
    return;
  }
  // The marker goes in before the game starts, so nothing on this path writes an autosave: a
  // started game saved here is what a returning player was resumed into instead of the view
  // (Irvan, 24 December 2026). It also survives a reload, so leaving the tab and coming back
  // lands on the same view with nothing started.
  G.pv = { k: i, card: rec.card, year: rec.year, source: rec.source };
  try {
    localStorage.setItem(FIRST_VIEW_KEY, String(i));
  } catch (err) {
    G.note = "The first view could not be remembered: " + err.message;
  }
  startGame(i);
  try {
    restoreGameState(loadText(rec.state));
  } catch (err) {
    G.note = "The peak state could not be loaded: " + err.message;
    gameBar();
    return;
  }
  G.pv = { k: i, card: rec.card, year: rec.year, source: rec.source };
  view = "terrain";
  applyView();
  document.body.classList.add("playing");
  // Frame the whole realm, not its capital: a strait-spanning realm whose overseas ports are off
  // screen reads as a cluster, which is exactly what a peak is not.
  const frameRealm = () => {
    const pts = G.cities
      .map((c) => {
        if (c.hex != null) return HEXES[c.hex];
        const st = k.sites[c.name];
        return Array.isArray(st) ? projLL(st[0], st[1]) : null;
      })
      .filter(Boolean);
    // A peak state has a settlement on the map, and the frame is the whole realm's: a realm whose
    // every settlement is abroad has no point to frame, and the branch this replaces read a hex
    // the city it reached for did not have, so it threw instead of framing nothing.
    if (!pts.length) return;
    const xs = pts.map((q) => q[0]),
      ys = pts.map((q) => q[1]);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    cx = (x0 + x1) / 2;
    cy = (y0 + y1) / 2;
    // The frame holds every settlement with a stated margin and no more: the wider of the two
    // spans, after the map box's own aspect ratio has its say, plus 15%. The margin is the number
    // tools/page_harness.js enforces, so a frame that grows a sea of empty water fails there.
    const r = mapBox.getBoundingClientRect(),
      asp = r.width && r.height ? r.width / r.height : VB0.w / VB0.h,
      need = Math.max(x1 - x0, (y1 - y0) * asp);
    vw = Math.max(60, need * 1.15);
    applyVB();
  };
  // The board may be drawn on the 3D view's canvas, which keeps its own camera and only takes
  // the flat map's one when it is handed over: refit is that handover. Setting cx, cy and vw
  // alone moved the frame under the board, and the overseas holdings stayed off it.
  if (window.bendangView && window.bendangView.refit)
    window.bendangView.refit(frameRealm);
  else frameRealm();
  drawGame();
  // The bar and the panels below the map are drawn from G, so they have to be drawn after the
  // recorded state is in: the settlement count, the population, the treasury and the per-turn
  // figures are the peak's, not the starting position's.
  gameBar();
  firstViewBar();
}
// The card and the one button the first view carries. Nothing else: it is a picture, and the
// rules are held still while it is on screen.
function firstViewBar() {
  const bar = document.getElementById("gamebar");
  if (!bar || !G.pv) return;
  bar.innerHTML = "";
  const wrap = document.createElement("div");
  wrap.style.cssText =
    "width:100%;font:14px/1.55 system-ui,sans-serif;color:#26332e";
  const card = document.createElement("p");
  card.style.cssText = "margin:0 0 8px";
  card.textContent = G.pv.card;
  const when = document.createElement("p");
  when.style.cssText = "margin:0 0 12px;font-size:12px;color:#55635e";
  when.textContent = "A later state of the realm, not where you start.";
  const go = document.createElement("button");
  go.type = "button";
  go.id = "firstview-start";
  go.textContent = "Start from the beginning";
  go.style.cssText =
    "padding:12px 18px;border:0;border-radius:10px;background:#176b60;" +
    "color:#fff;font:600 15px system-ui,sans-serif";
  go.addEventListener("click", () => {
    const k = G.pv.k;
    G.pv = false;
    try {
      localStorage.removeItem(FIRST_VIEW_KEY);
    } catch (err) {
      G.note = "The first view could not be forgotten: " + err.message;
    }
    startGame(k);
    view = "terrain";
    applyView();
    drawGame();
    gameBar();
  });
  wrap.appendChild(card);
  wrap.appendChild(when);
  wrap.appendChild(go);
  bar.appendChild(wrap);
}
function runCheckCase(chk) {
  try {
    const si = KINGDOMS.findIndex((k) => k.id === "srivijaya");
    // eslint-disable-next-line no-empty-function -- a test game must not touch the real save
    window.saveGame = function () {};
    if (chk === "oldsave") {
      oldSaveDropped = true;
      gameBar();
    } else if (chk === "corruptslot") {
      G.on = false;
      startGame(si);
      view = "terrain";
      applyView();
      document.body.classList.add("playing");
      gameBar();
      // A slot with something in it that is not a save: the load dialog has to say so rather
      // than offering it as an empty slot.
      localStorage.setItem(slotKey(1), "not a save at all");
      openSlots("load");
    } else if (chk === "scroll" || chk === "kedah") {
      G.on = false;
      startGame(si);
      if (chk === "kedah")
        G.cities.push({ name: "Kedah", hex: null, pop: 300 });
      view = "terrain";
      applyView();
      document.body.classList.add("playing");
      gameBar();
      try {
        UI.fit();
      } catch (err) {
        G.note =
          "The test game could not be fitted to the screen: " + err.message;
      }
      setTimeout(() => window.scrollTo(0, chk === "kedah" ? 330 : 300), 400);
    }
  } catch (err) {
    G.note = "That check case could not be run: " + err.message;
  }
}
if (!EMBED && PARAMS.get("check")) runCheckCase(PARAMS.get("check"));
function diagnostics() {
  let save = false,
    storageError = null;
  try {
    save = !!localStorage.getItem("bendang-save");
  } catch (err) {
    // "Storage would not answer" is not "there is no save". The panel says which.
    storageError = err.message;
  }
  return {
    version: VERSION,
    generatedAt: new Date().toISOString(),
    clock: G.on
      ? { t: G.t, display: yearBand(G.t), turn: G.turn, era: G.era }
      : null,
    realm: realmNameNow(G) || null,
    drift: G.drift,
    alt: G.alt,
    savePresent: save,
    storageError: storageError,
    eventLog: (G.seen || []).slice(-40),
    userAgent: navigator.userAgent,
    // Full game state: the same object the save stores. To reproduce a page, put this value
    // in localStorage "bendang-save" (as JSON text) and reload.
    state: G.on ? JSON.parse(JSON.stringify(saveStateFor(G))) : null,
    screen: (() => {
      const t = (id) => {
        const e = document.getElementById(id);
        return e ? e.innerText : null;
      };
      return {
        header: t("maptop"),
        gameBar: t("gamebar"),
        realmPanel: t("realmpanel"),
        card: G.pending && G.pending.text ? G.pending.text : null,
      };
    })(),
    view: { mode: view, zoomWidth: vw, center: [cx, cy] },
    page: {
      url: location.href,
      embed: !!EMBED,
      viewport: [innerWidth, innerHeight],
      pixelRatio: window.devicePixelRatio,
      language: navigator.language,
      time: new Date().toString(),
    },
  };
}
const B62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
function shortStamp(d) {
  // 7 characters: year digit, month, day, hour, minute, second
  return (
    String(d.getFullYear() % 10) +
    B62[d.getMonth() + 1] +
    B62[d.getDate()] +
    B62[d.getHours()] +
    B62[d.getMinutes()] +
    B62[d.getSeconds()]
  );
}
let lastStamp = "",
  stampN = 0;
function stampName(name) {
  // diagnostics file: d6C6FpI.json, a clash in one second adds -2
  if (name !== "bendang-diagnostics.json") return name;
  const st = shortStamp(new Date());
  stampN = st === lastStamp ? stampN + 1 : 1;
  lastStamp = st;
  return "d" + st + (stampN > 1 ? "-" + stampN : "") + ".json";
}
function downloadJSON(obj, name) {
  name = stampName(name);
  const blob = new Blob([saveText(obj)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
{
  const db = document.getElementById("diagbtn");
  if (db)
    db.addEventListener("click", () =>
      downloadJSON(diagnostics(), "bendang-diagnostics.json"),
    );
  // The same self test the ?selftest address runs, so nobody has to type a query string. The
  // run blocks the page for a moment, so the label says so before it starts and comes back
  // afterwards; the address route stays, for a link that does it in one step.
  const sb = document.getElementById("selftestbtn");
  if (sb)
    sb.addEventListener("click", () => {
      sb.disabled = true;
      sb.textContent = "Running the self test";
      sb.style.opacity = "0.55";
      window.setTimeout(() => {
        try {
          downloadJSON(selfTest(), "bendang-selftest.json");
        } finally {
          sb.disabled = false;
          sb.textContent = "Run self test";
          sb.style.opacity = "1";
        }
      }, 30);
    });
}
// The status notes (bendang #60): the player-facing changes from the last week, shown once to a
// player who has not seen them, and dismissible. Nothing records which version a player is on: the
// notes carry their own dates, and the mark kept here is the newest date shown, so a note that falls
// out of the window is not shown again either. The week is provisional (Irvan, 27 December 2026:
// extend it when there are real players to design for).
const NOTES_SEEN_KEY = "bendang-notes-seen";
function showStatusNotes() {
  let seen = "";
  try {
    seen = localStorage.getItem(NOTES_SEEN_KEY) || "";
  } catch (err) {
    // A storage that will not answer is not a player who has read the notes.
    seen = "";
  }
  const today = statusNoteToday();
  const notes = statusNotesWindow(STATUS_NOTES, today);
  const newest = statusNotesKey(notes);
  if (!notes.length || newest === seen) return;
  const box = document.createElement("div");
  box.className = "notes-panel";
  box.setAttribute("role", "region");
  box.setAttribute("aria-label", "What is new");
  const top = document.createElement("div");
  top.className = "notes-top";
  const head = document.createElement("h2");
  head.textContent = "What is new";
  const list = document.createElement("ul");
  // The list scrolls under the fixed header, so it has to be reachable and scrollable from the
  // keyboard: a region that only a mouse can scroll is the a11y check's serious finding.
  list.tabIndex = 0;
  for (const n of notes) {
    const li = document.createElement("li");
    const when = document.createElement("time");
    when.dateTime = n.date;
    when.textContent = statusNoteDate(n.date);
    li.appendChild(when);
    li.appendChild(document.createTextNode(" " + n.text));
    list.appendChild(li);
  }
  const close = document.createElement("button");
  close.type = "button";
  close.className = "notes-close";
  close.textContent = "Close";
  close.addEventListener("click", () => {
    try {
      localStorage.setItem(NOTES_SEEN_KEY, newest);
    } catch (err) {
      // The panel still closes: a storage that will not write is not a reason to keep it open.
    }
    box.remove();
  });
  top.appendChild(head);
  top.appendChild(close);
  box.appendChild(top);
  box.appendChild(list);
  document.body.appendChild(box);
}

if (location.search.indexOf("selftest") >= 0)
  downloadJSON(selfTest(), "bendang-selftest.json");
applyView();
drawGame();
gameBar();
showStatusNotes();
