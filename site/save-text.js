// Saved games as text (8 Dec 2026). A save is indented JSON, and a string longer than 70
// characters is stored as {"$s": [pieces of at most 60 characters]} so that every line of a
// saved file stays within 100 characters and can be reviewed. A piece breaks just after a
// space, keeping the space at its end, so words stay whole; only a single word longer than
// the limit is cut, and then never inside a surrogate pair. Reading joins the pieces again,
// and a save written the old way (plain strings on one line) reads the same, so old saves
// still load.
const SAVE_LONG = 70,
  SAVE_PIECE = 60;
function savePieces(s) {
  const out = [];
  let start = 0;
  for (; s.length - start > SAVE_PIECE;) {
    let end = start + SAVE_PIECE;
    const space = s.lastIndexOf(" ", end - 1);
    if (space >= start)
      end = space + 1; // break just after a space; the space stays
    else if (s.charCodeAt(end - 1) >= 0xd800 && s.charCodeAt(end - 1) <= 0xdbff) end--;
    out.push(s.slice(start, end));
    start = end;
  }
  return out.concat(s.slice(start));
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
