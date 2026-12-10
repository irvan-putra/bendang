// The waiting years (war shape stage 5): a realm that enters the Republic by a handover or a
// transfer, not a struggle, sits at full colonial pressure with nothing to spend it on. From 1942
// until its own entry date it can take a petition to the residency once every five years. Costs and
// relief are design settings, open to revision (Irvan, 10 Dec 2026).
function waitingDue() {
  const e = warEntryFor(KINGDOMS[G.k].name);
  return (
    !!e &&
    !WAR_ENTRY_FIGHT.includes(e.kind) &&
    G.t >= 1942 &&
    G.t < e.y &&
    G.pressure >= 70 &&
    G.t - (G.outT == null ? -99 : G.outT) >= 5
  );
}
function waitingCard() {
  return {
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
