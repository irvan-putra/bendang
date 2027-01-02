#!/usr/bin/env node
// The map's coordinates and projection tables, from their JSON source (bendang #86).
//
// site/data-map.js is the map's frame: the four numbers that turn a longitude and latitude into a
// point on the board, the two Robinson tables the world outlines are re-projected through, and the
// helpers that use them. Only the numbers are data - the helpers are code and stay code - so the
// numbers live in site/data-map.json and this tool writes the script the page loads from them.
//
// Run: node tools/build_map.js
const path = require("path");
const { message, build, cli } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-map.js");
const SOURCE = path.join(ROOT, "site", "data-map.json");

// The helpers, and what the tables mean. Prose and code, not data: they stay here rather than in
// the JSON, so a reader of the source sees numbers and a reader of the script sees what they do.
const CODE = `// bendang rules core: world data, map part: coordinates, date helper
// (terrain, hexes and rivers live in data-terrain.js, data-hexes.js, data-rivers.js).
// Pure move, no behavior change.
const WLON = %WLON%;
function ll2xy(lon, lat) {
  return [WLON[0] * lon + WLON[1], WLON[2] * lat + WLON[3]];
}
// World outlines are stored on the same plate-carree grid as the board, which stretches
// the high latitudes. worldProj() re-projects a world point with the Robinson projection,
// scaled to match the board at the equator, so Indonesia still lines up with its hexes.
const ROB_X = %ROB_X%;
const ROB_Y = %ROB_Y%;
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
`;

/**
 * The script the page loads, for the numbers the source carries.
 * @param {{wlon: number[], robinson: {x: number[], y: number[]}}} data the map's tables
 * @returns {string} the script, before prettier has laid it out
 */
function render(data) {
  return CODE.replace("%WLON%", JSON.stringify(data.wlon))
    .replace("%ROB_X%", JSON.stringify(data.robinson.x))
    .replace("%ROB_Y%", JSON.stringify(data.robinson.y));
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  return build({
    name: "map",
    source: SOURCE,
    out: OUT,
    text: render,
    say: (data, text) =>
      data.wlon.length +
      " frame numbers, " +
      data.robinson.x.length +
      " projection steps, " +
      text.length +
      " bytes",
    ...o,
  });
}

module.exports = { render, message, main, CODE, OUT, SOURCE };

if (require.main === module) cli({ main, source: SOURCE, out: OUT });
