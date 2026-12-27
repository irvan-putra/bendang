// bendang rules core: world data, realm: Pajajaran. Pure move, no behavior change.
KINGDOMS.push({
  id: "pajajaran",
  name: "Pajajaran",
  region: "java",
  // The people whose homeland it is, which the picker's first line names: the Sundanese, whose
  // western Java the realm holds (site/notes/realm-history/#pajajaran).
  people: "Sundanese",
  // What the realm is called before it takes its own name. "Pajajaran" names the reign that united
  // the crowns in 1482; the note calls the realm Sunda up to that point ("Sunda kingdom at Pakuan";
  // "ran from 932 to about 1579"), so before 1482 the header and the pages say Sunda. The realm's
  // id and `name` do not move: they are what a save and a card dependency point at.
  early: { y: 1482, name: "Sunda" },
  // 932: the year the realm's own history note gives the Sundanese kingdom ("ran from 932 to about
  // 1579"). Irvan's decision, 27 December 2026, after the start-year check found the data starting
  // it at 1482: the union of the crowns in 1482 is an event inside the run now, not the start.
  year: 932,
  hex: 1153,
  cap: "Pakuan",
  color: "#5d4037",
  lab: [-4.2, 0.6],
  note: "Sunda kingdom at Pakuan, West Java, under Sri Baduga Maharaja",
  end: {
    y: 1579,
    text:
      "1579: after years of Banten campaigns, Pakuan falls. The " +
      "Sunda kingdom ends; its ports and people pass under Banten.",
  },
  // A union of crowns rather than a handover, from the note: "the two crowns of Sunda and Galuh
  // were held by one ruler" (site/notes/realm-history/#pajajaran). The note dates it to the reign
  // that runs 1482-1521 and gives no single year, so `when` is what a page prints.
  joins: [
    {
      y: 1482,
      when: "1482-1521",
      name: "Galuh",
      text:
        "The two crowns of Sunda and Galuh were held by one ruler in the reign " +
        "that runs from 1482 to 1521, and from that reign the realm takes the name " +
        "Pajajaran; the capital at Pakuan was rebuilt.",
      src:
        'Nina Herlina, "Rekonstruksi Sejarah Kerajaan Sunda", Kabuyutan 3:3 ' +
        "(2024), the union of Sunda and Galuh (site/notes/realm-history/#pajajaran)",
    },
  ],
  // The union as a dated card. The note dates it to the reign that runs 1482-1521 and gives no
  // single year, so the card lands at 1482, the first year of that reign, and its text carries the
  // note's own phrase rather than a year it does not give.
  status: [
    {
      id: "pajajaran1482",
      needs: "record",
      y: dateT(1482, 1, 1),
      join: 0,
      label: "Let the record stand",
    },
  ],
  succ: [
    {
      y: 1579,
      name: "Banten",
      text:
        "The line of rulers carries on under Banten, the sultanate " +
        "that took Pakuan and the western ports.",
      src:
        "Pakuan falling to Banten in 1579, where the realm's span closes " +
        '("Sunda Kingdom", en.wikipedia.org; Nina Herlina, "Rekonstruksi ' +
        'Sejarah Kerajaan Sunda", Kabuyutan 3:3, 2024)',
    },
  ],
  notes: [
    [
      dateT(1522, 8, 21),
      "~1522: Sunda's envoys make a treaty with the Portuguese, " +
        "hoping for a fortress at the Ciliwung's mouth; the padrao " +
        "is raised, but the fortress is never built.",
    ],
    [
      dateT(1619, 1, 1),
      "1619: Governor-General Jan Pieterszoon Coen takes Jayakarta " +
        "for the Dutch; the port is renamed Batavia.",
    ],
    [
      dateT(1961, 12, 31),
      "1961: Presidential Decree 2 of 1961 makes Jakarta a special " +
        "capital region.",
    ],
    [
      dateT(2007, 12, 31),
      "2007: Act 29 of 2007, an Act of Parliament, sets out " +
        "Jakarta as the capital of the Republic.",
    ],
  ],
  cities: [
    "Pakuan",
    "Banten Girang",
    "Cirebon",
    "Sunda Kelapa",
    "Pontang",
    "Cikande",
    "Cimanuk",
  ],
  sites: {
    Pakuan: 1153,
    "Sunda Kelapa": 1151,
    "Banten Girang": [106.15, -6.03],
    Cirebon: [108.56, -6.73],
    Pontang: [106.3, -6.03],
    Cikande: [106.33, -6.2],
    Cimanuk: [108.32, -6.32],
  },
});
