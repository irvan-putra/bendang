// bendang rules core: losing a settlement (Irvan's picks, 4 Dec 2026; numbers are design
// settings, labeled on Details). Three causes, each with a 3-turn streak and a warning card first:
// hunger, unrest and outside pressure. No dice. The first town is never lost.
const LOSS_STREAK = 3,
  LOSS_CALM = 10;
// A cession is a loss of control for a period, not the erasure of a place (bendang #54, main's
// reading of Irvan's decision, 28 December 2026): the company holds the post for CESSION_YEARS and
// the realm may found there again after that, but the people who left do not all come back, so a
// realm that returns to a ceded post is visibly poorer for it. Both are design settings; the years
// are ours, the share is ours.
const CESSION_YEARS = 15,
  CESSION_POP = 0.5;
// The documented takings (bendang #54). A realm loses a settlement to an outside power only where
// the record says it did, at the year the record gives, to the power the record names. Pressure on
// its own does not take a town: it already costs happiness and it can bring the realm into a war,
// and those are the effects it keeps everywhere. The record supports four takings across three
// realms, and nothing at all for the other five, so for them the press never fires.
// Sources: site/notes/realm-history/index.html, the sections named on each entry.
const PRESS_TAKINGS = {
  gowa: [
    {
      y: 1667,
      to: "the Dutch East India Company",
      text: "the Bungaya treaty: its dependencies pass to the company and its forts but one are destroyed",
      source: "realm-history, Gowa, The 1667 treaty (18 November 1667)",
    },
  ],
  "raja-ampat": [
    {
      y: 1901,
      to: "the Dutch",
      text: "a sultan of Tidore cedes South New Guinea",
      source: "realm-history, Raja Ampat",
    },
    {
      y: 1911,
      to: "the Dutch",
      text: "the islands pass to the Residency of the Moluccas at Ambon",
      source: "realm-history, Raja Ampat",
    },
  ],
  perlak: [
    {
      y: 1524,
      to: "Aceh",
      text: "Aceh annexes the territory after the Portuguese garrison evacuates",
      source: "realm-history, Perlak, 1524: the end",
    },
  ],
};
const LOSS_WORDS = {
  hunger:
    "The stores of NAME are empty and its people are unhappy. Without help it will go its " +
    "own way.",
  unrest:
    "NAME has been restless for a long time. Without a settlement it will go its own way.",
  press:
    "The company's ships press on the coast near NAME. Without an answer the post will be " +
    "taken from the realm's hands.",
};
function lossState() {
  if (!G.loss)
    G.loss = {
      hunger: 0,
      unrest: 0,
      press: 0,
      warn: null,
      lost: [],
      back: null,
    };
  return G.loss;
}
// The town at risk: the smallest, and the newest on a tie. Never the first town.
function lossTown() {
  let best = -1;
  for (let i = 1; i < G.cities.length; i++)
    if (best < 0 || G.cities[i].pop <= G.cities[best].pop) best = i;
  return best;
}
/** The documented taking this realm owes, or null: the earliest one whose year has come and which
 *  has not been played. */
function pressTaking() {
  const list = PRESS_TAKINGS[KINGDOMS[G.k] && KINGDOMS[G.k].id] || [];
  const done = (G.loss && G.loss.pressDone) || [];
  for (const t of list) if (G.t >= t.y && !done.includes(t.y)) return t;
  return null;
}
function lossHolds(cause, fed) {
  if (cause === "hunger") return !fed && G.happy < 30;
  if (cause === "unrest") return G.unrest >= 70;
  // A settlement is taken only where the record says one was taken (bendang #54): a documented
  // taking for this realm, at or after its year, not yet played, and a town to take. A realm whose
  // record has no taking never loses a settlement this way, whatever its pressure.
  return pressTaking() != null && G.cities.length > 1;
}
function lossTake(cause, c) {
  const i = G.cities.indexOf(c);
  if (i < 1) return;
  G.cities.splice(i, 1);
  const L = lossState();
  L.lost.push({ name: c.name, cause: cause, t: G.t, pop: c.pop });
  if (cause === "press") {
    // The company holds the post, so the site is not the realm's to found again until the period
    // is up. Without the period the realm re-founded the same place half a century later with the
    // same people, and the colonial order took it again: that was the Kutai Lama loop.
    (L.ceded = L.ceded || []).push({
      name: c.name,
      hex: c.hex,
      until: G.t + CESSION_YEARS,
    });
  }
  if (cause !== "press")
    L.back = {
      name: c.name,
      hex: c.hex,
      pop: Math.max(1, c.pop - 1),
      due: G.turn + 1,
      cause: cause,
    };
}
/** The card's words: for a press, the documented taking that is due, named with its power and its
 *  year, because the record is what the card is standing on. */
