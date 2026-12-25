// The waiting years (war shape stage 5): a realm that enters the Republic by a handover or a
// transfer, not a struggle, sits at full colonial pressure with nothing to spend it on. From 1942
// until its own entry date it can take a petition to the residency once every five years. Costs and
// relief are design settings, open to revision (Irvan, 10 Dec 2026).
const CHAPTER_WAIT_START = 1942,
  CHAPTER_WAIT_GAP = 5,
  FEDERAL_SESSIONS = 3;
function waitingDue() {
  const e = warEntryFor(KINGDOMS[G.k].id);
  return (
    !!e &&
    !WAR_ENTRY_FIGHT.includes(e.kind) &&
    G.t >= CHAPTER_WAIT_START &&
    G.t < e.y &&
    G.pressure >= 70 &&
    G.t - G.outT >= CHAPTER_WAIT_GAP
  );
}
function waitingCard() {
  return {
    cid: "waiting",
    text:
      "Pressure has built in the districts for years: the tax on the river " +
      "trade, the deliveries the residency demands, the school it promised. " +
      "The headmen ask the court to take their list to the residency.",
    opts: [
      [
        "Take the list to the residency (-20 pressure, -3 money)",
        () => {
          G.pressure = Math.max(0, G.pressure - 20);
          G.gold = Math.max(0, G.gold - 3);
          return (
            "The residency promises a review (-20 pressure); the journey " +
            "comes out of the treasury (-3 money)."
          );
        },
      ],
      [
        "Let the districts hold their feast days (-12 pressure, -4 food)",
        () => {
          G.pressure = Math.max(0, G.pressure - 12);
          G.food = Math.max(0, G.food - 4);
          G.happy = Math.min(100, G.happy + 2);
          return (
            "The feast days ease the districts (-12 pressure, +2 happy); " +
            "the stores are lighter (-4 food)."
          );
        },
      ],
    ],
  };
}

// Entry chapters use the game's meters and a second set of chapter counters. The card's
// documented option remains callable when stores are short. It takes only what's available.
function entryMove(state, move) {
  for (const [key, delta] of Object.entries(move.game)) {
    const next = Math.max(0, G[key] + delta);
    G[key] = key === "gold" || key === "food" ? next : Math.min(100, next);
  }
  for (const [key, delta] of Object.entries(move.chapter))
    state[key] = Math.max(0, Math.min(10, state[key] + delta));
}

function entryMoveCard(state, card, after) {
  return {
    choice: {
      cid: card.id,
      text: card.text + (G.alt ? " A fictional story, not real history." : ""),
      hist: 0,
      noReturn: true,
      opts: card.moves.map((move, i) => [
        move.label,
        () => {
          const short = ["gold", "food"].filter(
            (key) =>
              typeof move.game[key] === "number" && -move.game[key] > G[key],
          );
          entryMove(state, move);
          const tail = after(i);
          const stock = short.map((key) => (key === "gold" ? "money" : key));
          return (
            move.result +
            (tail ? " " + tail : "") +
            (stock.length
              ? " The realm is short: " + stock.join(" and ") + "."
              : "")
          );
        },
        move.gate,
        { noFate: true },
      ]),
    },
  };
}

// The cards, not a timer, advance a season. Its shape supplies the score and win rule.
function entrySeasonCard(state, cards, record, wins, result) {
  return entryMoveCard(state, cards[state.step], (i) => {
    record(i);
    state.step++;
    if (state.step < cards.length) return "";
    state.step = 0;
    state.rounds++;
    return result(settleEntryRound(wins()));
  });
}

