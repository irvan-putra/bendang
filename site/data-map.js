// bendang rules core: world data, map part: coordinates, date helper
// (terrain, hexes and rivers live in data-terrain.js, data-hexes.js, data-rivers.js).
// Pure move, no behavior change.
const WLON = [25.574645, -2418.5375, -24.677241, 157.7717];
function ll2xy(lon, lat) { return [WLON[0] * lon + WLON[1], WLON[2] * lat + WLON[3]]; }
const DAY = 1 / 365.25;
function dateT(y, m, d) {
  return y + (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000 / 365.25;
}
const pts = new Map();
let moved = 0, pinchD = 0;
