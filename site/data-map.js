// bendang rules core: world data, map part: coordinates, date helper
// (terrain, hexes and rivers live in data-terrain.js, data-hexes.js, data-rivers.js).
// Pure move, no behavior change.
const WLON = [25.574645, -2418.5375, -24.677241, 157.7717];
function ll2xy(lon, lat) {
  return [WLON[0] * lon + WLON[1], WLON[2] * lat + WLON[3]];
}
// World outlines are stored on the same plate-carree grid as the board, which stretches
// the high latitudes. worldProj() re-projects a world point with the Robinson projection,
// scaled to match the board at the equator, so Indonesia still lines up with its hexes.
const ROB_X = [
  1, 0.9986, 0.9954, 0.99, 0.9822, 0.973, 0.96, 0.9427, 0.9216, 0.8962, 0.8679,
  0.835, 0.7986, 0.7597, 0.7186, 0.6732, 0.6213, 0.5722, 0.5322,
];
const ROB_Y = [
  0, 0.062, 0.124, 0.186, 0.248, 0.31, 0.372, 0.434, 0.4958, 0.5571, 0.6176,
  0.6769, 0.7346, 0.7903, 0.8435, 0.8936, 0.9394, 0.9761, 1,
];
function robTab(t, lat) {
  const a = Math.min(90, Math.abs(lat)) / 5,
    i = Math.min(17, Math.floor(a)),
    f = a - i;
  return t[i] + (t[i + 1] - t[i]) * f;
}
function worldProj(x, y) {
  const lon = (x - WLON[1]) / WLON[0],
    lat = (y - WLON[3]) / WLON[2];
  const v = 1.3523 * robTab(ROB_Y, lat) * (lat < 0 ? -1 : 1);
  return [
    WLON[1] + WLON[0] * lon * robTab(ROB_X, lat),
    WLON[3] + (WLON[2] * v) / 0.016769,
  ];
}
const DAY = 1 / 365.25;
function dateT(y, m, d) {
  return y + (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000 / 365.25;
}
const pts = new Map();
let moved = 0,
  pinchD = 0;
