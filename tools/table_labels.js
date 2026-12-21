#!/usr/bin/env node
// Every table cell carries the column header it sits under, so the stacked phone layout keeps
// saying which number is which (bendang #41; Irvan, 22 Dec 2026: "no, keep it stacked").
//
// Below 650px the site's tables stop being tables: each row becomes a card, the header row is
// hidden, and every cell shows its column header as a label. That only works if the cell knows its
// header, so the label is written into the cell here rather than guessed at run time.
//
// Run: node tools/table_labels.js           (check: fails on a cell with no label)
//      node tools/table_labels.js --write   (writes the labels into the pages)
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");

/** Every tracked page under site/, the game page aside: the app is not a page of the site. */
function pages() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (
        e.name === "index.html" &&
        !/^site[\\/]index\.html$/.test(path.relative(ROOT, p))
      )
        out.push(p);
    }
  };
  walk(path.join(ROOT, "site"));
  return out.sort();
}

/** The header row's labels, or null when the table cannot be read safely. */
function headers(block) {
  const rows = block.split(/<\/tr>/i);
  for (const row of rows) {
    const ths = [...row.matchAll(/<th(\s[^>]*)?>([\s\S]*?)<\/th>/gi)];
    if (!ths.length) continue;
    return ths.map((m) =>
      m[2]
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    );
  }
  return null;
}

/** The body rows, each as its cells with their column index. */
function body(block) {
  const rows = block.split(/<\/tr>/i).slice(1);
  const out = [];
  for (const row of rows) {
    const cells = [...row.matchAll(/<td(\s[^>]*)?>([\s\S]*?)<\/td>/gi)];
    if (!cells.length) continue;
    out.push(cells);
  }
  return out;
}

function label(block, html, write) {
  const hs = headers(block);
  if (!hs) return { skipped: "no header row" };
  const rows = body(block);
  let added = 0;
  const missing = [];
  let next = block;
  for (const row of rows) {
    let col = 0;
    for (const cell of row) {
      const attrs = cell[1] || "";
      const span = Number((attrs.match(/colspan="(\d+)"/) || [])[1] || 1);
      const head = hs[col] || "";
      const has = /data-label="/.test(attrs);
      if (!has && head && span === 1) {
        if (write) {
          const open = cell[0];
          const replaced = open.replace(
            /^<td/,
            `<td data-label="${head.replace(/"/g, "&quot;")}"`,
          );
          next = next.replace(open, replaced);
          added++;
        } else missing.push(head);
      }
      col += span;
    }
  }
  return { added, missing, next };
}

/** The same labels, applied to an HTML string a generator is about to write. */
function labelHtml(html) {
  let out = html;
  for (const b of [...html.matchAll(/<table[\s\S]*?<\/table>/gi)]) {
    const r = label(b[0], html, true);
    if (!r.skipped && r.added) out = out.replace(b[0], r.next);
  }
  return out;
}

function run(write) {
  const report = { pages: 0, tables: 0, added: 0, missing: [], skipped: [] };
  for (const file of pages()) {
    const html = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    let out = html;
    let changed = false;
    const blocks = [...html.matchAll(/<table[\s\S]*?<\/table>/gi)];
    if (!blocks.length) continue;
    report.pages++;
    for (const b of blocks) {
      report.tables++;
      const r = label(b[0], html, write);
      if (r.skipped) {
        report.skipped.push(`${rel}: ${r.skipped}`);
        continue;
      }
      if (write && r.added) {
        out = out.replace(b[0], r.next);
        changed = true;
        report.added += r.added;
      }
      for (const m of r.missing || [])
        report.missing.push(`${rel}: a cell under "${m}" has no label`);
    }
    if (write && changed) fs.writeFileSync(file, out);
  }
  return report;
}

module.exports = { labelHtml, pages };

if (require.main === module) {
  const write = process.argv.includes("--write");
  const r = run(write);
  for (const m of r.missing) console.log(m);
  for (const s of r.skipped) console.log(s);
  console.log(
    write
      ? `${r.added} labels written across ${r.pages} pages, ${r.skipped.length} tables left alone`
      : `${r.pages} pages, ${r.tables} tables, ${r.missing.length} cells with no label`,
  );
  process.exit(write || !r.missing.length ? 0 : 1);
}
