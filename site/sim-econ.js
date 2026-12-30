// bendang rules core: simulation, economy: yields, upkeep, colonial cards, budget. Pure move,
// no behavior change.
// Regency data in the rules (his picks of 6 Dec 2026, design settings labeled on Details):
// a settlement in a dense regency (top third by people per km2) grows 5% more food.
const DENSE_FOOD = 0.05;
// People earn (Irvan, 28 December 2026: "they should earn income from their productivity"). A
// settlement's people produce treasury in proportion to the productivity of the land they work:
// the production yield of that settlement's own tile, the same quantity y[1] is built from. So a
// settlement on rich land pays for its people several times over and a poor one barely does, and
// growing a settlement becomes a choice about where rather than a penalty. This is a design
// setting, labeled on Details with the other economy numbers: the productivity is the game's own
// figure, the rate is ours.
const PEOPLE_GOLD = 0.1;
// Tech's ceiling, by era (Irvan, 30 December 2026, from the measurement on #117): the meter was
// held at a wall it would have gone past by twice over. With the 100 clip lifted, the nine realms'
// tech at 1950 runs 99 to 206 and keeps climbing, and the documented walk spends 23% to 85% of its
// turns at the wall once it reaches it, so every tech reward after about 1650 pays nothing.
// The ceiling is a guard now, not a shaping tool: 100 while the record is thin, 200 from the
// colonial era onward. It binds nobody in the colonial era (the highest realm there reaches 174.6)
// and catches only the one realm that runs away in the modern era, at 200. The tiers stay named so
// a later era can differ, but they all read 200 for now. The war sits with the modern tier because
// the meter's growth there is the modern rate, and the fictional era says 200 for itself rather
// than inheriting whatever the last era left. A design setting, labeled on Details with the other
// economy numbers.
const TECH_CEIL = {
  early: 100,
  colonial: 200,
  war: 200,
  modern: 200,
  fic: 200,
};
function techCeil() {
  return TECH_CEIL[G.era] != null ? TECH_CEIL[G.era] : 100;
}
// Land compounds (Irvan, 28 December 2026): the same land multiplies harder the more the tile
// itself gives, in food and production as in money - a bad seed still fills a stomach, but a good
// seed improves more than once, and a poor worker still does the job while a good one improves
// more than once. So a gain from the land's modifier is applied once at the minimum of 1 and once
// more for each unit the tile gives above it, and the count grows continuously from that minimum,
// so a tile at 1.00 and a tile at 1.01 take almost the same number of them and the floor is not a
// cliff. A loss is not compounded: land used less than its neighbours still gives its own figure
// once, because the poor land has to go on feeding its people. This constant is how many extra
// applications a tile takes per unit it gives above the minimum; 0 applies the modifier exactly
// once to every tile, the count the game used before this rule. The layer's own figures are
// untouched - what changes is how many times they are applied. A design setting, labeled on
// Details with the other economy numbers.
const LAND_COMPOUND = 1;
// What the land's modifier does to one category of a tile's own yield (see LAND_COMPOUND): the
// tile's own figure floored at 1, multiplied by the land's modifier applied once plus once more
// for each unit it gives above that floor where that modifier is a gain, and floored at 1 again
// so every tile keeps a minimum.
function landYield(own, agm) {
  const at = Math.max(1, own);
  const times = agm > 1 ? 1 + LAND_COMPOUND * (at - 1) : 1;
  return Math.max(1, at * Math.pow(agm, times));
}
// Population is the source of production (bendang #96, Irvan's decision of 28 December 2026): a
// settlement's capacity is the land it holds, the yields it already had, and what it actually
// produces is that capacity scaled by how much of it its people work. The curve climbs steeply for
// the first few and flattens after, so the last people add least: pop/cap raised to POP_CURVE, and
// at full capacity a town produces exactly what it produced before this rule.
// POP_CURVE is the only open number and it is not picked by hand: the walk over the nine realms'
// recorded peaks (tools/build_peak_state.js) swept it and the value shipped here is the one those
// runs chose. tools/balance_sim.py takes --pop-curve so the same values can go through the browser
// too, once it drives a game again (#108).
let POP_CURVE = 0.4;
/** The curve's own setter, so tools/balance_sim.py can sweep it from outside the game (#96). */
function setPopCurve(v) {
  if (typeof v === "number" && v >= 0) POP_CURVE = v;
}
/** How much of its land a settlement actually works: 0 to 1, and 1 at its capacity. Measured
 * against the land's own capacity, so the room a boon adds is room to grow and not less work. */
