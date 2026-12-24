// bendang rules core: world data, realm: Raja Ampat. Pure move, no behavior change.
KINGDOMS.push({
  id: "raja-ampat",
  name: "Raja Ampat",
  region: "papua",
  // Four kingdoms in the one realm, which the picker's hint line names: Waigeo, Misool, Salawati
  // and Batanta, each with its own raja, as the Portuguese account of 1582 describes them
  // (site/notes/realm-history-raja-ampat/).
  kingdoms: 4,
  joinT: dateT(1963, 5, 1),
  joinNote:
    "1 May 1963: administration passes from the United Nations " +
    "temporary authority to Indonesia under the New York " +
    "Agreement. The modern era begins; the Act of Free Choice of " +
    "1969 later confirms integration, a process historians note " +
    "as contested.",
  year: 1500,
  hex: 3500,
  cap: "Waigeo",
  color: "#647d1e",
  lab: [0, 3.4],
  note:
    "the Four Kings of Waigeo, Misool, Salawati and Batanta - " +
    "coastal rajas in Tidore's spice network; Papua has no large " +
    "documented kingdom, so they stand in honestly",
  end: {
    y: 1911,
    text:
      "There is no single end date for the Four Kings' islands: " +
      "Tidore's old suzerainty lapses by stages. The Dutch bind " +
      "Tidore by treaty from 1824, the sultan cedes South New " +
      "Guinea in 1901, and in 1911 the Raja Ampat Islands pass to " +
      "the Residency of the Moluccas at Ambon. The line passes " +
      "under colonial rule.",
  },
  // The record puts the islands under a colonial administration without ending the courts, so the
  // player is asked the change rather than told the realm ended (Irvan, 24 Dec 2026).
  vassal: {
    y: dateT(1911, 1, 1),
    text:
      "1911: the Raja Ampat Islands pass to the Residency of the Moluccas at " +
      "Ambon, and the line passes under colonial rule. The four kings keep " +
      "their seats: the raja of north Misool crowned in 1916 was still " +
      "ruling in 1953.",
    src:
      "Ons Land, Hoogwaardigheidsbekleders te Misool (the raja crowned in " +
      "1916, still ruling in 1953); the 1911 transfer is the record's own " +
      "account of the Residency of the Moluccas",
    accept: "Sign the record as it stands",
  },
  // The islands changed hands, not their courts: the four kings kept their seats under Dutch
  // administration (a raja crowned in north Misool in 1916 was still ruling in 1953) until the
  // region joined the Republic. Without this entry the header read "Pre-Indonesia" from 1911.
  succ: [
    {
      y: 1911,
      name: "Raja Ampat",
      text:
        "1911: the islands pass to the Residency of the Moluccas at " +
        "Ambon, and the four kings keep their seats under Dutch " +
        "administration; the raja of north Misool crowned in 1916 was " +
        "still ruling in 1953. The region joins the Republic in 1963.",
      src:
        "the islands passing to the Residency of the Moluccas in 1911, after " +
        "the 1824 treaty and the 1901 cession (the realm's history page " +
        "records the sequence)",
    },
  ],
  // Status changes the record states inside the run, asked as cards rather than read as a bar
  // line. The record supports no refusal at any of these, so each card carries one option.
  status: [
    {
      id: "ra1824",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1824, 1, 1),
      text:
        "1824: the Netherlands bind Tidore by treaty, and Tidore's old " +
        "suzerainty over the four kings' islands lapses by stages.",
      src: "the Dutch treaty with Tidore of 1824, as the realm's record has it",
      label: "Let the record stand",
    },
    {
      id: "ra1901",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1901, 1, 1),
      text:
        "1901: the sultan cedes South New Guinea to the Netherlands, and the " +
        "islands' old tie to Tidore goes with it.",
      src: "the cession of South New Guinea in 1901",
      label: "Let the record stand",
    },
  ],
  cities: ["Waigeo", "Misool", "Salawati", "Batanta", "Kofiau"],
  sites: {
    Waigeo: 3500,
    Misool: 3482,
    Salawati: 3507,
    Batanta: 3495,
    Kofiau: [129.85, -1.18],
  },
  notes: [
    [
      1526,
      "~1526: the Portuguese captain Jorge de Menezes may be the " +
        "first to record the islands; a modern paper reads the " +
        "sources this way, and the date is approximate.",
    ],
    [
      1660,
      "1660: a contract between the Company and Tidore lists " +
        "Papua's islands as under the sultan's authority; a modern " +
        "paper, citing Swadling, says that authority was largely " +
        "symbolic.",
    ],
    [
      dateT(1828, 8, 24),
      "24 Aug 1828: the Dutch hoist their flag at Fort Du Bus on " +
        "Triton Bay and claim western New Guinea; local chiefs, the " +
        "sendawan of Namatota among them, proclaim loyalty to the " +
        "Netherlands. The lonely post is abandoned by 1835.",
    ],
    [
      1878,
      "1878: war splits the Onin coast kingdoms - Rumbati against " +
        "Fatagar and Atiati; the two beaten courts move their seats, " +
        "Fatagar's to Merapi, east of today's Fakfak town.",
    ],
    [
      dateT(1898, 2, 5),
      "5 Feb 1898: by decree the Dutch form two New Guinea " +
        "divisions, with the first government posts at Manokwari and " +
        "Fakfak; in these years the smaller Onin kingdoms - Sekar, " +
        "Patipi, Wertuar, Arguni - win recognition as kingdoms of " +
        "their own, out from under Rumbati.",
    ],
    [
      dateT(1902, 2, 12),
      "12 Feb 1902: the Dutch found Merauke near the British New " +
        "Guinea border, the first post in the far south; east of the " +
        "Bird's Head the record names no kingdoms, its peoples " +
        "living in clan and tribal lands.",
      [
        dateT(1949, 6, 12),
        "12 June 1949: a contract separates Papua from Tidore; the kings " +
          "of Papua and Raja Ampat are said to have approved it, and " +
          "Tidore's protest goes unanswered.",
      ],
    ],
  ],
});