const CAPITAL_OPEN = {
  id: "capital-seat",
  text: "The Republic asks the realm to host its seat and feed the city.",
  moves: [
    {
      label: "Take the seat in (-10 food, +4 happiness, +8 pressure)",
      result:
        "The realm takes the seat in, and the city puts its trust in the court.",
      game: { food: -10, happy: 4, pressure: 8 },
      chapter: { trust: 1 },
    },
    {
      label:
        "Keep the court at arm's length (-3 technology, -2 happiness, -4 pressure)",
      result:
        "The realm keeps its distance. It does not carry the seat through the coming seasons.",
      game: { pressure: -4, tech: -3, happy: -2 },
      chapter: {},
    },
  ],
};
const CAPITAL_SEASON = [
  {
    id: "capital-support",
    text: "The city asks the realm to carry it through another season.",
    moves: [
      {
        label: "Carry the city (-12 money)",
        result:
          "The city trusts the realm more, but its needs strain the court.",
        game: { gold: -12 },
        chapter: { trust: 1, strain: 2 },
      },
      {
        label: "Ask the other realms to share the cost (+2 technology)",
        result:
          "Sharing the cost eases the strain, though the city's trust falls.",
        game: { tech: 2 },
        chapter: { trust: -0.5, strain: -1 },
      },
    ],
  },
  {
    id: "capital-delegation",
    text: "A delegation comes to see the city and the realm's work.",
    moves: [
      {
        label: "Show them the works (-6 money, +3 happiness)",
        result:
          "The delegation sees the works, and the city trusts the realm more.",
        game: { gold: -6, happy: 3 },
        chapter: { trust: 1 },
      },
      {
        label: "Keep the books closed (-1 technology, -2 pressure)",
        result: "The court's books stay closed, and the city trusts it less.",
        game: { tech: -1, pressure: -2 },
        chapter: { trust: -1 },
      },
    ],
  },
  {
    id: "capital-market",
    text: "The city and the realm share one market, and food is tight.",
    moves: [
      {
        label: "Open the granaries (-8 food, +4 happiness)",
        result: "Grain reaches the market, easing the strain on the city.",
        game: { food: -8, happy: 4 },
        chapter: { strain: -1 },
      },
      {
        label: "Keep the grain in the stores (+4 food, -3 happiness)",
        result: "The court keeps its grain. The city feels the strain.",
        game: { food: 4, happy: -3 },
        chapter: { strain: 2 },
      },
    ],
  },
];
function capitalSeason(state) {
  return entrySeasonCard(
    state,
    CAPITAL_SEASON,
    (i) => {
      state.score += i === 0 ? 1 : -0.5;
    },
    () =>
      state.score +
        Math.max(-1, Math.min(1, (state.trust - state.strain) / 6)) >=
      1,
    (won) => {
      state.trust = Math.max(0, Math.min(10, state.trust + (won ? 1 : -1)));
      state.score = 0;
      state.recovery = !won;
      if (state.extra) {
        state.done = true;
        enterModernIfDue();
        return "The seat moves on. The realm keeps its own ledger, and the record keeps its name.";
      }
      return won
        ? "The city settles for the season (-10 pressure)."
        : "The city strains under the season (+25 pressure).";
    },
  );
}
const CAPITAL_RECOVERY = {
  id: "capital-move",
  text: "The last season went badly. The city asks to move the seat.",
  moves: [
    {
      label: "Escort the city out (+10 pressure, -6 happiness)",
      result:
        "The seat moves on. The realm keeps its own ledger, and the record keeps its name.",
      game: { pressure: 10, happy: -6 },
      chapter: {},
    },
    {
      label: "Ask the city to stay (+15 pressure)",
      result:
        "The city stays for another season. Its trust rises, as does the pressure on the realm.",
      game: { pressure: 15 },
      chapter: { trust: 2 },
    },
  ],
};

const CAPITAL_AFTER_DEPARTURE = {
  id: "capital-final-season",
  text: "The seat has left. The court may spend one last season putting the city's affairs in order.",
  moves: [
    entryMotion(
      "Carry the city for one more season",
      "The court accepts the city's strain for one last season.",
      {},
      {},
    ),
    entryMotion(
      "Close the chapter and return to the realm's own affairs",
      "The seat moves on. The realm keeps its own ledger, and the record keeps its name.",
      {},
      {},
    ),
  ],
};

function capitalActive() {
  return G.capHost === true && G.cap != null && !G.cap.done && !G.cap.seatLeft;
}