function popWork(c) {
  const cap = landCap(c);
  if (!(cap > 0)) return 1;
  return Math.pow(Math.min(1, (c.pop || 0) / cap), POP_CURVE);
}
// A new settlement starts with x0.8 / x1.0 / x1.25 of one people-unit by its regency's
// population band (bottom, middle, top third). The exact fraction is kept in c.pop; only the
// display rounds up (fmtPop). Realm-level population is not scaled.
const START_POP_BAND = [0.8, 1, 1.25];
function startPop(hex) {
  return hex != null ? START_POP_BAND[WR.reg(hex)[0]] : 1;
}
function denseFood(c) {
  return c.hex != null && WR.reg(c.hex)[1] === 2 ? 1 + DENSE_FOOD : 1;
}
// Rule 3 (design setting): a settlement's money follows its regency's money, 0.7 to 1.3 of the
// base by rank (M digit 0-6), mean about 1.0. Before 1950 the scale is an estimate.
// Rule 4 (design setting): a regency holds 1 settlement plus 1 per 5,000 km2 of its area (A digit,
// 0-9; since v1.3.62 the area is the Kemendagri 2025 figure, see tools/build_hexreg.js). It used to
// grey the documented settlement when a realm's sites shared one regency, which is every realm
// whose sites cluster (Ternate and Tidore; all four of Raja Ampat's). The record's own site gets
// its tile now, so the rule no longer gates a founding (Irvan, 24 December 2026).
// Rules 7 to 9 (design settings of 6 Dec 2026, labeled on Details): the BPS province figures set a
// settlement's yield by its province (square-root score 0 to 1, see data-yieldprov.js). Food: crop
// tonnage of seven crops, every era, x(1 + 0.2 * (score - average)), so about 0.9 to 1.1, mean 1.0.
// Production: manufacturing jobs, modern and fictional eras only, same size; 28 provinces without a
// figure get the median of the top 10. Science: colleges, modern and fictional eras, a small tech
// drip of 0.05 per settlement per turn at the top score (see sciDrip).
const YP_SIZE = 0.2,
  YP_SCI = 0.05;
