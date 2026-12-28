#!/usr/bin/env node
const { strykerContext } = require("./stryker_context.js");
const { source: siteSource } = require("./module_host.js");
// The record around the border layer (bendang #9): the figures the layer moved, in one place,
// with the walk that produces them, and the attribution on Details kept in step with the layer's
// own header.
//
// Why: the layer changed what the map shows without anything saying by how much. A realm's held
// ground is grown over land the source draws no polity on, so a layer that covers more of the map
// quietly shrinks every realm's ground, and nothing notices. This check recomputes the figures
// from the page's own code and fails when one moves and the record does not move with it, and it
// fails when Details stops naming the release or linking the notice, and when the notice stops
// stating the file hash and the span the data file carries.
//
// Run: node tools/border_record_check.js            check the record against the page
//      node tools/border_record_check.js --record    write the record from the page
//      node tools/border_record_check.js --record --out FILE   write it somewhere else
// Exit code 1 when a figure or the attribution disagrees with the record.
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const RECORD = path.join(__dirname, "border_record.json");
const DETAILS = path.join("site", "details", "index.html");
const NOTICE = path.join("docs", "borders-notice.md");
/** The page that draws the map, as the scripts it names, in the order it names them. */
function pageScripts(root) {
  const html = fs.readFileSync(path.join(root, "site", "realms.html"), "utf8");
  return [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((s) => s !== "realms.js");
}

/**
 * The map's own code in a context of its own: the data files, the realm files, the layer and the
 * view. realms.js is left out, since it wires a page this check does not have.
 * @param {string} root
 */
function mapContext(root) {
  const ctx = { console };
  ctx.globalThis = ctx;
  strykerContext(ctx);
  for (const s of pageScripts(root))
    // The version label is generated into the published tree by the Pages run, not committed
    // (Irvan, 25 December 2026), and it draws a header rather than touching the map, so the map's
    // own code is read without it.
    if (s !== "version-label.js")
      new vm.Script(siteSource(path.join(root, "site", s)), {
        filename: s,
      }).runInContext(ctx);
  return ctx;
}

/** What the layer carries, read out of the data file rather than restated here. */
function source(ctx) {
  return vm.runInContext(
    "({release: BORDERS.release, sha256: BORDERS.sha256, from: BORDERS.from, to: BORDERS.to})",
    ctx,
  );
}

/** The values the territory walk reads; capHexesDeclared is not used by simulatedHexes. */
function rules(ctx) {
  return vm.runInContext(
    "({perSite: SIM_HEXES_PER_SITE, capHops: SIM_CAP_HOPS, neighbourDistance: SIM_HOP, capHexesDeclared: SIM_CAP_HEXES})",
    ctx,
  );
}

/** Every map change point, including the year after a polity's inclusive end. */
function years(ctx) {
  return vm.runInContext(
    `(() => {
    const edges = new Set([REALM_VIEW_FROM, REALM_VIEW_TO]);
    for (const [, from, to] of BORDERS.polities) {
      edges.add(from);
      edges.add(to + 1);
    }
    for (const K of KINGDOMS) {
      edges.add(K.year);
      if (K.end) edges.add(K.end.y);
    }
    return [...edges].filter(y => y >= REALM_VIEW_FROM && y <= REALM_VIEW_TO).sort((a,b) => a-b);
  })()`,
    ctx,
  );
}

/** Exact land per realm: a same-size move must still change the record. */
function figures(ctx) {
  const out = {};
  let previous = "";
  for (const year of years(ctx)) {
    ctx.year = year;
    const row = vm.runInContext(
      `(() => {
      const byRealm = list => Object.fromEntries(list.map(({ K, hexes }) => [K.id, [...hexes].sort((a,b) => a-b)]));
      return {withoutLayer: byRealm(heldGround(year, false)), withLayer: byRealm(heldGround(year))};
    })()`,
      ctx,
    );
    const serial = JSON.stringify(row);
    if (serial !== previous) out[year] = row;
    previous = serial;
  }
  return out;
}

/** Replay the same game state with and without the world polity layer. */
function gameFigures(root) {
  const core = require(path.join(root, "tools", "core_sim.js"));
  const ctx = core.load(0);
  core.loadFiles(ctx, ["data-far-holders.js", "data-borders-world.js"]);
  return vm.runInContext(
    `(() => {
    const layer = globalThis.BORDERS_WORLD;
    const trials = [[1300, 7102], [1900, 4505], [2024, 4505], [2050, 4505], [2024, 10676]];
    const read = (year, tile, useLayer) => {
      globalThis.BORDERS_WORLD = useLayer ? layer : undefined;
      startGame(KINGDOMS.findIndex(K => K.id === 'srivijaya'));
      G.t = year;
      if (year >= 1950) G.era = 'modern';
      const holder = farHolder(tile, year);
      const town = {hex: null, tile, name: 'Far town', pop: 1, holder};
      const homeYield = yields();
      G.cities.push(town);
      const townYield = yields();
      if (!holder) return {holder, homeYield, townYield, conflict: null};
      const hold = farHold(tile);
      const snapshot = () => ({yield: yields(), money: G.gold, support: G.support, unrest: G.unrest, strength: G.str, towns: G.cities.length});
      const outcome = (index, strength) => {
        G.str = strength;
        G.gold = 100;
        G.support = 50;
        G.unrest = 0;
        G.cities = [G.cities[0], town];
        town.holder = {...holder};
        town.met = false;
        town.linked = undefined;
        const before = snapshot();
        farConflictChoice(town, town.holder).opts[index][1]();
        return {before, after: snapshot(), holderKept: !!town.holder};
      };
      const conflict = {hold, trade: outcome(0, hold), share: outcome(1, hold), short: outcome(2, hold - 1), enough: outcome(2, hold)};
      return {holder, homeYield, townYield, conflict};
    };
    return {
      floor: WR.yieldFloor(),
      values: {holdBase: FAR_HOLD_BASE, holdKm: FAR_HOLD_KM, holdCap: FAR_HOLD_CAP, minSpend: CLAIM_SPEND_MIN, spendDivisor: CLAIM_SPEND_DIV, stallSupport: CLAIM_STALL_SUP, stallUnrest: CLAIM_STALL_UNREST, lastYear: FAR_LAST_YEAR},
      trials: trials.map(([year, tile]) => ({year, tile, withoutLayer: read(year, tile, false), withLayer: read(year, tile, true)})),
    };
  })()`,
    ctx,
  );
}

/** The record as it should be, from the page. */
function recordFrom(root) {
  const ctx = mapContext(root);
  return {
    source: source(ctx),
    rules: rules(ctx),
    years: figures(ctx),
    game: gameFigures(root),
  };
}

/** The record as it is committed, or null. */
function readRecord(file) {
  const p = file || RECORD;
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    return null;
  }
}

