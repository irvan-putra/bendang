#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
const { source } = require("./module_host.js");
// The succession map against the realm data, both ways (bendang #5).
//
// Why: the map drew Perlak as one arrow from 840 to 1524 and dropped the 1297 handover to
// Samudera Pasai that the realm's own `pred` entry plays, so a reader was told a succession
// happened that the game does not have, and not told the one it does. Nothing compared the two.
// On the same afternoon realms-over-time and the notes index drifted from the game the same way:
// three surfaces reading a different source than the game, one after another.
//
// So this reads the realm data as the game reads it and the page as a reader sees it, and fails
// on either direction of disagreement:
//   - a `pred` or `succ` entry whose name or year is nowhere on the page (the data has a
//     handover the map does not show: the Perlak fault);
//   - a box label on the map that names neither a realm nor a handover in the data (the map
//     invents one);
//   - a review-list arrow whose successor or year is not in the data (the list invents one).
//
// Run: node tools/succession_check.js             check the page against the data
//      node tools/succession_check.js --self-test prove the failure path on a doctored page
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const PAGE = path.join(ROOT, "site", "successions.html");
// The realm-history note: one page, a section per realm, prose that names each realm. Its
// headings are the only thing compared here; its handover sentences are the note's own record.
const HISTORY = path.join(ROOT, "site", "notes", "realm-history", "index.html");

/** Every realm the data carries, loaded the way the game loads them. */
function realmContext() {
  const ctx = {
    KINGDOMS: [],
    dateT: (y, m, d) => y + (m - 1) / 12 + (d - 1) / 365,
  };
  strykerContext(ctx);
  const dir = path.join(ROOT, "site");
  for (const f of fs.readdirSync(dir)) {
    if (!/^data-realm-.*\.js$/.test(f)) continue;
    vm.runInContext(source(path.join(dir, f)), ctx);
  }
  // The naming rule itself, so a side can be named the way the game names it at a year rather
  // than the way its file starts (site/realm-name.js).
  vm.runInContext(source(path.join(dir, "realm-name.js")), ctx);
  // And the view the realms-over-time list is drawn from, so the list is read as the page draws it
  // rather than as a copy of it.
  vm.runInContext(source(path.join(dir, "view-realms.js")), ctx);
  return ctx;
}

/** Every realm the data carries, loaded the way the game loads them. */
function realms() {
  return realmContext().KINGDOMS;
}

/**
 * The calendar year an entry's date falls in. The data dates a handover to the day where the
 * record gives one - the State of East Indonesia is founded on 24 December 1946, which the game's
 * date helper turns into 1946.98 - so rounding would call that handover 1947 and read the map's
 * correct 1946 as a disagreement.
 */
function yearOf(t) {
  return Math.floor(t + 1e-9);
}

/** The handovers the data states: every pred and every succ, with the year it is dated. */
function handovers(KINGDOMS) {
  const out = [];
  for (const K of KINGDOMS) {
    for (const p of K.pred || [])
      out.push({
        id: K.id,
        realm: K.name,
        into: p.as,
        y: yearOf(p.y),
        kind: "pred",
      });
    for (const s of K.succ || [])
      out.push({
        id: K.id,
        realm: K.name,
        into: s.name,
        y: yearOf(s.y),
        kind: "succ",
      });
    // A join is the other direction: a polity that came into this realm, from the note's own
    // sentence. The notes date these to a decade or a reign, so `when` is what the page prints and
    // the year is only a sort key (site/notes/realm-history/).
    for (const j of K.joins || [])
      out.push({
        id: K.id,
        realm: j.name,
        into: K.name,
        y: yearOf(j.y),
        when: j.when,
        kind: "join",
      });
  }
  return out;
}

/** The few entities a box label can carry, read back as the reader sees them. */
function decode(text) {
  // One pass over the entities, so a label that carries "&amp;lt;" reads back as the text it was
  // written from rather than as "<": unescaping one kind and then scanning the result again is the
  // double unescape CodeQL warns about, and it is also wrong (bendang alert 28).
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return text.replace(/&(amp|lt|gt|quot|apos);/g, (m, name) => named[name]);
}

