#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// The status notes' guard (bendang #60). The game shows a returning player the player-facing changes
// from the last week, and the notes carry their own dates because nothing records which version a
// player is on. This check holds the file that feeds that panel:
//   - every entry has a date it can read and a line of text, so the file cannot drift into a mix of
//     dated and undated rows;
//   - every date is a real day, and not one in the future, which is a typo rather than news;
//   - no two entries repeat the same date and text;
//   - the entries run newest first, which is the order the panel shows them in.
// It also asks the window the game asks, with the clock seeded: a note from yesterday is shown, one
// from eight days ago is not, an empty list shows nothing, and a note dated tomorrow waits.
// Run: node tools/status_notes_check.js [--self-test] [--root DIR]
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  vm = require("vm"),
  { spawnSync } = require("child_process");

const ROOT = path.join(__dirname, "..");
const DAY = 86400000;
const FILES = ["site/data-status-notes.js", "site/status-notes.js"];

// The notes file and the window functions, loaded the way the page loads them: as scripts sharing
// one context.
function loadTree(dir) {
  const c = strykerContext({});
  for (const f of FILES)
    vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), c, {
      filename: f,
    });
  // The notes are a const in a script, so they are lexical rather than a property of the context:
  // ask the context for the name instead of reading it off the object.
  try {
    c.STATUS_NOTES = vm.runInContext("STATUS_NOTES", c);
  } catch (err) {
    c.STATUS_NOTES = undefined;
  }
  return c;
}

// What is wrong with the notes, one line each.
function problems(c, today) {
  const out = [];
  const notes = c.STATUS_NOTES;
  if (!Array.isArray(notes) || !notes.length)
    return ["STATUS_NOTES is not a non-empty array of notes"];
  const now = c.statusNoteDay(today);
  const seen = new Set();
  let previous = "";
  for (const [i, n] of notes.entries()) {
    const where = "entry " + (i + 1);
    const date = n && typeof n.date === "string" ? n.date : "";
    const at = c.statusNoteDay(date);
    if (!Number.isFinite(at))
      out.push(where + ": no date this check can read (" + date + ")");
    else if (new Date(at).toISOString().slice(0, 10) !== date)
      out.push(where + ": " + date + " is not a day");
    else if (Number.isFinite(now) && at - now > DAY)
      out.push(where + ": " + date + " is in the future");
    const text = n && typeof n.text === "string" ? n.text.trim() : "";
    if (!text) out.push(where + ": no text");
    const key = date + "|" + text;
    if (seen.has(key)) out.push(where + ": repeats " + date);
    seen.add(key);
    if (date && previous && date > previous)
      out.push(
        where +
          ": " +
          date +
          " follows " +
          previous +
          ", and the list runs newest first",
      );
    if (date) previous = date;
  }
  return out;
}

// What is wrong with the window, with the clock seeded.
function windowProblems(c) {
  const out = [];
  const note = (date) => ({ date: date, text: "a change" });
  const ask = (notes, today) => c.statusNotesWindow(notes, today);
  if (ask([note("2026-12-26")], "2026-12-27").length !== 1)
    out.push("a note from yesterday is not in the window");
  if (ask([note("2026-12-19")], "2026-12-27").length !== 0)
    out.push("a note from eight days ago is still in the window");
  if (ask([], "2026-12-27").length !== 0)
    out.push("an empty list shows something");
  if (ask([note("2026-12-28")], "2026-12-27").length !== 0)
    out.push("a note dated tomorrow is in the window");
  if (ask([{ date: "not a day", text: "x" }], "2026-12-27").length !== 0)
    out.push("a note with no readable date is in the window");
  if (ask(null, "2026-12-27").length !== 0)
    out.push("no list at all shows something");
  if (
    c.statusNotesKey([note("2026-12-24"), note("2026-12-26")]) !== "2026-12-26"
  )
    out.push("the seen mark is not the newest date");
  if (c.statusNoteDate("2026-12-26") !== "26 December 2026")
    out.push("a note's date does not read as a day");
  if (c.statusNoteDate("not a day") !== "not a day")
    out.push("a date the panel cannot read does not come back as it went in");
  return out;
}

// The window is asked in the player's own day, and this is the case a UTC machine hides: at 00:30
// in Jakarta the local day is already the 28th while UTC is still on the 27th, so a note dated the
// 28th has to show there and must not show yet in UTC. Each run is a child with its own TZ, because
// a process cannot change its own timezone after it starts.
// What a probe that answered nothing is reported as: what it said on stderr, so a broken window
// file reads as itself rather than as a parse error, and an empty stderr reads as an empty answer.
function noAnswer(r) {
  return {
    day: "no answer (" + (r.stderr || "").slice(0, 160) + ")",
    shown: -1,
  };
}

