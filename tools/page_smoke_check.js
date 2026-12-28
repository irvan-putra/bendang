#!/usr/bin/env node
// Loads the standalone test and prototype pages in jsdom and runs their scripts, so the drawing
// code in them is executed and measured by the coverage report, and a page that throws or draws
// nothing is named instead of sitting at 0% for ever.
// jsdom has no canvas, so a fake 2D context stands in: every drawing call is counted and does
// nothing, and every value reads back as a number or another fake. The count is what tells a page
// that still draws from a page whose script has quietly stopped drawing anything.
// Two ways in:
//   manual  the page names its scripts, so each one is run here in order with its real file name.
//   write   the page is a thin wrapper: it fetches site/index.html and writes the whole page, so
//           jsdom has to run it the way a browser does and follow the scripts it writes.
//   node tools/page_smoke_check.js            every page below, exit 1 when one fails
//   node tools/page_smoke_check.js --list     print the pages and stop
// The copy-link buttons on section headings are checked too: every page in the site that has one
// must load site/permalink.js and none may keep its own copy of the handler, and a click on the
// button must put that section's own address on the clipboard and say so.
const fs = require("fs"),
  path = require("path"),
  vm = require("vm"),
  { spawnSync } = require("child_process");
const { JSDOM } = require("jsdom");
const { source } = require("./module_host.js");

const SITE = path.join(__dirname, "..", "site");
const PAGES = [
  // The realms-over-time page draws one year from a slider and lists the merges so far. Its three
  // shapes, a year before any realm, a year with exactly one realm standing, and a year with a
  // merge to list, are driven here because the page only ever loads on its default year.
  { page: "realms.html", realms: true },
  // Notes pages draw nothing: they are text. What is checked is that their scripts run without
  // an error, and the phone flag answers a narrow screen so the phone layout code runs too.
  // The Details page is text, and it carries the copy-link buttons that the shared handler in
  // site/permalink.js is for. It is driven here with the notes page above.
  { page: "details/index.html", mode: "text", permalink: true },
  // It loads the phone table script, and this drives the two branches no notes page reaches on
  // its own: a table with nothing in it, and a table with a spanning cell.
  {
    page: "notes/economy-resources/index.html",
    mode: "text",
    phone: true,
    phoneTables: true,
  },
];

// A page name that is not there is refused by name: the run says which name it could not find and
// exits non-zero. The name is checked before anything is driven, so a mistyped page costs a
// second rather than a whole self-test pass first.
function pageMissing(only, log) {
  log("no such page: " + only);
  return 1;
}

// One page by name, for working on it: node tools/page_smoke_check.js debug/tn5.html
const ONLY =
  process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "";

if (process.argv.includes("--list")) {
  for (const p of PAGES)
    console.log(p.page + (p.mode ? " (" + p.mode + ")" : ""));
  process.exit(0);
}

// Calls that leave ink on the canvas. A page that draws nothing has stopped working even when
// nothing throws.
const INK = new Set([
  "fill",
  "stroke",
  "fillRect",
  "strokeRect",
  "drawImage",
  "fillText",
  "strokeText",
  "putImageData",
]);

// How long a page gets to draw. The world tile pages build tens of thousands of polygons; a
// wrapper page has to fetch the game page and load its scripts before it draws at all.
// The cap, not the wait: the check moves on as soon as the page has drawn something, so a fast
// page costs almost nothing and a heavy one on a slow runner still gets its time.
const WAIT = +process.env.BENDANG_PAGE_WAIT || 15000;

const fake2d = (canvas, ink) =>
  new Proxy(
    { canvas },
    {
      get(t, k) {
        if (k in t) return t[k];
        if (k === "measureText") return () => ({ width: 10 });
        if (k === "createPattern") return () => ({});
        if (k === "getImageData")
          return (x, y, w, h) => {
            // A land mask with land in it: a page that reads pixels back (the bench pages build
            // their tiles from one) needs something above the water line, or it draws nothing.
            const data = new Uint8ClampedArray(Math.max(4, w * h * 4));
            for (let i = 0; i < data.length; i += 8) data[i] = 255;
            return { data, width: w, height: h };
          };
        if (k === "createImageData")
          return (w, h) => ({
            data: new Uint8ClampedArray(Math.max(4, w * h * 4)),
            width: w,
            height: h,
          });
        if (k === "isPointInPath" || k === "isPointInStroke")
          return () => false;
        if (INK.has(k))
          return () => {
            ink.n++;
          };
        return () => undefined;
      },
      set(t, k, v) {
        t[k] = v;
        return true;
      },
    },
  );

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// One way to report a failed check, so the reporting itself is a single path a probe can drive:
// the smoke check's own failure messages are code, and code nothing reaches is code nobody has
// read.
let failures = 0;
function reportFail(label, list) {
  if (!list.length) return;
  failures++;
  for (const m of list) console.log("[FAIL] " + label + ": " + m);
}

// The sentence a check prints for the answer it got: the passing one when the check held, and the
// failing one when it did not. A check's failing sentence is code a person reads only when the
// check breaks, so the choice is one path the self test drives both ways, rather than a ternary at
// each call site whose failing arm nothing ever runs.
function verdict(ok, good, bad) {
  return ok ? good : bad;
}

// The exit code a check leaves with, for the same reason: the non-zero answer is the one nobody
// sees unless the check breaks.
function exitCode(ok) {
  return ok ? 0 : 1;
}

// A complaint about a fake that lies. What the fakes have to answer is code too, and a complaint
// nothing raises is a sentence nobody has read: one path, driven both ways by the self test, rather
// than a ternary at each of the checks below.
function complain(list, ok, message) {
  if (!ok) list.push(message);
}

// A promise's two answers as one value: what it gave, or the message it failed with. The stub's
// readers are measured through this, so neither answer is assumed.
function answer(p) {
  return p.then(
    (v) => ({ ok: true, value: v }),
    (e) => ({ ok: false, message: e.message }),
  );
}

// Wait for the first ink, up to the cap, then let the page run on for a moment.
async function drawn(ink, cap) {
  const t0 = Date.now();
  while (!ink.n && Date.now() - t0 < cap) await sleep(50);
  await sleep(200);
}