function capitalCard(e) {
  const state = G.cap;
  if (state?.extra && !state.done) return capitalSeason(state);
  if (state?.seatLeft && !state.done)
    return entryMoveCard(state, CAPITAL_AFTER_DEPARTURE, (i) => {
      state.extra = i === 0;
      state.done = i !== 0;
      return "";
    });
  if (G.era !== "colonial" || G.t < e.y || state?.done) return null;
  if (state == null) {
    const state = {
      trust: 0,
      strain: 0,
      score: 0,
      step: 0,
      rounds: 0,
      recovery: false,
      seatLeft: false,
      extra: false,
      done: false,
    };
    return entryMoveCard(state, CAPITAL_OPEN, (i) => {
      G.cap = state;
      G.capHost = i === 0;
      state.done = !G.capHost;
      return "";
    });
  }
  if (G.t >= SOVEREIGNTY - 1e-9) {
    const held = state.trust >= 5;
    return {
      choice: {
        cid: "capital-result",
        text: "27 December 1949: the seat prepares to go home.",
        hist: 0,
        noReturn: true,
        opts: [
          [
            "Close the chapter",
            () => {
              state.done = held;
              state.seatLeft = !held;
              if (held && !G.boons.includes("Seat of the Republic"))
                G.boons.push("Seat of the Republic");
              G.happy = Math.max(0, Math.min(100, G.happy + (held ? 10 : -6)));
              enterModernIfDue();
              return held
                ? "The seat goes home. The realm keeps its name in the record and gains Seat of the Republic (+10 happiness)."
                : "The seat moves on. The realm keeps its own ledger, and the record keeps its name (-6 happiness).";
            },
            undefined,
            { noFate: true },
          ],
        ],
      },
    };
  }
  if (state.recovery) {
    return entryMoveCard(state, CAPITAL_RECOVERY, (i) => {
      state.recovery = false;
      state.seatLeft = i === 0;
      return "";
    });
  }
  return capitalSeason(state);
}

