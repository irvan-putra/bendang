// bendang rules core: game flow, turn loop: endTurn. Pure move, no behavior change.

// A dated note that has come due this turn: recorded once, and added to the turn's note line.
// `variant` asks for the realm's own wording of the line (noteVariant), which is read only when
// the note actually fires. The three lists that carry notes (the era's, a focus window's and the
// realm's) go through here, so "once, and in this order" is one rule in one place.
function addNote(n, t0, variant) {
  if (!(t0 < n[0] && G.t >= n[0] && !(G.seen || []).includes(n[1])))
    return false;
  (G.seen = G.seen || []).push(n[1]);
  const text = variant ? noteVariant(n[1]) : n[1];
  G.exNote = (G.exNote ? G.exNote + " " : "") + text;
  return true;
}

// The modern era opens on the realm's own documented date. The one-time handover
// card, if there is one, closes first, without advancing the calendar again.
function enterModernIfDue() {
  const K = KINGDOMS[G.k];
  if (
    G.era !== "colonial" ||
    G.t < sovereigntyT(K) - 1e-9 ||
    capitalActive() ||
    splitActive() ||
    (K.id === "kutai" && G.fed != null && !G.fed.done)
  )
    return;
  G.era = "modern";
  if (G.indT == null) G.indT = G.turn;
  G.exNote =
    (G.exNote ? G.exNote + " " : "") +
    (K.joinNote ||
      "The modern era begins; independence has come through the long struggle of the islands.") +
    " " +
    inherit("modern");
}

// The shock card a dated row builds, from the row's own options. The serving path and a save's
// rebuild both come through here, so the card a file comes back with is the card the game served
// (bendang #5, the sixteen card ids).
function shockChoiceFrom(s) {
  return {
    cid: "shock:" + s[0],
    text: s[1],
    kind: "people",
    hist: -1,
    opts: s[3].map((o) => [o[0], () => o[2](G), o[1] || undefined]),
  };
}

// The colonial card a dated row builds, in the wording the realm's own record gives it: Ternate's
// card speaks of cloves where the others speak of produce.
function colonialChoiceFrom(c) {
  const cl = KINGDOMS[G.k].name === "Ternate & Tidore",
    card = colonialCard(c[2]);
  card.text =
    cl && c[2] === "deliver"
      ? c[3]
          .replace("the realm's produce", "the clove harvest")
          .replace(
            "how much goes to the company's ships",
            "how many cloves go to the company's ships",
          )
      : c[3];
  card.cid = c[1];
  return card;
}

// The card a budget moment brings: the state sets its priorities again. The serving path and a
// save's rebuild both come through here, and the id is the row's own (bendang #5, the sixteen card
// ids).
function budgetCardFrom(b) {
  return {
    cid: b[1],
    text: b[2],
    opts: [
      [
        "Set the priorities",
        () => {
          G.bOpen = true;
          return (
            "The ministers lay out the choices: set the split below, " +
            "then advance."
          );
        },
      ],
    ],
  };
}

// The family-planning card: one card, asked once, so its id is the card itself.
function famPlanCard() {
  return {
    cid: "fam-plan-1970",
    text:
      "29 Jun 1970: by presidential decree the government forms " +
      "the National Family Planning Coordinating Board. Through " +
      "the 1970s its program spreads across the islands, urging " +
      "smaller families.",
    opts: [
      [
        "Encourage the program",
        () => {
          G.famPlan = true;
          G.happy = Math.min(100, G.happy + 2);
          return (
            "The program takes root: families grow smaller and mothers " +
            "stay healthier. Towns grow more slowly."
          );
        },
      ],
      [
        "Leave families to decide",
        () => {
          G.happy = Math.max(0, G.happy - 3);
          G.food += 3;
          return (
            "The program goes on without the court's push: the towns " +
            "keep growing and the stores swell (+3 food), but they crowd " +
            "(-3 happy)."
          );
        },
      ],
    ],
  };
}

