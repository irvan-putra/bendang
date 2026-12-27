// bendang status notes: the player-facing changes the game tells a returning player about, one
// entry per change, each with the date it shipped (bendang #60, Irvan 27 December 2026: keep status
// notes on a week window and track no version, the week being provisional and extended when there
// are real players to design for). The game shows the entries from the last week and nothing older.
// tools/status_notes_check.js refuses an entry with no readable date, so the file cannot drift into
// a mix of dated and undated rows. Newest first, because that is the order the panel shows them in.
// A change whose date cannot be read off the record stays out rather than taking a guessed date.
const STATUS_NOTES = [
  {
    date: "2026-12-27",
    text: "Every realm's first view now plays a real game, not a picture of one.",
  },
  {
    date: "2026-12-27",
    text: "A choice now shows what it costs on the button, before you pick it.",
  },
  {
    date: "2026-12-27",
    text: "Kutai starts as its record has it: a full granary, a full treasury, a contented court.",
  },
  {
    date: "2026-12-27",
    text: "Pajajaran's story now begins in 932, at the founding of the kingdom.",
  },
  {
    date: "2026-12-27",
    text: "Perlak's story hands over to Samudera Pasai in 1267, as the record has it.",
  },
  {
    date: "2026-12-27",
    text: "Pajajaran now carries the Bubat episode of 1357.",
  },
];