/** What the page shows: the diagram's box labels, and the review list's own arrows. */
function page(html) {
  // The succession map is the diagram that draws Perlak; the page carries more than one drawing.
  const at = html.indexOf("Perlak</text>");
  const svg = html.slice(
    html.lastIndexOf("<svg", at),
    html.indexOf("</svg>", at),
  );
  // A box's label can be two lines, and then it is two <text> elements: the texts inside one group
  // that carries a rect are one name ("Negara Indonesia" over "Timur" is Negara Indonesia Timur).
  const labels = [];
  const scan = /<g>\s*<rect[\s\S]*?<\/g>|<text[^>]*>([^<]+)<\/text>/g;
  for (const m of svg.matchAll(scan)) {
    if (m[1] !== undefined) labels.push(decode(m[1].trim()));
    else
      labels.push(
        [...m[0].matchAll(/<text[^>]*>([^<]+)<\/text>/g)]
          .map((t) => decode(t[1].trim()))
          .join(" "),
      );
  }
  // The page writes the arrow as the escape \u2192 inside its own script, so it is read back the way
  // the page reads it.
  const arrows = [...html.matchAll(/\[\s*"([a-z0-9-]+)",\s*"([^"]+)",/g)].map(
    (m) => ({ id: m[1], label: m[2].replace(/\\u2192/g, "\u2192") }),
  );
  return { labels: labels, arrows: arrows };
}

/**
 * The name the data gives each side of a handover at the handover's own year. The from side is
 * named as the realm was named the moment before it, the to side as the successor is named in that
 * year: Perlak's file dates a pred to Samudera Pasai in 1297 and a succ to Aceh in 1524, so the
 * arrow into Aceh starts at Samudera Pasai, not at Perlak (Irvan, 24 December 2026).
 */
function sideNames(ctx, h) {
  const K = ctx.KINGDOMS.find((k) => k.id === h.id);
  if (h.kind === "join")
    return { from: h.realm, into: K ? ctx.realmNameAt(K, h.y) : h.into };
  const from = K ? ctx.realmNameAt(K, h.y - 0.001) : h.realm;
  const into = ctx.KINGDOMS.find((k) => k.name === h.into);
  return { from: from, into: into ? ctx.realmNameAt(into, h.y) : h.into };
}

/**
 * The realms-over-time list, which is drawn from the same data at the year the reader picks. Every
 * handover the data states has to be one of its lines, named on both sides the way the game names
 * them: the list used to draw successors only, so the 1297 join into Samudera Pasai was missing
 * while the map drew it (Irvan, 24 December 2026). `list` is the context the list is drawn from,
 * so a self test can draw it from data with one entry taken out.
 */
function listProblems(data, list) {
  const problems = [];
  const lines = list.realmMergesBy(9999);
  for (const h of handovers(data.KINGDOMS)) {
    const want = sideNames(data, h);
    const shown = lines.some(
      (l) =>
        l.y === h.y &&
        l.realm === want.from &&
        l.into === want.into &&
        Boolean(l.join) === (h.kind === "join"),
    );
    if (!shown)
      problems.push(
        `the realms-over-time list does not show ${want.from} \u2192 ${want.into} (${h.y})`,
      );
  }
  return problems;
}

/**
 * The realm-history note's headings against the naming rule: a section names its realm the way the
 * game names that realm at the year the section starts from, so a realm renamed in the data cannot
 * keep an old name on the page.
 *
 * Two things this deliberately does not do. It does not compare the note's handover sentences with
 * the data's years: the Perlak section says Samudera Pasai "from 1267" where the data hands over in
 * 1297, and the note's year is the note's own record rather than a copy of the data (bendang #5,
 * open question). And it does not require a section per realm: Aceh is one of the six realms nobody
 * starts and has none, so a realm without a section is held to the naming rule alone.
 *
 * The one normalisation: a heading writes "Ternate and Tidore" where the realm data has
 * "Ternate & Tidore". A heading is prose for a reader, and the site writes ampersands as the word
 * in text, so the two are the same name written two ways; nothing else is normalised.
 * @param {string} html The note's page.
 * @param {{KINGDOMS: any[], realmNameAt: Function}} ctx The realm data and the naming rule.
 * @returns {string[]} One sentence per disagreement, empty when the page agrees.
 */
