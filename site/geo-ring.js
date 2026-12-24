// One point-in-a-ring test, because a tile is "in" a drawn polity by the same rule wherever it is
// asked: the game asks it when a far shore is held (site/far-holders.js), and the builder asks it
// when it lays the holders out (tools/build_far_holders.js). Two copies of this loop is how the two
// answers drift, so there is one.
//
// The builder reads it from here too (tools/build_far_holders.js), so there is one definition.
//
// The ring is [longitude, latitude] pairs in the borders layer's own coordinates, and the point is
// in the same pair order, so no projection is involved.
function inRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      yi = ring[i][1],
      xj = ring[j][0],
      yj = ring[j][1];
    if (
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    )
      inside = !inside;
  }
  return inside;
}
globalThis.inRing = inRing;
