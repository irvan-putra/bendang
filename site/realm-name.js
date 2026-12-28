// bendang rules core: what a realm is called in a given year.
//
// One function, because three surfaces drifted from the game in one afternoon (24 December 2026):
// the succession map drew Perlak as one arrow to 1524 and dropped the 1297 handover, realms-over-
// time named the realm "Perlak" at 1300, and the index linked sections rather than pages. The
// game header had the rule right and everyone else read the static name off the realm file.
//
// The rule, in order: a realm under another power is named by the power once it holds it; a
// successor entry names it from the year of the handover; a predecessor entry names it from the
// year of the join (Perlak carries on as Samudera Pasai from 1267); a realm that took its own name
// partway through is called what it was before that (Pajajaran is Sunda before 1482); and otherwise
// the realm's own name stands, or its capital once the late capitals are lost.
//
// `s` carries the game's own facts where a page has them, and may be empty: a page that reads the
// realm data only gets the documented names and dates, which is all it should show. A run says so
// with `live`, because the one thing a run knows and a page does not is whether the handover has
// been played.
function realmNameAt(K, t, s) {
  const st = s || {};
  if (!K) return "";
  // The game's own sovereignty clock lives on the page that has a run; a page reading the realm
  // data only does not load it, so it is looked up rather than assumed. Read off globalThis so the
  // type check sees one name it can resolve instead of a global that is not always there.
  const sov =
    typeof globalThis !== "undefined" &&
    typeof globalThis.sovereigntyT === "function"
      ? globalThis.sovereigntyT
      : null;
  if (st.era === "modern" || (sov && t >= sov(K))) return "Indonesia";
  if (K.succ) {
    // The game hands a name over when its card is answered, so a run passes the index it holds.
    if (st.succ != null && st.succ >= 0 && K.succ[st.succ])
      return K.succ[st.succ].name;
    // A page has no run to read: it takes the successor the record dates on or before its year.
    // A run is not guessed at. The date is when the record hands the realm over, not when the
    // player was handed it: Srivijaya's 1377 and Pajajaran's 1579 are played by the realm-end card,
    // so a run that has not answered that card - and one that refused it and left the record - was
    // still being renamed on the successor's date (bendang #99, 28 December 2026).
    if (st.succ == null && !st.live) {
      const byDate = K.succ.filter((x) => t >= x.y).pop();
      if (byDate) return byDate.name;
    }
  }
  const joined = (K.pred || []).filter((p) => t >= p.y && p.as).pop();
  if (joined) return joined.as;
  // A realm that took its own name partway through: Pajajaran is the name of the reign that
  // united the crowns in 1482, so before that the header, the pages and a save's file name call
  // the realm Sunda (Irvan, 27 December 2026). `K.name` stays the realm's own name for the picker,
  // the notes and every id that names it.
  if (K.early && K.early.y != null && t < K.early.y) return K.early.name;
  if (st.ended) return "Pre-Indonesia";
  if (
    K.late &&
    st.cities &&
    !K.late.every((L) => st.cities.some((c) => c.name === L.name))
  )
    return K.cap;
  return K.name;
}

/**
 * The name the running game gives its realm at its own clock: the same call the header makes, with
 * the state the game keeps, for the surfaces that are not the header.
 *
 * A save's file name, the line that says which save was loaded and the diagnostics file each
 * named a realm straight off its realm file until 27 December 2026, so a game played past a
 * handover downloaded as "bendang-save-perlak-turn-118.json" while the header said Samudera Pasai
 * and the diagnostics file said Perlak. One helper, so a surface added later has one thing to call.
 */
function realmNameNow(G) {
  const K = G && G.on && G.k != null ? KINGDOMS[G.k] : null;
  if (!K) return "";
  return realmNameAt(K, G.t, {
    era: G.era,
    succ: G.succN,
    ended: G.realmEnded,
    cities: G.cities,
    // The run itself, so a handover it has not played cannot reach the header.
    live: true,
  });
}
