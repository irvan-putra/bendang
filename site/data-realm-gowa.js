// bendang rules core: world data, realm: Gowa. Pure move, no behavior change.
KINGDOMS.push({
  id: "gowa",
  name: "Gowa",
  joinT: 1950.62,
  joinNote:
    "17 August 1950: the federal states dissolve into the " +
    "unitary Republic of Indonesia, and the region joins the " +
    "Republic. The modern era begins.",
  region: "sulawesi",
  year: 1300,
  hex: 2822,
  cap: "Gowa",
  color: "#0f7b6c",
  lab: [0, -2.2],
  note: "Makassar twin kingdom of Gowa-Tallo, Sulawesi, medieval era",
  end: {
    y: 1669,
    text:
      "1669: the Makassar War closes. Sultan Hasanuddin abdicates " +
      "under the Bungaya settlement, and the Company holds " +
      "Makassar's trade.",
  },
  // The record puts the realm under another power instead of ending it: the player is asked the
  // change, in the record's words and with its source, and the line carries on (Irvan, 24 Dec 2026).
  vassal: {
    y: dateT(1669, 6, 29),
    text:
      "29 June 1669: the Bungaya settlement makes Gowa a vassal of the " +
      "Company. Sultan Hasanuddin abdicates and his son Amir Hamzah takes " +
      "the throne, and the Company holds Makassar's trade.",
    src:
      "the reign lists for the rulers of Gowa and Talloq (Brill), and the " +
      "UIN Alauddin study of the Bongaya treaty",
    accept: "Sign the record as it stands",
  },
  // The line did not stop at the Bungaya settlement: Hasanuddin abdicated in favour of his son,
  // and the sultanate carried on as a Company vassal. Without this entry the header read
  // "Pre-Indonesia" from 1669 to 1950, which the record does not say.
  succ: [
    {
      y: 1669,
      name: "Gowa",
      text:
        "29 June 1669: Sultan Hasanuddin abdicates under the Bungaya " +
        "settlement and his son Amir Hamzah takes the throne; the " +
        "sultanate's line of rulers carries on under the Company's " +
        "suzerainty.",
      src:
        "the Bungaya settlement of 29 June 1669 and Hasanuddin's abdication " +
        "under it (https://en.wikipedia.org/wiki/Treaty_of_Bungaya)",
    },
  ],
  notes: [
    [
      dateT(1750, 1, 1),
      "~1750: Makassan trepang fleets are sailing to Marege', the " +
        "northern Australian coast; the trade runs until the " +
        "Australian ban of 1906-1907.",
    ],
    [
      dateT(1605, 1, 1),
      "~1605: the rulers of Gowa and Talloq take Islam - Gowa's " +
        "karaeng becomes Sultan Alauddin; Makassar becomes a " +
        "sultanate.",
    ],
    [
      1515,
      "~1515: Tomé Pires's Suma Oriental describes Bima on eastern " +
        "Sumbawa: a land of fine horses, trading cloth, sappanwood " +
        "and slaves.",
    ],
    [
      1541,
      "1541: Makassarese from Gowa take Larantuka on eastern " +
        "Flores, reaching for the sandalwood trade.",
    ],
    [
      1561,
      "1561: Dominican friars begin their mission on Solor; the " +
        "Portuguese presence in the eastern islands takes root.",
    ],
    [
      1613,
      "1613: the Dutch seize the Solor fortress; the friars and " +
        "the Portuguese traders cross to Larantuka, which becomes " +
        "the Portuguese centre of the southeast islands.",
    ],
    [
      1620,
      "1620: the ruler of Bima takes Islam and reigns as Sultan " +
        "Abdul Kahir; the kingdom becomes a sultanate.",
    ],
    [
      1640,
      "1640: the Larantuqueiros settle at Lifau on Timor's coast, " +
        "reaching for the island's sandalwood.",
    ],
    [
      1641,
      "1641: Gowa's fleet burns Larantuka over the sandalwood " +
        "trade; when Malacca falls to the Dutch the same year, " +
        "Portuguese families sail east and settle Wureh and Konga, " +
        "and the three towns grow into one federation.",
    ],
    [
      1665,
      "~1665: Raja Ola Adobala of Larantuka is baptized as Dom " +
        "Francisco, and the crown's staff is yielded to the statue " +
        "of the rosary queen; Larantuka stands as a Catholic kingdom.",
    ],
    [
      1749,
      "1749: at Penfui near Kupang the Topasses' power on Timor breaks against the Dutch.",
    ],
    [
      1859,
      "1859: Portugal sells its rights over Larantuka to the " +
        "Netherlands; the treaty keeps the towns Catholic.",
    ],
    [
      1908,
      "1908: Bima passes under Dutch colonial rule; the sultanate " +
        "remains self-ruling until the young republic dissolves it " +
        "in 1958.",
    ],
    [1962, "1962: the young republic makes Larantuka a district."],
    [
      1950.25,
      "April 1950: a rising in Makassar brings the eastern state's " +
        "cabinet down, and the state's own days are numbered.",
    ],
    [
      dateT(1950, 4, 26),
      "26 April 1950: South Sulawesi's ruler proclaims the region part " +
        "of the Republic, months before the state dissolves.",
    ],
  ],
  cities: ["Gowa", "Maros", "Bone", "Tallo"],
  late: [{ y: 1600, name: "Makassar", text: "1600: Makassar grows." }],
  sites: {
    Gowa: 2822,
    Tallo: 2821,
    Maros: 2847,
    Bone: 2970,
    Makassar: [119.41, -5.13],
  },
});
