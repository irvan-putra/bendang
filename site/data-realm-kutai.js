// bendang rules core: world data, realm: Kutai. Pure move, no behavior change.
KINGDOMS.push({
  id: "kutai",
  name: "Kutai",
  joinT: dateT(1950, 4, 10),
  joinNote:
    "10 April 1950: East Kalimantan transfers authority to the Republic. " +
    "The modern era begins.",
  region: "kalimantan",
  year: 400,
  hex: 2566,
  cap: "Muara Kaman",
  color: "#1d4e89",
  note: "oldest known kingdom, Kalimantan",
  // Kutai's documented strong moment is the start itself, the fourth-century yupa kingdom, whose
  // king is styled lord of kings over tributary kings. The starting treasury sits there, and the
  // 1806 view inherits it, which is how the sultanate's height clears the mid-game floor. The
  // per-town stock leaves a one-town realm too thin, so the start is set here: 65, against the 20
  // per town every other realm keeps. Irvan's call, 23 Dec 2026.
  startGold: 65,
  end: {
    y: 1635,
    text:
      "The yupa inscriptions fall silent after Mulawarman's " +
      "century, and the middle centuries leave no record. The " +
      "chronicle tradition, the Salasilah Kutai written in 1849, " +
      "tells that in 1635 Kutai Kartanegara under Aji Pangeran " +
      "Sinum Panji Mendapa conquers the Martapura kingdom at Muara " +
      "Kaman; the old line ends.",
  },
  succ: [
    {
      y: 1635,
      name: "Kutai Kartanegara",
      text:
        "The conquerors' line of rulers carries on as Kutai " +
        "Kartanegara, the new Kutai nearer the river's mouth.",
    },
  ],
  notes: [
    [
      dateT(2024, 8, 1),
      "2024: the new capital's zone opens to the government.",
    ],
  ],
  cities: [
    "Muara Kaman",
    "Kutai Lama",
    "Pemarangan",
    "Samarenda",
    "Tepian Pandan",
    "Muara Badak",
  ],
  sites: {
    "Muara Kaman": 2566,
    "Kutai Lama": 2658,
    Pemarangan: 2628,
    "Tepian Pandan": 2627,
    Samarenda: 2687,
    "Muara Badak": 2686,
  },
});
