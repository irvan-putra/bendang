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

/**
 * A card the state has been holding, with the handlers it needs. A card that waits in the state
 * for a later turn is written into a save with the rest of the state, and JSON cannot hold the
 * function an option answers with, so a card that comes back from a save has nothing to run. Its
 * id is enough to build it again, and a card's options keep the order they were served in, so an
 * index still names the option the player saw.
 */
function cardLive(c) {
  if (!c || !Array.isArray(c.opts)) return c;
  if (c.opts.every((o) => o && typeof o[1] === "function")) return c;
  const again = cardRebuild(c.cid);
  if (!again || !Array.isArray(again.opts)) return unanswerable(c);
  // The card the player saw keeps what it was showing - its text, the order its options were
  // drawn in, the look the page worked out - and the rebuild supplies only the answers, which are
  // the one thing a file cannot carry. A rebuilt card that replaced the saved one would answer
  // correctly and draw itself differently from the card the player left open (found by the entry
  // shape test, 27 December 2026: a saved Medang choice lost its look).
  // Matched by index, not replaced: the saved option keeps the label the player is looking at,
  // and the rebuild supplies only the answer. Replacing the rows with the rebuilt ones drew the
  // card in the builder's order rather than the order the player saw, which is what the saved
  // `look` records (found by the card-order check in the playthrough, 28 December 2026). The
  // rebuild may answer with fewer rows than the save carries - a card whose rows depend on state
  // restored later - and an index with nothing to run is a card that would throw on that press,
  // so it is refused rather than served.
  const live = Object.assign({}, c, {
    opts: c.opts.map((saved, i) => {
      const built = again.opts[i];
      return [
        saved[0],
        built && typeof built[1] === "function" ? built[1] : null,
      ];
    }),
  });
  return live.opts.every((o) => o && typeof o[1] === "function")
    ? live
    : unanswerable(c);
}

/**
 * A card the load path cannot make answerable: named and dropped, so the page has no card rather
 * than a card whose first press throws where nothing can say which one it was.
 */
function unanswerable(c) {
  if (!G.unanswerableCards) G.unanswerableCards = [];
  G.unanswerableCards.push((c && c.cid) || "");
  return null;
}

/** A town that is going its own way: "loss:<cause>:<town>", rebuilt from the realm's own towns. */
function cardRebuildLoss(cid) {
  const m = /^loss:([^:]+):(.+)$/.exec(cid);
  if (!m) return null;
  const c = G.cities.find((x) => x.name === m[2]);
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
  const c = MODERN_CARDS.find((x) => x.id === cid);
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
  const K = KINGDOMS.find((x) => x.id === m[1]);
  const c = K && K.vassal ? vassalCard(K) : null;
  return c ? c.choice : null;
}

/** A dated status change: "status:<row id>", rebuilt from the realm's own rows. */
function cardRebuildStatus(cid) {
  const m = /^status:(.+)$/.exec(cid);
  if (!m) return null;
  for (const K of KINGDOMS) {
    const c = K.status ? statusCard(K) : null;
    if (c && c.choice.cid === cid) return c.choice;
  }
  return null;
}

/**
 * A dated realm card: its id is the row's own id in REALM_CARDS, and the card is built from that
 * row by the same pure function the serving path uses. That function answers the shape the serving
 * path returns (a wrapper around the choice), so the rebuild takes the choice out of it: what this
 * file answers is always the card itself, which is what G.pending holds.
 */
function cardRebuildRealmNote(cid) {
  const c = REALM_CARDS.find((x) => x.id === cid);
  return c ? realmChoiceFrom(c).choice : null;
}

/**
 * A diplomatic card: its id is the row's own id in DIPLO_CARDS, and the card is built from that
 * row by the same function the serving path uses. The row is already in G.dipDone by the time a
 * save carries the card, so the rebuild does not ask the queue whether the card is still due: the
 * save's own card is the proof it was served.
 */
function cardRebuildDiplo(cid) {
  const tables = DIPLO_CARDS;
  for (const era of Object.keys(tables)) {
    const row = (tables[era] || []).find((x) => x.id === cid);
    if (row) return diploChoiceFrom(row).choice;
  }
  return null;
}

/**
 * A regional card: its id is the row's own id in REGIONAL_CARDS, and the card is built from that
 * row by the same function the serving path uses. A row that serves as news rather than a card is
 * never a pending card, so a save cannot be carrying one.
 */
