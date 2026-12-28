#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
// Builds site/walkthrough/index.html from tools/walkthrough.json, the record the scripted
// playthrough writes when it finishes. Nothing on the page is typed in by hand: every date,
// click count, card count and meter comes from that record, and the documented entry dates come
// from site/data-war-entry.js, the same table the game reads (Irvan, 10 Dec 2026).
// Run: node tools/build_walkthrough.js. The scripted playthrough workflow regenerates the page and fails
// when the committed copy differs, so a rules change that moves the scripted playthrough cannot leave the page
// saying what used to be true.
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  prettier = require("prettier");
const { labelHtml } = require("./table_labels.js");

const ROOT = path.resolve(__dirname, "..");
const rec = JSON.parse(
  fs.readFileSync(path.join(__dirname, "walkthrough.json"), "utf8"),
);
// A self-test's own fault: nameOf's refusal had never printed a word, because every record names a
// realm the realm data carries. BUILD_WALKTHROUGH_BREAK=realm renames the first run's realm, and
// nothing else sets it.
if (process.env.BUILD_WALKTHROUGH_BREAK === "realm")
  rec.runs[0].realm = "Nowhere";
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
// What each realm is called on the page, from the one function the game names realms with
// (site/realm-name.js), read at the year the page introduces it: its own start year. The record
// binds a run by the name it started under, so that string stays the key everywhere below and only
// what the page prints goes through the function (bendang #5, the rest of the name sweep). A page
// that typed the name would keep calling a realm Perlak after the game had renamed it, which is
// exactly what the succession map and realms-over-time did on 24 December 2026.
const realmData = (() => {
  const c = strykerContext({ KINGDOMS: [] });
  const dir = path.join(ROOT, "site");
  // The game's own dateT, from the file that defines it, rather than a copy kept in step by hand:
  // the copy read 1946.97968 where the game reads 1946.97741, most of a day out.
  vm.runInContext(fs.readFileSync(path.join(dir, "data-map.js"), "utf8"), c);
  for (const f of fs.readdirSync(dir))
    if (/^data-realm-.*\.js$/.test(f))
      vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), c);
  vm.runInContext(fs.readFileSync(path.join(dir, "realm-name.js"), "utf8"), c);
  return c;
})();

/**
 * The name a page gives a realm, from the one function the game names realms with.
 *
 * The record binds a run by the name it started under, so that string is what this is handed; the
 * answer is what the game calls that realm at the year the page introduces it. A record that names
 * a realm the data does not carry, or one the game names differently at that year, throws here
 * rather than printing a name the game does not use: a byte diff tells the next person that a page
 * changed, and this tells them which realm, at which year, and what the page should have said.
 * @param {string} realm The realm name the playthrough record carries.
 * @returns {string} What the page calls that realm.
 */
/** The name a page's heading uses: the realm's earlier name, then its later one in brackets, the
 *  way Irvan wrote it on 28 December 2026 (overnight decisions page): "Sunda (Pajajaran)". A realm
 *  whose two names are the same shows one. */
function headingName(realm) {
  const K = realmData.KINGDOMS.find((k) => k.name === realm);
  const early = nameOf(realm);
  const later = K && K.name;
  return later && later !== early ? early + " (" + later + ")" : early;
}
function nameOf(realm) {
  const K = realmData.KINGDOMS.find((k) => k.name === realm);
  if (!K)
    throw new Error(
      "the walkthrough record names a realm the realm data does not carry: " +
        realm +
        " (the data has " +
        realmData.KINGDOMS.map((k) => k.name).join(", ") +
        ")",
    );
  // The record is keyed by the realm's own name, and the page shows what the game calls that realm
  // at the year the walk starts. Those stopped being the same string on 27 December 2026, when
  // Pajajaran's start moved to 932 and the realm took the name Pajajaran only from 1482: the page
  // says Sunda at 932, the record and the page's slug stay keyed to the realm (site/realm-name.js).
  return realmData.realmNameAt(K, K.year, {});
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
  if (r.entryCards?.length && dates[id])
    return esc(dates[id]) + " (" + esc(kinds[id]) + " entry)";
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
// One followable sequence per realm, from the first run recorded for it. Advance clicks are not
// in the record: a person presses Advance until the next card appears, so the list is the cards.
// Irvan, 10 December 2026, on the step list: "make it as detailed as possible". So a card is
// quoted in full, with only its runs of whitespace collapsed: nothing is cut short.
function one(t) {
  // No `|| ""`: the one call site hands this a card only when the record has one, so a fallback
  // here would be an arm no run can reach.
  return String(t).replace(/\s+/g, " ").trim();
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
    esc(nameOf(r.realm)) +
    ", " +
    steps.length +
    " steps</h3>\n" +
    out
  );
}

