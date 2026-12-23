// bendang rules core: simulation, routes and voyages: trade routes, intros, traits, voyage pay
// mixes. Pure move, no behavior change.
// Routes to the North Moluccas in Ptak, Archipel 1992: the Java route, the Borneo route, and
// the northern route via the Sulu Sea. Waypoints are approximate.
const TERNATE_ROUTES = [
  {
    n: "Java route",
    col: "#1d4e89",
    pts: [
      [127.4, 0.8],
      [129.9, -4.5, "Banda"],
      [112.65, -7.16],
    ],
  },
  {
    n: "Borneo route",
    col: "#a0522d",
    pts: [
      [127.4, 0.8],
      [119.5, 7.5],
      [114.9, 4.9, "Brunei"],
      [109.2, 12.2],
    ],
  },
  {
    n: "Northern route",
    col: "#6a3d9a",
    pts: [
      [127.4, 0.8],
      [121.0, 6.0, "Sulu Sea"],
      [121.0, 13.0, "Mindoro"],
      [113.26, 23.13],
    ],
  },
];
// One-line realm traits for the picker (the "why" for each line is on Details). Money and food
// words come from the balance sweep.
const INTROS = {
  bali: "An island kingdom.",
  gowa: "The spice emporium.",
  kutai: "The oldest in Indonesia.",
  medang: "Java's great early realm.",
  pajajaran: "The Sundanese homeland.",
  perlak: "The first Islamic sultanate.",
  "raja-ampat": "The last realm to join.",
  srivijaya: "The great early sea empire.",
  "ternate-tidore": "Two rival clove sultanates.",
};
const TRAITS = {
  bali: "The best food.",
  gowa: "The richest voyage to send.",
  kutai: "Start with more than others.",
  medang: "The evenest start.",
  pajajaran: "The most ports of the realms.",
  perlak: "The best initial economy.",
  "raja-ampat": "Four kingdoms in one realm.",
  srivijaya: "The most voyages to send.",
  "ternate-tidore": "Two capitals at the start.",
};
const VOYAGES = {
  srivijaya: [
    {
      name: "a tribute-trade mission to Guangzhou, China",
      to: ["Guangzhou", 113.26, 23.13],
      doc: true,
      routes: [
        {
          n: "To Guangzhou",
          col: "#1d4e89",
          pts: [[null], [108, 3, ""], [109.3, 12], [111, 19], [113.26, 23.13]],
        },
      ],
      days: 365,
      pay: 47,
      stake: { food: 15, prod: 4 },
      line: 8,
    },
    {
      // Kedukan Bukit, 1 May 683: Dapunta Hiyang took boats for the siddhayatra, left Minanga with
      // 20,000 men and 200 chests of supplies, and came to Upang. A Srivijayan voyage the record
      // itself carries, not a route inferred from trade.
      name: "the siddhayatra of 683, upriver to Upang",
      to: ["Upang", 104.75, -2.98],
      doc: true,
      routes: [
        { n: "To Upang", col: "#1d4e89", pts: [[null], [104.75, -2.98]] },
      ],
      days: 30,
      pay: 4,
      stake: { food: 1, prod: 0 },
      line: 1,
    },
    {
      name: "a voyage to Nagapattinam, India, renewing the Nalanda ties",
      to: ["Nagapattinam", 79.84, 10.77],
      routes: [
        {
          n: "To Nagapattinam",
          col: "#a0522d",
          pts: [[null], [101, 3], [95.5, 6], [88, 8.5], [79.84, 10.77]],
        },
      ],
      days: 365,
      pay: 47,
      stake: { food: 15, prod: 4 },
      line: 8,
    },
    {
      name: "a long voyage west toward Madagascar",
      to: ["Madagascar", 47.0, -19.0],
      routes: [
        {
          n: "To Madagascar",
          col: "#6a3d9a",
          pts: [[null], [105.8, -6.5], [95, -12], [70, -15], [47, -19]],
        },
      ],
      days: 540,
      pay: 71,
      stake: { food: 23, prod: 6 },
      line: 11,
      hypo: true,
    },
    // Hypothesized (Irvan, 6 Dec 2026): every direction offered; no record east or south.
    {
      name: "a long voyage east to the Spice Islands",
      to: ["the Spice Islands", 128.0, 0.0],
      routes: [
        {
          n: "To the Spice Islands",
          col: "#6a3d9a",
          pts: [[null], [110, -2], [118, -2], [124, -1], [128, 0]],
        },
      ],
      days: 480,
      pay: 61,
      stake: { food: 20, prod: 5 },
      line: 10,
      hypo: true,
    },
    {
      name: "a long voyage south into the open ocean",
      to: ["the open ocean", 108.0, -12.0],
      routes: [
        {
          n: "To the open ocean",
          col: "#6a3d9a",
          pts: [[null], [106, -7], [107, -10], [108, -12]],
        },
      ],
      days: 300,
      pay: 38,
      stake: { food: 13, prod: 3 },
      line: 6,
      hypo: true,
    },
  ],
  // The Medang line's Majapahit chapter (succ text, from 1293). The Ming missions are gated by
  // their documented years so they cannot sail centuries early.
  medang: [
    {
      name: "a tribute mission to Nanjing, the Ming capital",
      to: ["Nanjing", 118.8, 32.06],
      doc: true,
      from: 1368,
      routes: [
        {
          n: "To Nanjing",
          col: "#2e7d32",
          pts: [
            [null],
            [110, -4],
            [109, 6],
            [114, 16],
            [118, 24],
            [118.8, 32.06],
          ],
        },
      ],
      days: 730,
      pay: 90,
      stake: { food: 30, prod: 8 },
      line: 15,
    },
    // The fifth treasure-fleet voyage (1417-1419) called at Java, then reached Mogadishu,
    // Brava and Malindi on the East African coast (Mills, Ying-yai Sheng-lan; Duyvendak).
    {
      name: "a voyage west to Malindi, East Africa, with the Ming treasure fleets",
      to: ["Malindi", 40.12, -3.22],
      doc: true,
      from: 1417,
      routes: [
        {
          n: "To Malindi",
          col: "#c25e10",
          pts: [
            [null],
            [105.8, -6.5],
            [99, 2],
            [95.5, 6],
            [80.5, 7.5],
            [59, 4],
            [46.5, -1.5],
            [40.12, -3.22],
          ],
        },
      ],
      days: 730,
      pay: 90,
      stake: { food: 30, prod: 8 },
      line: 15,
    },
    // Hypothesized (Irvan, 6 Dec 2026): every direction offered; no record east or south.
    {
      name: "a long voyage east to the Spice Islands",
      to: ["the Spice Islands", 128.0, 0.0],
      routes: [
        {
          n: "To the Spice Islands",
          col: "#6a3d9a",
          pts: [[null], [115, -7], [121, -5], [126, -2], [128, 0]],
        },
      ],
      days: 480,
      pay: 61,
      stake: { food: 20, prod: 5 },
      line: 10,
      hypo: true,
    },
    {
      name: "a long voyage south into the open ocean",
      to: ["the open ocean", 112.0, -14.0],
      routes: [
        {
          n: "To the open ocean",
          col: "#6a3d9a",
          pts: [[null], [111, -10], [112, -12], [112, -14]],
        },
      ],
      days: 270,
      pay: 34,
      stake: { food: 11, prod: 3 },
      line: 6,
      hypo: true,
    },
  ],
  // No documented Pajajaran voyages; all four directions hypothesized (Irvan, 6 Dec 2026).
  pajajaran: [
    {
      name: "a long voyage north toward China",
      to: ["Guangzhou", 113.26, 23.13],
      routes: [
        {
          n: "To Guangzhou",
          col: "#6a3d9a",
          pts: [[null], [108, -2], [110, 6], [112, 15], [113.26, 23.13]],
        },
      ],
      days: 540,
      pay: 69,
      stake: { food: 23, prod: 6 },
      line: 11,
      hypo: true,
    },
    {
      name: "a long voyage east to the Spice Islands",
      to: ["the Spice Islands", 128.0, 0.0],
      routes: [
        {
          n: "To the Spice Islands",
          col: "#6a3d9a",
          pts: [[null], [111, -6], [118, -4], [124, -2], [128, 0]],
        },
      ],
      days: 480,
      pay: 61,
      stake: { food: 20, prod: 5 },
      line: 10,
      hypo: true,
    },
    {
      name: "a long voyage south into the open ocean",
      to: ["the open ocean", 107.0, -14.0],
      routes: [
        {
          n: "To the open ocean",
          col: "#6a3d9a",
          pts: [[null], [107, -9], [107, -12], [107, -14]],
        },
      ],
      days: 270,
      pay: 34,
      stake: { food: 11, prod: 3 },
      line: 6,
      hypo: true,
    },
    {
      name: "a long voyage west toward India",
      to: ["Nagapattinam", 79.84, 10.77],
      routes: [
        {
          n: "To Nagapattinam",
          col: "#6a3d9a",
          pts: [[null], [104, -6], [96, -3], [88, 3], [82, 8], [79.84, 10.77]],
        },
      ],
      days: 540,
      pay: 69,
      stake: { food: 23, prod: 6 },
      line: 11,
      hypo: true,
    },
  ],
  // No documented Bali voyages; all four directions hypothesized (Irvan, 6 Dec 2026).
  bali: [
    {
      name: "a long voyage north toward Luzon",
      to: ["Luzon", 121.0, 14.6],
      routes: [
        {
          n: "To Luzon",
          col: "#6a3d9a",
          pts: [[null], [117, -4], [119, 3], [120, 9], [121, 14.6]],
        },
      ],
      days: 540,
      pay: 69,
      stake: { food: 23, prod: 6 },
      line: 11,
      hypo: true,
    },
    {
      name: "a long voyage east to the Spice Islands",
      to: ["the Spice Islands", 128.0, 0.0],
      routes: [
        {
          n: "To the Spice Islands",
          col: "#6a3d9a",
          pts: [[null], [119, -7], [123, -4], [127, -1], [128, 0]],
        },
      ],
      days: 420,
      pay: 53,
      stake: { food: 18, prod: 4 },
      line: 9,
      hypo: true,
    },
    {
      name: "a long voyage south into the open ocean",
      to: ["the open ocean", 115.0, -16.0],
      routes: [
        {
          n: "To the open ocean",
          col: "#6a3d9a",
          pts: [[null], [115, -11], [115, -14], [115, -16]],
        },
      ],
      days: 240,
      pay: 30,
      stake: { food: 10, prod: 3 },
      line: 5,
      hypo: true,
    },
    {
      name: "a long voyage west toward India",
      to: ["Nagapattinam", 79.84, 10.77],
      routes: [
        {
          n: "To Nagapattinam",
          col: "#6a3d9a",
          pts: [
            [null],
            [110, -8],
            [102, -6],
            [94, -2],
            [86, 4],
            [79.84, 10.77],
          ],
        },
      ],
      days: 600,
      pay: 77,
      stake: { food: 25, prod: 6 },
      line: 13,
      hypo: true,
    },
  ],
  // No documented Kutai voyages; the west is the Borneo interior, no sea. North, east
  // and south hypothesized (Irvan, 6 Dec 2026).
  kutai: [
    {
      name: "a long voyage north toward Luzon",
      to: ["Luzon", 121.0, 14.6],
      routes: [
        {
          n: "To Luzon",
          col: "#6a3d9a",
          pts: [[null], [118, 5], [119.5, 10], [121, 14.6]],
        },
      ],
      days: 540,
      pay: 68,
      stake: { food: 23, prod: 6 },
      line: 11,
      hypo: true,
    },
    {
      name: "a long voyage east to the Spice Islands",
      to: ["the Spice Islands", 128.0, 0.0],
      routes: [
        {
          n: "To the Spice Islands",
          col: "#6a3d9a",
          pts: [[null], [121, 0], [125, 0], [128, 0]],
        },
      ],
      days: 420,
      pay: 53,
      stake: { food: 18, prod: 4 },
      line: 9,
      hypo: true,
    },
    {
      name: "a long voyage south to the Australian coast",
      to: ["the Australian coast", 132.0, -11.0],
      routes: [
        {
          n: "To the Australian coast",
          col: "#6a3d9a",
          pts: [[null], [120, -5], [125, -8], [129, -10], [132, -11]],
        },
      ],
      days: 480,
      pay: 61,
      stake: { food: 20, prod: 5 },
      line: 10,
      hypo: true,
    },
    // Two legs, his pick (6 Dec 2026: "landlocked can go through land first then continue on
    // river/sea?" - "want it"): up the Mahakam basin and across, then sail on to India. The
    // Mahakam was a real travel corridor: the Yupa stones stand upriver at Muara Kaman.
    {
      name: "a long expedition west, up the Mahakam and on to India",
      to: ["Nagapattinam", 79.84, 10.77],
      routes: [
        {
          n: "Overland, then to Nagapattinam",
          col: "#6a3d9a",
          pts: [
            [null],
            [114, -1],
            [110, -2],
            [100, -4],
            [88, 2],
            [82, 8],
            [79.84, 10.77],
          ],
        },
      ],
      days: 660,
      pay: 85,
      stake: { food: 28, prod: 7 },
      line: 14,
      hypo: true,
    },
  ],
  gowa: [
    // The industry Irvan picked (24 Dec 2026): the Macassan trepang fleets at Marege' from about
    // 1750 to 1906 (Macknight, The Voyage to Marege', 1976). A fleet that reprovisions at
    // Selayar, Flores, Alor and Kisar sails again each time it comes home, so this voyage repeats
    // and never leaves the record. It pays 100 a run, the one figure above the scale's cap of 90,
    // so "The richest voyage to send." holds on every trip. Its stake is the light one the scale
    // gives, and it carries no line to fall below: a reprovisioning industry does not lose the
    // fleet to a bad season.
    {
      name: "a trepang voyage to Marege', the northern Australian coast",
      to: ["Marege'", 134.0, -12.5],
      doc: true,
      routes: [
        {
          n: "To Marege'",
          col: "#b3261e",
          pts: [[null], [124, -9], [130, -11.5], [134, -12.5]],
        },
      ],
      days: 480,
      // The industry runs from 1750, the date the realm's own note and Macknight give, so the
      // voyage cannot sail in the sultanate's own life or in the century after Bungaya (Irvan,
      // 24 Dec 2026).
      from: 1750,
      // Flat 100 a run (Irvan, 24 Dec 2026): the scale caps every other voyage at 90, so this is
      // the one figure above the table, and it is the same figure on every trip.
      pay: 100,
      stake: { food: 20, prod: 5 },
      repeat: true,
    },
    {
      // Documented: Makassar's trade with Malacca is in the record, and the two long voyages
      // below are the ones with no record behind them.
      name: "a Makassar trading run to Malacca",
      to: ["Malacca", 102.25, 2.19],
      doc: true,
      days: 270,
      routes: [
        {
          n: "To Malacca",
          col: "#1d4e89",
          pts: [[null], [115, -3.5], [106, -3.5], [103.5, 1.5], [102.25, 2.19]],
        },
      ],
      pay: 35,
      stake: { food: 11, prod: 3 },
      line: 6,
    },
    // Hypothesized (Irvan, 6 Dec 2026): same frame as the Ternate east voyage.
    {
      name: "a long voyage east into the open Pacific",
      to: ["the open Pacific", 150.0, -2.0],
      routes: [
        {
          n: "To the open Pacific",
          col: "#6a3d9a",
          pts: [[null], [124, -4], [129, -3], [136, -2], [143, -2], [150, -2]],
        },
      ],
      days: 600,
      pay: 77,
      stake: { food: 25, prod: 6 },
      line: 13,
      hypo: true,
    },
    // Hypothesized (Irvan, 6 Dec 2026): every direction offered; no record north.
    {
      name: "a long voyage north toward Luzon",
      to: ["Luzon", 121.0, 14.6],
      routes: [
        {
          n: "To Luzon",
          col: "#6a3d9a",
          pts: [[null], [119.5, 0], [120.5, 8], [121, 14.6]],
        },
      ],
      days: 540,
      pay: 69,
      stake: { food: 23, prod: 6 },
      line: 11,
      hypo: true,
    },
  ],
  "raja-ampat": [
    // Hypothesized (Irvan, 6 Dec 2026): same frame as the Ternate east voyage.
    {
      name: "a long voyage east into the open Pacific",
      to: ["the open Pacific", 150.0, -2.0],
      routes: [
        {
          n: "To the open Pacific",
          col: "#6a3d9a",
          pts: [[null], [133, -0.5], [138, -1], [144, -1.5], [150, -2]],
        },
      ],
      days: 480,
      pay: 61,
      stake: { food: 20, prod: 5 },
      line: 10,
      hypo: true,
    },
    // Documented tie without a dated voyage: the Four Kings under Ternate and Tidore.
    {
      name: "a run west to the spice markets of Ternate",
      to: ["Ternate", 127.4, 0.8],
      routes: [
        {
          n: "To Ternate",
          col: "#a0522d",
          pts: [[null], [129, 0.2], [127.4, 0.8]],
        },
      ],
      days: 120,
      pay: 15,
      stake: { food: 5, prod: 1 },
      line: 3,
    },
    // Hypothesized (Irvan, 6 Dec 2026): every direction offered; no record north or south.
    {
      name: "a long voyage north into the open Pacific",
      to: ["the open Pacific", 135.0, 8.0],
      routes: [
        {
          n: "To the open Pacific",
          col: "#6a3d9a",
          pts: [[null], [132, 3], [134, 6], [135, 8]],
        },
      ],
      days: 420,
      pay: 53,
      stake: { food: 18, prod: 4 },
      line: 9,
      hypo: true,
    },
    {
      name: "a long voyage south into the Arafura Sea",
      to: ["the Arafura Sea", 137.0, -7.0],
      routes: [
        {
          n: "To the Arafura Sea",
          col: "#6a3d9a",
          pts: [[null], [133, -2], [135, -5], [137, -7]],
        },
      ],
      days: 300,
      pay: 38,
      stake: { food: 13, prod: 3 },
      line: 6,
      hypo: true,
    },
  ],
  "ternate-tidore": [
    {
      name: "a clove run to Gresik, along the Java route",
      to: ["Gresik", 112.65, -7.16],
      routes: TERNATE_ROUTES,
      days: 365,
      pay: 47,
      stake: { food: 15, prod: 4 },
      line: 8,
    },
    // Hypothesized, Irvan's pick (6 Dec 2026): no documented voyage east of Papua; same frame as
    // Madagascar (hypo tag, alternative timeline, +60 drift).
    {
      name: "a long voyage east into the open Pacific",
      to: ["the open Pacific", 150.0, -2.0],
      routes: [
        {
          n: "To the open Pacific",
          col: "#6a3d9a",
          pts: [[null], [129.5, 0.5], [136, 0], [143, -1], [150, -2]],
        },
      ],
      days: 540,
      pay: 69,
      stake: { food: 23, prod: 6 },
      line: 11,
      hypo: true,
    },
    // The Sulu Sea ran between the Moluccas and China (Ptak, cited on Details).
    {
      name: "a trading run north to China, along the Sulu Sea route",
      to: ["Guangzhou", 113.26, 23.13],
      routes: [
        {
          n: "To Guangzhou",
          col: "#a0522d",
          pts: [[null], [124, 6], [120, 11], [116, 16], [113.26, 23.13]],
        },
      ],
      days: 540,
      pay: 69,
      stake: { food: 23, prod: 6 },
      line: 11,
    },
    // Hypothesized (Irvan, 6 Dec 2026): every direction offered; no record south.
    {
      name: "a long voyage south to the Australian coast",
      to: ["the Australian coast", 132.0, -11.0],
      routes: [
        {
          n: "To the Australian coast",
          col: "#6a3d9a",
          pts: [[null], [128, -3], [130, -7], [132, -11]],
        },
      ],
      days: 480,
      pay: 61,
      stake: { food: 20, prod: 5 },
      line: 10,
      hypo: true,
    },
  ],
  perlak: [
    {
      name: "a trading run to Malacca, in the strait traffic",
      to: ["Malacca", 102.25, 2.19],
      days: 240,
      routes: [
        {
          n: "To Malacca",
          col: "#a0522d",
          pts: [[null], [99.5, 4], [102.25, 2.19]],
        },
      ],
      pay: 30,
      stake: { food: 10, prod: 3 },
      line: 5,
    },
    // Ibn Battuta's pattern: Pasai sat on the Coromandel run across the strait.
    {
      name: "a trading run west to the Coromandel coast",
      to: ["Nagapattinam", 79.84, 10.77],
      routes: [
        {
          n: "To Nagapattinam",
          col: "#a0522d",
          pts: [[null], [94, 6], [86, 7], [79.84, 10.77]],
        },
      ],
      days: 270,
      pay: 35,
      stake: { food: 11, prod: 3 },
      line: 6,
    },
    // Hypothesized (Irvan, 6 Dec 2026): the south is the Sumatra interior, no sea.
    {
      name: "a long voyage north into the Bay of Bengal",
      to: ["the Bay of Bengal", 90.0, 15.0],
      routes: [
        {
          n: "To the Bay of Bengal",
          col: "#6a3d9a",
          pts: [[null], [96, 9], [93, 12], [90, 15]],
        },
      ],
      days: 300,
      pay: 38,
      stake: { food: 13, prod: 3 },
      line: 6,
      hypo: true,
    },
    // Two legs, his pick (6 Dec 2026, same steer as Kutai's west): down Sumatra's rivers to
    // the west coast, then into the open Indian Ocean. Sumatra's rivers were the corridors.
    {
      name: "a long expedition south, down the rivers and into the open ocean",
      to: ["the open ocean", 100.0, -12.0],
      routes: [
        {
          n: "Downriver, then to the open ocean",
          col: "#6a3d9a",
          pts: [[null], [97, 2], [99, -2], [100, -7], [100, -12]],
        },
      ],
      days: 420,
      pay: 53,
      stake: { food: 18, prod: 4 },
      line: 9,
      hypo: true,
    },
  ],
};
const SPEED = {
  horse: 30,
  train: 500,
  car: 450,
  ship: 150,
  river: 60,
  steam: 450,
  plane: 10000,
};
// Each mix holds one vehicle, so the pick is fixed: no random draw.
function pick(mix) {
  return mix[0][0];
}
// Vehicles follow the Expedition Design review (Irvan's picks, 3 Dec 2026): by date, never random.
// Land is horse. Trains run on the rail layer and cars on the road layer (data-rail.js,
// sim-move.js).
// Cars from 1924: the earliest figure found for private cars in the Indies (539 imported in 1924).
const CAR_FROM = 1924;
function landMix(t) {
  return [["horse", 1]];
}
// Water: sailing ship before 1891 (KPM steamships), steamship from 1891, plane from 1948.
function seaMix(t) {
  return t < 1891 ? [["ship", 1]] : t < 1948 ? [["steam", 1]] : [["plane", 1]];
}
// Monsoon sailing (v1.3.22). Months from the monsoon source on Details: the northeast monsoon
// runs about November to March (winds blow toward the southwest), the southwest monsoon about
// May to September (toward the northeast); April and October are transition months with light,
// variable winds. Behaviour follows the Oceania seafaring simulations (Montenegro et al., PNAS
// 2016): with the wind is fast, against it is slow, and crews waited for the turn. The factors
// are design settings, labelled on Details.
function monsoon(t) {
  const m = Math.floor((((t % 1) + 1) % 1) * 12); // 0 = January
  if (m >= 10 || m <= 2) return { v: [-1, -1], name: "northeast monsoon" };
  if (m >= 4 && m <= 8) return { v: [1, 1], name: "southwest monsoon" };
  return { v: [0, 0], name: "light and variable winds" };
}
function windSail(t, dLon, dLat) {
  const w = monsoon(t);
  const len = Math.hypot(dLon, dLat) || 1;
  const dot = ((w.v[0] * dLon) / len + (w.v[1] * dLat) / len) / Math.SQRT2;
  if (dot > 0.25)
    return { f: 0.85, note: "the " + w.name + " is with the ship" };
  if (dot < -0.25)
    return { f: 1.25, note: "the " + w.name + " is against the ship" };
  return { f: 1, note: w.name };
}
// Wind on a voyage's outward leg, from the home port toward the destination.
// A voyage's stake: the stores and gear that go aboard before the ships sail (Irvan, 23 Dec
// 2026). A voyage without one costs nothing up front, which is every voyage but the Marege' run.
function voyageStake(v) {
  const s = v.stake || {};
  return { food: s.food || 0, prod: s.prod || 0 };
}
// Putting a voyage to sea: the stake goes aboard, the expedition is recorded, and the documented
// path and the offered one do it the same way. Returns the stake that was taken.
function sailVoyage(v, wnd, pay, hypo) {
  const st = voyageStake(v);
  G.food = Math.max(0, G.food - st.food);
  G.prod = Math.max(0, G.prod - st.prod);
  G.exp = {
    type: "trade",
    name: v.name,
    t0: G.t,
    dueT: G.t + (v.days * wnd.f) / 365.25,
    pay: pay,
    hypo: !!hypo,
    line: v.line == null ? null : v.line,
    route: v.routes && v.routes[0] ? v.routes[0].pts : null,
  };
  return st;
}
// When a repeating voyage last sailed: -1e9 for never, so a first run is always out of cooldown.
function lastRepeat(name) {
  return G.repAt && G.repAt[name] != null ? G.repAt[name] : -1e9;
}
// Whether the realm can put the stake aboard: the voyage waits on the record until it can.
function voyageStakeOk(v) {
  const s = voyageStake(v);
  return G.food >= s.food && G.prod >= s.prod;
}
// What the card says about the stake, and what it says about the line the stores must stay above
// while the ships are away. Both are read off the voyage's own data, never typed into the card.
function stakeText(v) {
  const s = voyageStake(v),
    parts = [];
  if (s.food) parts.push(s.food + " food");
  if (s.prod) parts.push(s.prod + " production");
  if (!parts.length) return "";
  return "The fleet takes " + parts.join(" and ") + " aboard before it sails. ";
}
function lineText(v) {
  if (v.line == null) return "";
  return (
    " If the realm's stores fall below " +
    v.line +
    " food while the ships are away, the voyage is lost."
  );
}
function voyageWind(v) {
  const o =
    G.cities.length && G.cities[0].hex != null ? hexLL(G.cities[0].hex) : null;
  if (!o || !v.to) return { f: 1, note: "light and variable winds" };
  // Steam (from 1891, the KPM ships) keeps a timetable: the monsoon no longer rules the run.
  if (G.t >= 1891) return { f: 1, note: "no wind to wait for" };
  return windSail(G.t, v.to[1] - o[0], v.to[2] - o[1]);
}
