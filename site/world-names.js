// bendang world tile names: the documented place a tile outside Indonesia carries, when the table is
// loaded. The table (site/data-world-names.js) is 279 KB gzipped, so no page loads it up front: it is
// read when a rule first needs a name out there, and this is the one way to ask for one.
// The order is Irvan's, 8 December 2026: GeoNames first, then Wikidata, then OpenStreetMap, and an
// invented name only where none of the three has a place.
// Read through globalThis rather than by name: the table is not one of the page's scripts, so a bare
// reference to it is a name the type check cannot see and the page would throw on.
function worldNamesTable() {
  const t = globalThis.WORLD_NAMES;
  return t && t.tiles ? t : null;
}
function worldNamesReady() {
  return !!worldNamesTable();
}
// {name, km, source} for a tile, or null when the tile has no documented place or the table is not
// loaded. A caller that needs to tell those two apart asks worldNamesReady() first.
function worldTileName(i) {
  const t = worldNamesTable();
  if (!t) return null;
  const row = t.tiles[i];
  if (!row || !row[0]) return null;
  return { name: row[0], km: row[1], source: row[2] };
}

// The table is fetched the first time a rule needs a name out there, and not before: a page that
// never plays the fictional era never pays for its 279 KB. Callers that cannot wait (a card drawn
// this turn) ask worldNamesReady() and offer the option once it answers yes.
let worldNamesLoading = null;
function worldNamesLoad(after) {
  if (worldNamesReady()) {
    if (after) after();
    return;
  }
  if (typeof document === "undefined") return;
  if (worldNamesLoading) {
    if (after) worldNamesLoading.push(after);
    return;
  }
  worldNamesLoading = after ? [after] : [];
  const s = document.createElement("script");
  s.src = "data-world-names.js";
  s.onload = () => {
    const q = worldNamesLoading;
    worldNamesLoading = null;
    for (const f of q) f();
  };
  document.body.appendChild(s);
}

// How a name is marked where a player meets it. A name from a source is shown plain; a name the game
// made up says so, every time, because a player must never take an invented place for a documented
// one (Irvan, 20 Dec 2026).
function nameMark(source) {
  return source === "invented" ? " (an invented name)" : "";
}
