// bendang rules core: world data, realm: Singhasari. Pure move, no behavior change.
KINGDOMS.push({
  id: "singhasari",
  name: "Singhasari",
  nostart: true,
  region: "java",
  year: 1222,
  hex: 1826,
  cap: "Singhasari",
  color: "#3f51b5",
  note: "Ken Arok's kingdom at Tumapel, East Java, 13th century",
  end: {
    y: 1292,
    text:
      "1292: Jayakatwang of Kediri strikes; Kertanegara falls and " +
      "Singhasari collapses. A prince of the dynasty, Raden " +
      "Wijaya, survives in the east.",
  },
  succ: [
    {
      y: 1293,
      name: "Majapahit",
      id: "majapahit",
      text:
        "1293: Raden Wijaya turns the Mongol landing against " +
        "Jayakatwang and founds Majapahit; the line of rulers " +
        "carries on as Majapahit.",
      src:
        "Raden Wijaya founding Majapahit after the Mongol landing in 1293 " +
        "(Nagarakretagama; Pararaton)",
    },
  ],
  notes: [
    [
      dateT(1275, 1, 1),
      "1275: Kertanegara sends the Pamalayu expedition across the " +
        "strait toward Melayu in Sumatra.",
    ],
    [dateT(1284, 1, 1), "1284: Singhasari's reach extends to Bali."],
    [
      dateT(1293, 3, 1),
      "1293: a Yuan fleet lands at Tuban to punish Kertanegara, " +
        "and finds Singhasari already fallen.",
    ],
  ],
  cities: ["Singhasari", "Tumapel", "Ganter", "Tuban"],
  sites: {
    Singhasari: 1826,
    Tumapel: 1826,
    Ganter: [112.75, -8.0],
    Tuban: 1696,
  },
});
