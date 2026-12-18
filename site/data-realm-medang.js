// bendang rules core: world data, realm: Medang. Pure move, no behavior change.
KINGDOMS.push({
  id: "medang",
  name: "Medang",
  region: "java",
  year: 732,
  hex: 1445,
  cap: "Medang",
  color: "#8a3b12",
  lab: [0, 3.4],
  note:
    "Medang, the older Mataram kingdom of Java (before the " +
    "sultanate of the same name)",
  end: {
    y: 1042,
    text:
      "1042: Airlangga divides the realm between his heirs into " +
      "Janggala and Panjalu (Kediri). The single Medang kingdom " +
      "ends; the Javanese line of rulers carries on through Kediri.",
  },
  succ: [
    {
      y: 1042,
      name: "Kediri",
      text:
        "The line of rulers carries on as Kediri, the southern half " +
        "of Airlangga's divided realm.",
    },
    {
      y: 1222,
      name: "Singhasari",
      id: "singhasari",
      text:
        "1222: Ken Arok of Singhasari takes Kediri; the line of " +
        "rulers carries on as Singhasari.",
    },
    {
      y: 1293,
      name: "Majapahit",
      id: "majapahit",
      text:
        "1293: Raden Wijaya, a prince of the Singhasari dynasty, " +
        "founds Majapahit after the Mongol landing; the line of " +
        "rulers carries on as Majapahit.",
    },
    {
      y: 1527,
      name: "Demak",
      id: "demak",
      text:
        "The coastal ports carry the Javanese line of rulers on as " +
        "Demak, the rising power of the north coast.",
    },
    {
      y: 1568,
      name: "Pajang",
      id: "pajang",
      text:
        "The line of rulers carries on at Pajang, where Jaka Tingkir " +
        "rules as Sultan Hadiwijaya.",
    },
    {
      y: 1586,
      name: "Mataram Sultanate",
      id: "mataram-sultanate",
      text:
        "The line of rulers carries on as the Mataram Sultanate, " +
        "which rises from Pajang's former vassal.",
    },
    {
      y: 1755,
      name: "Surakarta and Yogyakarta",
      text: "The line of rulers carries on as Surakarta and Yogyakarta.",
    },
  ],
  notes: [
    [
      dateT(929, 1, 1),
      "~929: Mpu Sindok moves the royal centre from Central to " +
        "East Java; his dynasty's copper-plate charters follow from " +
        "the east.",
    ],
    [
      dateT(1016, 1, 1),
      "1016-1017: the court is destroyed, the pralaya that " +
        "Airlangga's Pucangan inscription later recalls; Airlangga " +
        "escapes and will rebuild the realm.",
    ],
    [
      dateT(1945, 8, 19),
      "19 Aug 1945: the President confirms the Sultan of " +
        "Yogyakarta and Paku Alam VIII in their seats.",
    ],
    [
      dateT(1945, 9, 5),
      "5 Sep 1945: the Sultan and Paku Alam VIII declare their " +
        "lands special regions of the Republic.",
    ],
    [
      dateT(1949, 6, 30),
      "1949: Dutch troops withdraw from Yogyakarta by mid-year.",
    ],
    [
      dateT(1949, 12, 27),
      "27 Dec 1949: sovereignty is transferred, and Yogyakarta's " +
        "years as the Republic's capital end.",
    ],
    [
      dateT(1950, 3, 31),
      "March 1950: Act 3 of 1950 of the Republic of Indonesia " +
        "forms the Special Region of Yogyakarta as a province.",
    ],
    [
      dateT(2012, 12, 31),
      "2012: Act 13 of 2012, an Act of Parliament, sets out " +
        "Yogyakarta's special status, resting on the Sultanate's and " +
        "Pakualaman's part in the Republic's founding.",
    ],
  ],
  cities: [
    "Medang",
    "Poh Pitu",
    "Tamwlang",
    "Watugaluh",
    "Wwatan",
    "Hujung Galuh",
  ],
  late: [{ y: 1019, name: "Kahuripan", text: "1019: Kahuripan is founded." }],
  sites: {
    Medang: 1445,
    Kahuripan: [112.45, -7.45],
    Tamwlang: 1444,
    Watugaluh: 1730,
    Wwatan: 1395,
    "Hujung Galuh": 1823,
    "Poh Pitu": 1701,
  },
});
