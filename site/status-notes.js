// bendang status notes: which of the dated notes in site/data-status-notes.js a player is shown,
// and which of them they have already seen. The rule is Irvan's, 27 December 2026: the notes carry
// their own dates and the game shows the last week of them, with nothing recording which version a
// player is on. The week is provisional, extended when there are real players to design for.
//
// Pure functions, no DOM, so the window can be asked with a seeded clock: the check in
// tools/status_notes_check.js asks it for a note from yesterday, one from eight days ago, an empty
// list and a note dated tomorrow.
const STATUS_NOTE_DAYS = 7;

// The player's own day, not UTC's: a note shipped this morning in Jakarta is today there while UTC
// is still on yesterday, and a window measured in UTC would drop it until the UTC day turned
// (Irvan, 27 December 2026). Built from the local fields, so the day is the one the player is in.
function statusNoteToday(now) {
  const d =
    now instanceof Date ? now : new Date(now == null ? Date.now() : now);
  const pad = (n) => (n < 10 ? "0" + n : String(n));
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

// A note's date as milliseconds at the start of that day, UTC, or NaN when it is not a day.
function statusNoteDay(iso) {
  const t = Date.parse(iso + "T00:00:00Z");
  return Number.isFinite(t) ? t : NaN;
}

// The notes from the last `days` days, today included. A note dated after today is not news yet, and
// a note with no readable date is never shown: the panel says what changed, not what it could not
// date.
function statusNotesWindow(notes, todayISO, days) {
  const span = (Number.isFinite(days) ? days : STATUS_NOTE_DAYS) * 86400000;
  const now = statusNoteDay(todayISO);
  if (!Number.isFinite(now) || !Array.isArray(notes)) return [];
  return notes.filter((n) => {
    const d = statusNoteDay(n && n.date);
    if (!Number.isFinite(d)) return false;
    const age = now - d;
    return age >= 0 && age < span;
  });
}

// A date as a player reads it: "26 December 2026", built without a locale so two machines agree
// on it. A date it cannot read comes back as it went in rather than as a wrong day.
const STATUS_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
function statusNoteDate(iso) {
  const t = statusNoteDay(iso);
  if (!Number.isFinite(t)) return iso;
  const d = new Date(t);
  return (
    d.getUTCDate() +
    " " +
    STATUS_MONTHS[d.getUTCMonth()] +
    " " +
    d.getUTCFullYear()
  );
}

// What a player has seen, as a date: the newest note in the window. Storing that rather than a
// version keeps the promise of no version tracking: the mark is the last date shown, and it only
// moves forward when a note is newer than it.
function statusNotesKey(notes) {
  let newest = "";
  for (const n of Array.isArray(notes) ? notes : [])
    if (n && typeof n.date === "string" && n.date > newest) newest = n.date;
  return newest;
}