function pressWords(cause, nm) {
  if (cause !== "press") return LOSS_WORDS[cause].replace("NAME", nm);
  const t = pressTaking();
  if (!t) return LOSS_WORDS[cause].replace("NAME", nm);
  return (
    Math.floor(t.y) +
    ": " +
    nm +
    ". " +
    t.text.charAt(0).toUpperCase() +
    t.text.slice(1) +
    ". Without an answer the post passes to " +
    t.to +
    "."
  );
}
function lossCardFor(cause, c) {
  const L = lossState(),
    nm = c.name;
  const keep = () => {
    L.warn = null;
    L[cause] = 0;
    (L.calm = L.calm || {})[cause] = G.turn + LOSS_CALM;
  };
  const stand = () => {
    L.warn = { cause: cause, name: nm, armed: true };
  };
  const o = [];
  if (cause === "hunger") {
    o.push([
      "Open the stores to the town (-3 money, +2 food)",
      () => {
        keep();
        G.gold = Math.max(0, G.gold - 3);
        G.food += 2;
        return nm + " is fed from the realm's stores (-3 money, +2 food).";
      },
      { gold: 3 },
    ]);
    o.push([
      "Let it stand on its own (-2 happy)",
      () => {
        stand();
        G.happy = Math.max(0, G.happy - 2);
        return (
          nm +
          " is left to stand on its own (-2 happy). If the stores stay empty next " +
          "turn, it goes."
        );
      },
    ]);
  } else if (cause === "unrest") {
    o.push([
      "Send the court's envoys (-3 money, unrest -15)",
      () => {
        keep();
        G.gold = Math.max(0, G.gold - 3);
        G.unrest = Math.max(0, G.unrest - 15);
        return "The court's envoys reach " + nm + " (-3 money, unrest -15).";
      },
      { gold: 3 },
    ]);
    o.push([
      "Let the elders settle it (-1 happy, unrest -5)",
      () => {
        stand();
        G.happy = Math.max(0, G.happy - 1);
        G.unrest = Math.max(0, G.unrest - 5);
        return (
          "The elders of " +
          nm +
          " are left to settle it (-1 happy, unrest -5). If the " +
          "unrest stays at 70 or more next turn, it goes."
        );
      },
    ]);
  } else {
    o.push([
      "Give the company its post to keep the rest (-1 town, +4 money, pressure -20)",
      () => {
        keep();
        const t = pressTaking();
        if (t) (L.pressDone = L.pressDone || []).push(t.y);
        lossTake("press", c);
        G.gold += 4;
        G.pressure = Math.max(0, G.pressure - 20);
        return (
          nm + " is given up to the company (-1 town, +4 money, pressure -20)."
        );
      },
    ]);
    o.push([
      "Hold the coast (-4 money, -1 strength)",
      () => {
        keep();
        G.gold = Math.max(0, G.gold - 4);
        G.str = Math.max(0, G.str - 1);
        return "The coast near " + nm + " is held (-4 money, -1 strength).";
      },
      { gold: 4 },
    ]);
  }
  return {
    cid: "loss:" + cause + ":" + nm,
    text: pressWords(cause, nm),
    kind: "people",
    hist: -1,
    opts: o,
  };
}
function lossBackCard(b) {
  const L = lossState();
  const o = [
    [
      "Win the town back (-6 money, +1 town)",
      () => {
        G.gold = Math.max(0, G.gold - 6);
        L.back = null;
        (L.calm = L.calm || {})[b.cause] = G.turn + LOSS_CALM;
        G.cities.push({ hex: b.hex, name: b.name, pop: b.pop });
        fogTown(b.hex);
        return b.name + " returns to the realm (-6 money, +1 town).";
      },
      { gold: 6 },
    ],
    [
      "Let it go (+1 happy)",
      () => {
        L.back = null;
        G.happy = Math.min(100, G.happy + 1);
        return b.name + " is let go for good (+1 happy).";
      },
    ],
  ];
  return {
    cid: "loss-back",
    text: b.name + " asks to come back under the realm's care.",
    kind: "people",
    hist: -1,
    opts: o,
  };
}
// Called once per ordinary turn from endTurn (not in day-by-day windows or the fictional era).
function lossTick(fed) {
  if (G.fic || G.ended || stepNow().zoom || !G.cities.length) return;
  const L = lossState();
  if (L.warn && L.warn.armed) {
    const w = L.warn,
      c = G.cities.find((x) => x.name === w.name);
    L.warn = null;
    if (c && lossHolds(w.cause, fed)) {
      lossTake(w.cause, c);
      G.exNote =
        (G.exNote ? G.exNote + " " : "") +
        w.name +
        " goes its own way, as warned (-1 town).";
    } else L[w.cause] = 0;
    return;
  }
  if (L.back && G.turn >= L.back.due && !G.lossCard && !G.pending) {
    G.lossCard = lossBackCard(L.back);
    return;
  }
  if (L.warn || G.cities.length < 2) return;
  for (const cause of ["hunger", "unrest", "press"]) {
    if (L.calm && G.turn < (L.calm[cause] || 0)) {
      L[cause] = 0;
      continue;
    }
    L[cause] = lossHolds(cause, fed) ? L[cause] + 1 : 0;
    if (L[cause] >= LOSS_STREAK && !G.lossCard) {
      // Two towns or more were asked for above, so lossTown always names one of them.
      const i = lossTown();
      L.warn = { cause: cause, name: G.cities[i].name, armed: false };
      G.lossCard = lossCardFor(cause, G.cities[i]);
    }
  }
}
