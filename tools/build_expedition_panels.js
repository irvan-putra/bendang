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
const fs = require("fs"),
  prettier = require("prettier");
const path = require("path");
const vm = require("vm");
const { load } = require("./core_sim.js");

const PAGE = path.join(
  __dirname,
  "..",
  "site",
  "notes",
  "how-the-game-plays",
  "index.html",
);
const MARK = {
  routes: ["<!-- panel:routes:start -->", "<!-- panel:routes:end -->"],
  lateness: ["<!-- panel:lateness:start -->", "<!-- panel:lateness:end -->"],
};
const INK = "#2c3a34";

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
    // The lateness rule, read from the same constants the fate check uses: a founding after the
    // realm's documented end plus the margin costs fate, and a site found near its own first
    // written mention is always in period.
    const late = KINGDOMS.filter((k) => k.end && k.end.y).map((k) => ({
      id: k.id,
      end: k.end.y,
      grace: k.end.y + FOUND_MARGIN,
    }));
    const sites = Object.keys(SITE_DOC).length;
    return {
      rows: rows,
      withWind: withWind,
      against: against,
      away: away,
      sailUntil: 1891,
      late: late,
      margin: FOUND_MARGIN,
      fateCost: FATE_FX.foundOffPeriod,
      sites: sites,
      firstMention: SITE_DOC.Palembang,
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
    `<text x="2" y="${base}" font-size="10" fill="#55635e">` +
    `The dark bar is the days the game counts, from the voyage table.` +
    `</text>` +
    `<text x="2" y="${base + 13}" font-size="10" fill="#55635e">` +
    `The two thin bars are the same voyage under sail, with the monsoon behind` +
    `</text>` +
    `<text x="0" y="${base + 26}" font-size="10" fill="#55635e">` +
    `the ship (x${n.withWind}) and against it (x${n.against}). Steam keeps a timetable from ${n.sailUntil}.` +
    `</text></svg>`;
  return s;
}

/** A realm id as a reader says it: srivijaya is Srivijaya, mataram-sultanate is Mataram Sultanate. */
const title = (id) =>
  id
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

function svgLateness(n) {
  const rows = n.late;
  const WIDTH = 440;
  const ROWH = 17;
  const X0 = 118;
  const X1 = WIDTH - 34;
  const from = 600,
    to = 2200;
  const px = (y) => X0 + ((y - from) / (to - from)) * (X1 - X0);
  let s =
    `<svg viewBox="0 0 ${WIDTH} ${rows.length * ROWH + 66}" width="100%" role="img" ` +
    `aria-labelledby="p-late-t" style="max-width: ${WIDTH}px; height: auto" ` +
    `data-end="${rows.map((r) => r.end).join(", ")}" ` +
    `data-grace="${rows.map((r) => r.grace).join(", ")}" ` +
    `data-margin="${n.margin}" data-cost="${n.fateCost}">` +
    `<title id="p-late-t">The lateness band for each realm: in period, the 150-year grace, and the +4 fate zone</title>`;
  // The axis, once at the top.
  for (const y of [600, 1000, 1400, 1800, 2100]) {
    s += `<text x="${px(y)}" y="10" font-size="8" fill="#55635e" text-anchor="middle">${y}</text>`;
  }
  rows.forEach((r, i) => {
    const y = 18 + i * ROWH;
    s +=
      `<text x="0" y="${y + 8}" font-size="9" fill="${INK}">${title(r.id)}</text>` +
      `<rect x="${X0}" y="${y}" width="${px(r.end) - X0}" height="8" rx="1" fill="#8aa88f" />` +
      `<rect x="${px(r.end)}" y="${y}" width="${px(r.grace) - px(r.end)}" height="8" fill="#d8c27a" />` +
      `<rect x="${px(r.grace)}" y="${y}" width="${X1 - px(r.grace)}" height="8" rx="1" fill="#c98b7f" />` +
      `<text x="${px(r.grace) + 4}" y="${y + 7}" font-size="8" fill="#3d4a44">${r.grace}</text>`;
  });
  const base = rows.length * ROWH + 26;
  s +=
    `<text x="2" y="${base}" font-size="10" fill="#55635e">` +
    `Green is in period, yellow the ${n.margin}-year grace after the realm's documented end,` +
    `</text>` +
    `<text x="2" y="${base + 13}" font-size="10" fill="#55635e">` +
    `red the +${n.fateCost} fate zone. A site founded within ${n.margin} years of its own first written mention is always in period.` +
    `</text></svg>`;
  return s;
}

function figure(svg, caption) {
  return (
    `<figure style="margin: 16px 0">\n${svg}\n` +
    `<figcaption style="font-size: 0.85rem; color: #55635e">${caption}</figcaption>\n</figure>`
  );
}

/** Put one drawing between its markers, leaving everything else on the page alone. */
function put(html, mark, block) {
  const a = html.indexOf(mark[0]);
  const b = html.indexOf(mark[1]);
  if (a < 0 || b < 0) throw new Error("the page has no markers: " + mark[0]);
  return (
    html.slice(0, a + mark[0].length) + "\n" + block + "\n" + html.slice(b)
  );
}

/** The caption under the routes drawing, which says whose voyages they are and whose rules. */
const ROUTES_CAPTION =
  "Days for the voyages of Srivijaya, drawn from the game's own voyage table and its wind rule. " +
  "Today's rules, not the proposed ones: the Expedition Design review is still open.";

/** The caption under the lateness band, from the fate check's own constants. */
const latenessCaption = (n) =>
  "The lateness band for every realm, from the fate check's own constants: the documented end, the " +
  `${n.margin}-year grace, and the +${n.fateCost} fate zone after it.`;

/**
 * What went wrong, as one line: an error's own message, or the value itself when whatever was
 * thrown carries none.
 */
const reason = (e) => String(e && e.message ? e.message : e);

/**
 * The run: both drawings put between their markers, formatted the way `npm run format` expects, and
 * written back over the page. The page and the numbers are arguments, so a test can hand in a page
 * of its own, or numbers it wrote, and read what comes out.
 * @param {{page?: string, out?: string, n?: object, log?: Function, err?: Function}} [o]
 */
async function main(o) {
  const opt = Object.assign(
    { page: PAGE, log: console.log, err: console.error },
    o,
  );
  try {
    const n = opt.n || numbers();
    let html = fs.readFileSync(opt.page, "utf8");
    html = put(html, MARK.routes, figure(svgRoutes(n), ROUTES_CAPTION));
    html = put(html, MARK.lateness, figure(svgLateness(n), latenessCaption(n)));
    // Formatted through prettier here rather than by hand, so the file the generator writes is the
    // file `npm run format` expects: the page is checked by the same format pass as the rest of the
    // site, and a hand-formatted copy would fail it on the next regeneration.
    const formatted = await prettier.format(html, { filepath: opt.page });
    fs.writeFileSync(opt.out || opt.page, formatted);
    opt.log(
      "travel panels: " +
        n.rows.length +
        " voyages, " +
        n.late.length +
        " realms, margin " +
        n.margin,
    );
    return 0;
  } catch (e) {
    opt.err("travel panels: " + reason(e));
    return 1;
  }
}

module.exports = {
  numbers,
  reason,
  svgRoutes,
  svgLateness,
  title,
  put,
  figure,
  main,
  MARK,
  PAGE,
};

if (require.main === module)
  main().then((code) => {
    process.exitCode = code;
  });
