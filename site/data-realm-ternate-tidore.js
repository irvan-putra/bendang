// bendang rules core: world data, realm: Ternate & Tidore. Pure move, no behavior change.
KINGDOMS.push({
  id: "ternate-tidore",
  name: "Ternate & Tidore",
  joinT: 1950.62,
  joinNote:
    "17 August 1950: the federal states dissolve into the " +
    "unitary Republic of Indonesia, and the region joins the " +
    "Republic. The modern era begins.",
  region: "maluku",
  year: 1257,
  hex: 3380,
  cap: "Ternate",
  caps: ["Ternate", "Tidore"],
  color: "#6a3d9a",
  note:
    "two rival clove sultanates sharing the Moluccan spice " +
    "islands, medieval era",
  end: {
    y: 1683,
    text:
      "1663: the Company draws Tidore into its sphere; 1683: " +
      "Ternate signs a treaty and becomes its vassal. The " +
      "independent clove trade of the twin sultanates ends.",
  },
  notes: [
    [
      1325,
      "Tradition holds that in the 1320s the kings of Maluku meet " +
        "on Moti Island and bind their realms into one brotherhood, " +
        "the Jazirat al-Muluk, with Jailolo named first among them.",
    ],
    [
      dateT(1495, 1, 1),
      "~1490s: Tidore's ninth king, Sultan Jamaluddin, makes Islam " +
        "the state religion; by tradition his reach extends to Gebe " +
        "and the forest products of the Raja Ampat islands.",
    ],
    [
      dateT(1512, 1, 1),
      "1512: the Portuguese, newly arrived in the Moluccas, are " +
        "taken in by Sultan Bayan Sirrullah of Ternate, who sees in " +
        "them a powerful friend; work on their Ternate fortress " +
        "begins in 1522.",
    ],
    [
      dateT(1521, 11, 8),
      "November 1521: the survivors of the Magellan expedition " +
        "anchor at Tidore and load cloves; Pigafetta's account " +
        "brings the clove islands into Europe's record. Tidore looks " +
        "to Spain, as Ternate has to Portugal since 1512: the old " +
        "rivalry now has European backers on both sides.",
    ],
    [
      1570,
      "1570: the Portuguese murder Sultan Hairun of Ternate; his " +
        "son Baabullah swears to drive them from the clove islands.",
    ],
    [
      dateT(1606, 1, 1),
      "1606: a Spanish fleet from Manila takes Ternate's fortress " +
        "and carries Sultan Said Berkat into exile in Manila.",
    ],
    [
      dateT(1607, 1, 1),
      "1607: the Dutch return to Ternate and build Fort Malayo " +
        "with Ternatan help; the clove islands now split between " +
        "Spain with Tidore and the Dutch with Ternate.",
    ],
    [
      dateT(1575, 1, 1),
      "1575: Sultan Babullah's men take the Portuguese fortress on " +
        "Ternate; the Portuguese withdraw to Tidore and Ambon.",
    ],
    [
      dateT(1824, 5, 27),
      "27 May 1824: the Netherlands and Tidore sign a treaty " +
        "binding the sultanate's outer tributaries to colonial " +
        "consent.",
    ],
    [
      dateT(1901, 1, 1),
      "1901: the sultan cedes South New Guinea to the Netherlands; " +
        "Tidore's old eastern sphere slips away.",
    ],
  ],
  cities: ["Ternate", "Tidore", "Jailolo", "Bacan", "Waigeo"],
  sites: {
    Ternate: 3380,
    Tidore: 3387,
    Jailolo: 3379,
    Bacan: 3389,
    Waigeo: 3500,
  },
});
