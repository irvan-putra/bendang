#!/usr/bin/env node
// The player-facing status notes, from their JSON source (bendang #86).
//
// site/data-status-notes.js is what the game tells a returning player: one entry per change, with
// the date it shipped, newest first, over the week window the panel shows. The entries are data, so
// they live in site/data-status-notes.json and this tool writes the script the page loads from
// them - through the shared data-builder skeleton, formatted by prettier, so the committed script
// and the build are the same file. tools/status_notes_check.js still loads what the page loads,
// and the pair test in tools/data_tests.js is what makes that the source.
//
// Run: node tools/build_status_notes.js
const path = require("path");
const { message, build, cli } = require("./data_source_build.js");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "site", "data-status-notes.js");
const SOURCE = path.join(ROOT, "site", "data-status-notes.json");

const HEAD =
  "// bendang status notes: the player-facing changes the game tells a returning player about, one\n" +
  "// entry per change, each with the date it shipped (bendang #60, Irvan 27 December 2026: keep status\n" +
  "// notes on a week window and track no version, the week being provisional and extended when there\n" +
  "// are real players to design for). The game shows the entries from the last week and nothing older.\n" +
  "// tools/status_notes_check.js refuses an entry with no readable date, so the file cannot drift into\n" +
  "// a mix of dated and undated rows. Newest first, because that is the order the panel shows them in.\n" +
  "// A change whose date cannot be read off the record stays out rather than taking a guessed date.\n";

/**
 * The script the page loads, for the notes the source carries.
 * @param {Array} notes the entries: a date and a line of text
 * @returns {string} the script, before prettier has laid it out
 */
function render(notes) {
  return HEAD + "const STATUS_NOTES = " + JSON.stringify(notes) + ";\n";
}

/**
 * Write the script from the source.
 * @param {{source?: string, out?: string, log?: Function, err?: Function}} [o]
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function main(o) {
  return build({
    name: "status notes",
    source: SOURCE,
    out: OUT,
    text: render,
    say: (notes, text) => notes.length + " notes, " + text.length + " bytes",
    ...o,
  });
}

module.exports = { render, message, main, HEAD, OUT, SOURCE };

if (require.main === module) cli({ main, source: SOURCE, out: OUT });
