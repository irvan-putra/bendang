#!/usr/bin/env node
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
// Not in `mise run check` yet, on purpose: on the day it landed it found six disagreements the
// map still carries (Bali's Gelgel year and its 1946 state, and Medang's and Pajang's chains
// into Mataram, Surakarta and Yogyakarta), and a check that is wired in while its subject is
// known-broken only teaches everyone to ignore it. It goes into the gate in the same commit that
// draws those six.
//
// Run: node tools/succession_check.js             check the page against the data
//      node tools/succession_check.js --self-test prove the failure path on a doctored page
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..");
const PAGE = path.join(
  ROOT,
  "site",
  "notes",
  "cards-realms-events",
  "index.html",
);

/** Every realm the data carries, loaded the way the game loads them. */
function realms() {
  const ctx = {
    KINGDOMS: [],
    dateT: (y, m, d) => y + (m - 1) / 12 + (d - 1) / 365,
  };
  vm.createContext(ctx);
  const dir = path.join(ROOT, "site");
  for (const f of fs.readdirSync(dir)) {
    if (!/^data-realm-.*\.js$/.test(f)) continue;
    vm.runInContext(fs.readFileSync(path.join(dir, f), "utf8"), ctx);
  }
  return ctx.KINGDOMS;
}

/** The handovers the data states: every pred and every succ, with the year it is dated. */
function handovers(KINGDOMS) {
  const out = [];
  for (const K of KINGDOMS) {
    for (const p of K.pred || [])
      out.push({ realm: K.name, into: p.as, y: Math.round(p.y), kind: "pred" });
    for (const s of K.succ || [])
      out.push({
        realm: K.name,
        into: s.name,
        y: Math.round(s.y),
        kind: "succ",
      });
  }
  return out;
}

/** What the page shows: the diagram's box labels, and the review list's own arrows. */
function page(html) {
  // The succession map is the diagram that draws Perlak; the page carries more than one drawing.
  const at = html.indexOf("Perlak</text>");
  const svg = html.slice(
    html.lastIndexOf("<svg", at),
    html.indexOf("</svg>", at),
  );
  const labels = [...svg.matchAll(/<text[^>]*>([^<]+)<\/text>/g)].map((m) =>
    m[1].trim(),
  );
  const arrows = [...html.matchAll(/\[\s*"([a-z0-9-]+)",\s*"([^"]+)",/g)].map(
    (m) => m[2],
  );
  return { labels: labels, arrows: arrows };
}

function check(html, KINGDOMS) {
  const problems = [];
  const hs = handovers(KINGDOMS);
  const names = new Set(KINGDOMS.map((k) => k.name));
  const shown = page(html);
  const text = shown.labels.join(" \n ") + " \n " + shown.arrows.join(" \n ");

  // Direction one: the data's handovers have to be on the page, by name and by year.
  for (const h of hs) {
    // A realm that keeps its own name through the change (Gowa under the Company, Ternate and
    // Tidore, Raja Ampat) is drawn by its own box, so the name is there by definition.
    if (h.into === h.realm) continue;
    if (!text.includes(h.into))
      problems.push(
        `${h.realm}'s ${h.kind} entry into ${h.into} (${h.y}) is not on the page`,
      );
    else if (!new RegExp("\\b" + h.y + "\\b").test(text))
      problems.push(
        `${h.realm}'s ${h.kind} entry into ${h.into} is on the page but its year ${h.y} is not`,
      );
  }

  // Direction two: nothing on the page may name a handover the data does not have.
  const known = new Set([...names, ...hs.map((h) => h.into)]);
  for (const label of shown.labels) {
    if (/^[~\d]/.test(label)) continue; // a dated annotation, checked by direction one
    if (known.has(label)) continue;
    problems.push(
      `the map names ${label}, which is no realm and no handover in the data`,
    );
  }
  for (const arrow of shown.arrows) {
    const m = arrow.match(/^(.+?)\s*\u2192\s*(.+?)\s*\((\d{3,4})/);
    if (!m) continue;
    const [, from, into, year] = m;
    const found = hs.some(
      (h) =>
        (h.into === into.trim() || h.realm === into.trim()) &&
        String(h.y) === year,
    );
    if (!found)
      problems.push(
        `the review list draws ${from} \u2192 ${into} (${year}), which the data does not state`,
      );
  }
  return problems;
}

if (require.main === module) {
  const html = fs.readFileSync(PAGE, "utf8");
  const KINGDOMS = realms();
  if (process.argv.includes("--self-test")) {
    // The Perlak fault itself: a page with the Pasai handover taken out of it - the box and the
    // review-list arrow - must fail, or this check has no teeth.
    const without = html.split("Samudera Pasai").join("");
    if (without === html) {
      console.error(
        "succession self-test: the page names no Samudera Pasai to remove",
      );
      process.exit(1);
    }
    const broken = check(without, KINGDOMS);
    if (!broken.some((p) => p.includes("Samudera Pasai"))) {
      console.error(
        "succession self-test: removing the Pasai handover was not reported",
      );
      process.exit(1);
    }
    console.log(
      "succession self-test: the Perlak fault is caught, " +
        broken.length +
        " problem(s)",
    );
  }
  const problems = check(html, KINGDOMS);
  for (const p of problems) console.error("FAIL " + p);
  const hs = handovers(KINGDOMS);
  console.log(
    "succession map: " +
      hs.length +
      " handover(s) in the data, " +
      page(html).labels.length +
      " labels and " +
      page(html).arrows.length +
      " arrows on the page, " +
      (problems.length ? problems.length + " disagree" : "all agree"),
  );
  process.exit(problems.length ? 1 : 0);
}

module.exports = { realms, handovers, check, page };
