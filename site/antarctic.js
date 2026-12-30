// Antarctic station (Irvan's decisions, 7 Dec 2026; the economy and resources note,
// #antarctic-settle
// and #antarctic-weather). Fixed numbers, no dice, no random timers.
// Offer: from 1950, when tech >= 70, production >= 300 and money >= 30. Settling pays 300
// production
//  and 30 money. Ship only, about two months one way (aircraft are kept off the route).
//  While the station stands its coast tiles give +1 money (see yields() in sim-econ.js).
//  Report card every 5 years after settling: +4 tech, tech capped at 100.
//  Winter check every 10 years: the station holds if the realm has 60 production and 6 money, or if
//  a supply ship was sent at the warning card 5 years before. Otherwise it is lost: the +1 money
//  closes and the reports stop. A lost station can be settled again after the next 10-year mark,
//  by paying the settling price again.
const ANT = {
  from: 1950,
  tech: 70,
  prod: 300,
  gold: 30,
  sail: 0.17,
  rep: 5,
  chk: 10,
  keepProd: 60,
  keepGold: 6,
  techGain: 4,
  retry: 10,
  // What the stores give the realm when it is already as happy as it gets (#96).
  stayFood: 2,
};
function antMark(s) {
  return G.t >= 2024 || G.fic ? s + " A fictional story, not real history." : s;
}
// The tech a report from the station brings, in one place so the serving path and a save's
// rebuild add exactly the same thing.
function antGain() {
  G.tech = Math.min(techCeil(), G.tech + ANT.techGain);
}
// The station's winter-check card, for the check the id names. The serving path and a
// save's rebuild both come through here, so the card a file comes back with is the card the
// game served (bendang #5, the sixteen card ids).
function antLostCard(A, k) {
  return {
    cid: "ant_lost" + k,
    kind: "diplomacy",
    hist: 1,
    text: antMark(
      "The Antarctic station's winter check: its stores ran short. " +
        "Winter closes it and the crew is " +
        "brought home. The +1 money from its coast closes, and the reports " +
        "stop. The realm may " +
        "settle there again after the next 10-year mark, for the same price.",
    ),
    opts: [
      [
        "Bring the Antarctic crew home",
        () => {
          A.st = "lost";
          A.sup = false;
          A.nextOffer = Math.max(G.t, Math.ceil((G.t + 0.001) / 10) * 10);
          return (
            "The Antarctic station is closed. The crew is home; the reports " +
            "it sent stay."
          );
        },
      ],
    ],
  };
}

// A report from the station, for the report the id names: the odd ones carry the warning
// about the next winter check.
function antReportCard(A, k) {
  const check = k % 2 === 0,
    warn = k % 2 === 1,
    gain = antGain;
  return {
    cid: "ant_rep" + k,
    kind: "diplomacy",
    hist: 1,
    text: antMark(
      "A report from the Antarctic station" +
        (check ? ", after it came through the winter check" : "") +
        ": new measurements on the ice, ice-core and weather readings," +
        " and a method for working " +
        "in the cold. Tech +" +
        ANT.techGain +
        "." +
        (warn
          ? " At the Antarctic station's next winter check, in 5 years, " +
            "it holds only if the realm has " +
            ANT.keepProd +
            " production and " +
            ANT.keepGold +
            " money then. A supply ship now costs " +
            ANT.keepProd +
            " production and " +
            ANT.keepGold +
            " money, and the Antarctic station then holds that check whatever the stores are."
          : ""),
    ),
    opts: warn
      ? [
          [
            "Send a supply ship to the Antarctic station (-" +
              ANT.keepProd +
              " production, -" +
              ANT.keepGold +
              " money)",
            () => {
              gain();
              G.prod -= ANT.keepProd;
              G.gold -= ANT.keepGold;
              A.sup = true;
              return (
                "The supply ship sails for the Antarctic station. Tech +" +
                ANT.techGain +
                " from its report, -" +
                ANT.keepProd +
                " production, -" +
                ANT.keepGold +
                " money. The Antarctic station holds the next winter check."
              );
            },
            { prod: ANT.keepProd, gold: ANT.keepGold },
          ],
          [
            "Trust the home stores for the Antarctic station",
            () => {
              gain();
              A.sup = false;
              return (
                "Tech +" +
                ANT.techGain +
                " from the Antarctic station's report. The stores stay at home; " +
                "the Antarctic station holds only if " +
                "they still reach " +
                ANT.keepProd +
                " production and " +
                ANT.keepGold +
                " money at the check."
              );
            },
          ],
        ]
      : [
          [
            "Read the Antarctic report",
            () => {
              gain();
              return (
                "Tech +" +
                ANT.techGain +
                " from the Antarctic station's report."
              );
            },
          ],
        ],
  };
}

