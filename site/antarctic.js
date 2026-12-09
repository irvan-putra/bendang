// Antarctic station (Irvan's decisions, 7 Dec 2026; Kaji bendang/rebalance-proposal,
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
};
function antMark(s) {
  return G.t >= 2024 || G.fic ? s + " A fictional story, not real history." : s;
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
      check = k % 2 === 0,
      gain = () => {
        G.tech = Math.min(100, G.tech + ANT.techGain);
      };
    if (
      check &&
      !(A.sup || (G.prod >= ANT.keepProd && G.gold >= ANT.keepGold))
    ) {
      return {
        choice: {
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
        },
      };
    }
    if (check) A.sup = false;
    const warn = k % 2 === 1; // the report 5 years before a winter check carries the warning
    return {
      choice: {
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
      },
    };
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
  return {
    choice: {
      cid: "ant_offer" + Math.floor(G.t),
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
          "Leave the Antarctic for now, keep the stores at home (+1 happy)",
          () => {
            A.nextOffer = G.t + ANT.retry;
            G.happy = Math.min(100, G.happy + 1);
            return (
              "The stores stay home: +1 happy. The Antarctic offer comes back in " +
              ANT.retry +
              " years."
            );
          },
        ],
      ],
    },
  };
}