// jsdom has no matchMedia and no fetch. A page asks matchMedia for its width and fetches a page
// or a data file beside it; the stub answers from the file on disk, so the code that reads the
// answer runs.
// A promise that fails with nothing to catch it is a page error. The body is a named function so
// the self test can hand it a synthetic event: in jsdom the real failure kills the process before
// the event is ever raised, so a listener alone can never be measured.
function rejectionNote(e) {
  return "unhandled rejection: " + ((e.reason && e.reason.message) || e.reason);
}
function stubs(win, page, ink, errors, opts = {}) {
  win.HTMLCanvasElement.prototype.getContext = function () {
    return fake2d(this, ink);
  };
  // jsdom lays nothing out, so every element measures zero: give the page a map of a real size,
  // and let a test ask for a viewport of no size at all.
  Object.defineProperty(win.Element.prototype, "clientWidth", {
    configurable: true,
    get() {
      return win.__zeroSize ? 0 : 800;
    },
  });
  Object.defineProperty(win.Element.prototype, "clientHeight", {
    configurable: true,
    get() {
      return win.__zeroSize ? 0 : 600;
    },
  });
  if (opts.phone) {
    win.innerWidth = 390;
    win.innerHeight = 844;
  }
  if (opts.narrow) {
    // A narrow window on a page that sizes its canvas from innerWidth: the tiles come out small
    // enough that the drawing takes its single-pixel shortcut.
    win.innerWidth = +opts.narrow || 120;
    win.innerHeight = 200;
  }
  win.matchMedia = (q) => ({
    media: q,
    matches: opts.phone ? /max-width/.test(q) : false,
  });
  win.fetch = (u) => {
    const rel = path.posix.normalize(
      path.posix.join(path.posix.dirname(page), String(u).replace(/^\//, "")),
    );
    const p = path.join(SITE, rel);
    if (!fs.existsSync(p))
      return Promise.reject(new Error("fetch " + u + " is not a file"));
    const text = fs.readFileSync(p, "utf8");
    return Promise.resolve({
      ok: true,
      status: 200,
      text: () => Promise.resolve(text),
      json: () => Promise.resolve(JSON.parse(text)),
    });
  };
  if (opts.permalink) {
    // The copy-link handler asks the clipboard for a write. jsdom has none, so this records what
    // a browser would have copied, and can refuse on demand to run the failure branch.
    win.__clip = { writes: [], refuse: false };
    Object.defineProperty(win.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText(text) {
          if (win.__clip.refuse)
            return Promise.reject(new Error("the clipboard refused"));
          win.__clip.writes.push(String(text));
          return Promise.resolve();
        },
      },
    });
  }
  win.addEventListener("error", (e) =>
    errors.push((e.message || "error") + " @" + (e.filename || "")),
  );
  win.addEventListener("unhandledrejection", (e) =>
    errors.push(rejectionNote(e)),
  );
}

// The page names its scripts: run each one in order, inline ones included, with its real file
// name so the coverage report lands on the file.
// One page: its scripts, in order, then what a reader does to it.
async function manual(page, file, ink, errors, opts) {
  const html = fs.readFileSync(file, "utf8");
  // The tag takes any case, and a closing tag with anything between its name and its bracket, so
  // a page written with <SCRIPT> or </script > has its script run rather than quietly skipped
  // (CodeQL js/bad-tag-filter).
  const scripts = [
    ...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script[^>]*>/gi),
  ].map((m) => {
    const src = /\ssrc="([^"]+)"/i.exec(m[1]);
    return src
      ? {
          file: path.posix.normalize(
            path.posix.join(path.posix.dirname(page), src[1]),
          ),
        }
      : { inline: m[2] };
  });
  const dom = new JSDOM(html, {
    url: "https://vanipy.com/bendang/" + page + (opts.query || ""),
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const win = dom.window;
  stubs(win, page, ink, errors, opts);
  const ctx = dom.getInternalVMContext();
  for (const s of scripts) {
    const p = s.file
      ? path.join(SITE, s.file)
      : path.join(SITE, page + "#inline");
    // The version label is generated into the published tree by the Pages run and is not committed
    // (Irvan, 25 December 2026), so a working tree without it is a page that still runs.
    if (s.file === "version-label.js" && !fs.existsSync(p)) continue;
    if (s.file && !fs.existsSync(p)) {
      errors.push("missing script " + s.file);
      continue;
    }
    try {
      new vm.Script(s.inline || source(p), {
        filename: p,
      }).runInContext(ctx);
    } catch (e) {
      errors.push((s.file || "inline script") + ": " + e.message);
    }
  }
  if (opts.phoneTables) {
    // The phone table script stacks a simple table and leaves a spanning one to scroll. Both of
    // its branches need a table no notes page has, so the page is given one of each here, and
    // what the script did with them is checked below.
    const doc = win.document,
      empty = doc.createElement("table"),
      headless = doc.createElement("table"),
      done = doc.createElement("table"),
      span = doc.createElement("table");
    headless.innerHTML = "<tr></tr><tr><td>1</td></tr>";
    done.className = "pf-stack";
    done.innerHTML = "<tr><th>a</th></tr><tr><td>1</td></tr>";
    span.innerHTML =
      '<tr><th>a</th><th>b</th></tr><tr><td colspan="2">wide</td></tr>';
    const long = doc.createElement("table");
    long.innerHTML =
      "<tr><th>a</th></tr>" +
      Array.from({ length: 15 }, (_, i) => "<tr><td>" + i + "</td></tr>").join(
        "",
      );
    for (const t of [empty, headless, done, long, span])
      doc.body.appendChild(t);
    // Proof that the script reached the empty table rather than never seeing it: reading its
    // rows is the first thing it does with a table it has not skipped.
    opts.seen = { empty: 0, wide: 0 };
    Object.defineProperty(empty, "rows", {
      get() {
        opts.seen.empty++;
        return [];
      },
    });
    opts.tables = { empty, headless, done, long, span };
  }
  win.dispatchEvent(new win.Event("load"));
  await drawn(ink, WAIT);
  if (opts.realms) {
    // The slider is the page's only input, so the year is set and the input event fired, which is
    // what a reader dragging it does. The years are found from the page's own record rather than
    // guessed: the first year with exactly one realm standing, and the first with a merge to list.
    const yrEl = win.document.getElementById("yr"),
      capEl = win.document.getElementById("cap"),
      mgEl = win.document.getElementById("mg"),
      at = (y) => {
        yrEl.value = String(y);
        yrEl.dispatchEvent(new win.Event("input"));
        return { cap: capEl.textContent, mg: mgEl.innerHTML };
      };
    let empty = 0,
      solo = 0,
      merged = 0;
    for (let y = 600; y <= 2024 && !(empty && solo && merged); y++) {
      const own = win.realmStatesAt(y).filter((st) => st.own).length;
      if (!empty && own === 0) empty = y;
      if (!solo && own === 1) solo = y;
      if (!merged && win.realmMergesBy(y).length) merged = y;
    }
    if (!empty) errors.push("realms: no year in the record has no realm");
    else if (!/no playable realm in this record stands/.test(at(empty).cap))
      errors.push("realms: a year with no realm did not say so");
    if (!solo) errors.push("realms: no year has exactly one realm standing");
    else if (!/1 playable realm stands:/.test(at(solo).cap))
      errors.push("realms: one realm standing was not said in the singular");
    if (!merged) errors.push("realms: no year has a merge to list");
    else {
      // The list says each merge in the page's own words for its kind: a plain handover
      // "passes to", a join "joins", and a status change, where the realm keeps its name, prints
      // the data's own sentence. So the check holds the list to one line per merge and to naming
      // the realm that changes, rather than to one phrasing: a merge said a way this check has not
      // seen before still has to appear (Irvan, 24 December 2026).
      const rows = win.realmMergesBy(merged),
        html = at(merged).mg,
        esc = (t) =>
          String(t)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;"),
        lines = (html.match(/<li>/g) || []).length,
        unnamed = rows.filter(
          (m) => !html.includes(esc(m.realm)) && !html.includes(String(m.y)),
        );
      if (lines !== rows.length || unnamed.length)
        errors.push("realms: a merge was not listed");
    }
    if (win.realmMergesBy(400).length === 0 && at(400).mg.trim())
      errors.push("realms: a year with no merge listed one anyway");
    at(1300);
  }
  if (opts.tables) {
    await sleep(600);
    const { empty, headless, done, long, span } = opts.tables;
    if (!long.classList.contains("pf-fit"))
      errors.push(
        "a table longer than fourteen rows was not left to scroll on a phone",
      );
    // The same page on a wide screen: the script must do nothing at all, and being asked must be
    // visible, or a load that never fired would look the same as a wide-screen return.
    const before = [empty, headless, done, long, span].map((t) => t.className);
    win.matchMedia = (q) => {
      opts.seen.wide++;
      return { media: q, matches: false };
    };
    win.dispatchEvent(new win.Event("load"));
    await sleep(50);
    if (!opts.seen.wide)
      errors.push("the wide-screen load never asked about the screen");
    if (!opts.seen.empty)
      errors.push("the phone table never read the empty table's rows");
    const after = [empty, headless, done, long, span].map((t) => t.className);
    if (before.join("|") !== after.join("|"))
      errors.push("a wide screen changed a table's classes");
    if (!span.classList.contains("pf-fit"))
      errors.push(
        "a table with a spanning cell was not left to scroll on a phone",
      );
    if (!headless.classList.contains("pf-fit"))
      errors.push(
        "a table with no header cells was not left to scroll on a phone",
      );
    if (
      empty.classList.contains("pf-fit") ||
      empty.classList.contains("pf-stack")
    )
      errors.push("an empty table was given a layout class");
    if (
      !done.classList.contains("pf-stack") ||
      done.classList.contains("pf-fit")
    )
      errors.push("a table already stacked was given a second layout class");
  }
  // The page's own signal that its run finished: the results button comes alive when it is done.
  if (opts.waitFor) {
    const { selector, count = 1, cap = 20000 } = opts.waitFor;
    const t0 = Date.now();
    const done = () =>
      dom.window.document.querySelectorAll(selector).length >= count;
    while (!done() && Date.now() - t0 < cap) await sleep(100);
    if (!done())
      errors.push("the page never printed its result (" + selector + ")");
  }
  if (opts.permalink) await drivePermalink(win, page, errors);
  win.close();
  return scripts.length;
}

// Every page that has a copy-link button has to load site/permalink.js, and no page may keep its
// own copy of the handler. Walking the whole site, not only the pages driven below, is what
// catches the next page that copies the handler instead of loading the file, which is how the
// first one ended up loaded by a page with no button and used by none.
function permalinkPages(root = SITE) {
  const bad = [];
  const check = (file) => {
    const html = fs.readFileSync(file, "utf8");
    const rel = path.relative(root, file).split(path.sep).join("/");
    const buttons = html.includes('class="permalink"');
    // The same shape as the drive above: any case, and anything before the closing bracket.
    const inline = [
      ...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script[^>]*>/gi),
    ]
      .filter((m) => !/\ssrc=/i.test(m[1]))
      .some((m) => m[2].includes('closest(".permalink")'));
    const loads = [...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/gi)]
      .map((m) => m[1])
      .some(
        (s) =>
          path.posix.normalize(path.posix.join(path.posix.dirname(rel), s)) ===
          "permalink.js",
      );
    if (inline) bad.push(rel + " keeps its own copy of the copy-link handler");
    else if (buttons && !loads)
      bad.push(rel + " has a copy-link button but does not load permalink.js");
    else if (!buttons && loads)
      bad.push(rel + " loads permalink.js but has no copy-link button");
  };
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".html")) check(p);
    }
  };
  walk(root);
  return bad;
}

