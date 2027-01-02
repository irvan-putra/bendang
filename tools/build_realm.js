#!/usr/bin/env node
// One realm's script, from its JSON source (bendang #86).
//
// Each realm lives in site/data-realm-<id>.js, which pushes itself into KINGDOMS: its name and
// region, the year it starts, where its capital sits, the year it ends, the notes it carries and
// whatever else the realm needs. The realm is data, so it lives in site/data-realm-<id>.json and
// this tool writes the script the page loads from it, formatted by prettier.
//
// Two things the JSON has to say that JSON cannot say by itself:
//
//   A date. The page reads dateT(y, m, d) from site/data-map.js, so a date is held as
//   {"date": [y, m, d]} and written as that call wherever it appears. A dated note is a pair:
//   {"date": [y, m, d], "text": "..."} in the notes array, written as [dateT(y, m, d), "text"].
//
//   A comment about a value. A comment that explains a value is a field on that value: "why" on an
//   object, printed above the object, and "whyFields": {"<field>": "text"} for the fields inside
//   it. A comment about the code stays a comment here, in this file.
//
// Run: node tools/build_realm.js [--realm aceh]
const fs = require("fs"),
  path = require("path"),
  prettier = require("prettier"),
  { message } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const REALMS = path.join(ROOT, "site");
const WRAP = 85;

const outPath = (id) => path.join(REALMS, `data-realm-${id}.js`);
const sourcePath = (id) => path.join(REALMS, `data-realm-${id}.json`);

/**
 * Text as a comment at one indentation, wrapped to the width the hand-written files used, so a
 * long explanation reads the same way it did before it became data.
 * @param {string} text the comment
 * @param {string} indent the whitespace in front of it
 * @returns {string} the comment lines, each ending in a newline
 */
function comment(text, indent) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    if (line && line.length + 1 + w.length > WRAP) {
      lines.push(line);
      line = w;
    } else line = line ? line + " " + w : w;
  }
  if (line) lines.push(line);
  return lines.map((l) => indent + "// " + l + "\n").join("");
}

/**
 * A value as the script writes it: strings quoted, numbers and booleans as they are, objects with
 * bare keys and their comments above them, and a date as the dateT call the game reads.
 * @param {unknown} v the value
 * @param {string} [key] the field it sits under, which decides how it is written
 * @param {string} [indent] the whitespace in front of it, for comments and line breaks
 * @returns {string} the JavaScript
 */
function js(v, key, indent) {
  const pad = indent || "";
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    if (key === "notes" && v.every((n) => n && n.date && n.text))
      return (
        "[\n" +
        v
          .map(
            (n) =>
              pad +
              "  [dateT(" +
              n.date.join(", ") +
              "), " +
              JSON.stringify(n.text) +
              "]",
          )
          .join(",\n") +
        ",\n" +
        pad +
        "]"
      );
    if (v.some((x) => x && typeof x === "object" && !Array.isArray(x)))
      return (
        "[\n" +
        v
          .map((x) => {
            const head = x && x.why ? comment(x.why, pad + "  ") : "";
            return head + pad + "  " + js(x, undefined, pad + "  ");
          })
          .join(",\n") +
        ",\n" +
        pad +
        "]"
      );
    return "[" + v.map((x) => js(x)).join(", ") + "]";
  }
  if (v && typeof v === "object") {
    const keys = Object.keys(v);
    if (keys.length === 1 && keys[0] === "date" && Array.isArray(v.date))
      return "dateT(" + v.date.join(", ") + ")";
    const why = v.whyFields || {};
    const body = keys
      .filter((k) => k !== "why" && k !== "whyFields")
      .map((k) => {
        const x = v[k];
        const head = why[k] ? comment(why[k], pad + "  ") : "";
        const inner =
          x && typeof x === "object" && !Array.isArray(x) && x.why
            ? comment(x.why, pad + "  ")
            : "";
        const name = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k)
          ? k
          : JSON.stringify(k);
        return (
          head + inner + pad + "  " + name + ": " + js(x, k, pad + "  ") + ","
        );
      })
      .join("\n");
    return "{\n" + body + "\n" + pad + "}";
  }
  return JSON.stringify(v);
}

/**
 * The script the page loads, for the realm the source carries.
 * @param {object} realm the realm
 * @returns {string} the script, before prettier has laid it out
 */
function render(realm) {
  const why = realm.whyFields || {};
  const body = Object.keys(realm)
    .filter((k) => k !== "why" && k !== "whyFields")
    .map((k) => {
      const head = why[k] ? comment(why[k], "  ") : "";
      const inner =
        realm[k] &&
        typeof realm[k] === "object" &&
        !Array.isArray(realm[k]) &&
        realm[k].why
          ? comment(realm[k].why, "  ")
          : "";
      const name = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
      return head + inner + "  " + name + ": " + js(realm[k], k, "  ") + ",";
    })
    .join("\n");
  return (
    "// bendang rules core: world data, realm: " +
    realm.name +
    ". Pure move, no behavior change.\n" +
    "KINGDOMS.push({\n" +
    body +
    "\n});\n"
  );
}

/**
 * Write one realm's script from its source.
 * @param {string} id the realm
 * @param {{log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function build(id, o) {
  const opt = Object.assign({ log: console.log, err: console.error }, o);
  // BENDANG_BUILD_OUT lets the drift check write a realm somewhere else and compare it with the
  // script that ships, the way the other generators are compared (#86).
  const dest = process.env.BENDANG_BUILD_OUT || outPath(id);
  try {
    const realm = JSON.parse(fs.readFileSync(sourcePath(id), "utf8"));
    const text = await prettier.format(render(realm), {
      filepath: dest,
    });
    fs.writeFileSync(dest, text);
    opt.log("realm " + id + ": " + text.length + " bytes");
    return 0;
  } catch (e) {
    opt.err("realm " + id + ": " + message(e));
    return 1;
  }
}

module.exports = { render, js, comment, build, outPath, sourcePath };

if (require.main === module) {
  const i = process.argv.indexOf("--realm");
  const id = i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : "aceh";
  build(id).then((code) => {
    process.exitCode = code;
  });
}
