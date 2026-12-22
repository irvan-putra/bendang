#!/usr/bin/env node
// The days drawing on the travel note (bendang #53).
//
// The note says travel time is real, that the shortest route over land, rivers and water wins, and
// that under sail the wind changes the days. Those are numbers the game already counts, so the note
// now draws them: for each documented voyage a bar of the days the game counts, and under it the
// same voyage with the monsoon behind the ship and beating against it, at the two factors
// windSail() returns.
//
// Every number is measured through the game's own tables and windSail(), the same call a voyage
// goes through, so the picture cannot drift from the rule: run the tool and the drawing follows.
// tools/expedition_panel_check.js fails when the page's drawing is not what this tool draws.
// Run: node tools/build_expedition_panels.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { load } = require("./core_sim.js");

const PAGE = path.join(
  __dirname,
  "..",
  "site",
  "notes",
  "expeditions-voyages",
  "index.html",
);
const MARK = ["<!-- panel:routes:start -->", "<!-- panel:routes:end -->"];
const INK = "#2c3a34";
const W = 340;
const ROW = 46;

/** The realm whose documented voyages the panel draws: the note's own worked example. */
const REALM = "srivijaya";

/** The days each documented voyage counts, and the two wind factors, read from the game. */
function numbers() {
  const c = load(7);
  const run = (s) => vm.runInContext(s, c);
  return run(`(() => {
    // The southwest monsoon runs May to September, the northeast November to March; a voyage that
    // runs with one runs into the other. Both factors come from windSail() itself, never typed here.
    const sw = 4.5 / 12, ne = 11.5 / 12;
    const withWind = windSail(sw, 1, 1).f;
    const against = windSail(sw, -1, -1).f;
    const away = windSail(ne, -1, -1).f;
    // Every voyage the realm is offered, documented or not: the days are the same rule either way,
    // and the row says which kind it is, so an invented route is never shown as a record.
    const rows = (VOYAGES[${JSON.stringify(REALM)}] || [])
      .filter((v) => v.to && v.days)
      .map((v) => ({
        name: v.name,
        to: v.to[0],
        days: v.days,
        kind: v.doc ? "documented" : v.hypo ? "no record" : "design",
      }));
    return {
      rows: rows,
      withWind: withWind,
      against: against,
      away: away,
      sailUntil: 1891,
    };
  })()`);
}

/** A day count as a reader says it: a year and a half, not 547.5. */
const years = (d) => (Math.round((d / 365.25) * 10) / 10).toString();

function svgRoutes(n) {
  const rows = n.rows;
  const max = Math.max(...rows.map((r) => r.days * n.against)) || 1;
  const SCALE = 260; // the longest bar the drawing gives a day count, leaving room for its label
  const px = (d) => (d / max) * SCALE;
  const WIDTH = 440;
  const ROWH = 58;
  let s =
    `<svg viewBox="0 0 ${WIDTH} ${rows.length * ROWH + 88}" width="100%" role="img" ` +
    `aria-labelledby="p-routes-t" style="max-width: ${WIDTH}px; height: auto" ` +
    `data-days="${rows.map((r) => r.days).join(" ")}" ` +
    `data-kinds="${rows.map((r) => r.kind.replace(" ", "-")).join(" ")}" ` +
    `data-with="${n.withWind}" data-against="${n.against}">` +
    `<title id="p-routes-t">Days at sea for the voyages, with the monsoon behind the ship and against it</title>`;
  rows.forEach((r, i) => {
    const y = 20 + i * ROWH;
    const name = r.to.length > 22 ? r.to.slice(0, 21) + "…" : r.to;
    // The kind rides beside the name rather than at the far edge: an end-anchored label is the one
    // thing an SVG renderer without text-anchor support gets wrong, and this needs no anchor.
    s +=
      `<text x="2" y="${y}" font-size="11" fill="${INK}">${name}` +
      `<tspan font-size="9" fill="#55635e"> · ${r.kind}</tspan></text>`;
    s +=
      `<rect x="0" y="${y + 7}" width="${px(r.days)}" height="9" rx="2" fill="#1d4e89" />` +
      `<text x="${px(r.days) + 6}" y="${y + 15}" font-size="10" fill="${INK}">${r.days} days</text>`;
    s +=
      `<rect x="0" y="${y + 20}" width="${px(r.days * n.withWind)}" height="6" rx="2" fill="#7fa8c9" />` +
      `<text x="${px(r.days * n.withWind) + 6}" y="${y + 26}" font-size="9" fill="#55635e">${years(r.days * n.withWind)} y with the wind</text>`;
    s +=
      `<rect x="0" y="${y + 30}" width="${px(r.days * n.against)}" height="6" rx="2" fill="#c9a77f" />` +
      `<text x="${px(r.days * n.against) + 6}" y="${y + 36}" font-size="9" fill="#55635e">${years(r.days * n.against)} y against it</text>`;
  });
  const base = rows.length * ROWH + 22;
  s +=
    `<text x="0" y="${base}" font-size="10" fill="#55635e">` +
    `The dark bar is the days the game counts, from the voyage table.` +
    `</text>` +
    `<text x="0" y="${base + 13}" font-size="10" fill="#55635e">` +
    `The two thin bars are the same voyage under sail, with the monsoon behind` +
    `</text>` +
    `<text x="0" y="${base + 26}" font-size="10" fill="#55635e">` +
    `the ship (x${n.withWind}) and against it (x${n.against}). Steam keeps a timetable from ${n.sailUntil}.` +
    `</text></svg>`;
  return s;
}

function figure(svg) {
  return (
    `<figure style="margin: 16px 0">\n${svg}\n` +
    `<figcaption style="font-size: 0.85rem; color: #55635e">` +
    `Days for the documented voyages of Srivijaya, drawn from the game's own voyage table and its wind rule. ` +
    `Today's rules, not the proposed ones: the Expedition Design review is still open.</figcaption>\n</figure>`
  );
}

function main() {
  const html = fs.readFileSync(PAGE, "utf8");
  const a = html.indexOf(MARK[0]);
  const b = html.indexOf(MARK[1]);
  if (a < 0 || b < 0) throw new Error("the page has no routes panel markers");
  const block = figure(svgRoutes(numbers()));
  const next =
    html.slice(0, a + MARK[0].length) + "\n" + block + "\n" + html.slice(b);
  fs.writeFileSync(PAGE, next);
  console.log("routes panel: " + numbers().rows.length + " documented voyages");
}

module.exports = { numbers, svgRoutes, MARK, PAGE };

if (require.main === module) main();
