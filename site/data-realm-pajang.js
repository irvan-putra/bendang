// bendang rules core: world data, realm: Pajang. Pure move, no behavior change.
KINGDOMS.push({
  id: "pajang",
  name: "Pajang",
  nostart: true,
  region: "java",
  year: 1568,
  hex: 1500,
  cap: "Pajang",
  color: "#6d4c41",
  note: "inland sultanate of Java, carrying Demak's line of rulers",
  end: {
    y: 1586,
    text:
      "1586: the Mataram Sultanate, once Pajang's vassal, takes " +
      "over under Panembahan Senapati; Pajang's kingdom ends.",
  },
  succ: [
    {
      y: 1586,
      name: "Mataram Sultanate",
      id: "mataram-sultanate",
      text:
        "The line of rulers carries on as the Mataram Sultanate, " +
        "which rises from Pajang's former vassal.",
      src:
        "Mataram rising out of Pajang's former vassalage as Pajang's span " +
        "closes in 1586, as the sultanate's own histories date its founding " +
        "(https://en.wikipedia.org/wiki/Mataram_Sultanate; kompas.com, " +
        "20 February 2023)",
    },
  ],
  notes: [],
  cities: ["Pajang"],
  sites: { Pajang: 1500 },
});