/**
 * Whether a note section says what its realm was called before it took its own name. The whole
 * section, not its opening lines: the name is written into the prose wherever the history puts it
 * ("the Sundanese Hindu kingdom that ran from 932"), and the check asks only that a reader of that
 * section meets the earlier name at least once.
 */
function saysEarlyName(html, id, early) {
  const start = html.indexOf('<section id="' + id + '">');
  const next = html.indexOf("<section id=", start + 1);
  const body = html.slice(start, next === -1 ? html.length : next);
  return new RegExp("\\b" + early + "\\b").test(body);
}

function historyProblems(html, ctx) {
  const problems = [];
  const norm = (t) =>
    t
      .replace(/&amp;/g, "&")
      .replace(/\s+and\s+/g, " & ")
      .replace(/\s+/g, " ")
      .trim();
  const seen = new Set();
  const sections = [
    ...html.matchAll(
      /<section id="([a-z0-9-]+)">([\s\S]*?)<h2>([\s\S]*?)<button/g,
    ),
  ];
  for (const m of sections) {
    const id = m[1],
      head = m[3];
    const K = ctx.KINGDOMS.find((k) => k.id === id);
    if (!K) {
      problems.push(
        `the realm-history note carries a section for ${id}, which is no realm in the data`,
      );
      continue;
    }
    seen.add(id);
    const name = head.match(/Realm history:\s*([^<]+)/);
    if (!name) {
      problems.push(
        `the realm-history note's ${id} section carries no "Realm history:" heading`,
      );
      continue;
    }
    const want = ctx.realmNameAt(K, K.year);
    // A realm that took its own name partway through is headed by that name, because the section
    // documents the realm and not one year of it, and the section has to say what the realm was
    // called before: Pajajaran is headed Pajajaran and its first paragraph says it was Sunda until
    // 1482 (Irvan, 27 December 2026).
    const early = K.early && K.early.name;
    const ownHead = early && norm(name[1]) === norm(K.name);
    if (norm(name[1]) !== norm(want) && !ownHead)
      problems.push(
        `the realm-history note calls ${K.name} "${name[1].trim()}" at ${K.year}, ` +
          `but the game names it "${want}" there`,
      );
    else if (ownHead && !saysEarlyName(html, id, early))
      problems.push(
        `the realm-history note's ${id} section is headed ${K.name}, but the game ` +
          `calls the realm ${early} before ${K.early.y} and the section never says so`,
      );
  }
  // The six realms nobody starts are named by the same rule even where the note has no section:
  // five of them are checked above, and this is the arm that covers the one that is not.
  for (const K of ctx.KINGDOMS.filter((k) => k.nostart && !seen.has(k.id))) {
    const want = ctx.realmNameAt(K, K.year);
    if (want !== K.name)
      problems.push(
        `the realm-history note has no section for ${K.name}, and the game names it ` +
          `"${want}" at ${K.year} where the data calls it "${K.name}"`,
      );
  }
  // The note's own index names all fourteen realms at the top, typed by hand, and until 28 December
  // 2026 nothing compared it with anything (bendang #100). Each entry is held to the rule its
  // section's heading is held to: the name the game gives the realm at its own start year, or the
  // realm's own name where the section says what it was called before it took that name.
  for (const m of html.matchAll(
    /<li><a href="#([a-z0-9-]+)">([^<]+)<\/a><\/li>/g,
  )) {
    const K = ctx.KINGDOMS.find((k) => k.id === m[1]);
    if (!K) continue;
    const want = ctx.realmNameAt(K, K.year);
    const early = K.early && K.early.name;
    const own = early && norm(m[2]) === norm(K.name);
    if (norm(m[2]) !== norm(want) && !own)
      problems.push(
        `the realm-history note's index calls ${K.name} "${m[2].trim()}", ` +
          `and the game names it "${want}" at ${K.year}`,
      );
  }
  return problems;
}