const SPLIT_OPEN = {
  id: "split-entry",
  text: "The two courts are asked to answer for one archipelago.",
  moves: [
    {
      label: "Answer with one voice (+8 pressure)",
      result: "Both courts put more trust in the shared answer.",
      game: { pressure: 8 },
      chapter: { t: 1, d: 1 },
    },
    {
      label: "Let each court answer for itself (+6 unrest)",
      result:
        "Ternate gains confidence in its own answer, and Tidore pulls back.",
      game: { unrest: 6 },
      chapter: { t: 2, d: -1 },
    },
  ],
};
function splitCourtCard(name, own, other) {
  return {
    id: "split-court-" + own,
    text: name + " calls for people from the islands.",
    moves: [
      {
        label: "Send the people it asks for (-3 happiness, +2 pressure)",
        result: name + " gains confidence in the common course.",
        game: { happy: -3, pressure: 2 },
        chapter: { [own]: 1 },
      },
      {
        label: "Keep them in the villages (+2 happiness)",
        result: name + " pulls back, and the other court gains confidence.",
        game: { happy: 2 },
        chapter: { [own]: -1, [other]: 1 },
      },
    ],
  };
}
const SPLIT_SEASON = [
  splitCourtCard("Ternate", "t", "d"),
  splitCourtCard("Tidore", "d", "t"),
  {
    id: "split-envoy",
    text: "The two courts must decide who speaks for the islands.",
    moves: [
      {
        label: "Send one envoy with both seals (-8 money, +2 technology)",
        result: "Both courts put a little more trust in speaking together.",
        game: { tech: 2, gold: -8 },
        chapter: { t: 0.5, d: 0.5 },
      },
      {
        label: "Send an envoy from each court (+3 technology, -2 pressure)",
        result:
          "Both courts speak for themselves; trust in the shared course falls.",
        game: { tech: 3, pressure: -2 },
        chapter: { t: -0.5, d: -0.5 },
      },
    ],
  },
];
function splitActive() {
  return G.split != null && !G.split.done;
}
function splitSeason(state) {
  return entrySeasonCard(
    state,
    SPLIT_SEASON,
    (i) => {
      state.score += i === 0 ? 1 : -0.5;
    },
    () =>
      Math.min(state.t, state.d) >= 2 &&
      state.score + Math.max(-1, Math.min(1, (state.t + state.d - 4) / 6)) >= 1,
    (won) => {
      if (won) {
        entryMove(state, { game: {}, chapter: { t: 1, d: 1 } });
      } else if (state.t !== state.d) {
        const stronger = state.t > state.d ? "t" : "d";
        entryMove(state, { game: {}, chapter: { [stronger]: -1 } });
      }
      state.score = 0;
      return won
        ? "The courts pull together this season (-10 pressure)."
        : "The courts pull apart this season (+25 pressure).";
    },
  );
}
function entryDecision(id, text, label, result) {
  return {
    choice: {
      cid: id,
      text: text + (G.alt ? " A fictional story, not real history." : ""),
      hist: 0,
      noReturn: true,
      opts: [[label, result, undefined, { noFate: true }]],
    },
  };
}
function splitSign(state) {
  if (Math.min(state.t, state.d) >= 5 && Math.abs(state.t - state.d) <= 2) {
    return entryDecision(
      "split-sign-together",
      "27 December 1949: the two courts are ready to sign.",
      "Sign together",
      () => {
        entryMove(state, { game: { happy: 8 }, chapter: {} });
        G.boons.push("Two Courts One Signature");
        state.done = true;
        return "Both courts sign. The realm gains Two Courts One Signature (+8 happiness).";
      },
    );
  }
  const signer =
    state.t === state.d
      ? "One court"
      : state.t > state.d
        ? "Ternate"
        : "Tidore";
  return entryDecision(
    "split-sign-alone",
    "27 December 1949: the courts are not ready to sign together.",
    "Sign with one court (+10 strength, -8 happiness, +10 pressure)",
    () => {
      entryMove(state, {
        game: { str: 10, happy: -8, pressure: 10 },
        chapter: {},
      });
      G.drift = Math.max(60, G.drift);
      G.alt = true;
      state.done = true;
      state.later = true;
      return (
        signer +
        " signs and the other court keeps its own course. A fictional story, not real history."
      );
    },
  );
}
function splitCard(e) {
  const state = G.split;
  if (state?.later && G.t >= SOVEREIGNTY + TOOL_REST) {
    return entryDecision(
      "split-one-table",
      "Ten years have passed. The two courts are offered one table.",
      "Sit at one table",
      () => {
        state.later = false;
        return "The two courts sit at one table at last, and the realm's place is set in two hands.";
      },
    );
  }
  if (G.era !== "colonial" || G.t < e.y || state?.done) return null;
  if (state == null) {
    const next = {
      t: 0,
      d: 0,
      step: 0,
      rounds: 0,
      score: 0,
      done: false,
      later: false,
    };
    return entryMoveCard(next, SPLIT_OPEN, () => {
      G.split = next;
      return "";
    });
  }
  return G.t >= SOVEREIGNTY - 1e-9 ? splitSign(state) : splitSeason(state);
}

