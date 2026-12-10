// bendang rules core: world data, when the struggle reaches each realm. Data only: nothing reads
// this table yet. Stage 1 of the war shape Irvan picked on 10 Dec 2026 (option B from the review
// page: the struggle enters each realm on its own documented clock), with Kutai's joining date
// moved to 10 April 1950. Dates and sources are the record on Kaji:
// https://vanipy.com/kaji/bendang/revolution-record/
// kind names what the realm's record shows, not what the game will do with it:
//   armed    an armed struggle in that realm
//   capital  the Republic's seat, held for almost the whole revolution
//   split    a divided elite, republican politicians against a federalist court
//   federal  the political route, through the federal state and into the Republic
//   transfer outside the Republic until the handover, 1962 to 1963
const WAR_ENTRY = [
  {
    realm: "Pasai",
    y: dateT(1945, 8, 17),
    kind: "armed",
    src:
      "Direktorat Sejarah, Sejarah revolusi kemerdekaan Daerah Istimewa " +
      "Aceh (1983)",
  },
  {
    realm: "Pajajaran",
    y: dateT(1945, 8, 17),
    kind: "armed",
    src:
      "Journal of Southeast Asian Studies, Why did Kartosuwiryo start " +
      "shooting? (1945-49)",
  },
  {
    realm: "Ternate & Tidore",
    y: dateT(1945, 8, 17),
    kind: "split",
    src: "UGM thesis, Kesultanan Ternate pada masa revolusi 1945-1950",
  },
  {
    realm: "Medang",
    y: dateT(1946, 1, 4),
    kind: "capital",
    src:
      "ANRI, Arsip Yogyakarta sebagai Ibu Kota Republik Indonesia " +
      "1946-1949",
  },
  {
    realm: "Bali",
    y: dateT(1946, 11, 20),
    kind: "armed",
    src: "Battle of Margarana",
  },
  {
    realm: "Gowa",
    y: dateT(1946, 12, 10),
    kind: "armed",
    src: "South Sulawesi campaign of 1946-1947",
  },
  {
    realm: "Srivijaya",
    y: dateT(1947, 1, 1),
    kind: "armed",
    src: "Tirto, Pertempuran 5 Hari 5 Malam di Palembang",
  },
  {
    realm: "Kutai",
    y: dateT(1950, 4, 10),
    kind: "federal",
    src:
      "Kaltim Kece, Kaltim jadi daerah pertama di luar Jawa-Sumatra yang " +
      "bergabung NKRI",
  },
  {
    realm: "Raja Ampat",
    y: dateT(1962, 8, 15),
    kind: "transfer",
    src: "Dutch New Guinea (1949-1962); the handover itself is 1 May 1963",
  },
];
