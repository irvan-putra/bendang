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
  // Clove country, which the picker's first line names: the two sultanates' islands were the
  // world's clove source (site/notes/realm-history-ternate-tidore/).
  spice: "clove",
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
  // Same shape as Gowa's: the treaty took the sovereignty, not the courts, so the player is asked
  // the change rather than told the realm ended (Irvan, 24 Dec 2026).
  vassal: {
    y: dateT(1683, 7, 17),
    text:
      "1663: the Company draws Tidore into its sphere. 17 July 1683: a new " +
      "treaty abrogates Ternate's standing as a sovereign state and makes " +
      "the sultan the Company's vassal; he keeps the throne, and the " +
      "independent clove trade of the twin sultanates ends.",
    src:
      "Sibori Amsterdam (the treaty of 17 July 1683), and De Clercq, " +
      "Bijdragen tot de kennis der Residentie Ternate",
    accept: "Sign the record as it stands",
  },
  // The treaty took the sovereignty, not the courts: Ternate's sultan kept his throne under it
  // (Sibori Amsterdam reigned on to 1690, then his brother Toloko), and Tidore's line carried on
  // the same way. Without this entry the header read "Pre-Indonesia" from 1683 to the Republic.
  // A vassal this realm installed abroad, from the note: "Tidore's own tradition records an
  // expedition west to Papua at the end of the fifteenth century and a vassal installed there,
  // whose line ran for three generations" (site/notes/realm-history-ternate-tidore/). The note
  // gives no year, so `when` is what a page prints and `y` only sorts.
  joins: [
    {
      y: 1490,
      when: "the end of the fifteenth century",
      name: "Papuan vassal",
      text:
        "Tidore's own tradition records an expedition west to Papua at the end " +
        "of the fifteenth century and a vassal installed there, whose line ran " +
        "for three generations.",
      src: "Tidore's own tradition (site/notes/realm-history-ternate-tidore/)",
    },
  ],
  // The Papuan vassal as a dated card. The note gives only "the end of the fifteenth century", so
  // the card lands at 1490: the last decade of that century, with the note's phrase in the text,
  // and no year invented for the expedition.
  status: [
    {
      id: "ternate1490",
      needs: "record",
      y: dateT(1490, 1, 1),
      join: 0,
      label: "Let the record stand",
    },
  ],
  succ: [
    {
      y: 1683,
      name: "Ternate & Tidore",
      text:
        "17 July 1683: the treaty makes Ternate the Company's vassal " +
        "and its sultan keeps the throne; both sultanates' lines of " +
        "rulers carry on in their own courts under Company suzerainty.",
      src:
        "the treaty of 17 July 1683 that made Ternate the Company's vassal " +
        '("Sultanate of Ternate", en.wikipedia.org: the war and the treaty, ' +
        "with its own references)",
    },
  ],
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
    [
      dateT(1946, 7, 16),
      "July 1946: at Malino in Makassar the eastern delegates agree " +
        "to a federation, and in December at Denpasar the State of " +
        "East Indonesia is founded; Ternate's sultan argues for it, " +
        "and Tidore's sultan against the border it draws.",
    ],
    [
      dateT(1949, 12, 27),
      "27 December 1949: the sultan becomes the new state's minister " +
        "of home affairs, the post he holds while the state is wound up.",
    ],
    [
      1950,
      "1950: the sultanate is left without a sultan and run by the " +
        "board of eighteen, and the royal house loses the hold it had " +
        "on the region's politics.",
    ],
  ],
  // Waigeo is one of Raja Ampat's four kingdoms, not a Ternate holding: what the
  // sultanates had in the Papuan islands was tribute and overlordship (see the 1495
  // note below), so the island is not carried here as a settlement of this realm.
  // Status changes the record states inside the run, asked as cards rather than read as a bar
  // line. The record supports no refusal at any of these, so each card carries one option.
  status: [
    {
      id: "te1824",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1824, 5, 27),
      text:
        "27 May 1824: the Netherlands and Tidore sign a treaty binding the " +
        "sultanate's outer tributaries to colonial consent.",
      src: "the treaty of 27 May 1824 between the Netherlands and Tidore",
      label: "Let the record stand",
    },
    {
      id: "te1901",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1901, 1, 1),
      text:
        "1901: the sultan cedes South New Guinea to the Netherlands; " +
        "Tidore's old eastern sphere slips away.",
      src: "the cession of South New Guinea in 1901",
      label: "Let the record stand",
    },
  ],
  cities: ["Ternate", "Tidore", "Jailolo", "Bacan", "Ambon"],
  sites: {
    Ternate: 3380,
    Tidore: 3387,
    Jailolo: 3379,
    Bacan: 3389,
    Ambon: [128.18, -3.7],
  },
});
