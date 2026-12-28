#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The world name table: what it covers, that every row is well formed, and that it names tiles
// outside Indonesia only.
//   node tools/world_names_check.js
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const SITE = path.join(__dirname, "..", "site");
const { loadFiles } = require("./core_sim.js");

function load() {
  const ctx = strykerContext({});
  loadFiles(ctx, [
    "data-map.js",
    "data-hexes.js",
    "data-world-tiles.js",
    "world-tiles.js",
  ]);
  for (const f of ["data-world-names.js", "data-world-yields.js"])
    new vm.Script(fs.readFileSync(path.join(SITE, f), "utf8"), {
      filename: f,
    }).runInContext(ctx);
  vm.runInContext(
    ";this.__n=(function(){var W=worldTilesBuild(HEXES,WLON,WORLD_TILES,2.875);" +
      "return {n0:HEXES.length,n:W.n,names:WORLD_NAMES,yieldStr:WYIELD,yieldN0:WYIELD_N0};})()",
    ctx,
  );
  return ctx.__n;
}

function check(data) {
  const { n0, n, names } = data,
    rows = Object.entries(names.tiles),
    res = [],
    add = (name, ok, detail) => res.push({ name, ok, detail });
  let bad = 0,
    outside = 0,
    far = 0,
    marked = 0;
  const bySrc = {};
  for (const [k, v] of rows) {
    const i = +k;
    if (!Number.isInteger(i) || i < n0 || i >= n) outside++;
    if (!Array.isArray(v) || typeof v[0] !== "string" || !v[0].trim()) bad++;
    else if (!(typeof v[1] === "number" && v[1] >= 0 && v[1] <= names.km))
      far++;
    if (Array.isArray(v) && v[3]) marked++;
    if (Array.isArray(v) && v[2]) bySrc[v[2]] = (bySrc[v[2]] || 0) + 1;
  }
  add(
    "every row names a tile outside Indonesia",
    outside === 0,
    outside + " of " + rows.length + " rows outside the world tiles",
  );
  add(
    "every row is a name, a distance inside the radius, and a source",
    bad === 0 && far === 0,
    bad +
      " without a name, " +
      far +
      " with a distance outside " +
      names.km +
      " km",
  );
  add(
    "the table says when it was built and from what",
    typeof names.built === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(names.built) &&
      typeof names.source === "string" &&
      names.source.length > 0,
    names.built + " from " + names.source,
  );
  // The one way a rule asks for a name: a named tile answers with its name, distance and source, an
  // unnamed tile answers null rather than an invented one, and with the table not loaded at all it
  // says so rather than throwing.
  const first = rows[0] ? +rows[0][0] : null,
    unnamed = (() => {
      for (let i = n0; i < n; i++) if (!names.tiles[i]) return i;
      return null;
    })();
  const api = (() => {
    const ctx = strykerContext({});
    loadFiles(ctx, [
      "data-map.js",
      "data-hexes.js",
      "data-world-tiles.js",
      "world-tiles.js",
    ]);
    for (const f of ["data-world-names.js", "world-names.js"])
      new vm.Script(fs.readFileSync(path.join(SITE, f), "utf8"), {
        filename: f,
      }).runInContext(ctx);
    return {
      named: first == null ? null : ctx.worldTileName(first),
      unnamed: unnamed == null ? null : ctx.worldTileName(unnamed),
      outOfRange: ctx.worldTileName(-5),
    };
  })();
  add(
    "a rule can ask a tile for its name, and an unnamed tile answers nothing",
    !!api.named &&
      typeof api.named.name === "string" &&
      api.named.km <= names.km &&
      !!api.named.source &&
      api.unnamed === null &&
      api.outOfRange === null,
    api.named
      ? api.named.name + " at " + api.named.km + " km from " + api.named.source
      : "no name",
  );
  add(
    "the count is what the file holds",
    rows.length > 0 && rows.length === Object.keys(names.tiles).length,
    rows.length +
      " tiles named of " +
      (n - n0) +
      " outside Indonesia, " +
      ((100 * rows.length) / (n - n0)).toFixed(1) +
      "%, " +
      marked +
      " marked unverified",
  );
  // Every land tile carries a name now (#7, 20 December 2026): the passes end with an invented name
  // where no source had one, and every row says which source it came from, so an invented place is
  // never counted as a documented one.
  const { yieldStr, yieldN0 } = data;
  let land = 0,
    landUnnamed = 0;
  for (let i = n0; i < n; i++) {
    const s = yieldStr.substr((i - yieldN0) * 3, 3);
    if (s.charAt(0) === "-") continue;
    land++;
    if (!names.tiles[i]) landUnnamed++;
  }
  add(
    "every land tile outside Indonesia carries a name",
    landUnnamed === 0,
    landUnnamed + " of " + land + " land tiles unnamed",
  );
  // And every tile carries one, not only the land (#7, 21 December 2026): a settlement can stand
  // on an ice or water tile now, and a town there must have a name like anywhere else rather than
  // being called "a far place".
  let allUnnamed = 0;
  for (let i = n0; i < n; i++) if (!names.tiles[i]) allUnnamed++;
  add(
    "every tile outside Indonesia carries a name, land, ice and water alike",
    allUnnamed === 0,
    allUnnamed + " of " + (n - n0) + " tiles unnamed",
  );
  const KNOWN = ["geonames", "wikidata", "openstreetmap", "invented"];
  const unknown = Object.keys(bySrc).filter((s) => !KNOWN.includes(s));
  add(
    "every name says which source it came from",
    unknown.length === 0 && (bySrc.invented || 0) > 0,
    Object.entries(bySrc)
      .map(([s, c]) => s + " " + c)
      .join(", ") + (unknown.length ? ", unknown: " + unknown.join(" ") : ""),
  );
  return res;
}

function main(data) {
  const res = check(data);
  let bad = 0;
  for (const c of res) {
    console.log((c.ok ? "ok   " : "FAIL ") + c.name + " :: " + c.detail);
    if (!c.ok) bad++;
  }
  return bad ? 1 : 0;
}

if (require.main === module) process.exit(main(load()));
module.exports = { check, load, main };