// --- the page shell ---------------------------------------------------
const STYLE = `    <style>
      h1 {
        font:
          600 clamp(24px, 3.6vw, 34px) / 1.15 Georgia,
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
`;

const navBar = (here) =>
  "      <nav>\n" +
  '        <a href="../">bendang</a> · <a href="../details/">Details</a> ·\n' +
  '        <a href="./">Walkthrough</a>' +
  (here ? " · " + esc(here) : "") +
  "\n      </nav>\n";

const footer =
  "      <footer>\n" +
  "        Built with AI assistance (Instinct and others). Not everything has been\n" +
  "        reviewed by Irvan. Generated from the scripted playthrough; the\n" +
  "        record behind it is <code>tools/walkthrough.json</code>.\n" +
  "      </footer>\n";

function shell(title, here, body) {
  return (
    '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n' +
    '    <meta name="viewport" content="width=device-width,initial-scale=1" />\n' +
    // The title is markup like the rest of the page, so an ampersand in a realm's name is
    // written as the entity the HTML validator wants.
    "    <title>" +
    esc(title) +
    "</title>\n" +
    '    <link rel="stylesheet" href="../bendang.css" />\n' +
    STYLE +
    "  </head>\n  <body>\n    <main>\n" +
    navBar(here) +
    body +
    footer +
    "    </main>\n" +
    '    <script src="../version-label.js" defer></script>\n' +
    "  </body>\n</html>\n"
  );
}

// --- the tables -------------------------------------------------------
const runTable = (runs) =>
  '      <div class="ptable" tabindex="0">\n        <table>\n          <thead>\n' +
  "            <tr>\n              <th>Realm</th>\n              <th>Wall clock</th>\n" +
  "              <th>Entry date</th>\n              <th>Struggle cards</th>\n" +
  "              <th>Clicks</th>\n              <th>Eras</th>\n              <th>Ending</th>\n" +
  "            </tr>\n          </thead>\n          <tbody>\n" +
  runs
    .map((r) =>
      row([
        cell(esc(nameOf(r.realm))),
        cell("clock " + (r.clock ? "+" + r.clock + " ms" : "0")),
        cell(entryCell(r)),
        cell(String(r.warCards)),
        cell(String(r.clicks)),
        cell(esc(erasCell(r.eras))),
        cell(endCell(r)),
      ]),
    )
    .join("\n") +
  "\n          </tbody>\n        </table>\n      </div>\n";

