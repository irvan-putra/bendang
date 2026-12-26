#!/usr/bin/env node
// Every review page says what was decided, and a settled page stops taking answers (bendang #69).
//
// The review pages list what was offered. They used to say nothing about what was taken, so an agent
// read the two entry-shapes pages, found five options and no decision, and told Irvan the shapes were
// unapproved; the answer was in the conversation twice. Each page now opens with a decision block:
// one row per question, the option it took or that it is open, and the date, the time and the channel
// it came from in the block's own words. A page whose questions are all answered disables its form,
// so it cannot be read as an open review.
//
// So this checks the shape of that block against the page's own form:
//   - a page with choices carries a decision block;
//   - every question on the page has exactly one row, and every row names a question on the page;
//   - a decided row names a value the form actually offers, and that option is checked and disabled;
//   - a settled page disables every input; an open page disables none and says it is open;
//   - the chosen option carries the CHOSEN tag, so the mark and the block cannot disagree;
//   - the page carries no raw message id. WhatsApp ids carry a phone-number prefix; app-chat event
//     ids are internal conversation identifiers, so neither belongs in public HTML.
//
// Run: node tools/notes_decision_check.js
//      node tools/notes_decision_check.js --self-test
const fs = require("fs");
const path = require("path");
const os = require("os");
const ROOT = path.join(__dirname, "..");

/** Identifiers that must not appear in public pages: WhatsApp ids expose a phone-number prefix; app-chat ids are internal conversation identifiers. */
const RAW_ID = /wamid\.|ingressevent-/;

/** The review pages that carry choices, from #69. */
const PAGES = ["world-map-plan"];

/** Every radio question on a page: its name, its values, and how each one is set. */
function questions(html) {
  const out = new Map();
  for (const m of html.matchAll(/<input[^>]*?type="radio"[^>]*?>/g)) {
    const tag = m[0];
    const name = (tag.match(/name="([^"]+)"/) || [])[1];
    const value = (tag.match(/value="([^"]*)"/) || [])[1];
    if (!name || value === undefined) continue;
    if (!out.has(name)) out.set(name, new Map());
    out.get(name).set(value, {
      checked: /\schecked[\s/>]/.test(tag),
      disabled: /\sdisabled[\s/>]/.test(tag),
      at: m.index,
    });
  }
  return out;
}

/** The decision block, its rows, and whether it says the page is open. */
function block(html) {
  const m = html.match(
    /<section[^>]*class="decision[^"]*"[^>]*>[\s\S]*?<\/section>/,
  );
  if (!m) return null;
  const html_ = m[0];
  const rows = [];
  for (const r of html_.matchAll(/<tr([^>]*)>/g)) {
    const attrs = r[1];
    const q = (attrs.match(/data-q="([^"]+)"/) || [])[1];
    if (!q) continue;
    rows.push({
      q,
      chosen: (attrs.match(/data-chosen="([^"]*)"/) || [])[1],
      open: /\sdata-open/.test(attrs),
    });
  }
  return {
    html: html_,
    open: /class="decision open"/.test(m[0]),
    rows,
  };
}

/** The label a reader picks, so the CHOSEN tag can be looked for where it belongs. */
function labelled(html, at) {
  const before = html.slice(0, at);
  const open = before.lastIndexOf("<label");
  const close = before.lastIndexOf("</label>");
  return open > close ? html.slice(open) : "";
}

/** Everything wrong with one page, as short lines. */
function checkPage(html) {
  const found = [];
  if (RAW_ID.test(html) || /data-message/.test(html))
    found.push(
      "a raw message id or data-message attribute, neither of which belongs in public pages",
    );
  const qs = questions(html);
  if (!qs.size) return found;
  const b = block(html);
  if (!b) {
    found.push("no decision block");
    return found;
  }
  const named = new Set();
  for (const row of b.rows) {
    if (named.has(row.q)) found.push(`${row.q}: named twice`);
    named.add(row.q);
    const group = qs.get(row.q);
    if (!group) {
      found.push(`${row.q}: a row for a question the page does not ask`);
      continue;
    }
    if (row.open) continue;
    if (!row.chosen) {
      found.push(`${row.q}: neither an option nor open`);
      continue;
    }
    const pick = group.get(row.chosen);
    if (!pick) {
      found.push(`${row.q}: "${row.chosen}" is not an option the form offers`);
      continue;
    }
    if (!pick.checked)
      found.push(`${row.q}: the decided option is not checked`);
    if (!pick.disabled)
      found.push(`${row.q}: the decided option is not disabled`);
    if (!/class="tag chosen"/.test(labelled(html, pick.at)))
      found.push(`${row.q}: the decided option carries no CHOSEN tag`);
  }
  for (const q of qs.keys())
    if (!named.has(q)) found.push(`${q}: a question with no row in the block`);
  const anyOpen = b.rows.some((r) => r.open);
  const anyDisabled = [...qs.values()].some((g) =>
    [...g.values()].some((v) => v.disabled),
  );
  if (anyOpen) {
    if (!b.open)
      found.push(
        "the page has an open question but its block is not marked open",
      );
    if (anyDisabled) found.push("an open page has a disabled input");
  } else {
    if (b.open)
      found.push("the block says open and every question is answered");
    if (!anyDisabled) found.push("a settled page leaves its inputs enabled");
  }
  return found;
}

