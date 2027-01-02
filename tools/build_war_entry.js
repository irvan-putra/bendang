#!/usr/bin/env node
// When the struggle reaches each realm, from its JSON source (bendang #86).
//
// site/data-war-entry.js is the war shape Irvan picked on 10 December 2026: the struggle enters
// each realm on its own documented clock, with the date and the source the revolution record gives.
// The dates are written as dateT(year, month, day) - the helper in site/data-map.js - so the JSON
// carries the three numbers and this tool writes the call; a citation the script wraps over two
// lines is carried in the JSON in the same parts, so joining them is the citation.
//
// Run: node tools/build_war_entry.js
const path = require("path");
const { message, build, cli } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-war-entry.js");
const SOURCE = path.join(ROOT, "site", "data-war-entry.json");

const HEAD =
  "// bendang rules core: world data, when the struggle reaches each realm. The war shape Irvan\n" +
  "// picked on 10 Dec 2026 (option B: the struggle enters each realm on its own documented clock),\n" +
  "// with Kutai's joining date moved to 10 April 1950. Dates and sources are the revolution record:\n" +
  "// https://vanipy.com/bendang/notes/revolution-record/\n" +
  "// kind names what the record shows: armed (a fight), capital (the Republic's seat), split (a\n" +
  "// divided elite), federal (the political route), transfer (outside the Republic until 1963).\n" +
  "// The kinds whose record shows a fight: these realms get a struggle card.\n";

// The helper that reads a row: code, not data, so it stays here rather than in the JSON.
const TAIL = `
// When this realm becomes part of Indonesia: the national transfer of 27 Dec 1949, or its own
// joining date (Bali, Gowa, Kutai, Ternate & Tidore 1950; Raja Ampat 1 May 1963). Option B.
function sovereigntyT(K) {
  return K && K.joinT ? K.joinT : SOVEREIGNTY;
}
`;

/**
 * The script the page loads, for the rows the source carries.
 * @param {{fight: string[], entries: Array}} data the kinds that show a fight, and the rows
 * @returns {string} the script, before prettier has laid it out
 */
function render(data) {
  const rows = data.entries
    .map(({ realmId, date, kind, src }) => {
      const citation = src.map((part) => JSON.stringify(part)).join(" + ");
      return (
        "{\n    realmId: " +
        JSON.stringify(realmId) +
        ",\n    y: dateT(" +
        date.join(", ") +
        "),\n    kind: " +
        JSON.stringify(kind) +
        ",\n    src: " +
        citation +
        ",\n  }"
      );
    })
    .join(",\n  ");
  return (
    HEAD +
    "const WAR_ENTRY_FIGHT = " +
    JSON.stringify(data.fight) +
    ";\nconst WAR_ENTRY = [\n  " +
    rows +
    ",\n];\n" +
    TAIL
  );
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  return build({
    name: "war entry",
    source: SOURCE,
    out: OUT,
    text: render,
    say: (data, text) =>
      data.entries.length + " realms, " + text.length + " bytes",
    ...o,
  });
}

module.exports = { render, message, main, HEAD, TAIL, OUT, SOURCE };

if (require.main === module) cli({ main, source: SOURCE, out: OUT });