function entrySeasonActive() {
  return (
    capitalActive() ||
    (G.cap != null && G.cap.extra && !G.cap.done) ||
    splitActive() ||
    (G.fed != null && !G.fed.done && G.fed.rounds < FEDERAL_SESSIONS) ||
    (G.trans != null && !G.trans.done && G.trans.step > 0)
  );
}
function entryMotion(label, result, game, chapter, gate) {
  return { label, result, game, chapter, gate };
}
const FEDERAL_SESSION = [
  {
    id: "federal-terms",
    text: "What terms should the realm ask for in the union?",
    moves: [
      entryMotion(
        "Ask for wide autonomy (+8 pressure)",
        "The proposed terms give the council more room.",
        { pressure: 8 },
        { terms: 2 },
      ),
      entryMotion(
        "Accept the standard terms (+3 happiness)",
        "The people welcome agreement, though the council's proposed powers narrow.",
        { happy: 3 },
        { terms: -1 },
      ),
    ],
  },
  {
    id: "federal-levy",
    text: "The union asks how the realm will pay its levy.",
    moves: [
      entryMotion(
        "Pay the levy in produce (-12 food)",
        "The union records the larger levy paid in produce.",
        { food: -12 },
        { levy: 2 },
      ),
      entryMotion(
        "Pay the levy in coin (-15 money)",
        "The union records the levy paid in coin.",
        { gold: -15 },
        { levy: 1 },
      ),
    ],
  },
  {
    id: "federal-seat",
    text: "The negotiating parties must agree where the council will sit.",
    moves: [
      entryMotion(
        "Keep the old seat (+4 happiness, -2 technology)",
        "The council stays at the old seat.",
        { happy: 4, tech: -2 },
        {},
      ),
      entryMotion(
        "Sit where the roads meet (+2 technology, -2 happiness)",
        "The council moves to the roads' meeting place.",
        { tech: 2, happy: -2 },
        {},
      ),
    ],
  },
];
const FEDERAL_RECOVERY = {
  id: "federal-deadlock",
  text: "Talks resume after the deadlock. There is less on the table.",
  moves: [
    entryMotion(
      "Take what is offered (-5 pressure)",
      "The offered terms bring the parties closer.",
      { pressure: -5 },
      { terms: 1 },
    ),
    entryMotion(
      "Ask again next year (+10 pressure)",
      "The parties set no terms today. The handover date does not move.",
      { pressure: 10 },
      {},
    ),
  ],
};
function federalSeason(state) {
  return entrySeasonCard(
    state,
    FEDERAL_SESSION,
    (i) => {
      if (state.step === 2) state.seat = i === 0 ? "old" : "roads";
    },
    () => state.terms + state.levy >= 4,
    (won) => {
      if (won) entryMove(state, { game: {}, chapter: { terms: 1 } });
      else state.deadlock++;
      state.recovery = !won;
      return won
        ? "The session reaches agreement (-10 pressure)."
        : "The talks deadlock (+25 pressure).";
    },
  );
}
function handoverCard(state, id, text, accepted, join) {
  return {
    choice: {
      cid: id,
      text: text + (G.alt ? " A fictional story, not real history." : ""),
      hist: 0,
      noReturn: true,
      opts: [
        [
          accepted,
          () => {
            state.done = true;
            const note = join();
            enterModernIfDue();
            return note;
          },
          undefined,
          { noFate: true },
        ],
        [
          "Refuse the handover (+10 strength, -8 happiness, +10 pressure)",
          () => {
            state.done = true;
            entryMove(state, {
              game: { str: 10, happy: -8, pressure: 10 },
              chapter: {},
            });
            G.drift = Math.max(G.drift, 60);
            G.alt = true;
            enterModernIfDue();
            return "The court refuses the handover and keeps its own course. A fictional story, not real history.";
          },
          undefined,
          { noFate: true },
        ],
      ],
    },
  };
}
/**
 * The record puts the realm under another power instead of ending it: the Bungaya settlement makes
 * Gowa a vassal, the 1683 treaty makes Ternate one, and the Raja Ampat Islands pass to a Dutch
 * residency with their four kings still on their seats (Irvan, 24 Dec 2026: the player must be
 * shown the realm declining, the way becoming a suzerainty is shown, even though the realm keeps
 * its name; the card replaces the realm-end card there, because "the record ends the realm here"
 * is false for a realm that carried on). No mechanic models vassalage or tribute, so the card
 * charges nothing and the only price on it is the one the handover card already carries for
 * refusing.
 */
