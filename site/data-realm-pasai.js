// bendang rules core: world data, realm: Pasai. Pure move, no behavior change.
KINGDOMS.push({
  id: "pasai",
  name: "Pasai",
  region: "sumatra",
  year: 1267,
  hex: 84,
  cap: "Pasai",
  color: "#2e5e4e",
  lab: [-4.4, 0.6],
  end: {
    y: 1524,
    text:
      "1524: Aceh takes Pasai; the first sultanate's port passes " +
      "under Acehnese rule.",
  },
  succ: [
    {
      y: 1524,
      name: "Aceh",
      id: "aceh",
      text:
        "The line of rulers carries on under Aceh, the rising power " +
        "of the northern strait.",
    },
  ],
  notes: [
    [
      dateT(1282, 1, 1),
      "1282: envoys from Pasai-Samudra appear in the Yuan record, " +
        "early Muslims from the islands at the Chinese court.",
    ],
    [
      dateT(1292, 1, 1),
      "1292: Marco Polo calls at the Perlak and Samudra coast on " +
        "his homeward voyage, the first European account of these " +
        "ports.",
    ],
    [
      dateT(1402, 10, 3),
      "3 Oct 1402: the Ming Veritable Records begin a run of " +
        "Samudra tribute entries that continues past 1486.",
    ],
    [
      dateT(1297, 1, 1),
      "1297: Sultan Malik al-Saleh dies; his tombstone at Samudra " +
        "is among the oldest dated Muslim royal epitaphs in the " +
        "islands.",
    ],
    [
      dateT(1345, 6, 1),
      "~1345: Ibn Battuta visits Samudra under Sultan al-Malik " +
        "az-Zahir and describes its court, scholars and ships.",
    ],
    [
      dateT(1950, 1, 1),
      "1 Jan 1950: Aceh is set up as a province of the Republic.",
    ],
    [
      dateT(1999, 12, 31),
      "1999: Act 44 of 1999, an Act of Parliament, gives Aceh special status.",
    ],
    [
      dateT(2001, 12, 31),
      "2001: Act 18 of 2001, an Act of Parliament, gives Aceh " +
        "special autonomy.",
    ],
    [
      dateT(2006, 12, 31),
      "2006: Act 11 of 2006, an Act of Parliament, sets out the " +
        "Governing of Aceh.",
    ],
  ],
  note:
    "Samudera Pasai, the first Islamic sultanate of the " +
    "archipelago (13th century), on the Aceh coast",
  cities: ["Pasai", "Perlak", "Pedir", "Lamuri", "Samudra"],
  sites: {
    Pasai: 84,
    Perlak: 98,
    Lamuri: 0,
    Pedir: 20,
    Samudra: [97.15, 5.18],
  },
});