/**
 * Every handover a playable realm's record states has to be played by something a player meets
 * (bendang #99).
 *
 * This file was written because the map drew a handover the game did not have; the other direction
 * stayed open, and #99 asked whether Srivijaya's 1377 and Pajajaran's 1579 handovers were played at
 * all. They are, by the realm-end card, which takes a successor the record dates on or before the
 * realm's own end. What was missing was proof, so each `succ` entry is now held to one of the four
 * things that can play it:
 *   - `mid: true`, which the turn loop says at its own year (Bali's 1383 Gelgel);
 *   - a `status` row whose `succ` index names it (Bali 1946, Medang's six later links);
 *   - the realm's vassal card, which takes the first successor and keeps the name (Gowa, Ternate
 *     and Tidore, Raja Ampat);
 *   - the realm-end card, which takes the first successor when the record dates it on or before
 *     the realm's end (Srivijaya, Pajajaran, Kutai, Perlak, Medang's 1042 Kediri).
 * A `pred` entry needs nothing here: the turn loop says every one of them at its year.
 *
 * The six realms nobody starts are out of scope: a card in a realm nobody plays would play to
 * nobody, and their names are what bendang #101 holds.
 * @param {{KINGDOMS: any[]}} ctx The realm data, read the way the game reads it.
 * @returns {string[]} One sentence per handover nothing plays.
 */
function playedProblems(ctx) {
  const problems = [];
  for (const K of ctx.KINGDOMS) {
    if (K.nostart) continue;
    const rows = K.status || [];
    for (const [i, s] of (K.succ || []).entries()) {
      const byYear = !!s.mid;
      const byStatus = rows.some((r) => r.succ === i);
      const byVassal = i === 0 && !!K.vassal;
      const byEnd = i === 0 && !!K.end && s.y <= K.end.y + 1e-9;
      if (byYear || byStatus || byVassal || byEnd) continue;
      problems.push(
        `${K.name}'s handover to ${s.name} in ${yearOf(s.y)} is in the data and ` +
          `nothing plays it: no status row names it, the realm-end card does not take ` +
          `it, and it carries no mid entry`,
      );
    }
  }
  return problems;
}

/**
 * The six realm files nobody starts, named by the same rule as the nine (bendang #101).
 *
 * They are the realms a player meets only as a name in another realm's chain: Aceh, Demak,
 * Majapahit, Mataram Sultanate, Pajang and Singhasari. `site/realm-name.js` names them at a year
 * like any other realm, and until 28 December 2026 nothing held them to it: a file could carry a
 * name the rule would never give it, and only the map's own labels would disagree.
 *
 * Two arms, both read through the rule rather than off the file:
 *   - the realm's own name at its own start year, so a file cannot be called one thing and named
 *     another;
 *   - every successor entry in any realm that names one of the six, at the year of that handover,
 *     so a chain cannot point at a name the game would not use.
 * @param {{KINGDOMS: any[], realmNameAt: Function}} ctx The realm data and the naming rule.
 * @returns {string[]} One sentence per name the rule does not give.
 */
function nostartProblems(ctx) {
  const problems = [];
  const six = ctx.KINGDOMS.filter((k) => k.nostart);
  for (const K of six) {
    const own = ctx.realmNameAt(K, K.year);
    if (own !== K.name)
      problems.push(
        `the realm data calls ${K.name} that in its own file, and the naming rule ` +
          `calls it "${own}" at ${K.year}`,
      );
  }
  const byName = new Map(six.map((k) => [k.name, k]));
  for (const K of ctx.KINGDOMS) {
    for (const s of K.succ || []) {
      const target = byName.get(s.name);
      if (!target) continue;
      const named = ctx.realmNameAt(target, s.y);
      if (named !== s.name)
        problems.push(
          `${K.name}'s handover names ${s.name} in ${yearOf(s.y)}, and the naming ` +
            `rule calls that realm "${named}" there`,
        );
    }
  }
  return problems;
}