function endTurn() {
  markTick();
  if (G.era === "modern" && G.indT == null) G.indT = G.turn;
  const y = yields();
  // In the day-by-day windows a turn is a day, so it earns and costs a day's share (f) of a
  // normal turn. Outside them f is 1 and nothing changes.
  const sn0 = stepNow(),
    f = sn0.zoom ? sn0.step / sn0.base : 1;
  G.food += y[0] * f;
  G.prod += y[1] * f;
  districtTurn();
  G.tech = Math.min(techCeil(), G.tech + sciDrip() * f);
  const eat = eatNow() * f,
    fed = G.food >= eat;
  if (fed) G.food -= eat;
  else G.food = 0;
  const m = y[2],
    B = budgetNow();
  const sk = sinksNow();
  G.gold += ((m * B.keep * moneyEraMult()) / 100 - sk.up - sk.tribute) * f;
  if (G.gold < 0) {
    G.happy = Math.max(0, G.happy - Math.min(3, -G.gold * 0.5) * f);
    G.gold = 0;
  }
  G.str = Math.min(
    100,
    Math.max(0, G.str + (((m * B.mil) / 100) * 0.3 - G.str * 0.02) * f),
  );
  if (claimsRemain())
    G.support = Math.min(
      100,
      Math.max(
        0,
        G.support +
          (G.happy > 60 ? CLAIM_FEED : G.happy < 30 ? -CLAIM_FEED : 0) * f,
      ),
    );
  G.tech += ((m * B.sci) / 100) * 0.3 * f;
  G.tech = Math.max(Math.min(G.tech, 20), G.tech * (1 - 0.01 * f));
  let dh = (((m * B.pros) / 100) * 0.3 - G.str * 0.01) * f;
  dh += fed ? 0.5 * f : -3 * f;
  {
    const pen = budgetPenalty() * f;
    dh -= pen;
    G.penTotal = (G.penTotal || 0) + pen;
  }
  G.happy = Math.min(100, Math.max(0, G.happy + dh));
  if (G.expCd > 0) G.expCd--;
  if (G.arr) {
    G.arr.ttl = (G.arr.ttl == null ? 2 : G.arr.ttl) - 1;
    if (G.arr.ttl <= 0 && G.t >= (G.arr.until || 0)) G.arr = null;
  }
  const sn = stepNow(),
    t0 = G.t;
  G.t += sn.step;
  G.zoom = sn.zoom;
  for (const n of EXT_NOTES) addNote(n, t0);
  for (const L of KINGDOMS[G.k].late || [])
    if (t0 < L.y && G.t >= L.y && !G.cities.some((c) => c.name === L.name)) {
      const st = KINGDOMS[G.k].sites[L.name];
      const lh = placeHex(st);
      G.cities.push({ hex: lh, name: L.name, pop: startPop(lh) });
      fogTown(G.cities[G.cities.length - 1].hex);
      G.exNote = (G.exNote ? G.exNote + " " : "") + L.text;
    }
  for (const s of SHOCKS)
    if (t0 < s[0] && G.t >= s[0] && !(G.seen || []).includes(s[1])) {
      (G.seen = G.seen || []).push(s[1]);
      s[2](G);
      if (!s[3]) G.exNote = (G.exNote ? G.exNote + " " : "") + s[1];
      if (s[3]) G.shockCard = shockChoiceFrom(s);
    }
  if (G.era === "colonial" && !G.policyCard) {
    const rgn = KINGDOMS[G.k].region;
    const dueC = CCARDS.filter(
      (c) =>
        G.t >= c[0] &&
        !(G.ccDone || []).includes(c[1]) &&
        // the 1901 schools card is the second way to earn the irrigation boon, so a realm that
        // already holds it is not offered the card at all
        !(c[2] === "schools" && G.boons.includes("Irrigated rice fields")),
    );
    G.ccDone = (G.ccDone || []).concat(dueC.map((x) => x[1]));
    const c = dueC.filter((x) => !x[4] || x[4].includes(rgn)).pop();
    if (c) {
      if (c[2] === "deliver") G.ccFood = true;
      G.policyCard = colonialChoiceFrom(c);
    } else if (waitingDue()) {
      G.outT = G.t;
      G.policyCard = waitingCard();
    } else if (G.ccFood) {
      G.ccFood = false;
      G.policyCard = colonialCard("food");
    }
  }
  if (G.era === "modern" && !G.policyCard) {
    const due = BMOMENTS.filter(
      (b) => G.t >= b[0] && !(G.bmDone || []).includes(b[1]),
    );
    if (due.length) {
      const b = due[due.length - 1];
      G.bmDone = (G.bmDone || []).concat(due.map((x) => x[1]));
      G.policyCard = budgetCardFrom(b);
    }
  }
  if (G.era === "modern" && t0 < 1970 && G.t >= 1970 && !G.famPlanOffered) {
    G.famPlanOffered = true;
    G.policyCard = famPlanCard();
  }
  for (const w of FOCUS) for (const n of w.notes) addNote(n, t0);
  for (const n of KINGDOMS[G.k].notes || [])
    if (!noteSkip(n[1])) addNote(n, t0, true);
  {
    // The realm's earlier court joining a later one (the record's pred entries): the join's own
    // sentence is said once, in the turn that crosses its year, the way a successor's is. The name
    // the header carries from that year is read from the same entry (site/page.js).
    for (const p of KINGDOMS[G.k].pred || [])
      if (G.t >= p.y) addNote([p.y, p.text], t0);
  }
  {
    const SC = KINGDOMS[G.k].succ || [];
    const ni = (G.succN == null ? -1 : G.succN) + 1;
    const nxt = SC[ni];
    if (nxt && G.t >= nxt.y && (G.succN != null || nxt.mid)) {
      G.succN = ni;
      G.exNote = (G.exNote ? G.exNote + " " : "") + nxt.text;
    }
  }
  fertilityStep();
  G.turn++;
  const H = G.hid;
  // Rounded where it is written, to the precision the game shows (Irvan, 23 Dec 2026): the
  // fractions added here leave float tails, and a hidden value of two and six tenths that carries
  // a long tail is a number nobody sees and a run of digits a check cannot tell from a card
  // number. Two decimals is finer than any threshold this value is compared against.
  H.grievance =
    Math.round(
      Math.min(
        100,
        Math.max(
          0,
          H.grievance +
            (G.happy < 40 ? 0.4 : 0) +
            (G.era === "colonial" ? G.pressure / 300 : 0) +
            0.05 * (G.hid.passed || 0) -
            (G.happy > 60 ? 0.2 : 0),
        ),
      ) * 100,
    ) / 100;
  H.attn = Math.min(
    100,
    Math.max(
      0,
      H.attn +
        G.tech / 400 +
        (G.exp ? 0.05 : 0) +
        (G.era === "colonial" ? 0.1 : 0) -
        0.05,
    ),
  );
  if (H.grievance > 60) G.unrest = Math.min(100, G.unrest + 1.5);
  if (G.era === "colonial" && G.pressure > 85 && H.grievance > 30)
    G.unrest = Math.min(100, G.unrest + 1.5);
  G.dpeak = Math.max(G.dpeak || 0, G.drift);
  if (G.drift >= 60) G.alt = true;
  else if (G.drift > 0) G.drift = Math.max(0, G.drift - 0.15);
  if (G.era === "early" && G.t >= 1602) {
    G.era = "colonial";
    G.exNote =
      (G.exNote ? G.exNote + " " : "") +
      "The colonial age reaches the islands: chartered companies, " +
      "envoys and treaties. Pressure will rise until the realm " +
      "answers it. " +
      inherit("colonial");
  }
  if (G.era === "colonial" && !entrySeasonActive())
    G.pressure = Math.min(100, G.pressure + 1 + (G.hid.attn > 50 ? 0.5 : 0));
  if (G.unrest > 0) G.unrest = Math.max(0, G.unrest - 1);
  lossTick(fed);
  fadeTick();
  fogTick();
  if (G.era === "war") {
    if (G.loss && G.loss.lost && G.loss.lost.length)
      G.happy = Math.max(0, G.happy - 0.5);
    G.warTurns += sn.step / 0.25;
  }
  if (
    G.era === "war" &&
    G.war &&
    !G.war.sov &&
    t0 < SOVEREIGNTY &&
    G.t >= SOVEREIGNTY - 1e-9
  ) {
    G.war.sov = true;
    const won = G.war.won || 0,
      lost = G.war.lost || 0;
    if (won >= lost) {
      resolveWar(true);
      // A realm that joined later keeps its own date: the gate below waits for it.
      const joinedNow = sovereigntyT(KINGDOMS[G.k]) <= SOVEREIGNTY + 1e-9;
      G.exNote =
        (G.exNote ? G.exNote + " " : "") +
        "27 Dec 1949: the Netherlands transfers sovereignty. Here " +
        "too the struggle has carried the nation: independent " +
        "Indonesia is recognized." +
        (joinedNow ? " The modern era begins." : "") +
        " " +
        (G.inhNow || "");
      if (joinedNow) G.era = "modern";
    } else {
      G.drift = Math.min(100, G.drift + 60);
      G.exNote =
        (G.exNote ? G.exNote + " " : "") +
        "27 Dec 1949: in documented history the Netherlands " +
        "transfers sovereignty today. Here the struggle has not " +
        "carried the realm, so the struggle goes on in another " +
        "timeline.";
    }
  }
  enterModernIfDue();
  if (G.exp && G.exp.dueT == null)
    G.exp.dueT = G.t + Math.max(0, (G.exp.due || G.turn) - G.turn) * baseStep();
  if (G.exp && G.t >= G.exp.dueT) {
    const e = G.exp;
    G.exp = null;
    G.expCd = 8;
    // A voyage with a line is lost when the realm's own stores fell below it while the ships were
    // away (Irvan, 23 Dec 2026): the risk is the realm's food, which the player can see, not a
    // dice roll. The line and the stores are both on the card and in the bar while it is out.
    if (e.line != null && G.food < e.line) {
      G.happy = Math.max(0, G.happy - 4);
      G.exNote =
        (G.exNote ? G.exNote + " " : "") +
        "The expedition was lost: the stores fell below " +
        e.line +
        " food while it was away, and the fleet did not come back.";
    } else {
      G.gold += e.pay;
      G.happy = Math.min(100, G.happy + 2);
      G.exNote =
        (G.exNote ? G.exNote + " " : "") +
        "The expedition returned as expected: +" +
        e.pay +
        " money.";
    }
  }
  const founded = [];
  for (const u of [...G.units]) {
    if (!u.path) planUnit(u);
    const el = (G.t - u.t0) * 365.25;
    if (el >= u.total) {
      u.hex = u.path[u.path.length - 1];
      founded.push(u.target);
      foundCity(u);
      continue;
    }
    unitPlace(u);
  }
  if (fed && G.happy >= 25 && G.unrest < 70) {
    // Realms with twin seats (caps) grow the smaller town first; when the stores also cover the
    // next town's need and it would not pass the town that just grew, both grow in the same turn,
    // so neither seat visibly comes before the other.
    const cs = KINGDOMS[G.k].caps
      ? [...G.cities].sort(
          (a, b) => a.pop - b.pop || G.cities.indexOf(a) - G.cities.indexOf(b),
        )
      : G.cities;
    const grown = [];
    for (const c of cs) {
      const cap = capOf(c);
      if (c.pop >= cap) continue;
      let need = (6 + 4 * c.pop) * (1 + c.pop / cap);
      if (G.famPlan) need *= 1.6;
      if (G.happy > 60) need = Math.max(4, need - 2);
      if (G.food < need) {
        if (KINGDOMS[G.k].caps) break;
        else continue;
      }
      if (grown.length && c.pop + 1 > grown[0].pop) break;
      G.food -= need;
      c.pop++;
      grown.push(c);
      if (!KINGDOMS[G.k].caps) return c;
    }
    if (grown.length) return grown;
  }
  return null;
}