function ypMult(c, i) {
  const q = c.hex == null ? null : hexYP(c.hex);
  return q ? 1 + YP_SIZE * (q[i] - YP_MEAN[i]) : 1;
}
function sciDrip() {
  if (G.era !== "modern") return 0;
  let t = 0;
  for (const c of G.cities) {
    const q = c.hex == null ? null : hexYP(c.hex);
    if (q) t += YP_SCI * q[2];
  }
  return t;
}
function ypSummary() {
  const hx = G.cities.filter((c) => c.hex != null && hexYP(c.hex));
  if (!hx.length) return null;
  const m = (i) => hx.reduce((a, c) => a + ypMult(c, i), 0) / hx.length;
  return {
    food: m(0),
    prod: G.era === "modern" ? m(1) : 1,
    tech: sciDrip(),
    n: hx.length,
  };
}
function moneyRatio(c) {
  return c.hex == null ? 1 : 0.7 + (0.6 * WR.reg(c.hex)[2]) / 6;
}
// Rebalance decided by Irvan, 7 Dec 2026 (the economy and resources note): +2 money (coast +1,
// fish +1) on edge hexes, +1 production on the 19 ore hexes (USGS MRDS producer sites, snapped to
// the nearest hex). Money and production only, no class or capacity change. No per-realm rates.
const ORE_HEX = new Set([
  32, 583, 587, 606, 630, 930, 1143, 1151, 1218, 1231, 1336, 1397, 2009, 2160,
  2192, 2900, 3047, 3086, 3922,
]);
function cityYield(c) {
  const b = TYIELD[cityCls(c)];
  if (c.cls || c.hex == null) return b;
  hexGrid();
  const m = HEDGE[c.hex] ? 2 : 0,
    p = ORE_HEX.has(c.hex) ? 1 : 0;
  return m || p ? [b[0], b[1] + p, b[2] + m] : b;
}
// Named per-realm terms, and the only two in the economy (Irvan, 23 Dec 2026): each is written
// beside its source in the realm's own data file, and each is a play setting on top of what the
// record supports. portGold: a realm whose record describes a rich trading port carries gold a
// turn; Perlak has it, its port "Poure", rich and valuable, in the eleventh-century Journal of the
// South China Sea, and Ferlec in Marco Polo's account of 1292. fieldFood: a realm whose record
// describes the richest farming carries food a turn; Bali has it, wet rice under the subak
// irrigation works.
// What one settlement earns in a turn, before the realm's own terms (buildings, boons, a realm's
// named port or fields): food, production and money. yields() sums these, and the ballpark check
// (tools/economy_ballpark_check.js) reads the same function for a single settlement, so a check of
// what one settlement earns cannot drift from what the game pays it.
function cityYields(c) {
  const y = [0, 0, 0];
  if (c.tile != null) {
    // A settlement on a world tile earns the stored world-tile yield (#7): food, production and
    // money as data-world-yields.js gives them, with no era or regency multiplier, because there is
    // no regency data out there. A tile with no land has no yield, and earns the holding's money.
    const w = WR.yieldOf(c.tile);
    if (w) {
      const work = popWork(c);
      y[0] += Math.max(1, Math.max(1, w[0]) * work);
      y[1] += Math.max(1, Math.max(1, w[1]) * work);
      y[2] += Math.max(1, w[2]);
      y[2] += (c.pop || 0) * PEOPLE_GOLD * Math.max(1, w[1]) * work;
    } else {
      // A settlement on a tile with no land (Irvan, 20 Dec 2026): the floor of the world tiles'
      // yields, resource by resource, as world-rules derives it from data-world-yields.js. Not a
      // number written here: it moves with the data, and if the data ever holds a zero the floor
      // is zero. Measured with the 72-game scripted playthrough named in site/notes/far-settlement-rules (Z4).
      const fl = WR.yieldFloor();
      y[0] += Math.max(1, fl[0]);
      y[1] += Math.max(1, fl[1]);
      y[2] += Math.max(1, fl[2]);
    }
    return y;
  }
  if (c.hex == null) {
    y[2] += 2;
    return y;
  }
  const b = cityYield(c);
  // Every tile gives at least 1 in every category (Irvan, 21 Dec 2026). The floors sit in
  // landYield, the one place every category passes through, rather than in the data, so the
  // minimum holds however a tile is reached: the era factor, the regency money ratio and the
  // yieldprov factor can each take a category below 1.
  // The ArchaeoGLOBE modifier (bendang #50) multiplies the tile's own yield: the levels are expert
  // assessments of how the land was used, the multiplier is ours, and it is labelled an estimate
  // wherever the game shows it.
  const agm = WR.agMult(c.hex, G.t);
  // One rule for the three categories. The tile's own figure is floored at 1 first, so the land's
  // modifier shows on the poorest tile instead of being flattened by the clamp; the modifier is
  // then applied to it 1 + LAND_COMPOUND x (own - 1) times, once at the minimum and once more for
  // each unit the tile gives above it; and the result is floored at 1 again, so the minimum holds
  // even where the land's modifier is below 1 (that second clamp only ever lifts a loss, never a
  // gain, because a tile at the minimum times a modifier above 1 is already above the minimum).
  // That yield is the tile's capacity; what the settlement's people actually work of it is
  // pop/cap raised to POP_CURVE (#96), so a town at its capacity produces exactly what it
  // produced before this rule and the last people add least.
  const ownFood = (b[0] + 1) * eraCrop(c) * denseFood(c) * ypMult(c, 0);
  const ownProd =
    (b[1] + 1) * eraGraz(c) * (G.era === "modern" ? ypMult(c, 1) : 1);
  const ownMoney = (b[2] + 1) * moneyRatio(c);
  const work = popWork(c);
  y[0] += Math.max(1, landYield(ownFood, agm) * work);
  y[1] += Math.max(1, landYield(ownProd, agm) * work);
  y[2] += landYield(ownMoney, agm);
  // People earn: the same production figure the line above y[1] is built from, times the rate.
  // Read from that expression rather than recomputed, so the money and the production cannot
  // drift apart when the era or ArchaeoGLOBE factors change, and the compounding is applied once
  // here (in the production figure) rather than again on top of it. The worked share is the
  // one the production line carries, so money and production move together (#96).
  const prod = landYield(ownProd, agm) * work;
  y[2] += (c.pop || 0) * PEOPLE_GOLD * prod;
  return y;
}
function yields() {
  const y = [0, 0, 0];
  for (const c of G.cities) {
    const one = cityYields(c);
    y[0] += one[0];
    y[1] += one[1];
    y[2] += one[2];
  }
  if (G.ant && G.ant.st === "station" && G.t >= G.ant.t0) y[2] += 1; // Antarctic coast tile
  y[1] += industrialCount() * 2; // Industrial estates, per settlement
  y[0] += G.builds.granary * 2;
  y[2] += G.builds.market * 2;
  for (const bo of G.boons) {
    if (bo === "Terraced fields") y[0] += 2;
    else if (bo === "Irrigated rice fields" || bo === "Irrigated paddy") {
      y[0] += 1;
      y[1] += 1;
    } else if (bo === "Harbor dues") y[2] += 2;
    else if (bo === "Merdeka") {
      y[0] += 1;
      y[2] += 2;
    }
  }
  if (KINGDOMS[G.k] && KINGDOMS[G.k].portGold) y[2] += KINGDOMS[G.k].portGold;
  if (KINGDOMS[G.k] && KINGDOMS[G.k].fieldFood) y[0] += KINGDOMS[G.k].fieldFood;
  return y;
}
const CAPT = [2, 4, 6, 4, 6, 10, 14, 2, 3, 2, 4, 16];
// The land's own capacity, without the room a boon adds (#96): what the settlement's people can
// work is the land it holds, so a boon that adds room must not dilute the share of the land they
// already work - it raises the ceiling they can grow to, it does not take work away from them.
function landCap(c) {
  if (c.hex == null) return 6;
  let cap =
    CAPT[cityCls(c)] * (G.era === "modern" ? 3 : G.era === "early" ? 1 : 1.5);
  cap *= eraPop(c) * depopNow();
  if (G.fic && G.t >= DEPOP_FROM && c.peak)
    cap = Math.min(cap, fertilityCap(c));
  return cap;
}
function capOf(c) {
  let cap = landCap(c);
  for (const bo of G.boons) {
    if (bo === "Terraced fields") cap += 4;
    else if (bo === "Irrigated rice fields" || bo === "Irrigated paddy")
      cap += 6;
  }
  return cap;
}
function eatNow() {
  const pop = G.cities.reduce((a, c) => a + c.pop, 0);
  return 0.35 * pop + (G.era === "early" ? 0.1 * pop : 0);
}
// Economy sinks (design settings, unverified): settlement upkeep, expedition provisions, war
// costs, colonial tribute.
function sinksNow() {
  const pop = G.cities.reduce((a, c) => a + c.pop, 0);
  const up =
    (G.era === "early" ? UPKEEP_EARLY : 0.2) * pop +
    (G.exp ? 0.5 : 0) +
    (G.era === "war" ? 2 + 0.5 * G.cities.length : 0);
  const tribute =
    G.era === "colonial" ? (yields()[2] * 0.2 * (G.pressure || 0)) / 100 : 0;
  return { up: up, tribute: tribute };
}
// Before the modern era the budget is fixed (a design setting, labeled on Details): no document
// gives early realms a spending split.
// Colonial resource cards, once per colonial phase (design-setting numbers, labeled on Details;
// policies from the sources on Details).
/** @type {any[]} */
const CCARDS = [
  [
    1602,
    "c1602",
    "deliver",
    "1602: the Dutch East India Company is chartered and claims " +
      "the right to buy the realm's produce on its own terms. The " +
      "court must decide how much goes to the company's ships.",
    ["java", "maluku", "sumatra", "sulawesi"],
  ],
  [
    1830,
    "c1830",
    "deliver",
    "1830: the Cultivation System asks the villages to grow " +
      "export crops or give labor for the colonial treasury. The " +
      "court must decide how much of the harvest goes to the " +
      "colonial order.",
    ["java"],
  ],
  [
    1901,
    "c1901",
    "schools",
    "1901: the Dutch queen's speech names irrigation, education " +
      "and emigration as the colony's duties. The court must " +
      "decide whether to press for them.",
  ],
];
function colonialCard(kind) {
  if (kind === "deliver")
    return {
      cid: "colonial-deliver",
      text: null,
      opts: [
        [
          "Encourage the deliveries",
          () => {
            G.gold += 8;
            G.unrest = Math.min(100, (G.unrest || 0) + 2);
            return "The deliveries go out (+8 money); unrest rises (+2).";
          },
        ],
        [
          "Hold back part of the harvest",
          () => {
            G.food += 4;
            G.gold = Math.max(0, G.gold - 3);
            return (
              "Part of the harvest stays home (+4 food); the court's " +
              "income falls (-3 money)."
            );
          },
        ],
      ],
    };
  if (kind === "food")
    return {
      cid: "colonial-food",
      text: "The villages ask whether the fields should feed the villages or the ships.",
      opts: [
        [
          "Encourage the village fields",
          () => {
            G.food += 6;
            G.gold = Math.max(0, G.gold - 4);
            return (
              "The village fields come first (+6 food); the court's income " +
              "falls (-4 money)."
            );
          },
        ],
        [
          "Favor the export fields",
          () => {
            G.gold += 6;
            G.food = Math.max(0, G.food - 3);
            return (
              "The export fields come first (+6 money); the stores run " +
              "thinner (-3 food)."
            );
          },
        ],
      ],
    };
  return {
    text: null,
    opts: [
      [
        "Encourage the schools and irrigation",
        () => {
          G.tech += 6;
          G.happy = Math.min(100, G.happy + 2);
          G.gold = Math.max(0, G.gold - 8);
          if (!G.boons.includes("Irrigated rice fields"))
            G.boons.push("Irrigated rice fields");
          return (
            "Schools and canals are built (+6 tech, +2 happy); the cost " +
            "falls on the treasury (-8 money), and the watered fields stay " +
            "watered (+1 food and +1 money a turn, and room for six more " +
            "levels of people in every town)."
          );
        },
      ],
      [
        "Leave it to the colonial office",
        () => {
          G.gold += 4;
          G.happy = Math.max(0, G.happy - 1);
          return (
            "The colonial office decides (+4 money); the towns feel left " +
            "out (-1 happy)."
          );
        },
      ],
    ],
  };
}
// Modern budget moments: the split is set only at these regime boundaries, then fixed until the
// next (design setting, labeled on Details).
const BMOMENTS = [
  [
    dateT(1950, 8, 17),
    "b1950",
    "17 August 1950: the federal states dissolve into the " +
      "unitary Republic. The young state must decide what to put " +
      "first.",
  ],
  [
    dateT(1959, 7, 5),
    "b1959",
    "5 July 1959: President Sukarno issues a decree returning to " +
      "the 1945 constitution and begins what he calls Guided " +
      "Democracy. The state sets its priorities again.",
  ],
  [
    dateT(1966, 3, 11),
    "b1966",
    "11 March 1966: President Sukarno signs the Order of " +
      "Eleventh March, Supersemar, authorizing General Suharto to " +
      "take the measures needed to restore order. The New Order " +
      "takes its start from it. Historians debate the " +
      "circumstances, and the document survives in more than one " +
      "version. Some writers, Peter Dale Scott among them, argue " +
      "that Washington had a hand in the events of those years. " +
      "Historians dispute this. The state sets its priorities " +
      "again.",
  ],
  [
    dateT(1998, 5, 21),
    "b1998",
    "21 May 1998: President Suharto resigns after weeks of " +
      "student protests and an economic crisis. The Reformasi era " +
      "begins, and the state sets its priorities again.",
  ],
];
const FIXED_BUDGET = { pros: 30, mil: 20, sci: 20, keep: 30 };
function budgetNow() {
  if (G.era !== "modern") return FIXED_BUDGET;
  if (!G.budgetM) {
    G.budget = Object.assign({}, FIXED_BUDGET);
    G.budgetM = true;
  }
  return G.budget;
}
const BUDGET_HIST = {
  srivijaya: { pros: 30, mil: 30, sci: 20, keep: 20 },
  medang: { pros: 45, mil: 15, sci: 15, keep: 25 },
  majapahit: { pros: 30, mil: 35, sci: 10, keep: 25 },
  bali: { pros: 50, mil: 10, sci: 15, keep: 25 },
  gowa: { pros: 30, mil: 35, sci: 10, keep: 25 },
  "ternate-tidore": { pros: 30, mil: 25, sci: 5, keep: 40 },
  kutai: { pros: 35, mil: 15, sci: 20, keep: 30 },
  "raja-ampat": { pros: 40, mil: 15, sci: 5, keep: 40 },
  perlak: { pros: 35, mil: 20, sci: 25, keep: 20 },
  // Inferred from each realm's documented character, not sourced (Details says so):
  pajajaran: { pros: 40, mil: 25, sci: 10, keep: 25 },
  aceh: { pros: 30, mil: 35, sci: 15, keep: 20 },
  singhasari: { pros: 25, mil: 35, sci: 15, keep: 25 },
  demak: { pros: 30, mil: 30, sci: 15, keep: 25 },
  pajang: { pros: 45, mil: 15, sci: 15, keep: 25 },
  "mataram-sultanate": { pros: 30, mil: 35, sci: 20, keep: 15 },
  colonial: { pros: 40, mil: 10, sci: 20, keep: 30 },
};
// Money income in the war and modern eras is 2.5x the older rate. It was 1.5x from the
// golden-border review (Irvan 18 Dec 2026) for one reason: the late-game treasury could not cover
// the documented options' costs. It was raised on 24 Dec 2026 when the documented options stopped
// being exempt from their own gates. Measured, not guessed: Medang in 1965 earned 20.34 x keep 30%
// x 1.5 = 9.15 a turn against an upkeep of 12.70, so its treasury sat at 0 for the whole era and
// eleven documented options were greyed for 1 to 3 money. At 2.5x that realm earns about 15.25
// against the same upkeep. The cards are right; the income was wrong.
const MONEY_LATE_MULT = 2.5;
function moneyEraMult() {
  return G.era === "war" || G.era === "modern" ? MONEY_LATE_MULT : 1;
}
// The documented split for a realm (gold strip on the budget bar; sources on Details). Only
// realms with a documented emphasis have one.
function budgetDoc() {
  return BUDGET_HIST[KINGDOMS[G.k].id] || null;
}
// Modern-era punishment for leaving it (design setting, labeled on Details): -2 happiness per
// turn for every 20 points the split sits away from the documented one, at most -10. Points
// away = points that would have to move to reach the documented split (0 to 100).
const BUDGET_PEN = { per: 2, step: 20, cap: 10 };
function budgetAway(B, T) {
  return (
    (Math.abs(B.pros - T.pros) +
      Math.abs(B.mil - T.mil) +
      Math.abs(B.sci - T.sci) +
      Math.abs(B.keep - T.keep)) /
    2
  );
}
function budgetPenalty() {
  if (G.era !== "modern" || !G.budgetSet) return 0;
  const T = budgetDoc();
  if (!T) return 0;
  return Math.min(
    BUDGET_PEN.cap,
    (budgetAway(G.budget, T) / BUDGET_PEN.step) * BUDGET_PEN.per,
  );
}