/**
 * Which realms moved at a change point, and in which of the two readings, as a phrase that follows
 * the year. A finding that names only the year costs the reader an experiment, and the experiment
 * is always the same one, so the check runs it and says the answer.
 */
function movedRealms(was, now) {
  const parts = [];
  for (const mode of ["withLayer", "withoutLayer"]) {
    const a = (now && now[mode]) || {};
    const b = (was && was[mode]) || {};
    const names = [];
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)]))
      if (JSON.stringify(a[id]) !== JSON.stringify(b[id])) names.push(id);
    if (names.length)
      parts.push(
        names.sort().join(", ") +
          (mode === "withLayer" ? " (with the layer)" : " (without the layer)"),
      );
  }
  return parts.length ? ": " + parts.join("; ") : "";
}

/** One finding per figure that moved, and one per figure the record does not carry. */
function figureFindings(record, now) {
  const findings = [];
  if (!record)
    return [
      { what: "record", detail: "tools/border_record.json is not there" },
    ];
  for (const key of ["release", "sha256", "from", "to"]) {
    const was = record.source ? record.source[key] : undefined;
    if (was !== now.source[key])
      findings.push({
        what: "source",
        detail:
          "the layer's " +
          key +
          " reads " +
          String(now.source[key]) +
          " and the record says " +
          String(was),
      });
  }
  for (const key of Object.keys(now.rules)) {
    const was = record.rules ? record.rules[key] : undefined;
    if (was !== now.rules[key])
      findings.push({
        what: "rule",
        detail:
          "the rule " +
          key +
          " reads " +
          String(now.rules[key]) +
          " and the record says " +
          String(was),
      });
  }
  const oldYears = record.years || {};
  for (const year of new Set([
    ...Object.keys(oldYears),
    ...Object.keys(now.years),
  ])) {
    if (JSON.stringify(oldYears[year]) !== JSON.stringify(now.years[year]))
      findings.push({
        what: "figure",
        detail:
          "held ground at change point " +
          year +
          " no longer matches the record" +
          movedRealms(oldYears[year], now.years[year]),
      });
  }
  if (JSON.stringify(record.game) !== JSON.stringify(now.game))
    findings.push({
      what: "game",
      detail: "the yield and holder trials no longer match the record",
    });
  return findings;
}