function vassalCard(K) {
  const v = K.vassal;
  if (G.vassal == null) G.vassal = { done: false };
  const state = G.vassal;
  if (state.done) return null;
  return handoverCard(
    state,
    "vassal:" + K.id,
    v.text +
      " The record does not end the realm here: it puts the realm under " +
      "another power, and the line of rulers carries on.",
    v.accept,
    () => {
      G.endDone = true;
      G.realmEnded = true;
      const ni = G.succN == null ? 0 : G.succN + 1;
      const nxt = K.succ && K.succ[ni];
      if (nxt) {
        G.succN = ni;
        return nxt.text;
      }
      if (!(G.succN != null && G.succN >= 0)) G.succN = -2;
      return "The realm's chapter closes; the people's line carries on.";
    },
  );
}
/**
 * A dated status change the realm's record states without an end: a court joining another line, a
 * treaty that binds a sultanate's outer holdings, a cession. The player is asked it like any other
 * card instead of reading it as a line in the bar (Irvan, 24 Dec 2026: the game's pattern is that
 * status changes are cards, and the note-only ones are the exception). The record supports no
 * refusal at any of these, so the card carries one option and charges nothing; the bar line stays
 * as well, so a player who never opens the card still sees the change.
 */
function statusCard(K) {
  const rows = K.status || [];
  if (G.statusDone == null) G.statusDone = [];
  const row = rows.find(
    (r) => G.t + 1e-9 >= r.y && !G.statusDone.includes(r.id),
  );
  if (!row) return null;
  // A row that carries `succ` or `join` reads its words from that entry, so the sentence a player
  // reads and the sentence the map and the list print can never drift apart.
  const src =
    row.succ != null
      ? (K.succ || [])[row.succ]
      : row.join != null
        ? (K.joins || [])[row.join]
        : null;
  const text = src ? src.text : row.text;
  return {
    choice: {
      cid: "status:" + row.id,
      // The row's own declaration travels with the card, so the serve-time gate can read it.
      needs: row.needs,
      text: text,
      kind: "diplomacy",
      hist: 0,
      // A record statement is not a choice: the drift-recovery option has no business on it.
      noReturn: true,
      opts: [
        [
          row.label || "Let the record stand",
          () => {
            G.statusDone = G.statusDone.concat(row.id);
            // Taking the record's own option is what puts the ground it names on the map: the
            // documented join founds the place, and declining leaves the alternate timeline with
            // no settlement there (Irvan, 25 December 2026, "so it is a documented option").
            const site = src && src.site;
            if (site && K.sites && K.sites[site] != null) {
              const hx = K.sites[site];
              if (!G.cities.some((c) => c.name === site)) {
                G.cities.push({ hex: hx, name: site, pop: startPop(hx) });
                fogTown(hx);
              }
            }
            return text;
          },
          undefined,
          { noFate: true },
        ],
      ],
    },
  };
}
function federalCard(e) {
  if (G.era !== "colonial" || G.t < CHAPTER_WAIT_START || G.fed?.done)
    return null;
  if (G.fed == null)
    G.fed = {
      terms: 0,
      levy: 0,
      seat: null,
      step: 0,
      rounds: 0,
      deadlock: 0,
      recovery: false,
      done: false,
    };
  const state = G.fed;
  if (G.t >= e.y - 1e-9) {
    return handoverCard(
      state,
      "ku1950",
      "10 April 1950: East Kalimantan hands over authority to the Republic.",
      "Sign the record as it stands",
      () => {
        if (state.terms >= 6) {
          G.boons.push("Own Council");
          entryMove(state, { game: { happy: 8 }, chapter: {} });
          return "The realm joins with its own council (+8 happiness).";
        }
        entryMove(state, { game: { tech: 4, happy: -8 }, chapter: {} });
        return "The talks ran long and the day came anyway. The realm joined with the terms on the table, not the ones it asked for (+4 technology, -8 happiness).";
      },
    );
  }
  if (state.rounds >= FEDERAL_SESSIONS) return null;
  if (state.recovery)
    return entryMoveCard(state, FEDERAL_RECOVERY, (i) => {
      state.recovery = false;
      if (i === 1) state.deadlock++;
      return "";
    });
  return federalSeason(state);
}

