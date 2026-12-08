// Saved games as text (8 Dec 2026). A save is indented JSON, and a string longer than 70
// characters is stored as {"$s": [pieces of at most 60 characters]} so that every line of a saved
// file stays within 100 characters and can be reviewed. Reading joins the pieces again, and a
// save written the old way (plain strings on one line) reads the same, so old saves still load.
const SAVE_LONG = 70,
  SAVE_PIECE = 60;
function savePieces(s) {
  const out = [];
  for (let i = 0; i < s.length;) {
    let end = Math.min(i + SAVE_PIECE, s.length);
    const last = s.charCodeAt(end - 1);
    if (end < s.length && last >= 0xd800 && last <= 0xdbff) end--; // do not split a surrogate pair
    out.push(s.slice(i, end));
    i = end;
  }
  return out;
}
function saveText(value) {
  return JSON.stringify(
    value,
    (k, v) => (typeof v === "string" && v.length > SAVE_LONG ? { $s: savePieces(v) } : v),
    2,
  );
}
function loadText(text) {
  return JSON.parse(text, (k, v) =>
    v && typeof v === "object" && Array.isArray(v.$s) && Object.keys(v).length === 1
      ? v.$s.join("")
      : v,
  );
}