function cardRebuildRegional(cid) {
  const rows = REGIONAL_CARDS;
  const row = rows.find((x) => x.id === cid);
  return row ? regionalChoiceFrom(row).choice : null;
}

/**
 * The southern station's cards: "ant_rep<k>" and "ant_lost<k>" are the report and the winter check
 * the station's own count names, and "ant_offer<year>" is the offer to settle it. The station's
 * record in the save carries the state the cards read, so the rebuild asks the same builders the
 * serving path uses.
 */
function cardRebuildAntarctic(cid) {
  const m = /^ant_(rep|lost)(\d+)$/.exec(cid);
  const offer = /^ant_offer\d{4}$/.test(cid);
  if (!m && !offer) return null;
  const A = G.ant;
  if (!A) return null;
  if (offer) return antOfferCard(A, cid);
  if (A.st !== "station") return null;
  return m[1] === "rep" ? antReportCard(A, +m[2]) : antLostCard(A, +m[2]);
}

/**
 * A district offer: "dist-<kind>-<town>", rebuilt from the realm's own towns. The town the id names
 * is the town the card is about, so the rebuild asks the same builder the serving path uses.
 */
function cardRebuildDistrict(cid) {
  const m = /^dist-(ind|cam)-(.+)$/.exec(cid);
  if (!m) return null;
  const c = G.cities.find((x) => x.name === m[2]);
  return c ? districtOffer(m[1], c).choice : null;
}

/**
 * A wonder offer: "wonder-<landmark>" or "wonder-<town>-<n>". The offer is the first wonder the
 * realm can reach, which the save's own towns and raised wonders decide, so the rebuild asks the
 * plan and keeps the card only when the plan still names the id the save carries.
 */
function cardRebuildWonder(cid) {
  if (!/^wonder-/.test(cid)) return null;
  const pl = wonderPlan(() => true);
  if (!pl || pl.id !== cid) return null;
  return wonderOffer(pl).choice;
}

/**
 * A resist card: its id is the row's own id in RESIST, and the card is built from that row by the
 * same function the serving path uses. The row is already in G.seenCards by the time a save carries
 * the card, so the rebuild does not ask the queue whether the card is still due.
 */
function cardRebuildResist(cid) {
  const rows = RESIST;
  const row = rows.find((x) => x.id === cid);
  return row ? resistChoiceFrom(row).choice : null;
}

/**
 * A dated shock: "shock:<year>", rebuilt from the row the year names. Only a row with options ever
 * becomes a card, so a row without them answers nothing.
 */
function cardRebuildShock(cid) {
  const m = /^shock:(\d+(?:\.\d+)?)$/.exec(cid);
  if (!m) return null;
  const s = SHOCKS.find((x) => String(x[0]) === m[1] && x[3]);
  return s ? shockChoiceFrom(s) : null;
}

/**
 * A colonial card: "c1602" and its siblings are the row's own key in CCARDS, and the villages card
 * asks for no deliveries at all, so its id is the card itself.
 */
function cardRebuildColonial(cid) {
  const row = CCARDS.find((x) => x[1] === cid);
  if (row) return colonialChoiceFrom(row);
  const m = /^colonial-(deliver|food)$/.exec(cid);
  return m ? colonialCard(m[1]) : null;
}

/**
 * The struggle's cards: "war:<front>" is the round card for one of the three fronts, and
 * "war-regroup" is the card a lost round brings. The front the id names is in the table the
 * serving path reads, so the rebuild asks the same builder.
 */
function cardRebuildWar(cid) {
  if (cid === "war-regroup") return warRegroupChoiceFrom();
  if (cid === "war:talks") return warTalksChoiceFrom();
  if (cid === "war:proclamation") return warProclaimChoiceFrom();
  if (cid === "war:nowait") return warNoWaitChoiceFrom();
  const m = /^war:(military|diplomatic|home)$/.exec(cid);
  if (!m) return null;
  const st = warSteps().find((x) => x.front === m[1]);
  return warChoiceFrom(st).choice;
}

/**
 * A budget moment: its id is the row's own id in BMOMENTS, and the card is built from that row by
 * the same function the serving path uses. The row is in G.bmDone by the time a save carries the
 * card, so the rebuild does not ask the queue whether the moment is still due.
 */