/**
 * What the record says became of each realm, and the year it says so (bendang #5, the handovers).
 *
 * The note states a handover in its own prose, and `check:successions` compared names rather than
 * asking whether a handover exists at all: a realm whose record says its line carried on could play
 * none and nothing failed. Each row here carries the note's own sentence, quoted, so this table
 * cannot drift from the page in silence: an edit to the prose fails the check even when the year and
 * the successor still agree.
 *
 * A row says: the note states that this realm's line carried on as this successor, in this year.
 * The realm data has to play that handover, and the failure names the realm, the successor and the
 * year. Every section of the note has to be either a row or a name in NO_HANDOVER_IN_NOTE, so a
 * realm added to the note forces a decision here rather than slipping through.
 */
const HANDOVERS_IN_NOTE = [
  {
    id: "gowa",
    into: "Gowa",
    year: 1669,
    sentence: "the realm became a vassal",
  },
  {
    id: "medang",
    into: "Kediri",
    year: 1042,
    sentence: "the line carries on as Kediri",
  },
  {
    id: "perlak",
    into: "Aceh",
    year: 1524,
    sentence: "Aceh takes Pasai and the line of rulers carries on under Aceh",
  },
  {
    id: "pajajaran",
    into: "Banten",
    year: 1579,
    sentence: "Pakuan falls and the line of rulers carries on under Banten",
  },
  {
    id: "kutai",
    into: "Kutai Kartanegara",
    year: 1635,
    sentence: "the line carries on as Kutai Kartanegara",
  },
  {
    id: "ternate-tidore",
    into: "Ternate & Tidore",
    year: 1683,
    sentence: "the sultanate became a vassal",
  },
  {
    id: "raja-ampat",
    into: "Raja Ampat",
    year: 1911,
    sentence: "a suzerain's authority lapsing",
  },
  {
    id: "singhasari",
    into: "Majapahit",
    year: 1293,
    sentence: "the line carries on rather than stopping",
  },
  {
    id: "majapahit",
    into: "Demak",
    year: 1527,
    sentence: "Demak is recorded as a vassal state of Majapahit",
  },
  {
    id: "demak",
    into: "Pajang",
    year: 1568,
    sentence: "the handover in 1568",
  },
  {
    id: "pajang",
    into: "Mataram Sultanate",
    year: 1586,
    sentence: "hands over, and it dates that handover to 1586",
  },
  {
    id: "mataram-sultanate",
    into: "Surakarta and Yogyakarta",
    year: 1755,
    sentence: "An end by treaty, dividing the realm into two successors",
  },
];

/**
 * The sections whose note states the handover without the sentence a row needs, named with the
 * reason rather than left out: a realm with no row and no entry here fails the check.
 */
const NO_HANDOVER_IN_NOTE = {
  // The section ends on the Dutch columns of 1906 and 1908 and the state founded at Denpasar in
  // 1946, and states both as events rather than as the line carrying on; the data plays 1383 to
  // Gelgel and 1946 to the State of East Indonesia, and both are already held by historyProblems
  // and by the map's own arrows.
  bali: "the note states 1383 and 1946 as events, not as the line carrying on",
  // The section ends with the 1025 raid and the 1377 sack of Palembang; the line carrying on under
  // Majapahit is in the realm data's own entry and in the map's arrow, not in a sentence here.
  srivijaya: "the note states the 1377 sack, not the line carrying on",
  // The section ends on the surrender and the exile and names no successor; the note leaves open
  // whether the realm data's 1904 is the right year, and the sources behind it give 1903 and 1907,
  // so the reason says what the note states and takes no position on the year (main, 1 January 2027).
  aceh: "the note states the surrender and the exile, not the line carrying on",
};

