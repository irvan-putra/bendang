// bendang rules core: world data, realm: Kutai. Pure move, no behavior change.
KINGDOMS.push({
  id: "kutai",
  name: "Kutai",
  joinT: 1950.62,
  joinNote:
    "17 August 1950: the federal states dissolve into the " +
    "unitary Republic of Indonesia, and the region joins the " +
    "Republic. The modern era begins.",
  region: "kalimantan",
  year: 400,
  hex: 2566,
  cap: "Muara Kaman",
  color: "#1d4e89",
  note: "oldest known kingdom, Kalimantan",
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