const TRANSFER_SEASON = [
  {
    id: "transfer-petition",
    text: "Outside powers meet about the territory. The realm has no seat at their table.",
    moves: [
      // The petition charges eight money, and a realm with none paid nothing and got nothing: the
      // stock clamps at zero and no other number moves (tools/dead_press_check.js, 24 December
      // 2026). It carries a gate, so the row greys with "Not available: Treasury below 8" instead.
      // The documented row is the free one: a realm transferred between outside powers is often
      // broke, and a documented option has to be one the realm can take (Irvan, 24 December 2026).
      entryMotion(
        "Keep the villages calm (+2 happiness)",
        "The villages wait without sending a petition.",
        { happy: 2 },
        { wait: 2 },
      ),
      entryMotion(
        "Send a petition under the council's seal (-8 money)",
        "The council's petition puts its voice before the meeting.",
        { gold: -8 },
        { voice: 1 },
        { gold: 8 },
      ),
    ],
  },
  {
    id: "transfer-survey",
    text: "A survey party comes ashore.",
    moves: [
      entryMotion(
        "Show them the villages and gardens (+2 technology, +4 pressure)",
        "The party hears from the villages.",
        { tech: 2, pressure: 4 },
        { voice: 1 },
      ),
      entryMotion(
        "Keep the party to the coast (-2 pressure, -2 technology)",
        "The villages wait while the survey stays on the shore.",
        { pressure: -2, tech: -2 },
        { wait: 2 },
      ),
    ],
  },
  {
    id: "transfer-announcement",
    text: "Word of a transfer reaches the islands.",
    moves: [
      entryMotion(
        "Ask for the council to be recognised (+6 pressure)",
        "The council's request is heard.",
        { pressure: 6 },
        { voice: 2 },
      ),
      entryMotion(
        "Prepare the villages for a new flag (+3 happiness)",
        "The villages prepare and wait for the decision.",
        { happy: 3 },
        { wait: 2 },
      ),
    ],
  },
];
function transferCard(e) {
  const state = G.trans;
  if (G.era === "modern" && state?.petition)
    return entryDecision(
      "transfer-later",
      "The council has a petition for the new capital.",
      "Send the council's petition",
      () => {
        state.petition = false;
        return "The council petitions the new capital, and the file is opened.";
      },
    );
  if (G.era !== "colonial" || G.t < CHAPTER_WAIT_START || state?.done)
    return null;
  if (state == null) {
    G.trans = {
      voice: 0,
      wait: 0,
      step: 0,
      rounds: 0,
      done: false,
      petition: false,
      next: CHAPTER_WAIT_START,
    };
    return transferCard(e);
  }
  if (G.t >= e.y - 1e-9)
    return handoverCard(
      state,
      "transfer-agreement",
      "15 August 1962: the agreement sets the transfer in motion. Administration changes on 1 May 1963.",
      "Accept the agreement as the record has it",
      () => {
        if (state.voice >= 6) {
          G.boons.push("Own Council");
          entryMove(state, { game: { happy: 10 }, chapter: {} });
          return "The transfer recognises the realm's council (+10 happiness).";
        }
        entryMove(state, { game: { tech: 3, happy: -8 }, chapter: {} });
        state.petition = true;
        return "The transfer goes ahead and the islands enter as a district (+3 technology, -8 happiness).";
      },
    );
  if (G.t < state.next) return null;
  return entrySeasonCard(
    state,
    TRANSFER_SEASON,
    () => undefined,
    () => state.voice >= 3,
    (won) => {
      entryMove(state, { game: {}, chapter: won ? { voice: 1 } : { wait: 1 } });
      // Keep the cadence of the waiting-years pressure outlet the chapter replaces.
      state.next = G.t + CHAPTER_WAIT_GAP;
      return won
        ? "The council is heard (-10 pressure)."
        : "The villages wait again (+25 pressure).";
    },
  );
}

// JSON cannot keep choice callbacks. A saved entry card is rebuilt through the one rebuild every
// other card goes through: site/card-rebuild.js reads the card its id names out of the state the
// save carries, so there is one mechanism rather than a second one living here (Irvan, 25 December
// 2026).
function restoreEntryCard() {
  const saved = G.pending;
  if (!saved?.cid) return;
  const card = cardRebuildEntry(saved.cid);
  if (!card) return;
  if (saved.look) card.look = saved.look;
  G.pending = card;
}