// The sweep's findings, one line each. A function because the sweep's own case builds a directory
// with three broken pages in it and drives this printing with three lines to print.
function printStrays(list, say = console.log) {
  for (const s of list) say("[FAIL] " + s);
}

// The copy-link buttons on section headings. The handler lives in site/permalink.js, so a click
// only works when the page loads that file. What is checked is the address that reached the
// clipboard, that it points at a section the page really has, the feedback the button shows, and
// that the button goes back to its own text afterwards.
async function drivePermalink(win, page, errors) {
  const doc = win.document;
  const buttons = [...doc.querySelectorAll(".permalink")];
  if (!buttons.length) {
    errors.push("no copy-link button to click on " + page);
    return;
  }
  const click = (b) =>
    b.dispatchEvent(
      new win.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
  // The page's own address, built here rather than from the handler's formula, so a handler that
  // copied the wrong path would show up as a mismatch.
  const want = (b) =>
    "https://vanipy.com/bendang/" + page + "#" + b.dataset.section;
  const first = buttons[0];
  const own = first.textContent;
  if (!first.dataset.section)
    errors.push("the first copy-link button has no section");
  else if (!doc.getElementById(first.dataset.section))
    errors.push("the first copy-link button points at no section on the page");
  // A click that is not on a button copies nothing: the handler has to stay quiet elsewhere on
  // the page, or every click on a heading would put a link on the clipboard.
  click(doc.querySelector("h2") || doc.body);
  await sleep(50);
  if (win.__clip.writes.length)
    errors.push(
      "a click outside the copy-link button copied " + win.__clip.writes[0],
    );
  click(first);
  await sleep(50);
  if (win.__clip.writes.length !== 1)
    errors.push("the copy-link button wrote nothing to the clipboard");
  else if (win.__clip.writes[0] !== want(first))
    errors.push(
      "the copy-link button copied " +
        win.__clip.writes[0] +
        ", expected " +
        want(first),
    );
  if (first.textContent !== "Copied")
    errors.push(
      'the button said "' + first.textContent + '" instead of Copied',
    );
  // The feedback is temporary: the button goes back to its own text.
  await sleep(1700);
  if (first.textContent !== own)
    errors.push(
      'the button stayed on "' + first.textContent + '" instead of going back',
    );
  // Every other button copies its own section.
  for (const b of buttons.slice(1)) {
    const before = win.__clip.writes.length;
    click(b);
    await sleep(30);
    if (win.__clip.writes.length !== before + 1)
      errors.push("the button for #" + b.dataset.section + " wrote nothing");
    else if (win.__clip.writes[before] !== want(b))
      errors.push(
        "the button for #" +
          b.dataset.section +
          " copied " +
          win.__clip.writes[before],
      );
  }
  // A clipboard that refuses: the button says so instead of claiming a copy.
  win.__clip.refuse = true;
  click(first);
  await sleep(50);
  if (first.textContent !== "Copy failed")
    errors.push(
      'a refused copy said "' + first.textContent + '" instead of Copy failed',
    );
}

// One page, checked: the scripts run, and the answer is either ok with the count, or the message
// the checker would print. The fixtures below drive this same function with pages that are broken
// on purpose, so its failure answers are measured rather than assumed.
async function checkPage(page, file, opts) {
  const ink = { n: 0 },
    errors = [];
  const scripts = await manual(page, file, ink, errors, opts);
  if (errors.length)
    return {
      ok: false,
      message: errors.slice(0, 3).join(" | ").slice(0, 500),
    };
  return { ok: true, scripts, ink: ink.n };
}

// What the run says about one page: a failure line with its reason, or the ok line with what the
// page did. The fixtures drive this too, so both answers are measured.
function pageVerdict(page, outcome, mode) {
  if (!outcome.ok)
    return { bad: true, line: "[FAIL] " + page + ": " + outcome.message };
  if (!outcome.ink && mode !== "text")
    return {
      bad: true,
      line: "[FAIL] " + page + ": ran without an error but drew nothing",
    };
  return {
    bad: false,
    line:
      "ok   " +
      page +
      " (" +
      outcome.scripts +
      " scripts, " +
      (outcome.ink ? outcome.ink + " draw calls" : "text page, ran clean") +
      ")",
  };
}

// Drive each page in `run` through the checker, say the verdict for each, and return how many
// failed and how many drew. This is pulled out of the run so the self test can drive it with a page
// that cannot load: that is the arm where a page's own run fails, and no page in the site takes it.
async function runPages(run, say) {
  let bad = 0,
    drew = 0;
  for (const spec of run) {
    const file = path.join(SITE, spec.page);
    let outcome;
    try {
      outcome = await checkPage(spec.page, file, {
        phone: spec.phone,
        phoneTables: spec.phoneTables,
        realms: spec.realms,
        links: spec.links,
        query: spec.query,
        narrow: spec.narrow,
        permalink: spec.permalink,
        waitFor: spec.waitFor,
      });
    } catch (e) {
      outcome = { ok: false, message: e.message };
    }
    const verdict = pageVerdict(spec.page, outcome, spec.mode);
    say(verdict.line);
    if (verdict.bad) {
      bad++;
      continue;
    }
    if (outcome.ink) drew++;
  }
  return { bad, drew };
}

// The line a run ends with, including what the copy-link sweep found. Both of its arms are driven
// by the self test, so neither sentence is assumed.
function pagesLine(total, bad, drew, strayCount) {
  return (
    total -
    bad +
    " of " +
    total +
    " pages ran, " +
    drew +
    " of them drew" +
    (strayCount
      ? ", " + strayCount + " page(s) with a stray or missing copy-link handler"
      : " and every copy-link button loads the one handler") +
    "."
  );
}

(async () => {
  let bad = 0,
    drew = 0;
  // A case's alarm only prints when its check stops reporting, so the sentence it would print is
  // measured by running the same case once more with an input that makes the check stay quiet.
  // That is what --self-test-quiet does, and why its output is collected instead of shown.
  const chosen = ONLY ? PAGES.filter((p) => p.page === ONLY) : PAGES;
  if (!chosen.length) process.exit(pageMissing(ONLY, console.log));
  const QUIET = process.argv.includes("--self-test-quiet");
  const qerr = [];
  const quietRun = async (fn) => {
    const log = console.log,
      said = [];
    console.log = (...a) => said.push(a.join(" "));
    await fn();
    console.log = log;
    const line = said.find((l) => /^\[FAIL\]/.test(l));
    if (line) qerr.push(line);
  };
  // Pages broken on purpose, run through the same checkPage the real pages go through, so the
  // two answers the checker has for a bad page are measured rather than assumed.
  const FIX = [
    {
      file: "tools/fixtures/throws.html",
      what: "a page whose script throws",
      want: /fixture: this page throws on purpose/,
    },
    {
      file: "tools/fixtures/silent.html",
      what: "a page that draws nothing",
      want: /drew nothing/,
    },
    {
      file: "tools/fixtures/missing.html",
      what: "a page naming a script that is not there",
      want: /missing script tools\/fixtures\/nope\.js/,
    },
    {
      file: "tools/fixtures/eager-tables.html",
      what: "a page whose phone-table script gives every table a class",
      want: /an empty table was given a layout class/,
      opts: { phoneTables: true },
    },
    {
      file: "tools/fixtures/deaf-tables.html",
      what: "a page whose phone-table script does nothing",
      want: /was not left to scroll on a phone/,
      opts: { phoneTables: true },
    },
  ];
  // One pass over a list of broken pages, returning how many were not reported as expected and
  // what was said about them. The fixtures run below and the self check that follows both use it,
  // so the sentence a wrong fixture prints is measured rather than assumed.
  const runFixtures = async (list, quiet) => {
    const said = [];
    const log = console.log;
    if (quiet) console.log = (...a) => said.push(a.join(" "));
    let wrong = 0;
    for (const c of list) {
      const file = path.join(__dirname, "..", c.file);
      const outcome = await checkPage(c.file, file, c.opts || {});
      const verdict = pageVerdict(c.file, outcome, "draw");
      if (!verdict.bad || !c.want.test(verdict.line)) {
        wrong++;
        console.log(
          "[FAIL] fixtures: " +
            c.what +
            ' was reported as "' +
            verdict.line +
            '"',
        );
      }
    }
    console.log = log;
    return { wrong, said };
  };
  if (process.argv.includes("--fixtures")) {
    const { wrong } = await runFixtures(FIX, false);
    console.log(
      FIX.length -
        wrong +
        " of " +
        FIX.length +
        " broken pages were reported as broken",
    );
    process.exit(exitCode(!wrong));
  }
  // A broken page the checker passes when it should not: the harness has to say so, or a page
  // could be added to that list and quietly stop being checked while everything stayed green.
  // The case is a function because its other answer is driven too: a fixture the checker reports
  // exactly as its case expected went unnoticed, and that sentence is code like any other.
  const fixturesSelfCheck = async (list) => {
    const { wrong, said } = await runFixtures(list, true);
    const named =
      wrong === 1 &&
      said.some((l) => /^\[FAIL\] fixtures: a page that draws nothing/.test(l));
    return verdict(
      named,
      "fixtures self check: a fixture that was not reported was named",
      "fixtures self check: a fixture that was not reported went unnoticed: " +
        JSON.stringify(said),
    );
  };
  const UNNOTICED = [
    {
      file: "tools/fixtures/silent.html",
      what: "a page that draws nothing",
      want: /nothing like this is ever reported/,
    },
  ];
  if (process.argv.includes("--fixtures-self-check")) {
    const line = await fixturesSelfCheck(UNNOTICED);
    console.log(line);
    process.exit(exitCode(/ was named$/.test(line)));
  }
  if (process.argv.includes("--self-test")) {
    // The reporter's own path: one deliberate failure, which must print and count, and then a
    // clean list, which must not. A checker whose failure path nobody runs is a checker nobody
    // can trust to fail.
    reportFail("self test", ["this failure is deliberate"]);
    reportFail("self test", []);
    const counted = failures === 1;
    console.log(
      verdict(
        counted,
        "self test: the reporter counted one failure and ignored an empty list",
        "self test: the reporter did not count one failure",
      ),
    );
    // The page reporters, handed a page whose script is not there and one whose script throws:
    // both sentences are what a broken page gets, and until this ran nothing produced them.
    const broken = [];
    {
      const dir = fs.mkdtempSync(
        path.join(require("os").tmpdir(), "bendang-smoke-"),
      );
      const file = path.join(dir, "broken.html");
      fs.writeFileSync(
        file,
        '<script src="no-such-script.js"></script>' +
          '<script>throw new Error("boom")</script>',
      );
      await manual("broken.html", file, { n: 0 }, broken, {});
      fs.rmSync(dir, { recursive: true, force: true });
    }
    const saidBroken =
      broken.includes("missing script no-such-script.js") &&
      broken.includes("inline script: boom");
    console.log(
      verdict(
        saidBroken,
        "self test: a missing script and a script that throws are both reported",
        "self test: a broken page was not reported: " + broken.join(" | "),
      ),
    );
    // The rejection listener's own sentence, driven with the two shapes a reason takes: an Error,
    // and a value that is not one.
    const rejected = [
      rejectionNote({ reason: new Error("a promise failed") }),
      rejectionNote({ reason: "a bare reason" }),
    ];
    const saidRejection =
      rejected[0] === "unhandled rejection: a promise failed" &&
      rejected[1] === "unhandled rejection: a bare reason";
    console.log(
      verdict(
        saidRejection,
        "self test: a rejected promise is reported as a page error",
        "self test: a rejected promise was not reported: " +
          JSON.stringify(rejected),
      ),
    );
    // The fixtures check's other answer: a fixture the checker reports exactly as its case
    // expected is one that went unnoticed, and it has to say so rather than pass.
    const quietFixture = await fixturesSelfCheck([
      {
        file: "tools/fixtures/silent.html",
        what: "a page that draws nothing",
        want: /drew nothing/,
      },
    ]);
    console.log(
      verdict(
        /went unnoticed/.test(quietFixture),
        "self test: a fixture the checker reported as expected was called unnoticed",
        "self test: a fixture that went unnoticed was not called unnoticed: " +
          quietFixture,
      ),
    );
    // The verdict and the exit code answer both ways, and a green run only ever asks them for
    // the answer that passes: both answers are driven here rather than assumed.
    const codes = [exitCode(true), exitCode(false)];
    const answers = [
      verdict(true, "pass", "fail"),
      verdict(false, "pass", "fail"),
    ];
    // A complaint about a fake that lies: raised when the fake is wrong, and for nothing else.
    const complaints = [];
    complain(complaints, false, "a fake lied");
    complain(complaints, true, "a fake told the truth");
    // A promise's two answers, read as one value: what it gave, and what it failed with.
    const gave = await answer(Promise.resolve("a value"));
    const failed = await answer(Promise.reject(new Error("a reason")));
    console.log(
      verdict(
        codes.join() === "0,1" &&
          answers.join() === "pass,fail" &&
          complaints.join() === "a fake lied" &&
          gave.ok &&
          gave.value === "a value" &&
          !failed.ok &&
          failed.message === "a reason",
        "self test: the verdict, the exit code, a complaint and a promise's two answers all answer both ways",
        "self test: a helper answered the wrong way: " +
          codes.join() +
          " " +
          answers.join() +
          " " +
          JSON.stringify(complaints) +
          " " +
          JSON.stringify([gave, failed]),
      ),
    );
    process.exit(
      exitCode(
        [
          counted,
          saidBroken,
          saidRejection,
          /went unnoticed/.test(quietFixture),
          codes.join() === "0,1" &&
            answers.join() === "pass,fail" &&
            complaints.join() === "a fake lied" &&
            gave.ok &&
            !failed.ok,
        ].every(Boolean),
      ),
    );
  }
  // The fakes are code too, and the pages that used to reach the unusual branches are gone: no
  // page under site/ calls getImageData, createImageData, isPointInPath or fetch any more, and
  // none boots with a zero-size map. Driving them here is what measures them, and it says what
  // each has to answer, so a fake that starts lying is caught instead of sitting at 0%.
  {
    const dom = new JSDOM("<canvas id='c'></canvas>", {
      url: "https://vanipy.com/bendang/",
      runScripts: "outside-only",
      pretendToBeVisual: true,
    });
    const win = dom.window,
      ink = { n: 0 },
      ferr = [];
    stubs(win, "index.html", ink, ferr, { phone: true });
    const ctx = win.document.getElementById("c").getContext("2d");
    const px = ctx.getImageData(0, 0, 2, 2);
    complain(
      ferr,
      px && px.data.length === 16 && px.data[0] === 255,
      "getImageData did not return a 2 by 2 mask with land in it",
    );
    const made = ctx.createImageData(3, 3);
    complain(
      ferr,
      made && made.data.length === 36 && made.width === 3,
      "createImageData did not return a 3 by 3 buffer",
    );
    complain(
      ferr,
      ctx.isPointInPath(1, 1) === false && ctx.isPointInStroke(1, 1) === false,
      "isPointInPath or isPointInStroke claimed a hit",
    );
    // The context hands back the two shapes a page measures and fills with, and a method it
    // already has comes from the real object rather than from the fake.
    complain(
      ferr,
      ctx.measureText("x") && ctx.measureText("x").width === 10,
      "measureText did not answer a width",
    );
    complain(
      ferr,
      ctx.createPattern() && typeof ctx.createPattern() === "object",
      "createPattern did not answer a pattern",
    );
    complain(
      ferr,
      typeof ctx.fillRect === "function",
      "a method the context already has was not passed through",
    );
    // The context hands back the object it was made for: `canvas` is the one property the fake
    // already holds, so this is the arm of its own lookup that answers with what was there.
    complain(
      ferr,
      ctx.canvas === win.document.getElementById("c"),
      "the context did not hand back its canvas",
    );
    complain(
      ferr,
      win.matchMedia("(max-width: 600px)").matches === true,
      "matchMedia did not answer the phone flag",
    );
    // A page that is not a phone asks the same question and has to be told no: that is the answer
    // every page but the notes pages gets.
    stubs(win, "index.html", ink, ferr, {});
    complain(
      ferr,
      win.matchMedia("(max-width: 600px)").matches === false,
      "matchMedia answered the phone flag to a page that is not a phone",
    );
    win.__zeroSize = true;
    complain(
      ferr,
      win.document.body.clientWidth === 0,
      "a zero-size map still measured a width",
    );
    complain(
      ferr,
      win.document.body.clientHeight === 0,
      "a zero-size map still measured a height",
    );
    win.__zeroSize = false;
    // A narrow window given as a flag rather than a width: the fallback is the width it uses.
    {
      const narrowWin = new JSDOM("<canvas id='c'></canvas>", {
        url: "https://vanipy.com/bendang/",
        runScripts: "outside-only",
        pretendToBeVisual: true,
      }).window;
      stubs(narrowWin, "index.html", { n: 0 }, [], { narrow: "no width" });
      complain(
        ferr,
        narrowWin.innerWidth === 120,
        "a narrow window given no width was " + narrowWin.innerWidth + " wide",
      );
      narrowWin.close();
    }
    complain(
      ferr,
      win.document.body.clientWidth === 800,
      "a normal map did not measure 800 wide",
    );
    complain(
      ferr,
      win.document.body.clientHeight === 600,
      "a normal map did not measure 600 tall",
    );
    // The stub answers a page it has and refuses a file it does not, and both answers are read
    // here: the page's text, its json reader (which a page that is not a record must not parse),
    // and the refusal.
    const page = await answer(win.fetch("index.html"));
    complain(
      ferr,
      page.ok && page.value.ok && typeof (await page.value.text()) === "string",
      "fetch did not return the page it was asked for",
    );
    // The stub's json reader throws on a page that is not a record, and a throw from a stub is a
    // refusal like any other: it is turned into the answer this helper reads.
    const record = await answer(
      Promise.resolve().then(() => page.value.json()),
    );
    complain(
      ferr,
      !record.ok,
      "the fetch stub read a page that is not a record as a record",
    );
    const missing = await answer(win.fetch("no-such-file-here.js"));
    complain(
      ferr,
      !missing.ok && /is not a file/.test(missing.message),
      "fetch did not refuse a file that is not there",
    );
    dom.window.close();
    reportFail("fake context", ferr);
  }
  // The page's own error reporters, handed the events a broken page raises: an error with no
  // message and no file, and one that carries both. Without this the fallbacks that keep a page
  // error readable are the only lines in the reporter nothing has run.
  {
    const dom = new JSDOM("<p></p>", {
      url: "https://vanipy.com/bendang/",
      runScripts: "outside-only",
      pretendToBeVisual: true,
    });
    const win = dom.window,
      errs = [];
    stubs(win, "index.html", { n: 0 }, errs, {});
    win.dispatchEvent(new win.Event("error"));
    win.dispatchEvent(
      new win.ErrorEvent("error", { message: "boom", filename: "a.js" }),
    );
    dom.window.close();
    reportFail(
      "page error reporters",
      verdict(
        errs.length === 2 && errs[0] === "error @" && errs[1] === "boom @a.js",
        [],
        ["an error event was not reported as it happened: " + errs.join(" | ")],
      ),
    );
  }
  // The copy-link drive has failure paths of its own, and no page in the site reaches them: every
  // page that has the buttons has them correctly. A page made here, with the shared handler
  // loaded, is what measures the branches that say so.
  {
    // A page with the handler it is given: the real one, or a broken one that copies the wrong
    // address, says the wrong word, or does nothing, so the drive's own complaints are measured.
    const link = (html, handler) => {
      const dom = new JSDOM(html, {
        url: "https://vanipy.com/bendang/x.html",
        runScripts: "outside-only",
        pretendToBeVisual: true,
      });
      const win = dom.window,
        errs = [];
      stubs(win, "x.html", { n: 0 }, errs, { permalink: true });
      vm.runInContext(
        handler || fs.readFileSync(path.join(SITE, "permalink.js"), "utf8"),
        dom.getInternalVMContext(),
      );
      return { dom, win, errs };
    };
    const BUTTONS =
      '<h2>One <button class="permalink" data-section="s1">Copy</button></h2>' +
      '<section id="s1">Body</section>';
    const lerr = [];
    // A page that behaved but complained anyway has to have each complaint printed, so the
    // printing is a function the case below drives with a complaint to print.
    const noteErrors = (list, sink) => {
      for (const m of list) sink.push("a correct page: " + m);
    };
    const good = link(
      '<h2>One <button class="permalink" data-section="s1">Copy</button></h2>' +
        '<section id="s1">Body</section>',
    );
    await drivePermalink(good.win, "x.html", good.errs);
    noteErrors(good.errs, lerr);
    good.dom.window.close();
    const TWO =
      '<h2>One <button class="permalink" data-section="s1">Copy</button></h2>' +
      '<section id="s1">Body</section>' +
      '<h2>Two <button class="permalink" data-section="s2">Copy</button></h2>' +
      '<section id="s2">Body</section>';
    // Each complaint the drive makes, as its own case: the page or handler that has to draw it,
    // whether it did, and the case's own alarm when it did not. Every case is then run once more
    // with a page that behaves, which is what makes the alarm print: a check whose complaint
    // path nothing runs is a check nobody has read.
    const caseIt = async (html, handler, want, alarm, sink = lerr) => {
      const c = link(html, handler);
      await drivePermalink(c.win, "x.html", c.errs);
      const complained = c.errs.some((m) => want.test(m));
      c.dom.window.close();
      if (!complained) sink.push(alarm);
      return complained;
    };
    const caseNoButton = (html, sink) =>
      caseIt(
        html,
        undefined,
        /no copy-link button/,
        "a page with no button did not say so",
        sink,
      );
    await caseNoButton("<h2>One</h2><section id='s1'>Body</section>");
    if (QUIET) await quietRun(() => caseNoButton(BUTTONS, qerr));
    const caseNoSection = (html, sink) =>
      caseIt(
        html,
        undefined,
        /has no section/,
        "a button with no section did not say so",
        sink,
      );
    await caseNoSection('<button class="permalink">Copy</button>');
    if (QUIET) await quietRun(() => caseNoSection(BUTTONS, qerr));
    // A handler that copies the wrong address, one that says the wrong word, one that never goes
    // back, and one that does nothing at all: each has to draw the drive's own complaint.
    const caseWrongUrl = (handler, sink) =>
      caseIt(
        BUTTONS,
        handler,
        /expected/,
        "a handler that copied the wrong address was not reported",
        sink,
      );
    await caseWrongUrl(
      'document.addEventListener("click", (e) => { if (!e.target.closest(".permalink")) return; navigator.clipboard.writeText("https://wrong.example/x#s1").catch(() => {}); });',
    );
    if (QUIET) await quietRun(() => caseWrongUrl(undefined, qerr));
    const caseWrongWord = (handler, sink) =>
      caseIt(
        BUTTONS,
        handler,
        /instead of Copied/,
        "a handler that said the wrong word was not reported",
        sink,
      );
    await caseWrongWord(
      'document.addEventListener("click", (e) => { const b = e.target.closest(".permalink"); if (!b) return; navigator.clipboard.writeText(location.origin + location.pathname + "#" + b.dataset.section).catch(() => {}); b.textContent = "Nope"; });',
    );
    if (QUIET) await quietRun(() => caseWrongWord(undefined, qerr));
    const caseStuck = (handler, sink) =>
      caseIt(
        BUTTONS,
        handler,
        /instead of going back/,
        "a handler that never went back was not reported",
        sink,
      );
    await caseStuck(
      'document.addEventListener("click", (e) => { const b = e.target.closest(".permalink"); if (!b) return; navigator.clipboard.writeText(location.origin + location.pathname + "#" + b.dataset.section).catch(() => {}); b.textContent = "Copied"; });',
    );
    if (QUIET) await quietRun(() => caseStuck(undefined, qerr));
    const caseHalfDeaf = (handler, sink) =>
      caseIt(
        TWO,
        handler,
        /wrote nothing/,
        "a second button that copied nothing was not reported",
        sink,
      );
    await caseHalfDeaf(
      'document.addEventListener("click", (e) => { const b = e.target.closest(".permalink"); if (!b || b.dataset.section !== "s1") return; navigator.clipboard.writeText(location.origin + location.pathname + "#s1").catch(() => {}); b.textContent = "Copied"; window.setTimeout(() => { b.textContent = "Copy"; }, 1600); });',
    );
    if (QUIET) await quietRun(() => caseHalfDeaf(undefined, qerr));
    const caseWrongFirst = async (handler, sink = lerr) => {
      const c = link(BUTTONS, handler);
      await drivePermalink(c.win, "x.html", c.errs);
      const complained = c.errs.some((m) => /expected/.test(m));
      c.dom.window.close();
      if (!complained)
        sink.push(
          "a handler that copied the page without the section was not reported",
        );
      return complained;
    };
    await caseWrongFirst(
      'document.addEventListener("click", (e) => { const b = e.target.closest(".permalink"); if (!b) return; navigator.clipboard.writeText(location.origin + location.pathname).catch(() => {}); b.textContent = "Copied"; window.setTimeout(() => { b.textContent = "Copy"; }, 1600); });',
    );
    if (QUIET) await quietRun(() => caseWrongFirst(undefined, qerr));
    const caseWrongLater = async (handler, sink = lerr) => {
      const c = link(TWO, handler);
      await drivePermalink(c.win, "x.html", c.errs);
      const complained = c.errs.some((m) => /#s2 copied/.test(m));
      c.dom.window.close();
      if (!complained)
        sink.push(
          "a second button that copied the wrong section was not reported",
        );
      return complained;
    };
    await caseWrongLater(
      'document.addEventListener("click", (e) => { const b = e.target.closest(".permalink"); if (!b) return; navigator.clipboard.writeText(location.origin + location.pathname + "#s1").catch(() => {}); b.textContent = "Copied"; window.setTimeout(() => { b.textContent = "Copy"; }, 1600); });',
    );
    if (QUIET) await quietRun(() => caseWrongLater(undefined, qerr));
    // A handler that copies on every click, not just on a button: every click on the page would
    // then put a link on the clipboard, which is what the drive's first complaint is for.
    const caseEverywhere = (handler, sink) =>
      caseIt(
        BUTTONS,
        handler,
        /a click outside/,
        "a handler that copied on every click was not reported",
        sink,
      );
    await caseEverywhere(
      'document.addEventListener("click", () => { navigator.clipboard.writeText("https://vanipy.com/bendang/x.html#s1").catch(() => {}); });',
    );
    if (QUIET) await quietRun(() => caseEverywhere(undefined, qerr));
    // A script that does nothing, rather than no script at all: an empty string would fall back
    // to the site's own handler and quietly stop testing a deaf page.
    const caseDeaf = (handler, sink) =>
      caseIt(
        BUTTONS,
        handler,
        /wrote nothing/,
        "a handler that does nothing was not reported",
        sink,
      );
    await caseDeaf("// no handler on this page");
    if (QUIET) await quietRun(() => caseDeaf(undefined, qerr));
    const caseMissing = (html, sink) =>
      caseIt(
        html,
        undefined,
        /points at no section/,
        "a button pointing at nothing did not say so",
        sink,
      );
    await caseMissing(
      '<button class="permalink" data-section="gone">Copy</button>',
    );
    if (QUIET) await quietRun(() => caseMissing(BUTTONS, qerr));
    // The alarm itself, driven in this run: a page that behaves cannot draw a complaint, so the
    // sentence the case would have printed is caught in a scratch list here, and the case is
    // failed if the sentence did not land. Without this the alarm only runs in the quiet self
    // test, and a normal run would pass whether or not the case still said anything.
    const scratch = [];
    await caseNoButton(BUTTONS, scratch);
    lerr.push(
      ...verdict(
        scratch.some((m) => /a page with no button did not say so/.test(m)),
        [],
        ["a case that stayed quiet did not print its alarm"],
      ),
    );
    // A page that behaved but complained anyway: the complaint has to reach the sink, so the
    // printing is driven with one complaint to print.
    const noted = [];
    noteErrors(["it complained"], noted);
    lerr.push(
      ...verdict(
        noted[0] === "a correct page: it complained",
        [],
        ["a correct page's complaint was not printed"],
      ),
    );
    reportFail("copy-link drive", lerr);
  }
  // A page that has the buttons but never loaded the shared handler: the drive has to notice that
  // nothing reached the clipboard rather than passing quietly.
  {
    const caseNoHandler = async (handler) => {
      const dom = new JSDOM(
        '<h2>One <button class="permalink" data-section="s1">Copy</button></h2>' +
          '<section id="s1">Body</section>',
        {
          url: "https://vanipy.com/bendang/x.html",
          runScripts: "outside-only",
          pretendToBeVisual: true,
        },
      );
      const win = dom.window,
        errs = [];
      stubs(win, "x.html", { n: 0 }, errs, { permalink: true });
      if (handler) vm.runInContext(handler, dom.getInternalVMContext());
      await drivePermalink(win, "x.html", errs);
      const complained = errs.some((m) => /wrote nothing/.test(m));
      reportFail(
        "copy-link drive",
        verdict(
          complained,
          [],
          [
            "a page with no handler did not report that the button wrote nothing",
          ],
        ),
      );
      dom.window.close();
      return complained;
    };
    await caseNoHandler();
    if (QUIET)
      await quietRun(() =>
        caseNoHandler(fs.readFileSync(path.join(SITE, "permalink.js"), "utf8")),
      );
  }
  // Two options no page in the site passes, and the branches behind them: a window too narrow to
  // size a canvas from, and a page asked to print a result it never prints.
  {
    const narrowErrs = [];
    await manual(
      "realms.html",
      path.join(SITE, "realms.html"),
      { n: 0 },
      narrowErrs,
      {
        narrow: 120,
      },
    );
    reportFail("narrow window", narrowErrs);
    const caseWaitFor = async (opts) => {
      const waitErrs = [];
      await manual(
        "realms.html",
        path.join(SITE, "realms.html"),
        { n: 0 },
        waitErrs,
        opts,
      );
      const complained = waitErrs.some((m) =>
        /never printed its result/.test(m),
      );
      if (!complained)
        reportFail("waitFor", [
          "a page that never printed its result was not reported",
        ]);
      return complained;
    };
    await caseWaitFor({ waitFor: { selector: "#never-there", cap: 200 } });
    if (QUIET) await quietRun(() => caseWaitFor({}));
  }
  // A page that cannot load, and the run's last line with a stray copy-link handler and without.
  // Both are arms the real run never takes: every page in the site loads, and the sweep finds
  // nothing stray. The page is one that is not there, so the check throws and the run has to count
  // it as failed and name it rather than stop.
  {
    const said = [];
    const counted = await runPages(
      [{ page: "no-such-page.html", mode: "text" }],
      (l) => said.push(l),
    );
    reportFail(
      "run",
      verdict(
        counted.bad === 1 && said.length === 1 && /^\[FAIL\]/.test(said[0]),
        [],
        ["a page that cannot load was not counted as failed and named"],
      ),
    );
    reportFail(
      "run",
      verdict(
        /1 page\(s\) with a stray or missing copy-link handler/.test(
          pagesLine(2, 0, 2, 1),
        ) &&
          /every copy-link button loads the one handler/.test(
            pagesLine(2, 0, 2, 0),
          ),
        [],
        ["the run's last line does not name a stray handler or its absence"],
      ),
    );
  }
  // A page name that is not there. The run has to name the name it could not find and exit
  // non-zero, and this asserts both: the sentence through the function the run calls, and the exit
  // code by running the command, so nothing in the coverage path has to throw an exit code away.
  {
    const said = [];
    const code = pageMissing("no-such-page.html", (m) => said.push(m));
    const r = spawnSync(process.execPath, [__filename, "no-such-page.html"], {
      encoding: "utf8",
    });
    const out = String(r.stdout) + String(r.stderr);
    reportFail(
      "missing page",
      verdict(
        code === 1 &&
          /no such page: no-such-page\.html/.test(said.join(" ")) &&
          r.status === 1 &&
          /no such page: no-such-page\.html/.test(out),
        [],
        [
          "a page name that is not there was not named and refused: exit " +
            r.status +
            ", said " +
            JSON.stringify(out.slice(0, 120)),
        ],
      ),
    );
  }
  // The copy-link sweep with three pages that break it in the three ways it knows: one keeping its
  // own handler, one with a button and no script, one with the script and no button. The sweep walks
  // a directory it is given, so it can be pointed at a directory made for the case.
  {
    const dir = fs.mkdtempSync(
      path.join(require("os").tmpdir(), "smoke-sweep-"),
    );
    fs.writeFileSync(
      path.join(dir, "inline.html"),
      '<script>document.addEventListener("click", (e) => { e.target.closest(".permalink"); });</script>',
    );
    fs.writeFileSync(
      path.join(dir, "button.html"),
      '<h2>One <button class="permalink">Copy</button></h2>',
    );
    fs.writeFileSync(
      path.join(dir, "script.html"),
      '<script src="permalink.js"></script>',
    );
    const found = permalinkPages(dir);
    fs.rmSync(dir, { recursive: true, force: true });
    // What the sweep found is printed by the run, so the printing is driven here with the three
    // lines this directory has to produce.
    const printed = [];
    printStrays(found, (l) => printed.push(l));
    reportFail(
      "sweep",
      verdict(
        found.length === 3 &&
          found.some((m) => /inline\.html keeps its own copy/.test(m)) &&
          found.some((m) => /button\.html has a copy-link button/.test(m)) &&
          found.some((m) => /script\.html loads permalink\.js/.test(m)) &&
          printed.length === 3 &&
          printed.every((l) => /^\[FAIL\] /.test(l)),
        [],
        [
          "the sweep did not name all three ways a page can break the copy-link rule: " +
            JSON.stringify(found) +
            " printed " +
            JSON.stringify(printed),
        ],
      ),
    );
  }
  // A page written in upper case: valid HTML, and a page the drive and the sweep used to skip
  // without a word. Its inline script has to be found and run, and the sweep has to see a page
  // that keeps its own copy of the handler.
  {
    const dir = fs.mkdtempSync(
      path.join(require("os").tmpdir(), "smoke-case-"),
    );
    const file = path.join(dir, "upper.html");
    fs.writeFileSync(
      file,
      "<SCRIPT>throw new Error('the upper case inline script ran');</SCRIPT >",
    );
    const errs = [];
    await manual("upper.html", file, { n: 0 }, errs, {});
    fs.writeFileSync(
      path.join(dir, "upper-sweep.html"),
      '<h2>One <button class="permalink">Copy</button></h2>' +
        '<SCRIPT>document.addEventListener("click", (e) => {' +
        ' e.target.closest(".permalink"); });</SCRIPT>',
    );
    const found = permalinkPages(dir);
    fs.rmSync(dir, { recursive: true, force: true });
    reportFail(
      "upper case",
      verdict(
        errs.some((m) => /the upper case inline script ran/.test(m)) &&
          found.some((m) => /upper-sweep\.html keeps its own copy/.test(m)),
        [],
        [
          "an upper case script tag was skipped: " +
            JSON.stringify({ errs, found }),
        ],
      ),
    );
  }
  // The realms page's complaints about a record that has no year of a kind. The real record has
  // every kind, so nothing in the run reaches these three, and the page is a fixture whose record
  // never changes: the loop finds nothing and the check has to say so instead of passing quietly.
  {
    const dir = fs.mkdtempSync(
      path.join(require("os").tmpdir(), "smoke-realms-"),
    );
    const file = path.join(dir, "realms.html");
    fs.writeFileSync(
      file,
      '<canvas id="c"></canvas><input id="yr" type="range">' +
        '<p id="cap"></p><p id="mg"></p>' +
        "<script>" +
        "function realmStatesAt() { return [{ own: true }, { own: true }]; }" +
        "function realmMergesBy() { return []; }" +
        'document.getElementById("c").getContext("2d").fillRect(0, 0, 1, 1);' +
        "</script>",
    );
    const errs = [];
    await manual("realms.html", file, { n: 0 }, errs, { realms: true });
    fs.rmSync(dir, { recursive: true, force: true });
    const said = errs.join(" ");
    reportFail(
      "realms",
      verdict(
        /no year in the record has no realm/.test(said) &&
          /no year has exactly one realm standing/.test(said) &&
          /no year has a merge to list/.test(said),
        [],
        [
          "a record with no year of a kind was not reported: " +
            JSON.stringify(errs),
        ],
      ),
    );
  }
  // The realms page's three complaints for a record that has a year of each kind but whose
  // caption and merge list say the wrong thing. The real page says the right thing, so none of
  // these three sentences runs; a fixture whose record has all three kinds and whose words are
  // wrong does, and each complaint is checked for by its own words.
  {
    const dir = fs.mkdtempSync(
      path.join(require("os").tmpdir(), "smoke-realms-"),
    );
    const file = path.join(dir, "realms.html");
    fs.writeFileSync(
      file,
      '<canvas id="c"></canvas><input id="yr" type="range">' +
        '<p id="cap"></p><p id="mg"></p>' +
        "<script>" +
        "function realmStatesAt(y) {" +
        "  if (y < 1000) return [{ own: false }, { own: false }];" +
        "  if (y < 1100) return [{ own: true }, { own: false }];" +
        "  return [{ own: true }, { own: true }];" +
        "}" +
        "function realmMergesBy(y) { return y >= 1200 ? [{ y: 1200 }] : []; }" +
        'document.getElementById("yr").addEventListener("input", function () {' +
        '  document.getElementById("cap").textContent = "wrong words";' +
        '  document.getElementById("mg").textContent = "wrong words";' +
        "});" +
        'document.getElementById("c").getContext("2d").fillRect(0, 0, 1, 1);' +
        "</script>",
    );
    const errs = [];
    await manual("realms.html", file, { n: 0 }, errs, { realms: true });
    fs.rmSync(dir, { recursive: true, force: true });
    const said = errs.join(" ");
    const wanted = [
      /a year with no realm did not say so/,
      /one realm standing was not said in the singular/,
      /a merge was not listed/,
    ];
    reportFail(
      "realms",
      verdict(
        wanted.every((re) => re.test(said)),
        [],
        [
          "a year of a kind whose words were wrong was not reported: " +
            JSON.stringify(errs),
        ],
      ),
    );
  }
  if (QUIET) {
    console.log(
      verdict(
        qerr.length === 13,
        "quiet self test: thirteen alarms printed for checks that stayed quiet",
        "quiet self test: " +
          qerr.length +
          " of 13 alarms printed: " +
          JSON.stringify(qerr),
      ),
    );
    process.exit(exitCode(qerr.length === 13));
  }
  // The copy-link sweep runs over the whole site, once, before any page is driven.
  const stray = permalinkPages();
  printStrays(stray);
  const counted = await runPages(chosen, (l) => console.log(l));
  bad = counted.bad;
  drew = counted.drew;
  console.log(pagesLine(chosen.length, bad, drew, stray.length));
  // The checker's own self tests count too: a case that stops reporting has to fail this run,
  // or a check could go quiet and everything would still look green.
  process.exit(exitCode(bad + stray.length + failures === 0));
})();