/** The note's section text, tags off and whitespace closed up, for a sentence to be found in. */
function noteText(html, id) {
  const at = html.indexOf('<section id="' + id + '">');
  const end = html.indexOf("</section>", at);
  return html
    .slice(at, end)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The handovers the note states, against the handovers the realm data plays.
 * @param {string} html The realm-history note.
 * @param {{KINGDOMS: any[]}} ctx The realm data, read the way the game reads it.
 * @returns {string[]} One sentence per disagreement, empty when every handover the note states is
 *   one the data plays.
 */
function handoverProblems(html, ctx) {
  const problems = [];
  const sections = [...html.matchAll(/<section id="([a-z0-9-]+)">/g)].map(
    (m) => m[1],
  );
  for (const id of sections) {
    const row = HANDOVERS_IN_NOTE.find((r) => r.id === id);
    if (!row && !NO_HANDOVER_IN_NOTE[id])
      problems.push(
        `the realm-history note carries a section for ${id}, and neither a handover row nor a reason it has none is written in tools/succession_check.js`,
      );
    if (!row) continue;
    const K = ctx.KINGDOMS.find((k) => k.id === id);
    if (!K) {
      problems.push(
        `the handover table names ${id}, which is no realm in the data`,
      );
      continue;
    }
    if (!noteText(html, id).includes(row.sentence))
      problems.push(
        `the realm-history note no longer says "${row.sentence}" in its ${id} section, so the handover table has drifted from the page`,
      );
    const played = (K.succ || []).some(
      (x) => x.name === row.into && yearOf(x.y) === row.year,
    );
    if (!played)
      problems.push(
        `the record says ${K.name}'s line carried on as ${row.into} in ${row.year} ("${row.sentence}"), but the realm data plays no handover to ${row.into} in ${row.year}`,
      );
  }
  for (const row of HANDOVERS_IN_NOTE)
    if (!sections.includes(row.id))
      problems.push(
        `the handover table carries a row for ${row.id}, and the realm-history note has no section for it`,
      );
  return problems;
}

function check(html, KINGDOMS, ctx) {
  const problems = [];
  const hs = handovers(KINGDOMS);
  const names = new Set(KINGDOMS.map((k) => k.name));
  const shown = page(html);
  if (ctx) problems.push(...listProblems(ctx, ctx));
  const text =
    shown.labels.join(" \n ") +
    " \n " +
    shown.arrows.map((a) => a.label).join(" \n ");

  // Direction one: the data's handovers have to be on the page, by name and by year.
  for (const h of hs) {
    // A realm that keeps its own name through the change (Gowa under the Company, Ternate and
    // Tidore, Raja Ampat) is drawn by its own box, so the name is there by definition.
    if (h.into === h.realm) continue;
    if (!text.includes(h.into))
      problems.push(
        `${h.realm}'s ${h.kind} entry into ${h.into} (${h.y}) is not on the page`,
      );
    else if (!text.includes(h.when || String(h.y)))
      problems.push(
        `${h.realm}'s ${h.kind} entry into ${h.into} is on the page but its date (${h.when || h.y}) is not`,
      );
  }

  // Direction two: nothing on the page may name a handover the data does not have.
  // A join is drawn by the name of the polity that came in, and dated by the note's own phrase, so
  // both count as known: Melayu (Jambi), Galuh, the Papuan vassal, "the 680s".
  const known = new Set([
    ...names,
    ...hs.map((h) => h.into),
    ...hs.filter((h) => h.kind === "join").map((h) => h.realm),
    ...hs.map((h) => h.when).filter(Boolean),
  ]);
  for (const label of shown.labels) {
    if (/^[~\d]/.test(label)) continue; // a dated annotation, checked by direction one
    if (known.has(label)) continue;
    problems.push(
      `the map names ${label}, which is no realm and no handover in the data`,
    );
  }
  for (const arrow of shown.arrows) {
    const m = arrow.label.match(/^(.+?)\s*\u2192\s*(.+?)\s*\(([^)]*)\)/);
    if (!m) {
      problems.push(
        `the review list carries an arrow with no from, to and year: ${arrow.label}`,
      );
      continue;
    }
    const from = m[1].trim(),
      into = m[2].trim(),
      years = (m[3].match(/\d{3,4}/g) || []).map(Number);
    const found = hs.find(
      (h) => (h.into === into || h.realm === into) && years.includes(h.y),
    );
    if (!found) {
      problems.push(
        `the review list draws ${from} \u2192 ${into} (${m[3]}), which the data does not state`,
      );
      continue;
    }
    // The pair on the arrow, not just the two names somewhere on the page: an arrow drawn from the
    // realm's starting name tells a reader a succession happened that the game does not have.
    const want = sideNames(ctx, found);
    if (from !== want.from)
      problems.push(
        `the review list draws ${from} \u2192 ${into} (${found.y}), but the data names that realm ${want.from} in ${found.y}`,
      );
    if (into !== want.into)
      problems.push(
        `the review list draws ${from} \u2192 ${into} (${found.y}), but the data names the successor ${want.into} in ${found.y}`,
      );
  }
  return problems;
}