/** One finding per thing Details no longer says about the layer it credits. */
function attributionFindings(root, now) {
  const findings = [];
  const page = path.join(root, DETAILS);
  const text = fs.existsSync(page) ? fs.readFileSync(page, "utf8") : "";
  if (!text)
    return [
      { what: "details", detail: "site/details/index.html is not there" },
    ];
  // Details keeps the credit short and the notice holds the figures (Irvan, 24 December 2026: the
  // border credit was too long, so the steps, the hash and the rebuild command moved to the notice
  // and Details points at it). So the page is held to the release and to the link, and the notice
  // is held to the figures: the hash, the release and the span the data file carries.
  const credit =
    text.split('<li id="border-credit">')[1]?.split("</table>")[0] || "";
  const notice = path.join(root, NOTICE);
  const words = fs.existsSync(notice) ? fs.readFileSync(notice, "utf8") : "";
  const span = now.source.from + " to " + now.source.to;
  if (!words.includes(now.source.sha256))
    findings.push({
      what: "hash",
      detail: "the notice does not state the source file's SHA-256",
    });
  if (!credit.includes(now.source.release))
    findings.push({
      what: "release",
      detail: "Details does not state the release " + now.source.release,
    });
  if (!words.includes(span))
    findings.push({
      what: "span",
      detail: "the notice does not state the span " + span,
    });
  if (!words)
    findings.push({ what: "notice", detail: NOTICE + " is not there" });
  else if (!credit.includes("docs/borders-notice.md"))
    findings.push({
      what: "notice",
      detail: "Details does not link " + NOTICE,
    });
  return findings;
}

/**
 * Run the check. The record and the figures are passed in, so a test can hand it a fixture tree
 * and a page of its own instead of loading one.
 * @param {{root?: string, record?: object, now?: object}} o
 */
function main(o) {
  const root = o.root || ROOT;
  let now = o.now;
  try {
    if (!now) now = recordFrom(root);
  } catch (e) {
    return {
      findings: [],
      error: "the map's own code could not be read: " + e.message,
    };
  }
  const record =
    o.record !== undefined
      ? o.record
      : readRecord(path.join(root, "tools", "border_record.json"));
  let findings;
  try {
    findings = figureFindings(record, now).concat(
      attributionFindings(root, now),
    );
  } catch (e) {
    return { findings: [], error: e.message };
  }
  return { findings, error: null };
}

/** Print what the check found, in the shape the other checks print, and set the exit code. */
function report(r) {
  const line = (f) => f.what + ": " + f.detail;
  if (r.error) {
    console.error("border record check: " + r.error);
    return 1;
  }
  for (const f of r.findings) console.error("  " + line(f));
  console.log(
    r.findings.length
      ? r.findings.length +
          " figure(s) and attribution(s) disagree with the record"
      : "the record matches the map, the source and the rules",
  );
  return r.findings.length ? 1 : 0;
}

/**
 * Where a command line puts the record: the file after --out, or the record this repository keeps.
 * @param {string[]} argv
 */
function recordAt(argv) {
  const at = argv.indexOf("--out");
  return at > -1 ? argv[at + 1] : RECORD;
}

/**
 * Write the record from the page. The file is a parameter so a test can write one of its own
 * rather than the record this repository keeps.
 * @param {string} root
 * @param {string} file
 */
function writeRecord(root, file) {
  const rec = recordFrom(root);
  fs.writeFileSync(file, JSON.stringify(rec, null, 2) + "\n");
  console.log(
    "border record: written from the map, " +
      Object.keys(rec.years).length +
      " changes",
  );
  return 0;
}

/** The command line entry: the same check, over this repository. */
function cli(o) {
  const code = report(main(Object.assign({ root: ROOT }, o)));
  if (code) process.exitCode = code;
  return code;
}

if (require.main === module) {
  // The record's destination is an argument like the build tools' own, so a test can write one of
  // its own instead of the record this repository keeps.
  if (process.argv.includes("--record"))
    process.exitCode = writeRecord(ROOT, recordAt(process.argv));
  else cli({});
}

module.exports = {
  main,
  report,
  cli,
  readRecord,
  recordAt,
  writeRecord,
  recordFrom,
  figures,
  figureFindings,
  attributionFindings,
  mapContext,
  source,
  rules,
  pageScripts,
  RECORD,
};