const snapTable = (runs) =>
  '      <div class="ptable" tabindex="0">\n        <table>\n          <thead>\n' +
  "            <tr>\n              <th>Realm</th>\n              <th>Year</th>\n" +
  "              <th>Cities</th>\n              <th>Gold</th>\n              <th>Food</th>\n" +
  "              <th>Production</th>\n              <th>Technology</th>\n              <th>Strength</th>\n" +
  "              <th>Happiness</th>\n            </tr>\n          </thead>\n          <tbody>\n" +
  runs
    .map((r) =>
      row([
        cell(esc(nameOf(r.realm))),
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
    .join("\n") +
  "\n          </tbody>\n        </table>\n      </div>\n";

const expectTable = (realms) =>
  '      <div class="ptable" tabindex="0">\n        <table>\n          <thead>\n' +
  "            <tr>\n              <th>Realm</th>\n              <th>\n" +
  "                Expected end state, as era, year, cities, gold, food,\n" +
  "                production, technology, strength, happiness\n" +
  "              </th>\n            </tr>\n          </thead>\n          <tbody>\n" +
  realms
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
    .join("\n") +
  "\n          </tbody>\n        </table>\n      </div>\n";

const scope =
  '      <p class="scope">\n' +
  "        <strong>Generated, not written.</strong> This page is built from\n" +
  "        <code>tools/walkthrough.json</code>, the record the scripted\n" +
  "        playthrough writes when it finishes, by\n" +
  "        <code>node tools/build_walkthrough.js</code>. The scripted playthrough workflow\n" +
  "        regenerates it on every change to the game and fails when the committed\n" +
  "        page differs, so a rules change that moves the scripted playthrough cannot leave this\n" +
  "        page saying what used to be true. Do not edit it by hand.\n" +
  "      </p>\n";

const howItPlays = () =>
  "      <h2>How the scripted playthrough plays</h2>\n      <ul>\n" +
  "        <li>\n          Each realm is started from its own link, then the documented option on\n" +
  "          every card, with Advance in between. One page per realm lists that\n" +
  "          realm's own sequence.\n        </li>\n" +
  "        <li>\n          Each run gets its own wall clock, and one realm is replayed with the\n" +
  "          clock set 600000 ms later: the same clicks have to produce the same\n" +
  "          save byte for byte, so nothing in the game reads the clock.\n        </li>\n" +
  "        <li>\n          A run ends when the game ends or at 2023, whichever comes first, and\n" +
  "          is capped at " +
  rec.cap +
  " clicks.\n        </li>\n" +
  "        <li>\n          Each run's end state is compared with the numbers the test expects, so\n" +
  "          a change that moves any of them fails the scripted playthrough instead of passing\n" +
  "          quietly.\n        </li>\n      </ul>\n";

const cannotShow =
  "      <h2>What this page cannot show</h2>\n      <ul>\n" +
  "        <li>\n          One path, not every path. The scripted playthrough takes the documented\n" +
  "          option every time, so a realm played differently is not on this page and its\n" +
  "          numbers would not match.\n        </li>\n" +
  "        <li>\n          It is only as fresh as the last green walk. If the page and the record\n" +
  "          disagree, the workflow fails rather than picking one.\n        </li>\n" +
  "        <li>\n          No timing. The record deliberately holds no clock and no duration, so\n" +
  "          the page says what happened, not how fast.\n        </li>\n      </ul>\n";

// The realms the record covers, in the order the walks ran, which is the picker's own order.
const realmsWalked = () => {
  const seen = new Set();
  return rec.runs
    .filter((r) => !seen.has(r.realm) && seen.add(r.realm))
    .map((r) => r.realm);
};

// The index: every realm the walks cover, in the picker's order, with the end state each one
// reached and a link to the page that follows it step by step (bendang #53, Irvan 22 Dec 2026:
// "those should be walkthrough for all realms").
function indexPage() {
  const rows = realmsWalked()
    .map((realm) => {
      const runs = rec.runs.filter((r) => r.realm === realm);
      const last = runs[runs.length - 1];
      return row([
        cell(
          '<a href="' + slug(realm) + '.html">' + esc(nameOf(realm)) + "</a>",
        ),
        cell(entryCell(last)),
        cell(String(last.clicks)),
        cell(esc(erasCell(last.eras))),
        cell(
          last.snap.t.toFixed(1) +
            " · gold " +
            last.snap.gold +
            " · food " +
            last.snap.food +
            " · production " +
            last.snap.prod +
            " · technology " +
            last.snap.tech +
            " · strength " +
            last.snap.str +
            " · happiness " +
            last.snap.happy,
        ),
      ]);
    })
    .join("\n");
  const body =
    "      <h1>The documented walkthrough, realm by realm</h1>\n" +
    scope +
    howItPlays() +
    "      <h2>Every realm, in the picker's order</h2>\n" +
    "      <p>\n        Each row is one realm the scripted playthrough walks, with the end state\n" +
    "        that walk reached. The realm's name opens the page that follows it card by\n" +
    "        card.\n      </p>\n" +
    '      <div class="ptable" tabindex="0">\n        <table>\n          <thead>\n' +
    "            <tr>\n              <th>Realm</th>\n              <th>Entry date</th>\n" +
    "              <th>Clicks</th>\n              <th>Eras</th>\n              <th>End state</th>\n" +
    "            </tr>\n          </thead>\n          <tbody>\n" +
    rows +
    "\n          </tbody>\n        </table>\n      </div>\n" +
    cannotShow;
  return shell("The documented walkthrough", "", body);
}

// One realm's page: its own sequence, quoted in full, and the numbers its walk ended with.
function realmPage(r) {
  const runs = rec.runs.filter((x) => x.realm === r.realm);
  const body =
    "      <h1>The documented walkthrough, " +
    esc(headingName(r.realm)) +
    "</h1>\n" +
    scope +
    '      <h2 id="follow">Follow it yourself</h2>\n' +
    "      <p>\n        The same sequence the test plays, in order, so a person can follow it on\n" +
    '        the live game at\n        <a href="https://vanipy.com/bendang/">vanipy.com/bendang</a>. Pick\n' +
    "        " +
    esc(nameOf(r.realm)) +
    " from the realm bar, then take each option below when its card\n" +
    "        appears. Between two steps you press Advance until the next card shows.\n" +
    "        Each card is quoted in full, exactly as the game shows it, with only its\n" +
    "        line breaks closed up. The year beside each step is the year the run was\n" +
    "        in when it took that decision, so a card that arrives at a different year\n" +
    "        means the game has changed since this page was generated.\n      </p>\n" +
    followFor(r) +
    "      <h2>What the run did</h2>\n" +
    runTable(runs) +
    '      <p class="muted">\n        The entry column shows the documented date from the game table.\n' +
    "        For an armed entry it also shows when the run actually entered the struggle.\n" +
    "        The other entries have their own chapters rather than an armed struggle.\n      </p>\n" +
    "      <h2>The end state the run reached</h2>\n" +
    snapTable(runs) +
    "      <h2>The numbers the test holds it to</h2>\n" +
    expectTable([r.realm]) +
    cannotShow;
  return shell(
    "The documented walkthrough, " + headingName(r.realm),
    esc(headingName(r.realm)),
    body,
  );
}

// Every page the generator writes, by file name. The index is first, and each realm the record
// covers gets one page of its own, so the stale check can compare all of them.
function pages() {
  const out = new Map();
  out.set("index.html", indexPage());
  for (const realm of realmsWalked())
    out.set(
      slug(realm) + ".html",
      realmPage(rec.runs.find((r) => r.realm === realm)),
    );
  return out;
}

// BENDANG_BUILD_OUT lets a check write the pages somewhere else, so it can compare what the
// generator makes today with what is committed. The index goes exactly where it is told and the
// realm pages go beside it. The destination is a function so both of its arms can be reached:
// tools/build_tools_tests.js calls it with one and without.
function outPath(out) {
  return out || path.join(ROOT, "site/walkthrough/index.html");
}
if (require.main === module) {
  const out = outPath(process.env.BENDANG_BUILD_OUT);
  const dir = path.dirname(out);
  fs.mkdirSync(dir, { recursive: true });
  const all = pages();
  const writes = [];
  for (const [name, html] of all) {
    const dest = name === "index.html" ? out : path.join(dir, name);
    // The page's tables stack on a phone, and a stacked cell shows the column header it sits
    // under, so the labels are written here by the same pass the rest of the site uses (#41).
    const labelled = labelHtml(html);
    // Formatted through prettier here rather than by hand, so the file the generator writes is
    // the file `npm run format` expects and the stale check compares like for like.
    writes.push(
      prettier.format(labelled, { filepath: dest }).then((formatted) => {
        fs.writeFileSync(dest, formatted);
        return dest + " " + formatted.split("\n").length + " lines";
      }),
    );
  }
  Promise.all(writes).then((lines) => {
    for (const l of lines) console.log("wrote " + l);
  });
}
module.exports = { entryCell, endCell, followFor, one, outPath, pages };
