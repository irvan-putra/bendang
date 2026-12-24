// Cards a save can be carrying, rebuilt from their ids (bendang #5; Irvan's rule, 23 Dec 2026:
// everything in a save is derivable from ids).
//
// A card's options carry the function that answers them, and JSON cannot hold a function, so a
// card cannot be written to a file as it stands. Each card family therefore stamps a stable id on
// the card it builds, and this file rebuilds the card from that id against the state the save
// carries: the same builder the draw path uses, called again with the values the id names.
//
// A family is registered by adding a cardRebuild<Family> function to CARD_REBUILDERS. Until every
// family is here, the save format is unchanged: the builders exist and are tested, but a pending
// card is still written as it was.
const CARD_REBUILDERS = [];

/** The card a saved id names, rebuilt from the running state, or null when nothing answers it. */
function cardRebuild(cid) {
  if (typeof cid !== "string" || !cid) return null;
  for (const f of CARD_REBUILDERS) {
    const c = f(cid);
    if (c) return c;
  }
  return null;
}

/** A town that is going its own way: "loss:<cause>:<town>", rebuilt from the realm's own towns. */
function cardRebuildLoss(cid) {
  const m = /^loss:([^:]+):(.+)$/.exec(cid);
  if (!m) return null;
  const c = (G.cities || []).find((x) => x.name === m[2]);
  return c ? lossCardFor(m[1], c) : null;
}

/** A town asking to come back: "loss-back", rebuilt from the loss state the save carries. */
function cardRebuildLossBack(cid) {
  if (cid !== "loss-back") return null;
  const L = lossState();
  return L && L.back ? lossBackCard(L.back) : null;
}

/** A modern card: its id is the row's own id in MODERN_CARDS. */
function cardRebuildModern(cid) {
  const c = (typeof MODERN_CARDS !== "undefined" ? MODERN_CARDS : []).find(
    (x) => x.id === cid,
  );
  return c ? modernCardFrom(c) : null;
}

/**
 * The realm's documented end: one card, asked once and never again, so its id is the card itself.
 * The builder answers null once the realm has ended, which is a save whose card was already
 * answered rather than a broken id.
 */
function cardRebuildRealmEnd(cid) {
  if (cid !== "realm-end") return null;
  const c = realmEndCard();
  return c ? c.choice : null;
}

/**
 * The vassalage card: "vassal:<realm id>", rebuilt from the realm's own record of the change. The
 * builder answers null once the card has been answered, which is a save whose card is already
 * done rather than a broken id.
 */
function cardRebuildVassal(cid) {
  const m = /^vassal:(.+)$/.exec(cid);
  if (!m) return null;
  const K = (typeof KINGDOMS !== "undefined" ? KINGDOMS : []).find(
    (x) => x.id === m[1],
  );
  const c = K && K.vassal ? vassalCard(K) : null;
  return c ? c.choice : null;
}

/** A dated status change: "status:<row id>", rebuilt from the realm's own rows. */
function cardRebuildStatus(cid) {
  const m = /^status:(.+)$/.exec(cid);
  if (!m) return null;
  for (const K of typeof KINGDOMS !== "undefined" ? KINGDOMS : []) {
    const c = K.status ? statusCard(K) : null;
    if (c && c.choice.cid === cid) return c.choice;
  }
  return null;
}

/**
 * A dated realm card: its id is the row's own id in REALM_CARDS, and the card is built from that
 * row by the same pure function the serving path uses.
 */
function cardRebuildRealmNote(cid) {
  const c = (typeof REALM_CARDS !== "undefined" ? REALM_CARDS : []).find(
    (x) => x.id === cid,
  );
  return c ? realmChoiceFrom(c) : null;
}

/** The waiting card: one fixed card, so its id is the card itself. */
function cardRebuildWaiting(cid) {
  if (cid !== "waiting") return null;
  return waitingCard();
}

CARD_REBUILDERS.push(
  cardRebuildLoss,
  cardRebuildLossBack,
  cardRebuildModern,
  cardRebuildWaiting,
  cardRebuildRealmEnd,
  cardRebuildVassal,
  cardRebuildStatus,
  cardRebuildRealmNote,
);
