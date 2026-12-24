// bendang rules core: world data, realm: Majapahit. Pure move, no behavior change.
KINGDOMS.push({
  id: "majapahit",
  name: "Majapahit",
  nostart: true,
  region: "java",
  year: 1293,
  hex: 1761,
  cap: "Wilwatikta",
  color: "#b03a24",
  lab: [0, 2.8],
  end: {
    y: 1527,
    text:
      "Decades of succession wars drain Majapahit, and the coastal " +
      "ports go over to Demak; by about 1527 the last court leaves " +
      "Wilwatikta. The old empire's line of rulers passes to the " +
      "coast, where Demak rises.",
  },
  succ: [
    {
      y: 1527,
      name: "Demak",
      id: "demak",
      text:
        "The coastal ports carry the Javanese line of rulers on as " +
        "Demak, the rising power of the north coast.",
      src:
        "Demak's rise on the north coast and its taking of the old Majapahit " +
        "lands in the 1520s (https://en.wikipedia.org/wiki/Demak_Sultanate)",
    },
  ],
  notes: [
    [
      dateT(1393, 4, 2),
      "2 Apr 1393: an embassy from Java reaches the Ming court; " +
        "the Ming Veritable Records record Javanese missions from " +
        "1369 onward.",
    ],
    [
      dateT(1405, 7, 11),
      "11 Jul 1405: Admiral Zheng He's first treasure fleet sails " +
        "from China; the fleets call at Java's ports on their " +
        "voyages until 1433.",
    ],
    [
      dateT(1359, 1, 1),
      "1359: King Hayam Wuruk's royal progress through the eastern " +
        "districts is sung in the Nagarakertagama.",
    ],
    [
      dateT(1478, 1, 1),
      "1478: the chronogram sirna ilang kertaning bumi marks a " +
        "rupture in Majapahit's court; the power centres shift.",
    ],
  ],
  note: "the great East Java empire, cap Wilwatikta (Trowulan), 13th-16th century",
  cities: ["Wilwatikta", "Daha", "Singhasari", "Tuban", "Gresik", "Blambangan"],
  late: [
    {
      y: 1365,
      name: "Surabaya",
      text: "1365: Surabaya is named among Majapahit's coastal towns.",
    },
  ],
  sites: {
    Wilwatikta: 1761,
    Daha: 1701,
    Singhasari: 1796,
    Tuban: 1696,
    Gresik: 1792,
    Blambangan: 2077,
    Surabaya: 1823,
  },
});
