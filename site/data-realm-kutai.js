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
  // 135, raised from 100 on 27 December 2026 for the same reason the food stock went in: the walk
  // to the realm's drawn year leaves the treasury at 17, under the floor a first view is held to,
  // and the note reads the start as a rich one - the yupa king is styled lord of kings over
  // tributary kings, so the treasury sits with that and not with a thin one-town realm. Each gold
  // point of the start is a gold point at 1806, so 135 leaves 52 there against the floor of 50.
  // Kutai's documented strong moment is the start itself, the fourth-century yupa kingdom, whose
  // king is styled lord of kings over tributary kings. The starting treasury sits there, and the
  // 1806 view inherits it, which is how the sultanate's height clears the mid-game floor. The
  // per-town stock leaves a one-town realm too thin, so the start is set here: 80, against the 20
  // per town every other realm keeps. Irvan's call, 23 Dec 2026.
  // 100, raised from 80 on 24 Dec 2026 when the food stock went in: the 100 food takes the 1806
  // peak from above the first-view floor to 45 treasury (the floor is 53), so the treasury rose
  // with it. Irvan's call, and it leaves the peak at 60 with room.
  startGold: 200,
  // Kutai is also the one realm that starts with food in store. The yupa record has Mulawarman
  // giving 20,000 cattle to the Brahmins at Waprakeswara (Museum Negeri Mulawarman, the collection
  // record for yupa 2), and cattle is food, so the record is the reason a stock belongs here. It
  // gives no figure the game can use: 100 is a play setting, Irvan's call on 24 Dec 2026. Every
  // other realm starts with none, because no quantity of stored food is recorded for it.
  startFood: 100,
  // A realm may set its own starting happiness; every realm that does not starts at the shared 60.
  // Kutai starts at 100 on Irvan's call of 27 December 2026, alongside the 200 gold, because the
  // yupa record is a realm at its height at the start rather than a thin one finding its feet.
  startHappy: 100,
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
      src:
        "the Kutai chronicle written in 1849, which records a later sultanate " +
        "taking the old capital in 1635 (the realm's history page cites it)",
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
