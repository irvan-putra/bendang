// Saved games as text (8 Dec 2026). A save is indented JSON, one value per line, with long
// strings kept whole. Reading also accepts saves written on 8 Dec 2026, where a long string was
// stored as {"$s": [pieces]}; the pieces are joined again on load.
function saveText(value) {
  return JSON.stringify(value, null, 2);
}
function loadText(text) {
  // A value that is not an object has no $s list to join, so the array test alone tells the old
  // piece-list from every other value, and a null needs the first guard before it is read.
  return JSON.parse(text, (k, v) =>
    v && Array.isArray(v.$s) && Object.keys(v).length === 1 ? v.$s.join("") : v,
  );
}
// What a loaded file must be before it is allowed to replace the running game (15 Dec 2026).
// A save that arrives by upload can be hand-edited or corrupted, and a value of the wrong type
// either spreads NaN through the economy or quietly switches a rule off, so the file is refused
// before any of it reaches G. Returns the first problem as a short phrase, or null when the
// file is safe to load. A missing field is not a problem: normalizeG fills those.
function saveShapeProblem(s, store) {
  // What the check reads of the game: the realm list, the hex table, and the card rebuild a save's
  // open card is looked up in. They are handed in rather than reached for, so a test can give the
  // check a game of its own and the page gives it the running one (bendang #5, the core moves).
  const game = store || { KINGDOMS, HEXES, cardRebuild };
  if (!s || !s.on || !game.KINGDOMS[s.k]) return "it is not a game";
  if (!Array.isArray(s.cities) || !s.cities.length) return "it has no towns";
  for (const c of s.cities) {
    if (!c || typeof c !== "object" || Array.isArray(c))
      return "one of its towns is not a town";
    if (typeof c.name !== "string") return "one of its towns has no name";
    if (
      c.hex != null &&
      (!Number.isInteger(c.hex) || c.hex < 0 || c.hex >= game.HEXES.length)
    )
      return "one of its towns stands on no hex";
    if (c.tile != null && (!Number.isInteger(c.tile) || c.tile < 0))
      return "one of its towns stands on no world tile";
  }
  // A hidden state that is not an object has no grievance number either, so the finite check
  // refuses a number, a string and an array on its own: one rule instead of three that no test
  // could tell apart.
  if (s.hid != null && !Number.isFinite(s.hid.grievance))
    return "its hidden state is not a state";
  if (s.builds != null && !Number.isFinite(s.builds.granary))
    return "its buildings are not buildings";
  if (s.boons != null && !Array.isArray(s.boons))
    return "its boons are not a list";
  for (const k of ["gold", "food", "prod", "turn"])
    if (s[k] != null && !Number.isFinite(s[k]))
      return "its " + k + " is not a number";
  if (s.era != null && !["early", "colonial", "modern"].includes(s.era))
    return "its era is not an era";
  if (s.war != null && (typeof s.war !== "object" || Array.isArray(s.war)))
    return "its war is not a war";
  if (s.ant != null && (typeof s.ant !== "object" || Array.isArray(s.ant)))
    return "its southern station is not a station";
  // A card is a list of options, and an option carries the function that answers it: the game
  // builds them that way (site/game-turn.js) and site/events-choose.js calls that function when
  // the button is pressed. JSON cannot hold a function, so a file saved with a card open comes back
  // with buttons that throw on the first click (found on 23 December 2026, when a first-view state
  // carried a shock card). The answer is the card's id, not a refusal: the file carries the id and
  // the load rebuilds the card from it, so the only file refused here is one whose card no builder
  // can read.
  if (s.pending != null) {
    if (typeof s.pending !== "object" || Array.isArray(s.pending))
      return "its open card is not a card";
    if (!Array.isArray(s.pending.opts) || !s.pending.opts.length)
      return "its open card has no options";
    for (const o of s.pending.opts)
      if (!Array.isArray(o) || typeof o[0] !== "string")
        return "one of its open card's options is not an option";
    // A card is rebuilt from its id when the file is loaded (site/card-rebuild.js), because the
    // functions that answer its options cannot be written to a file. So a file waiting on a card is
    // a file the game can continue; only a card id nothing answers is broken (Irvan, 24 December
    // 2026: a waiting card stores its id, and the load rebuilds it).
    if (typeof s.pending.cid !== "string" || !s.pending.cid)
      return "its open card carries no id to rebuild it from";
    if (!game.cardRebuild(s.pending.cid))
      return (
        "it is waiting on a card this game cannot rebuild: " + s.pending.cid
      );
  }
  return null;
}