function cardRebuildBudget(cid) {
  const row = BMOMENTS.find((x) => x[1] === cid);
  return row ? budgetCardFrom(row) : null;
}

/** The family-planning card: one card, asked once, so its id is the card itself. */
function cardRebuildFamPlan(cid) {
  return cid === "fam-plan-1970" ? famPlanCard() : null;
}

/**
 * Two cards the serving path builds on a condition rather than from a table: the chartered company's
 * dissolution and Pajajaran's dam and lake. Their ids are the cards themselves, and the rebuild asks
 * the same builder the serving path uses.
 */
function cardRebuildOutside(cid) {
  if (cid === "outside:dissolved") return dissolvedChoiceFrom().choice;
  if (cid === "outside:paj-lake") return pajLakeChoiceFrom().choice;
  if (cid === "outside:paj-bubat") return pajBubatChoiceFrom().choice;
  if (cid === "outside:alliance") return allianceChoiceFrom().choice;
  return null;
}

/**
 * An early-era pool card: its id is "early:<opening words>", and the pool builder is asked for the
 * entry the id names. Building the pool has no side effects, so the rebuild is the serving path's
 * own pool (bendang #5, the sixteen card ids).
 */
function cardRebuildEarly(cid) {
  if (!/^early:/.test(cid)) return null;
  const card = earlyPool().find(
    (x) => x && typeof x === "object" && x.choice && x.choice.cid === cid,
  );
  return card && typeof card === "object" ? card.choice : null;
}

/**
 * The chapter cards the realm's own entry state builds: the capital, the Tindore-Ternate split, the
 * federal union, the Papua transfer and Kutai's 1950 handover. Each is served by outsideNow() from
 * the state the save carries, so the rebuild asks the same route and keeps the card only when the
 * card it serves is the id the save names. This is the one mechanism behind both the rebuild and
 * restoreEntryCard(), which applies it at load (bendang #5; Irvan, 25 December 2026: one switch,
 * not two).
 */
function cardRebuildEntry(cid) {
  if (!/^(capital-|split-|federal-|transfer-|ku1950$)/.test(cid)) return null;
  const card = outsideNow();
  if (!card || !card.choice || card.choice.cid !== cid) return null;
  return card.choice;
}

/** The far shore's cards: "farhold_<tile>", "farhold_unknown_<tile>" and "ship_<tile>". Each asks
 *  the same builder the serving path asks, and answers only when the card that comes back is the one
 *  the id names: a rebuild that returned a different card would answer the wrong question, which is
 *  worse than answering none. */
function cardRebuildFarShore(cid) {
  const m = /^(farhold|farhold_unknown|ship)_(\d+)$/.exec(cid);
  if (!m) return null;
  const card = m[1] === "ship" ? shipCard() : farConflictCard();
  return card && card.cid === cid ? card : null;
}

/** The opening's cards: "opening:<step>", the first cards a run is ever asked. */
function cardRebuildOpening(cid) {
  if (!/^opening:/.test(cid)) return null;
  const card = openingCard();
  return card && card.cid === cid ? card : null;
}

/** The expedition card: one fixed id, rebuilt by asking the serving path for the card it opens. */
function cardRebuildExpedition(cid) {
  if (cid !== "expedition") return null;
  const ec = expeditionCard();
  return ec ? Object.assign({ cid: "expedition" }, ec.choice) : null;
}

/** The waiting card: one fixed card, so its id is the card itself. */
function cardRebuildWaiting(cid) {
  if (cid !== "waiting") return null;
  return waitingCard();
}

CARD_REBUILDERS.push(
  cardRebuildExpedition,
  cardRebuildLoss,
  cardRebuildLossBack,
  cardRebuildModern,
  cardRebuildWaiting,
  cardRebuildRealmEnd,
  cardRebuildVassal,
  cardRebuildStatus,
  cardRebuildRealmNote,
  cardRebuildDiplo,
  cardRebuildRegional,
  cardRebuildAntarctic,
  cardRebuildDistrict,
  cardRebuildWonder,
  cardRebuildResist,
  cardRebuildShock,
  cardRebuildColonial,
  cardRebuildWar,
  cardRebuildBudget,
  cardRebuildFamPlan,
  cardRebuildOutside,
  cardRebuildEarly,
  cardRebuildEntry,
  cardRebuildFarShore,
  cardRebuildOpening,
);
