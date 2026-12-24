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
      src: "the division of Airlangga's realm in 1042, as the Javanese chronicles and the Nagarakretagama have it",
    },
    {
      y: 1222,
      name: "Singhasari",
      id: "singhasari",
      text:
        "1222: Ken Arok of Singhasari takes Kediri; the line of " +
        "rulers carries on as Singhasari.",
      src: "Ken Arok's victory at Ganter in 1222 and the founding of Singhasari (Pararaton; https://en.wikipedia.org/wiki/Ken_Arok)",
    },
    {
      y: 1293,
      name: "Majapahit",
      id: "majapahit",
      text:
        "1293: Raden Wijaya, a prince of the Singhasari dynasty, " +
        "founds Majapahit after the Mongol landing; the line of " +
        "rulers carries on as Majapahit.",
      src: "Raden Wijaya founding Majapahit after the Mongol landing in 1293 (Nagarakretagama; Pararaton)",
    },
    {
      y: 1527,
      name: "Demak",
      id: "demak",
      text:
        "The coastal ports carry the Javanese line of rulers on as " +
        "Demak, the rising power of the north coast.",
      src: "Demak's rise on the north coast and its taking of the old Majapahit lands in the 1520s (https://en.wikipedia.org/wiki/Demak_Sultanate)",
    },
    {
      y: 1568,
      name: "Pajang",
      id: "pajang",
      text:
        "The line of rulers carries on at Pajang, where Jaka Tingkir " +
        "rules as Sultan Hadiwijaya.",
      src: "Jaka Tingkir ruling at Pajang as Sultan Hadiwijaya, 1568 to 1583 (https://en.wikipedia.org/wiki/Kingdom_of_Pajang)",
    },
    {
      y: 1586,
      name: "Mataram Sultanate",
      id: "mataram-sultanate",
      text:
        "The line of rulers carries on as the Mataram Sultanate, " +
        "which rises from Pajang's former vassal.",
      src:
        "Mataram rising out of Pajang's former vassalage as Pajang's span closes in 1586, " +
        "as the sultanate's own histories date its founding " +
        "(https://en.wikipedia.org/wiki/Mataram_Sultanate; kompas.com, 20 February 2023)",
    },
    {
      y: 1755,
      name: "Surakarta and Yogyakarta",
      text: "The line of rulers carries on as Surakarta and Yogyakarta.",
      src: "the Treaty of Giyanti, 13 February 1755, dividing Mataram between Pakubuwono III and Hamengkubuwono I",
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
  // The six links after Kediri fire from the year loop, which flips the header. Each is asked as
  // a card too, reading its words and its source from the successor entry itself, so a player who
  // never opens the card still sees the change in the bar and the two can never disagree.
  status: [
    {
      id: "md1222",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1222, 1, 1),
      succ: 1,
      label: "Let the record stand",
    },
    {
      id: "md1293",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1293, 1, 1),
      succ: 2,
      label: "Let the record stand",
    },
    {
      id: "md1527",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1527, 1, 1),
      succ: 3,
      label: "Let the record stand",
    },
    {
      id: "md1568",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1568, 1, 1),
      succ: 4,
      label: "Let the record stand",
    },
    {
      id: "md1586",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1586, 1, 1),
      succ: 5,
      label: "Let the record stand",
    },
    {
      id: "md1755",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1755, 1, 1),
      succ: 6,
      label: "Let the record stand",
    },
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
