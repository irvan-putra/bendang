#!/usr/bin/env node
// Builds site/walkthrough/index.html from tools/walkthrough.json, the record the golden-path
// playthrough writes when it finishes. Nothing on the page is typed in by hand: every date,
// click count, card count and meter comes from that record, and the documented entry dates come
// from site/data-war-entry.js, the same table the game reads (Irvan, 10 Dec 2026).
// Run: node tools/build_walkthrough.js. The golden-path workflow regenerates the page and fails
// when the committed copy differs, so a rules change that moves the walk cannot leave the page
// saying what used to be true.
const fs = require("fs"),
  path = require("path"),
  prettier = require("prettier");

const ROOT = path.resolve(__dirname, "..");
const rec = JSON.parse(
  fs.readFileSync(path.join(__dirname, "walkthrough.json"), "utf8"),
);
const esc = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// The documented entry date per realm, read from the table the game itself uses, so the page and
// the game cannot drift apart.
const MONTH = [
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
const table = fs.readFileSync(
  path.join(ROOT, "site/data-war-entry.js"),
  "utf8",
);
// The table binds a realm by its id; a run records the realm's name, because that is what the
// page shows. The ids come from the realm data itself, so the two are read together.
const idOf = {};
for (const f of fs.readdirSync(path.join(ROOT, "site"))) {
  if (!/^data-realm-.*\.js$/.test(f)) continue;
  const src = fs.readFileSync(path.join(ROOT, "site", f), "utf8");
  const m = src.match(
    /KINGDOMS\.push\(\{\s*\n\s*id: "([^"]+)",\s*\n\s*name: "([^"]+)",/,
  );
  if (m) idOf[m[2]] = m[1];
}
const dates = {};
for (const m of table.matchAll(
  /realmId: "([^"]+)",\s*\n\s*y: dateT\((\d+), (\d+), (\d+)\)/g,
))
  dates[m[1]] = m[4] + " " + MONTH[+m[3] - 1] + " " + m[2];
const kinds = {};
for (const m of table.matchAll(
  /realmId: "([^"]+)",[\s\S]{0,160}?kind: "([^"]+)"/g,
))
  kinds[m[1]] = m[2];

const eraLabel = (e) =>
  e === "war" ? "the struggle" : e === "modern" ? "modern" : e;
const erasCell = (eras) => eras.split(">").map(eraLabel).join(" then ");
const cell = (v) => "          <td>" + v + "</td>\n";
const row = (cells) => "        <tr>\n" + cells.join("") + "        </tr>";

// The two cells that depend on what a played run did: whether the struggle card was drawn, and
// how the run ended. Both are functions of the run they are given, so a test can hand them runs a
// real sweep does not produce and read the sentence back.
function entryCell(r) {
  const id = idOf[r.realm] || r.realm;
  return r.warEntry
    ? (dates[id] ? esc(dates[id]) + ", at " : "at ") + r.warEntry.toFixed(2)
    : "no struggle card" + (kinds[id] ? " (" + esc(kinds[id]) + " entry)" : "");
}
function endCell(r) {
  return r.ending
    ? esc(r.ending)
    : r.snap.t >= 2023
      ? "ran to 2023"
      : "stopped at " + r.snap.t.toFixed(1);
}
module.exports = { entryCell, endCell, followFor, one, outPath };
const runRows = rec.runs
  .map((r) => {
    const entry = entryCell(r);
    const end = endCell(r);
    return row([
      cell(esc(r.realm)),
      cell("clock " + (r.clock ? "+" + r.clock + " ms" : "0")),
      cell(entry),
      cell(String(r.warCards)),
      cell(String(r.clicks)),
      cell(esc(erasCell(r.eras))),
      cell(end),
    ]);
  })
  .join("\n");

const snapRows = rec.runs
  .map((r) =>
    row([
      cell(esc(r.realm)),
      cell(r.snap.t.toFixed(1)),
      cell(String(r.snap.cities)),
      cell(String(r.snap.gold)),
      cell(String(r.snap.food)),
      cell(String(r.snap.prod)),
      cell(String(r.snap.tech)),
      cell(String(r.snap.str)),
      cell(String(r.snap.happy)),
    ]),
  )
  .join("\n");

const expectRows = Object.keys(rec.expect)
  .map((realm) => {
    const e = rec.expect[realm];
    return row([
      cell(esc(realm)),
      cell(
        [
          e.era,
          e.t,
          e.cities,
          e.gold,
          e.food,
          e.prod,
          e.tech,
          e.str,
          e.happy,
        ].join(" · "),
      ),
    ]);
  })
  .join("\n");

// One followable sequence per realm, from the first run recorded for it. Advance clicks are not
// in the record: a person presses Advance until the next card appears, so the list is the cards.
// Irvan, 10 December 2026, on the step list: "make it as detailed as possible". So a card is
// quoted in full, with only its runs of whitespace collapsed: nothing is cut short.
function one(t) {
  return String(t || "")
    .replace(/\s+/g, " ")
    .trim();
}
const slug = (t) =>
  String(t)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");
// One realm's followable sequence: its steps grouped by era, with the card quoted where the record
// has one. It takes the run it renders, so a run that recorded no steps at all is a case the tools'
// test hands in.
function followFor(r) {
  const steps = r.steps || [];
  let out = "";
  let n = 0;
  let era = null;
  let opened = false;
  for (const st of steps) {
    if (st.era !== era) {
      if (opened) out += "        </ol>\n";
      era = st.era;
      out +=
        '        <h4 id="' +
        slug(r.realm) +
        "-" +
        slug(era) +
        '">' +
        esc(eraLabel(era)) +
        "</h4>\n" +
        '        <ol class="steps" start="' +
        (n + 1) +
        '">\n';
      opened = true;
    }
    n++;
    const text = st.card
      ? '<span class="q">' +
        esc(one(st.card)) +
        "</span> then <b>" +
        esc(st.pick) +
        "</b>"
      : "Pick <b>" + esc(st.pick) + "</b> from the realm bar";
    out +=
      '          <li><span class="yr">' +
      st.year.toFixed(1) +
      "</span> " +
      text +
      "</li>\n";
  }
  if (opened) out += "        </ol>\n";
  return (
    '      <h3 id="follow-' +
    slug(r.realm) +
    '">' +
    esc(r.realm) +
    ", " +
    steps.length +
    " steps</h3>\n" +
    out
  );
}
const seen = new Set();
const followHtml = rec.runs
  .filter((r) => !seen.has(r.realm) && seen.add(r.realm))
  .map(followFor)
  .join("");

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Golden path walkthrough</title>
    <style>
      * {
        box-sizing: border-box;
      }
      body {
        overflow-wrap: anywhere;
        margin: 0;
        background: #f4f1eb;
        color: #202b29;
        font:
          17px/1.65 system-ui,
          sans-serif;
      }
      main {
        max-width: 1150px;
        margin: auto;
        padding: 44px 32px 100px;
      }
      main > nav {
        font-size: 14px;
        margin: 12px 0 30px;
      }
      a {
        color: #156c60;
        overflow-wrap: anywhere;
      }
      h1 {
        font:
          600 clamp(24px, 3.6vw, 34px)/1.15 Georgia,
          serif;
        max-width: 900px;
        margin: 30px 0 12px;
      }
      h2 {
        font:
          500 22px/1.3 Georgia,
          serif;
        margin: 40px 0 14px;
      }
      p,
      li {
        max-width: 900px;
      }
      ul {
        padding-left: 24px;
      }
      li {
        margin: 7px 0;
      }
      code {
        font-size: 15px;
      }
      .scope {
        background: #eef2ec;
        border-left: 4px solid #156c60;
        padding: 14px 18px;
        border-radius: 6px;
        font-size: 15.5px;
      }
      .muted {
        color: #5d6b64;
        font-size: 14.5px;
      }
      .ptable {
        overflow-x: auto;
        margin: 14px 0;
      }
      table {
        border-collapse: collapse;
        background: #fff;
        font-size: 14px;
      }
      th,
      td {
        border: 1px solid #e0e0e0;
        padding: 7px 10px;
        text-align: left;
        vertical-align: top;
        white-space: nowrap;
      }
      thead th {
        background: #f0ece2;
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #455a64;
        font-weight: 600;
      }
      h3 {
        font:
          600 18px/1.35 system-ui,
          sans-serif;
        margin: 26px 0 6px;
        color: #2d423c;
      }
      h4 {
        font:
          600 14px/1.4 system-ui,
          sans-serif;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #5d6b64;
        margin: 18px 0 4px;
      }
      ol.steps {
        padding-left: 1.7rem;
        margin: 0 0 12px;
      }
      ol.steps li {
        margin: 7px 0;
        font-size: 15px;
      }
      ol.steps .yr {
        color: #5d6b64;
        font-size: 13px;
        font-variant-numeric: tabular-nums;
        margin-right: 4px;
      }
      ol.steps .q {
        color: #455a64;
      }
      footer {
        border-top: 1px solid #bbc8c0;
        margin-top: 46px;
        padding-top: 18px;
        font-size: 14px;
      }
      @media (max-width: 650px) {
        main {
          padding: 28px 16px 80px;
        }
        table {
          font-size: 13px;
        }
        th,
        td {
          white-space: normal;
          padding: 6px 7px;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <nav>
        <a href="../">bendang</a> · <a href="../details/">Details</a> ·
        <a href="../status/">Status updates</a> · Walkthrough
      </nav>
      <h1>The golden path, as the test plays it</h1>
      <p class="scope">
        <strong>Generated, not written.</strong> This page is built from
        <code>tools/walkthrough.json</code>, the record the golden-path
        playthrough writes when it finishes, by
        <code>node tools/build_walkthrough.js</code>. The golden-path workflow
        regenerates it on every change to the game and fails when the committed
        page differs, so a rules change that moves the walk cannot leave this
        page saying what used to be true. Do not edit it by hand.
      </p>
      <h2>How the walk plays</h2>
      <ul>
        <li>
          Each realm the walk plays is started from its own link, then the first
          open option on every card, with Advance in between. The table below
          names the realms this record covers; it is the walk's own list, not
          every realm the game offers.
        </li>
        <li>
          Each run gets its own wall clock, and one realm is replayed with the
          clock set 600000 ms later: the same clicks have to produce the same
          save byte for byte, so nothing in the game reads the clock.
        </li>
        <li>
          A run ends when the game ends or at 2023, whichever comes first, and
          is capped at ${rec.cap} clicks.
        </li>
        <li>
          Each run's end state is compared with the numbers the test expects, so
          a change that moves any of them fails the walk instead of passing
          quietly.
        </li>
      </ul>
      <h2 id="follow">Follow it yourself</h2>
      <p>
        The same sequence the test plays, in order, so a person can follow it on
        the live game at
        <a href="https://vanipy.com/bendang/">vanipy.com/bendang</a>. Pick the
        realm from the realm bar, then take each option below when its card
        appears. Between two steps you press Advance until the next card shows.
        Each card is quoted in full, exactly as the game shows it, with only its
        line breaks closed up. The year beside each step is the year the run was
        in when it took that decision, so a card that arrives at a different year
        means the game has changed since this page was generated.
      </p>
${followHtml}      <h2>What each run did</h2>
      <div class="ptable" tabindex="0">
        <table>
          <thead>
            <tr>
              <th>Realm</th>
              <th>Wall clock</th>
              <th>Struggle begins</th>
              <th>Struggle cards</th>
              <th>Clicks</th>
              <th>Eras</th>
              <th>Ending</th>
            </tr>
          </thead>
          <tbody>
${runRows}
          </tbody>
        </table>
      </div>
      <p class="muted">
        The struggle column carries the documented date from the game's own
        table and, after it, the year the run actually entered the struggle at.
        Both are shown on purpose: when the two disagree, the run entered late
        and this page says so instead of hiding it. A realm whose record shows a
        handover rather than a fight gets no struggle card.
      </p>
      <h2>The end state each run reached</h2>
      <div class="ptable" tabindex="0">
        <table>
          <thead>
            <tr>
              <th>Realm</th>
              <th>Year</th>
              <th>Cities</th>
              <th>Gold</th>
              <th>Food</th>
              <th>Production</th>
              <th>Technology</th>
              <th>Strength</th>
              <th>Happiness</th>
            </tr>
          </thead>
          <tbody>
${snapRows}
          </tbody>
        </table>
      </div>
      <h2>The numbers the test holds it to</h2>
      <div class="ptable" tabindex="0">
        <table>
          <thead>
            <tr>
              <th>Realm</th>
              <th>
                Expected end state, as era, year, cities, gold, food,
                production, technology, strength, happiness
              </th>
            </tr>
          </thead>
          <tbody>
${expectRows}
          </tbody>
        </table>
      </div>
      <h2>What this page cannot show</h2>
      <ul>
        <li>
          One path, not every path. The walk takes the first open option every
          time, so a realm played differently is not on this page and its
          numbers would not match.
        </li>
        <li>
          It is only as fresh as the last green walk. If the page and the record
          disagree, the workflow fails rather than picking one.
        </li>
        <li>
          No timing. The record deliberately holds no clock and no duration, so
          the page says what happened, not how fast.
        </li>
      </ul>
      <footer>
        Built with AI assistance (Instinct and others). Not everything has been
        reviewed by Irvan. Generated from the golden-path playthrough; the
        record behind it is <code>tools/walkthrough.json</code>.
      </footer>
    </main>
  </body>
</html>
`;

// BENDANG_BUILD_OUT lets a check write the page somewhere else, so it can compare what the
// generator makes today with the page that is committed. The destination is a function so both of
// its arms can be reached: tools/build_tools_tests.js calls it with one and without.
function outPath(out) {
  return out || path.join(ROOT, "site/walkthrough/index.html");
}
if (require.main === module) {
  const out = outPath(process.env.BENDANG_BUILD_OUT);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // Formatted through prettier here rather than by hand, so the file the generator writes is the
  // file `npm run format` expects and the stale check compares like for like.
  prettier.format(html, { filepath: out }).then((formatted) => {
    fs.writeFileSync(out, formatted);
    console.log("wrote " + out, formatted.split("\n").length, "lines");
  });
}
