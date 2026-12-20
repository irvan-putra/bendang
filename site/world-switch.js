// bendang: the game reads tiles, regions and neighbours through the world rules (the playable world, rules).
// Indonesia answers are identical to the data functions it wraps (tools/world_rules_check.js).
const WR = worldRulesLazy(HEXES, WLON, WORLD_TILES, 2.875, hexReg, hexRid);

// The world's own movement (the playable world, movement): a step between touching tiles priced in the same game
// kilometres planUnit charges, and a router over the tiles. Built the first time a rule asks about a
// journey outside Indonesia, from the same tile build the rules use.
let WM = null;
function worldMove() {
  if (!WM) WM = worldMoveBuild(WR.build(), WLON);
  return WM;
}
