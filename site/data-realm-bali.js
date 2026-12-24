// bendang rules core: world data, realm: Bali. Pure move, no behavior change.
KINGDOMS.push({
  id: "bali",
  name: "Bali",
  joinT: 1950.62,
  joinNote:
    "17 August 1950: the federal states dissolve into the " +
    "unitary Republic of Indonesia, and the region joins the " +
    "Republic. The modern era begins.",
  region: "bali",
  year: 914,
  hex: 2268,
  cap: "Bedulu",
  color: "#a61e4d",
  lab: [0, -2.2],
  note: "Warmadewa-era kingdom, Bali, contemporary with Medang",
  end: {
    y: 1908,
    text:
      "1908: Dutch columns reach Klungkung, and the raja and his " +
      "court walk out in the puputan. The old Balinese kingdoms " +
      "end; the island passes under colonial rule.",
  },
  notes: [
    [
      1365,
      "1365: the Nagarakrtagama lists Lombok's chief realms, " +
        "Lombok Mirah and Sasak Adhi, within Majapahit's sphere, as " +
        "it lists Bali.",
    ],
    [
      1616,
      "1616 and 1624: Gelgel's forces cross the Lombok Strait to " +
        "strike at the Sasak kingdom of Selaparang; Lombok fights " +
        "them off.",
    ],
    [
      dateT(1645, 5, 22),
      "22 May 1645: Gelgel retakes Selaparang and Langko on Lombok " +
        "after their rebellion; a VOC letter of 18 January 1646 " +
        "reports Sasak prisoners taken to Bali.",
    ],
    [
      1667,
      "1667-1686: Bali's internal wars free the Sasak kingdom of " +
        "Selaparang from Gelgel, and its navy turns VOC ships away " +
        "from its roads.",
    ],
    [
      1740,
      "1740: Karangasem's Balinese forces take Selaparang; the " +
        "Sasak kingdom falls, and Lombok comes under a Balinese line " +
        "of rulers.",
    ],
    [
      1838,
      "1838-1839: civil war on Lombok between the Karangasem " +
        "dynasties of Mataram and Singasari; Mataram wins and rules " +
        "the whole island.",
    ],
    [
      1894,
      "1894: the Dutch Lombok expedition breaks Mataram's " +
        "resistance at Cakranegara; Lombok passes under Dutch " +
        "colonial rule.",
    ],
  ],
  succ: [
    {
      // 1343 is the conquest's year, not this kingdom's: Majapahit took Bali then and seated
      // Kresna Kepakisan at Samprangan from 1352, and the court only moved to Gelgel in 1383,
      // where the line takes the name the game gives it (Babad Dalem, as the Kerajaan Gelgel
      // account follows it). The Bali Kingdom article's infobox dates the Gelgel kingdom from
      // 1478 instead, so the year is disputed; the conquest card at 1343 is site/events-rivals.js.
      y: 1383,
      name: "Gelgel",
      mid: true,
      text:
        "1383: the court moves from Samprangan to Gelgel, and the line of " +
        "rulers takes the kingdom's name from its new seat (Babad Dalem).",
      src:
        "Babad Dalem, as the Kerajaan Gelgel account follows it: Majapahit " +
        "takes Bali in 1343, Kresna Kepakisan rules from Samprangan from " +
        "1352, and the court moves to Gelgel in 1383 under Ida Dewa Ketut " +
        "Angulesir (kompas.com, 16 November 2021). The Bali Kingdom " +
        "article's infobox dates the Gelgel kingdom from 1478 instead",
    },
    // A handover, not a note: the state founded at Denpasar carries the island on after the
    // Margarana fighting of 20 November 1946 (site/data-war-entry.js), and it is named the way
    // every other successor is, in its own language.
    {
      y: dateT(1946, 12, 24),
      name: "Negara Indonesia Timur",
      text:
        "24 December 1946: the Denpasar conference closes and founds the " +
        "State of East Indonesia, with a Balinese prince as its first head.",
      src:
        "the Denpasar Conference of 7-24 December 1946, whose first president " +
        "was Tjokorda Gde Raka Soekawati",
    },
  ],
  // A named economy term (site/sim-econ.js, yields), and a play setting: two food a turn from the
  // island's wet-rice fields and the subak works that water them, so Bali earns 6 food a turn at
  // its start, the richest of the nine. The record supports the ranking, not the arithmetic: the
  // island's farming is wet rice under irrigation, and the game's own terrain model already puts
  // it first at 4.17 food a turn before this adjustment. 6 is Irvan's call of 23 Dec 2026.
  fieldFood: 2,
  // Status changes the record states inside the run, asked as cards rather than read as a bar
  // line. The record supports no refusal at any of these, so each card carries one option.
  status: [
    {
      id: "bali1383",
      y: dateT(1383, 1, 1),
      succ: 0,
      // The handover only happened because Majapahit's invasion was answered the documented way
      // at the card of 1343 (site/events-rivals.js ba1343, whose first option is that course). A
      // player who refused it never had this court, so the record's sentence is not theirs to read
      // (Irvan, 24 December 2026: the cards still have to make sense off the documented path).
      needs: [{ cid: "ba1343", pick: 0 }],
      label: "Let the record stand",
    },
    {
      id: "bali1946",
      y: dateT(1946, 12, 24),
      succ: 1,
      // A record statement about the Republic's own history: it belongs to a run that is still on
      // the record at all, and goes quiet on one that has diverged from it.
      needs: "history",
      label: "Let the record stand",
    },
  ],
  cities: [
    "Bedulu",
    "Sembiran",
    "Julah",
    "Tampaksiring",
    "Samprangan",
    "Gelgel",
  ],
  sites: {
    Bedulu: 2268,
    Tampaksiring: 2305,
    Sembiran: 2267,
    Julah: 2230,
    Samprangan: [115.32, -8.53],
    Gelgel: [115.4, -8.55],
  },
});
