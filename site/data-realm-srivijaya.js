// bendang rules core: world data, realm: Srivijaya. Pure move, no behavior change.
KINGDOMS.push({
  id: "srivijaya",
  name: "Srivijaya",
  region: "sumatra",
  year: 671,
  hex: 978,
  cap: "Palembang",
  color: "#7d5b06",
  note: "maritime kingdom, Sumatra",
  end: {
    y: 1377,
    text:
      "Srivijaya's long decline closes. Since the Chola raid of " +
      "1025 the thalassocracy faded as Melayu and the Javanese " +
      "ports rose; in 1377 Majapahit sacks Palembang, and the " +
      "strait trade passes to new harbors.",
  },
  // A realm that joined this one, from the note: "the Malay kingdom of Jambi joined in the 680s"
  // (site/notes/realm-history/#srivijaya, the Kota Kapur inscription of 686). The note gives a
  // decade rather than a year, so `when` is what a page prints and `y` only sorts.
  joins: [
    {
      y: 686,
      when: "680s",
      name: "Melayu/Jambi",
      // The ground the joined polity held: the card that says it joined puts it on the map
      // (Irvan, 25 December 2026).
      site: "Melayu",
      text:
        "The Malay kingdom of Jambi joined in the 680s, and the Kota Kapur " +
        "inscription of 686 records the conquest of south Sumatra and Bangka " +
        "as far as Lampung.",
      src: "the Kota Kapur inscription of 686 (site/notes/realm-history/#srivijaya)",
    },
  ],
  // The join as a dated card, the way the Perlak 1297 handover is one. The note gives a decade and
  // not a year, so the card lands on 686: that is the year of the Kota Kapur inscription the note
  // itself cites for the same event, and it keeps the card inside the decade the note names.
  status: [
    {
      id: "srivijaya680s",
      needs: "record",
      y: dateT(686, 1, 1),
      join: 0,
      label: "Let the record stand",
    },
  ],
  succ: [
    {
      y: 1377,
      name: "Majapahit",
      id: "majapahit",
      text:
        "Palembang passes under Majapahit; the line of rulers " +
        "carries on under Majapahit's name.",
      src:
        "Majapahit's punitive attack on the Palembang rebellion in 1377 " +
        "(Majapahit, en.wikipedia.org: the 1377 expedition, with the Chinese " +
        "and Javanese dates a few years apart)",
    },
  ],
  notes: [
    [
      dateT(960, 9, 29),
      "29 Sep 960: a Srivijayan embassy brings tribute to the new " +
        "Song court, the first of a run of missions the Chinese " +
        "records list down to 1095.",
    ],
    [
      dateT(1003, 10, 1),
      "1 Oct 1003: King Chulamanivarmadeva's embassy at the Song " +
        "court asks a name and bells for the temple the realm built " +
        "for the emperor's long life.",
    ],
    [
      dateT(1005, 1, 1),
      "1005: the Chola king Rajaraja I grants the village of " +
        "Anaimangalam to the Buddhist monastery at Nagapattinam " +
        "built by the Sailendra king of Srivijaya (the Larger Leiden " +
        "plates).",
    ],
    [
      dateT(1017, 5, 10),
      "10 May 1017: King Haji Samudrabhumi, king of Sumatra in the " +
        "Chinese record, sends an embassy to the Song court.",
    ],
    [
      dateT(1025, 1, 1),
      "1025: the Chola king Rajendra I's fleet raids Srivijaya's " +
        "ports, from Palembang to Kedah, and carries off King " +
        "Sangrama Vijayatunggavarman (the Thanjavur inscriptions).",
    ],
  ],
  cities: [
    "Palembang",
    "Bangka",
    "Melayu",
    "Kedah",
    "Chaiya",
    "Tambralinga",
    "Barus",
  ],
  sites: {
    Palembang: 978,
    Melayu: 825,
    Barus: 212,
    Bangka: 1106,
    Kedah: [100.45, 6.12],
    Chaiya: [99.18, 9.39],
    Tambralinga: [99.97, 8.43],
  },
});
