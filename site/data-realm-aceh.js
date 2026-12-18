// bendang rules core: world data, realm: Aceh. Pure move, no behavior change.
KINGDOMS.push({
  id: "aceh",
  name: "Aceh",
  nostart: true,
  region: "sumatra",
  year: 1514,
  hex: 0,
  cap: "Kutaraja",
  color: "#1b5e20",
  note: "pepper sultanate of the northern strait, Sumatra",
  end: {
    y: 1904,
    text:
      "1903-1904: Sultan Muhammad Daud Syah submits to the Dutch " +
      "after three decades of war. The sultanate's authority " +
      "breaks, though resistance carries on in the hills to 1914.",
  },
  notes: [
    [
      dateT(1524, 1, 1),
      "1524: Sultan Ali Mughayat Syah takes Pasai; Aceh holds the " +
        "northern strait.",
    ],
    [
      dateT(1607, 1, 1),
      "1607: Iskandar Muda takes the throne; under him Aceh's " +
        "power reaches its height across the strait.",
    ],
  ],
  cities: ["Kutaraja", "Pedir", "Pasai", "Lamuri", "Daya"],
  sites: {
    Kutaraja: 0,
    Pedir: [95.96, 5.38],
    Daya: [95.42, 4.87],
    Pasai: [97.15, 5.18],
    Lamuri: [95.42, 5.6],
  },
});
