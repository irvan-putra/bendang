// #7 Far settlements: the powers that hold far tiles, and the one card that meets them.
// Irvan's decisions (8 December 2026): unnamed local peoples hold some far tiles in every era,
// unnamed foreign powers hold some in the fictional era, each gets an invented name and a type
// label, the names sound regional, and merged settlements keep both yields. The ten type labels
// below are his, unchanged. Two values are still his to give, so they are named parameters here
// and not literals: which far tiles hold a people (the tiles need a public source too) and the
// hold value a far settlement needs before it can be taken.
const POWER_TYPES = [
  "sea-trading state",
  "island kingdom",
  "river kingdom",
  "inland kingdom",
  "mountain realm",
  "steppe or desert confederation",
  "merchant league",
  "raiding fleet",
  "forest or jungle realm",
  "polar or ice-edge camp-state",
];
// Invented and regional-sounding, from parts, so a name reads like the region around it. The
// check in tools/unit_tests.js holds every name this makes against the place names the game
// already draws, so no power is named after a real country, city or company.
const POWER_NAME_PARTS = {
  head: ["Kam", "Sra", "Tam", "Nak", "Pal", "Ram", "Sav", "Tal", "Ban", "Dvar"],
  mid: ["ban", "pah", "tan", "lau", "ri", "sa", "kam", "pu"],
  tail: ["a", "ia", "am", "ar", "asa", "ura", "iya"],
};
const FAR_RULES = {
  // Unset: the share of far tiles that hold a local people or a foreign power. No tile is held
  // until it is set, because which tiles hold one needs a public source first.
  holders: null,
  // Unset: the hold a far settlement needs before it can be taken. The conquest option reads it
  // and is not offered while it is null, so no press is priced on a number he has not given.
  hold: null,
};
// A stable number for a tile, so the same tile keeps the same power and the same name in a game
// and across a reload, with no dice and no timer.
function farSeed(tile) {
  let h = 2166136261;
  const s = "t" + tile;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
function powerName(tile) {
  const h = farSeed(tile),
    P = POWER_NAME_PARTS;
  return (
    P.head[h % P.head.length] +
    P.mid[(h >>> 5) % P.mid.length] +
    P.tail[(h >>> 11) % P.tail.length]
  );
}
function powerType(tile) {
  return POWER_TYPES[(farSeed(tile) >>> 17) % POWER_TYPES.length];
}
// The power that holds a far tile, or null. This is the one place a held tile is decided, so
// setting FAR_RULES.holders is a value change and not a rewrite.
function farHolder(tile) {
  if (FAR_RULES.holders == null || tile == null || tile < 0) return null;
  if (farSeed(tile) / 4294967296 >= FAR_RULES.holders) return null;
  return { name: powerName(tile), type: powerType(tile), terms: null };
}
// The one card that meets a holder: trading, cooperation and conquest, none labelled. Trading
// names the exchange and moves no number. Cooperation merges, and both settlements keep their
// yield (his yes, 8 December). Conquest reuses the claims rule: strength against a hold, and a
// press that falls short costs what the claims rule already says it costs.
function farConflictChoice(city, holder, rules) {
  const R = rules || FAR_RULES;
  const who = holder.name;
  const opts = [
    [
      "Trade with them",
      () => {
        holder.terms = "trade";
        city.met = true;
        return (
          "The town trades its catch and its cloth for " +
          who +
          "'s iron and salt. " +
          who +
          " keeps the shore, the town keeps the tile's yield, and the two keep a market between them."
        );
      },
    ],
    [
      "Share the tile with them",
      () => {
        holder.terms = "merge";
        city.met = true;
        G.cities.push({
          hex: null,
          tile: city.tile,
          name: who,
          pop: 1,
          linked: city.name,
        });
        city.linked = who;
        return (
          who +
          "'s people stay where they are and the town stays where it is: two settlements on one shore, each keeping its own yield, joined by the road between them."
        );
      },
    ],
  ];
  if (R.hold != null) {
    const hold = R.hold,
      spend = Math.max(CLAIM_SPEND_MIN, Math.round(hold / CLAIM_SPEND_DIV));
    opts.push([
      "Take the tile",
      () => {
        G.gold = Math.max(0, G.gold - spend);
        if (G.str >= hold) {
          city.met = true;
          city.holder = null;
          return (
            "The realm's strength is enough for " +
            who +
            "'s hold: their people leave the shore and the tile is the realm's (-" +
            spend +
            " money)."
          );
        }
        G.support = Math.max(0, G.support - CLAIM_STALL_SUP);
        G.unrest = Math.min(100, G.unrest + CLAIM_STALL_UNREST);
        return (
          "The realm's strength falls short of " +
          who +
          "'s hold: support falls (-" +
          CLAIM_STALL_SUP +
          "), unrest rises (+" +
          CLAIM_STALL_UNREST +
          "), and the shore stays theirs (-" +
          spend +
          " money)."
        );
      },
    ]);
  }
  return {
    cid: "farhold_" + city.tile,
    kind: "diplomacy",
    hist: 1,
    text:
      who +
      " holds this shore, a " +
      holder.type +
      ". The town stands on their ground, and the two have to settle how they will live on it.",
    opts: opts,
  };
}
// A far town that stands on a held tile meets its holder once. No card is raised for a town
// whose holder is already settled with, or for a realm that draws no world map.
function farConflictCard() {
  if (!(G.era === "early" || G.era === "colonial" || G.fic)) return null;
  const city = G.cities.find(
    (c) => c.hex == null && c.tile != null && c.holder && !c.met,
  );
  return city ? farConflictChoice(city, city.holder, FAR_RULES) : null;
}
