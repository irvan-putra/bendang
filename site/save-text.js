// Saved games as text (8 Dec 2026). A save is indented JSON, one value per line, with long
// strings kept whole. Reading also accepts saves written on 8 Dec 2026, where a long string was
// stored as {"$s": [pieces]}; the pieces are joined again on load.
function saveText(value) {
  return JSON.stringify(value, null, 2);
}
function loadText(text) {
  return JSON.parse(text, (k, v) =>
    v &&
    typeof v === "object" &&
    Array.isArray(v.$s) &&
    Object.keys(v).length === 1
      ? v.$s.join("")
      : v,
  );
}