function timezoneProblems(dir = ROOT) {
  const out = [];
  const probe =
    "const fs = require('fs'), vm = require('vm');" +
    // The child is a fresh process, so it needs the helper on its own: the parent's require does
    // not reach it, and a probe that throws is read as the window answering nothing (found
    // 28 December 2026, the check red on both timezones).
    "const { strykerContext } = require(" +
    JSON.stringify(path.join(__dirname, "stryker_context.js")) +
    ");" +
    "const c = strykerContext({});" +
    "vm.runInContext(fs.readFileSync(process.env.NOTE_FILE, 'utf8'), c);" +
    "const day = c.statusNoteToday(Date.parse('2026-12-27T17:30:00Z'));" +
    "const shown = c.statusNotesWindow([{ date: '2026-12-28', text: 'a change' }], day).length;" +
    "console.log(JSON.stringify({ day: day, shown: shown }));";
  const ask = (tz) => {
    const r = spawnSync(process.execPath, ["-e", probe], {
      env: Object.assign({}, process.env, {
        TZ: tz,
        NOTE_FILE: path.join(dir, FILES[1]),
      }),
      encoding: "utf8",
    });
    try {
      return JSON.parse(r.stdout);
    } catch (err) {
      return noAnswer(r);
    }
  };
  const jakarta = ask("Asia/Jakarta");
  if (jakarta.day !== "2026-12-28")
    out.push("00:30 in Jakarta is read as " + jakarta.day + ", not the 28th");
  if (jakarta.shown !== 1)
    out.push("a note dated today in Jakarta does not show at 00:30 local");
  const utc = ask("UTC");
  if (utc.day !== "2026-12-27")
    out.push("the same moment is read as " + utc.day + " in UTC, not the 27th");
  if (utc.shown !== 0)
    out.push("a note dated the 28th shows before the day has turned in UTC");
  return out;
}

function report(dir, today) {
  const c = loadTree(dir);
  const found = problems(c, today).concat(windowProblems(c));
  // The timezone case reads the file that ships, not a fixture.
  return dir === ROOT ? found.concat(timezoneProblems()) : found;
}

// Each case is a notes file that breaks one rule, and has to be refused. The list is an argument so
// a test can hand the self test a case nothing can refuse and see it say so.
const CASES = [
  ["undated", "[{ text: 'a change' }]", "no date this check can read"],
  ["not a day", "[{ date: '2026-02-31', text: 'a change' }]", "is not a day"],
  ["future", "[{ date: '2099-01-01', text: 'a change' }]", "is in the future"],
  ["no text", "[{ date: '2026-12-26', text: '  ' }]", "no text"],
  [
    "repeat",
    "[{ date: '2026-12-26', text: 'a change' }, { date: '2026-12-26', text: 'a change' }]",
    "repeats 2026-12-26",
  ],
  [
    "order",
    "[{ date: '2026-12-25', text: 'older' }, { date: '2026-12-26', text: 'newer' }]",
    "and the list runs newest first",
  ],
  ["empty", "[]", "not a non-empty array"],
  ["no list", "({})", "not a non-empty array"],
];

function selfTest(cases = CASES) {
  const real = fs.readFileSync(path.join(ROOT, FILES[1]), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "status-notes-"));
  const failures = [];
  fs.mkdirSync(path.join(dir, "site"));
  fs.writeFileSync(path.join(dir, FILES[1]), real);
  for (const [name, body, wanted] of cases) {
    fs.writeFileSync(
      path.join(dir, FILES[0]),
      "const STATUS_NOTES = " + body + ";\n",
    );
    const got = report(dir, "2026-12-27");
    if (!got.some((p) => p.includes(wanted)))
      failures.push(
        name +
          ": expected a problem saying " +
          wanted +
          ", got " +
          JSON.stringify(got),
      );
  }
  fs.rmSync(dir, { recursive: true, force: true });
  if (failures.length) {
    for (const f of failures) console.error("self test: " + f);
    return 1;
  }
  console.log("self test: every broken notes file was refused");
  return 0;
}

function main(o = {}) {
  if (o.selfTest) return selfTest(o.cases);
  const today = o.today || new Date().toISOString().slice(0, 10);
  const found = report(o.root || ROOT, today);
  if (found.length) {
    for (const p of found) console.error("status notes: " + p);
    return 1;
  }
  console.log("status notes: every entry is dated and the window holds");
  return 0;
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf("--root");
  process.exitCode = main({
    selfTest: argv.includes("--self-test"),
    root: at < 0 ? undefined : argv[at + 1],
  });
}
module.exports = {
  problems,
  noAnswer,
  windowProblems,
  timezoneProblems,
  report,
  selfTest,
  main,
};
