// bendang rules core: world data, realm: Mataram Sultanate. Pure move, no behavior change.
KINGDOMS.push({
  id: "mataram-sultanate",
  name: "Mataram Sultanate",
  nostart: true,
  region: "java",
  year: 1584,
  hex: 1422,
  cap: "Kota Gede",
  color: "#7b1fa2",
  note:
    "The Islamic Mataram Sultanate, 1584 to 1755. Not the older " +
    "Mataram of Medang.",
  end: {
    y: 1755,
    text:
      "13 Feb 1755: the Treaty of Giyanti divides the Mataram " +
      "Sultanate into the Surakarta Sunanate and the Yogyakarta " +
      "Sultanate, with Pangeran Mangkubumi recognized as the " +
      "Sultan of Yogyakarta.",
  },
  succ: [
    {
      y: 1755,
      name: "Surakarta and Yogyakarta",
      text: "The line of rulers carries on as Surakarta and Yogyakarta.",
      src:
        "the Treaty of Giyanti, 13 February 1755, dividing Mataram between " +
        "Pakubuwono III and Hamengkubuwono I",
    },
  ],
  notes: [
    [
      dateT(1613, 1, 1),
      "1613 to 1645: the reign of Sultan Agung, when the Mataram " +
        "Sultanate reaches its greatest extent.",
    ],
  ],
  cities: ["Kota Gede"],
  late: [
    { y: 1680, name: "Kartasura", text: "1680: the court moves to Kartasura." },
  ],
  sites: { "Kota Gede": 1422, Kartasura: 1471 },
});