// The offer to settle the station, carrying the id the serving path gives it.
function antOfferCard(A, cid) {
  return {
    cid: cid,
    kind: "diplomacy",
    hist: 1,
    text: antMark(
      "A ship could sail for the Antarctic coast, about two months " +
        "each way, to settle a station on " +
        "the ice. The settling price is " +
        ANT.prod +
        " production and " +
        ANT.gold +
        " money. While it " +
        "stands, its coast gives +1 money and it reports every 5 years (+" +
        ANT.techGain +
        " tech each). " +
        "Every 10 years a winter check decides whether it holds.",
    ),
    opts: [
      [
        "Sail for the Antarctic coast (-" +
          ANT.prod +
          " production, -" +
          ANT.gold +
          " money)",
        () => {
          G.prod -= ANT.prod;
          G.gold -= ANT.gold;
          A.st = "station";
          A.t0 = G.t + ANT.sail;
          A.k = 1;
          A.sup = false;
          return (
            "The ship sails for the Antarctic coast. It reaches the ice in about two months. -" +
            ANT.prod +
            " production, -" +
            ANT.gold +
            " money. The first Antarctic report comes in 5 years."
          );
        },
        { prod: ANT.prod, gold: ANT.gold },
      ],
      [
        // A realm already at the happiness cap got nothing from this before, so the recorded
        // presses that took it were dead (#96): the card offered a point it could not give. The
        // stores staying home now feed the realm when there is no happiness left to give, and the
        // label names both outcomes so a player can see what they get either way.
        "Leave the Antarctic for now, keep the stores at home (+1 happy, or +" +
          ANT.stayFood +
          " food when happiness is full)",
        () => {
          A.nextOffer = G.t + ANT.retry;
          const capped = G.happy >= 100;
          if (capped) G.food += ANT.stayFood;
          else G.happy = Math.min(100, G.happy + 1);
          return (
            "The stores stay home: " +
            (capped ? "+" + ANT.stayFood + " food" : "+1 happy") +
            ". The Antarctic offer comes back in " +
            ANT.retry +
            " years."
          );
        },
      ],
    ],
  };
}

function antarcticStep() {
  if (G.t < ANT.from) return null;
  const A =
    G.ant ||
    (G.ant = { st: "none", nextOffer: ANT.from, k: 0, t0: 0, sup: false });
  if (A.st === "station") {
    const due = A.t0 + A.k * ANT.rep;
    if (G.t < due || A.k < 1) return null;
    const k = A.k++,
      check = k % 2 === 0;
    if (
      check &&
      !(A.sup || (G.prod >= ANT.keepProd && G.gold >= ANT.keepGold))
    ) {
      return { choice: antLostCard(A, k) };
    }
    if (check) A.sup = false;
    return { choice: antReportCard(A, k) };
  }
  // none or lost: the offer
  if (
    G.t < A.nextOffer ||
    G.tech < ANT.tech ||
    G.prod < ANT.prod ||
    G.gold < ANT.gold
  )
    return null;
  if (G.pending) return null;
  return { choice: antOfferCard(A, "ant_offer" + Math.floor(G.t)) };
}