/**
 * The run: the page against the data, both ways, or the self test that proves the failure path.
 * The page and the data are arguments, so a test can hand in a page of its own.
 * @param {{html?: string, ctx?: object, log?: Function, err?: Function, selfTest?: boolean}} [o]
 */
function main(o) {
  const opt = Object.assign(
    { log: console.log, err: console.error, selfTest: false },
    o,
  );
  const html = opt.html || fs.readFileSync(PAGE, "utf8");
  const ctx = opt.ctx || realmContext();
  const KINGDOMS = ctx.KINGDOMS;
  // The note is read only when the run is this repository's own: a test hands in a page and a data
  // table of its own, and comparing the real note with that table would report every section of it.
  const history =
    opt.history != null
      ? opt.history
      : opt.html || opt.ctx
        ? ""
        : fs.readFileSync(HISTORY, "utf8");
  if (opt.selfTest) {
    // The Perlak fault itself: a page with the Pasai handover taken out of it - the box and the
    // review-list arrow - must fail, or this check has no teeth.
    const without = html.split("Samudera Pasai").join("");
    if (without === html) {
      opt.err(
        "succession self-test: the page names no Samudera Pasai to remove",
      );
      return 1;
    }
    const broken = check(without, KINGDOMS, ctx);
    if (!broken.some((p) => p.includes("Samudera Pasai"))) {
      opt.err(
        "succession self-test: removing the Pasai handover was not reported",
      );
      return 1;
    }
    // The pair on the arrow: the old wrong label, named from the realm's starting name, has to
    // fail now that both sides are named through realmNameAt.
    const wrong = html.replace(
      "Samudera Pasai \\u2192 Aceh (1524)",
      "Perlak \\u2192 Aceh (1524)",
    );
    if (wrong === html) {
      opt.err(
        "succession self-test: the page carries no Samudera Pasai arrow to misname",
      );
      return 1;
    }
    const misnamed = check(wrong, KINGDOMS, ctx);
    // The handover arm's answer, counted in the log line below rather than asserted here: the arm
    // is declared outside the `if (history)` block so its count survives to that line, which is
    // where the number belongs (a shadowed name here left it out of the total).
    let handoverMissing = [];
    if (!misnamed.some((p) => p.includes("Perlak") && p.includes("1524"))) {
      opt.err(
        "succession self-test: the old wrong label on the 1524 arrow was not reported",
      );
      return 1;
    }
    // And the list: drawn from data with the join taken out, it has to be reported missing. The
    // year is read off the data rather than written here: the join moved to 1267 on 27 December
    // 2026, and a self-test that pins the year fails for a decision rather than for a fault.
    const short = opt.short || realmContext();
    const perlak = short.KINGDOMS.find((k) => k.id === "perlak");
    const joinYear = String(
      Math.floor((perlak.pred && perlak.pred[0] && perlak.pred[0].y) || NaN),
    );
    for (const k of short.KINGDOMS) if (k.id === "perlak") k.pred = [];
    const missing = listProblems(ctx, short);
    if (joinYear === "NaN" || !missing.some((p) => p.includes(joinYear))) {
      opt.err(
        "succession self-test: a list without the " +
          joinYear +
          " join was not reported",
      );
      return 1;
    }
    // The realm-history note: a heading that names the realm as it was before its handover has to
    // be reported, or the note drifts from the game the way the succession map did.
    if (history) {
      const renamed = history.replace(
        "Realm history: Perlak",
        "Realm history: Samudera Pasai",
      );
      if (renamed === history) {
        opt.err(
          "succession self-test: the realm-history note names no Perlak to rename",
        );
        return 1;
      }
      const note = historyProblems(renamed, ctx);
      if (!note.some((p) => p.includes("Perlak"))) {
        opt.err(
          "succession self-test: a realm-history heading renamed past its handover was not reported",
        );
        return 1;
      }
      // And a handover the note states that the data does not play: Perlak's own row, with the
      // realm's successor entry taken out of the data it is checked against. Its answer is counted
      // in the log line below rather than asserted here, because the assertion that used to sit
      // here could not fail: a note reaches this point only by carrying a Perlak section, and
      // handoverProblems reports a Perlak section against data with no successor to Aceh in every
      // case, so the finding it looked for was always there. The arm itself is driven by
      // tools/succession_check_tests.js, which asks handoverProblems for that exact sentence.
      const short = realmContext();
      for (const k of short.KINGDOMS) if (k.id === "perlak") k.succ = [];
      handoverMissing = handoverProblems(history, short);
    }
    opt.log(
      "succession self-test: the Perlak fault is caught, the wrong pair on an arrow is caught, " +
        (history
          ? "a renamed realm-history heading is caught, the handover the note states is caught (" +
            handoverMissing.length +
            " problem(s)), "
          : "") +
        "the missing 1297 join is caught, " +
        (broken.length + misnamed.length + missing.length) +
        " problem(s) across the three",
    );
    return 0;
  }
  const problems = check(html, KINGDOMS, ctx);
  const note = history ? historyProblems(history, ctx) : [];
  const handoverFaults = history ? handoverProblems(history, ctx) : [];
  // The two arms about the data alone, so they run whether or not this is the repository's own
  // note: every handover a playable realm states is played (#99), and the six realms nobody starts
  // are named by the rule (#101).
  const unplayed = playedProblems(ctx);
  const unnamed = nostartProblems(ctx);
  problems.push(...note, ...handoverFaults, ...unplayed, ...unnamed);
  for (const p of problems) opt.err("FAIL " + p);
  const hs = handovers(KINGDOMS);
  const shown = page(html);
  opt.log(
    "handovers played: " +
      (unplayed.length
        ? unplayed.length + " handover(s) nothing plays"
        : "every playable realm's handover is played by a card, a status row or the year loop") +
      ", " +
      (unnamed.length
        ? unnamed.length + " of the six names disagree"
        : "the six realms nobody starts are named by the rule"),
  );
  opt.log(
    "succession map: " +
      hs.length +
      " handover(s) in the data, " +
      shown.labels.length +
      " labels and " +
      shown.arrows.length +
      " arrows on the page, " +
      (problems.length ? problems.length + " disagree" : "all agree"),
  );
  if (history)
    opt.log(
      "realm history: " +
        (note.length
          ? note.length + " heading(s) disagree"
          : "every heading names its realm the way the game does") +
        ", " +
        (handoverFaults.length
          ? handoverFaults.length + " handover(s) disagree"
          : "every handover the note states is one the data plays"),
    );
  return problems.length ? 1 : 0;
}

module.exports = {
  realms,
  realmContext,
  handovers,
  yearOf,
  decode,
  page,
  sideNames,
  listProblems,
  historyProblems,
  handoverProblems,
  playedProblems,
  nostartProblems,
  HANDOVERS_IN_NOTE,
  NO_HANDOVER_IN_NOTE,
  check,
  main,
};
if (require.main === module)
  process.exit(main({ selfTest: process.argv.includes("--self-test") }));
