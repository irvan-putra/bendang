// bendang rules core: world data, realm: Perlak. Pure move, no behavior change.
KINGDOMS.push({
  id: "perlak",
  name: "Perlak",
  region: "sumatra",
  // The realm's religion at its start, which the picker's first line names: the coast's court is
  // the first Islamic sultanate in the archipelago, in 840 (site/notes/realm-history/#perlak).
  religion: "Islam",
  year: 840,
  hex: 98,
  cap: "Perlak",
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
      src:
        "the Portuguese garrison evacuating in 1524 and Aceh taking Pasai " +
        '("Samudera Pasai Sultanate", en.wikipedia.org: the 1521-1524 end)',
    },
  ],
  notes: [
    [
      dateT(840, 2, 1),
      "840: Perlak, on the same coast, is founded on 1 Muharram 225 H, " +
        "the date the chronicles give it. It is the earlier of the realm's " +
        "two courts, and the date is the chronicles' rather than " +
        "contemporary evidence.",
    ],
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
    "Perlak from 840, Samudera Pasai from 1267: the first Islamic " +
    "courts on the Aceh coast",
  // The realm begins where the record begins: Perlak, dated 840 by the chronicles, then Samudera
  // Pasai from 1267, when the contemporary record takes over. The join is the marriage alliance the
  // Hikayat Raja-Raja Pasai carries, as the Sangkhakala paper reports it, and 1297 is the year this
  // data gives it: the last Perlak sultan's daughter married into the line that held Pasai.
  // A predecessor joining a later court is a name the realm takes mid-run, not a successor that
  // ends it: `name` is the court the realm began as, `as` the name it carries from the join on, and
  // the header reads `as` from that year (site/page.js). The cards do not change with it, because
  // the record names no separate line of cards for Pasai.
  pred: [
    {
      // 1267, not 1297: the note's own sentence dates the handover there ("becomes Samudera Pasai
      // from 1267, when the contemporary record takes over"), and Irvan decided on 27 December 2026
      // that the game follows the note. The 1297 marriage of the last sultan's daughter into the
      // Pasai line stays on the note's own dated line, as a later event.
      y: 1267,
      name: "Perlak",
      as: "Samudera Pasai",
      text:
        "Perlak, the coast's earlier court, carries on as Samudera Pasai " +
        "from 1267, when the contemporary record takes over.",
    },
  ],
  // The one named economy term in the game (site/sim-econ.js, yields), and a play setting: three
  // gold a turn from the port, so Perlak earns 6 gold a turn at its start, the richest of the nine.
  // The sources support the ranking, not the arithmetic: "Poure", a rich and valuable port, in the
  // eleventh-century Journal of the South China Sea as the Sangkhakala paper reports it
  // (doi:10.24832/bas.v24i1.444), and Ferlec in Marco Polo's account of 1292, regularly visited by
  // Muslim traders. Our own terrain model gives 3.07 gold a turn before this adjustment; 6 is
  // Irvan's call of 23 Dec 2026, made for play.
  portGold: 3,
  // Status changes the record states inside the run, asked as cards rather than read as a bar
  // line. The record supports no refusal at any of these, so each card carries one option.
  status: [
    {
      // The id keeps the year it was built with: an id is what a save and a card dependency name,
      // so it is not rewritten when the year it was named for moves (Irvan, 24 December 2026).
      id: "perlak1297",
      // A record statement about the documented line: true for a player who has not
      // taken a single option off the record, and not for one who has.
      needs: "record",
      y: dateT(1267, 1, 1),
      text:
        "1267: the contemporary record takes over on this coast, and the realm " +
        "carries on as Samudera Pasai. This is not a decline: the realm keeps " +
        "its court and its port, and the line it answers to changes.",
      src:
        "the Perlak-Pasai succession on the realm's history page (Kenneth R. " +
        "Hall, Asian Review of World Histories 5:1, 2017; Toyo Bunko)",
      label: "Let the record stand",
    },
  ],
  cities: ["Pasai", "Perlak", "Pedir", "Lamuri", "Samudra"],
  sites: {
    Pasai: 84,
    Perlak: 98,
    Lamuri: 0,
    Pedir: 20,
    Samudra: [97.15, 5.18],
  },
});
