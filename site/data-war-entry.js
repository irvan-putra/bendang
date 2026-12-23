// bendang rules core: world data, when the struggle reaches each realm. The war shape Irvan
// picked on 10 Dec 2026 (option B: the struggle enters each realm on its own documented clock),
// with Kutai's joining date moved to 10 April 1950. Dates and sources are the revolution record:
// https://vanipy.com/bendang/notes/revolution-record/
// kind names what the record shows: armed (a fight), capital (the Republic's seat), split (a
// divided elite), federal (the political route), transfer (outside the Republic until 1963).
// The kinds whose record shows a fight: these realms get a struggle card.
const WAR_ENTRY_FIGHT = ["armed", "capital", "split"];
const WAR_ENTRY = [
  {
    realmId: "perlak",
    y: dateT(1945, 8, 17),
    kind: "armed",
    src:
      "Direktorat Sejarah, Sejarah revolusi kemerdekaan Daerah Istimewa " +
      "Aceh (1983)",
  },
  {
    realmId: "pajajaran",
    y: dateT(1945, 8, 17),
    kind: "armed",
    src:
      "Journal of Southeast Asian Studies, Why did Kartosuwiryo start " +
      "shooting? (1945-49)",
  },
  {
    realmId: "ternate-tidore",
    y: dateT(1945, 8, 17),
    kind: "split",
    src: "UGM thesis, Kesultanan Ternate pada masa revolusi 1945-1950",
  },
  {
    realmId: "medang",
    y: dateT(1946, 1, 4),
    kind: "capital",
    src:
      "ANRI, Arsip Yogyakarta sebagai Ibu Kota Republik Indonesia " +
      "1946-1949",
  },
  {
    realmId: "bali",
    y: dateT(1946, 11, 20),
    kind: "armed",
    src: "Battle of Margarana",
  },
  {
    realmId: "gowa",
    y: dateT(1946, 12, 10),
    kind: "armed",
    src: "South Sulawesi campaign of 1946-1947",
  },
  {
    realmId: "srivijaya",
    y: dateT(1947, 1, 1),
    kind: "armed",
    src: "Tirto, Pertempuran 5 Hari 5 Malam di Palembang",
  },
  {
    realmId: "kutai",
    y: dateT(1950, 4, 10),
    kind: "federal",
    src:
      "Kaltim Kece, Kaltim jadi daerah pertama di luar Jawa-Sumatra yang " +
      "bergabung NKRI",
  },
  {
    realmId: "raja-ampat",
    y: dateT(1962, 8, 15),
    kind: "transfer",
    src: "Dutch New Guinea (1949-1962); the handover itself is 1 May 1963",
  },
];

// When this realm becomes part of Indonesia: the national transfer of 27 Dec 1949, or its own
// joining date (Bali, Gowa, Kutai, Ternate & Tidore 1950; Raja Ampat 1 May 1963). Option B.
function sovereigntyT(K) {
  return K && K.joinT ? K.joinT : SOVEREIGNTY;
}