function check(root) {
  const found = [];
  for (const page of PAGES) {
    const file = path.join(root, "site/notes", page, "index.html");
    if (!fs.existsSync(file)) {
      found.push({ page, what: "the page is missing" });
      continue;
    }
    for (const what of checkPage(fs.readFileSync(file, "utf8")))
      found.push({ page, what });
  }
  return found;
}

/**
 * The self test: a page that answers its one question, the same page with the block taken out, and
 * the shapes around it. `cases` is the list to run, so a test can hand in one whose answer is wrong
 * and see the self test say so; the list below is the one this repository runs.
 * @param {[string, string, number][]} [cases]
 * @param {Function} [log]
 */
function selfTest(cases, log) {
  const say = log || console.log;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "notes-decision-"));
  const page = (body) => {
    const at = path.join(dir, "site/notes", "sample");
    fs.mkdirSync(at, { recursive: true });
    fs.writeFileSync(path.join(at, "index.html"), body);
    return dir;
  };
  const form = (blockHtml, disabled) => `<h1>Sample</h1>
${blockHtml}
<label class="choice"><input type="radio" name="q" value="A" ${disabled ? "checked disabled" : ""} />A. The first way <span class="tag chosen">CHOSEN</span></label>
<label class="choice"><input type="radio" name="q" value="B" ${disabled ? "disabled" : ""} />B. The second way</label>`;
  const good = `<section class="decision"><tr data-q="q" data-chosen="A"><td>x</td></tr></section>`;
  const list = cases || [
    ["a settled page with a decision passes", form(good, true), 0],
    ["a page with no block fails", form("", true), 1],
    [
      "a page carrying a raw message id fails",
      form(
        good.replace(
          '<section class="decision">',
          '<section class="decision" data-message="wamid.TEST0000">',
        ),
        true,
      ),
      1,
    ],
    [
      "a page quoting a raw message id in its text fails",
      form(good + "<p>from ingressevent-TEST0000</p>", true),
      1,
    ],
    [
      "a settled page that leaves its inputs enabled fails",
      form(good, false),
      1,
    ],
    [
      "a block naming an option the form does not offer fails",
      form(good.replace('data-chosen="A"', 'data-chosen="C"'), true),
      1,
    ],
    [
      "an open page marked settled fails",
      form(good, true).replace(
        '<section class="decision"',
        '<section class="decision open"',
      ),
      1,
    ],
  ];
  let fail = 0;
  for (const [name, body, want] of list) {
    const root = page(body);
    const got = checkPage(
      fs.readFileSync(path.join(root, "site/notes/sample/index.html"), "utf8"),
    ).length;
    const ok = (got > 0 ? 1 : 0) === want;
    if (!ok) fail++;
    say(`${ok ? "ok  " : "FAIL"} ${name}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return fail;
}

/**
 * The run: every review page checked against its own form, or the self test that proves a page with
 * no block fails. The root is an argument, so a test can hand in a tree of its own.
 * @param {{root?: string, log?: Function, err?: Function, selfTest?: boolean, cases?: any[]}} [o]
 */
function main(o) {
  const opt = Object.assign(
    { root: ROOT, log: console.log, err: console.error, selfTest: false },
    o,
  );
  if (opt.selfTest) {
    const fail = selfTest(opt.cases, opt.log);
    opt.log(fail ? `${fail} self-tests failed` : "self-tests pass");
    return fail ? 1 : 0;
  }
  const found = check(opt.root);
  for (const f of found) opt.log(`${f.page}: ${f.what}`);
  opt.log(
    found.length
      ? `${found.length} problems in the review pages' decisions: fix them`
      : `${PAGES.length} review pages: every question carries its decision, and a settled page is closed, ok`,
  );
  return found.length ? 1 : 0;
}

module.exports = {
  check,
  checkPage,
  questions,
  block,
  labelled,
  selfTest,
  main,
  PAGES,
};
if (require.main === module)
  process.exit(main({ selfTest: process.argv.includes("--self-test") }));
