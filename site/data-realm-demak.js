// bendang rules core: world data, realm: Demak. Pure move, no behavior change.
KINGDOMS.push({
  id: "demak",
  name: "Demak",
  nostart: true,
  region: "java",
  year: 1478,
  hex: 1468,
  cap: "Demak",
  color: "#455a64",
  note: "first sultanate of Java, on the north coast",
  end: {
    y: 1546,
    text:
      "1546: Sultan Trenggana dies on campaign in the east. " +
      "Succession strife follows; within a generation the court's " +
      "center shifts inland to Pajang.",
  },
  succ: [
    {
      y: 1568,
      name: "Pajang",
      id: "pajang",
      text:
        "The line of rulers carries on at Pajang, where Jaka Tingkir " +
        "rules as Sultan Hadiwijaya.",
      src:
        "Jaka Tingkir ruling at Pajang as Sultan Hadiwijaya from 1568 " +
        "(https://en.wikipedia.org/wiki/Kingdom_of_Pajang)",
    },
  ],
  notes: [
    [
      dateT(1511, 8, 24),
      "1511: the Portuguese take Malacca; the Muslim trade of the " +
        "strait looks to the Javanese and Acehnese ports.",
    ],
    [
      dateT(1521, 1, 1),
      "1521: Pati Unus, Sabrang Lor, leads Demak's fleet against " +
        "the Portuguese in Malacca and falls.",
    ],
    [
      dateT(1527, 6, 22),
      "1527: Demak's forces take Sunda Kelapa from Sunda; the port " +
        "is renamed Jayakarta.",
    ],
  ],
  cities: ["Demak", "Jepara", "Tuban", "Semarang"],
  sites: { Demak: 1468, Jepara: 1466, Semarang: [110.42, -6.97], Tuban: 1696 },
});
