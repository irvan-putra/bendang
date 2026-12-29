#!/usr/bin/env node
// The pages as boxes: every page in the list is opened in headless Chrome at a phone's size, and
// the boxes of its landmarks are compared with the boxes committed beside it. A page whose table
// runs off the screen, whose header sits on top of the words, whose block lost its width or whose
// landmark is gone fails; a page whose words changed passes.
//
// Why boxes and not pixels: the check used to shoot every page and fail when more than a tenth of
// a percent of the pixels differed. That caught a page that moved, and it failed on every intended
// text change too, which is most of what the page work is: a sentence that grows by a line moves
// every pixel under it. Boxes separate the two. Where an element sits and how wide it is does not
// depend on what the words say; whether the words fit does, and that is what the width, the fit
// and the overlap rules are for (bendang #59, Irvan's approval 22 December 2026).
//
// Two things it keeps from the pixel check, because both were learned the hard way:
//
// The pages are served over HTTP, not opened as files. details/index.html embeds the game page in
// an iframe by the relative address "../?embed=1&view=terrain", which over file:// is the site
// folder, so the page was a directory listing with a directory listing inside it.
//
// Every page is checked against the title the list names before it is compared: a baseline of the
// wrong page is worse than no baseline, because it passes.
//
// The size is Irvan's phone, because that is where he plays: a Galaxy A24, 411 by 891 CSS pixels at
// a device scale factor of 1. The browser is driven over the DevTools protocol with no client
// library, node's own WebSocket and the browser's own port, because a headless browser started
// with --window-size still lays the page out at 500 pixels wide.
//
// Run: node tools/visual_check.js            compare every page with its boxes
//      node tools/visual_check.js --update   rewrite the boxes from what is there now
// Exit code 1 on a page that broke, a page that is not the page, or no page at all.
const common = require("./check_common.js"),
  fs = require("fs"),
  http = require("http"),
  path = require("path"),
  pageBrowser = require("./page_browser.js");

const ROOT = path.join(__dirname, "..");
// How far a box may move before it counts as moved, in pixels, and how far a width may change as a
// share of itself. The share is there because a table's width follows its words: the same table
// measures a few pixels wider on a machine whose fonts are a little different, and a check that
// called that a break would fail on the runner for a page nobody touched. A block that lost its
// width, or a table that ran off the screen, changes by far more than either.
const SLACK = 2;
const WIDTH_SHARE = 0.02;

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

/**
 * What the browser reads from a page: the boxes of its landmarks, the boxes of its words, and how
 * wide the page ended up. The landmarks are the elements that carry a page's structure; the words
 * are the rectangles of its text nodes, which is what an overlapping header covers.
 */
const COLLECTOR = `(function () {
  var SEL = "header,nav,main,footer,h1,h2,h3,table,figure,img,ul,ol,pre,blockquote";
  var els = document.querySelectorAll(SEL);
  var keyOf = new Map();
  var counts = {};
  var boxes = [];
  var round = function (n) { return Math.round(n * 10) / 10; };
  // A landmark's key has to survive a section being inserted above it, so it is not a position. An
  // element with an id is keyed by that id, and a heading's id becomes the anchor for what follows
  // it: a list or a table under "Your picks" is keyed by that heading, not by being the twelfth
  // list on the page. Positional keys were the fault on 29 December 2026: a new section on the
  // economy notes shifted every heading and list after it, so each was compared with its
  // neighbour's box and the check named elements that had not moved.
  var anchor = "top";
  for (var i = 0; i < els.length; i++) {
    var el = els[i];
    var r = el.getBoundingClientRect();
    var tag = el.tagName.toLowerCase();
    var k;
    if (el.id) {
      k = tag + "#" + el.id;
      if (/^h[1-6]$/.test(tag)) anchor = el.id;
    } else {
      var under = anchor + " " + tag;
      counts[under] = (counts[under] || 0) + 1;
      k = tag + "@" + anchor + (counts[under] > 1 ? "/" + counts[under] : "");
    }
    var parent = null;
    for (var p = el.parentElement; p && !parent; p = p.parentElement) {
      if (keyOf.has(p)) parent = keyOf.get(p);
    }
    keyOf.set(el, k);
    boxes.push({
      k: k,
      tag: tag,
      x: round(r.left + window.scrollX),
      y: round(r.top + window.scrollY),
      w: round(r.width),
      h: round(r.height),
      in: parent,
      t: (el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 60)
    });
  }
  var texts = [];
  var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  var n;
  while ((n = walker.nextNode())) {
    if (!n.nodeValue || !n.nodeValue.trim()) continue;
    var owner = null;
    for (var q = n.parentElement; q && !owner; q = q.parentElement) {
      if (keyOf.has(q)) owner = keyOf.get(q);
    }
    var range = document.createRange();
    range.selectNodeContents(n);
    var rects = range.getClientRects();
    for (var j = 0; j < rects.length; j++) {
      var b = rects[j];
      if (b.width <= 0 || b.height <= 0) continue;
      texts.push({
        x: round(b.left + window.scrollX),
        y: round(b.top + window.scrollY),
        w: round(b.width),
        h: round(b.height),
        own: owner
      });
    }
  }
  return {
    title: document.title,
    innerWidth: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    boxes: boxes,
    texts: texts
  };
})()`;

/** The pages this check looks at, the phone it looks at them on, and how far a box may move. */
function plan(root) {
  return JSON.parse(
    fs.readFileSync(
      path.join(root || ROOT, "tools", "screenshots.json"),
      "utf8",
    ),
  );
}

/** Where one page's boxes are committed. */
function boxFile(root, name) {
  return path.join(
    root || ROOT,
    "tools",
    "geometry",
    name.replace(/\//g, "-") + ".json",
  );
}

/** The boxes committed for one page, or nothing when they have never been taken. */
function baseline(file) {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * Serve the site over HTTP for the length of the run. A page's own relative addresses only mean
 * what they mean on a server: over file:// the iframe in details/index.html is the folder.
 * Answers with the address pages are reached at, and how to stop it.
 */
function serve(root) {
  const site = path.join(root || ROOT, "site");
  const server = http.createServer((req, res) => {
    // The address is the browser's, so the path it names is resolved and then held inside site/:
    // a ".." in a request is a 404, not a file above the page folder.
    const asked = path.resolve(
      site,
      "." + decodeURIComponent(req.url.split("?")[0]),
    );
    const rel = path.relative(path.resolve(site), asked);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      res.writeHead(404);
      res.end("not here");
      return;
    }
    let file = asked;
    if (fs.existsSync(file) && fs.statSync(file).isDirectory())
      file = path.join(file, "index.html");
    if (!fs.existsSync(file)) {
      res.writeHead(404);
      res.end("not here");
      return;
    }
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] || "application/octet-stream",
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({
        url: "http://127.0.0.1:" + server.address().port,
        close: () => {
          server.closeAllConnections();
          server.close();
        },
      }),
    );
  });
}

/**
 * Read every page's boxes: one browser for the run, a tab per page, sized to the phone.
 * @param {{pages: string[], url: Function, chrome?: string, width: number, height: number,
 *   scale: number, script?: string, rm?: Function}} o
 */
function readPages(o) {
  return pageBrowser.inPages({
    pages: o.pages,
    url: o.url,
    script: o.script || COLLECTOR,
    chrome: o.chrome,
    width: o.width,
    height: o.height,
    scale: o.scale,
    rm: o.rm,
  });
}

/** How one box reads in a failure message: what it is, where it is, and its first words. */
function name(box) {
  // The key goes in the message as well as the words: a failure that says only "h3 ... overlaps
  // table ..." leaves the reader to find which two, and with keys that carry the element's own id
  // the message names them.
  return box.t ? box.tag + ' "' + box.t + '" (' + box.k + ")" : box.k;
}

/** Whether one box is inside another, by the landmark chain the collector recorded. */
function inside(box, other, byKey) {
  for (let cur = box; cur && cur.in;) {
    if (cur.in === other.k) return true;
    cur = byKey.get(cur.in);
  }
  return false;
}

/** Two boxes overlapping by more than a pixel in both directions. */
function overlaps(a, b) {
  return (
    a.x < b.x + b.w - 1 &&
    b.x < a.x + a.w - 1 &&
    a.y < b.y + b.h - 1 &&
    b.y < a.y + a.h - 1
  );
}

/**
 * The pairs of boxes that sit on top of each other, and the pairs where one box covers another's
 * words: `key>key` for both, with the names to print beside them. A box inside another is not an
 * overlap, and a box's own words are not covered by it.
 * @param {{boxes: any[], texts: any[]}} got
 */
function overlapsOf(got) {
  const byKey = new Map(got.boxes.map((b) => [b.k, b]));
  const pairs = { overlaps: [], covers: [], names: {} };
  const note = (k, a, b) => {
    pairs.names[k] = [name(a), name(b)];
  };
  for (let i = 0; i < got.boxes.length; i++)
    for (let j = i + 1; j < got.boxes.length; j++) {
      const a = got.boxes[i],
        b = got.boxes[j];
      if (inside(a, b, byKey) || inside(b, a, byKey)) continue;
      if (!overlaps(a, b)) continue;
      const k = a.k + ">" + b.k;
      pairs.overlaps.push(k);
      note(k, a, b);
    }
  for (const t of got.texts)
    for (const b of got.boxes) {
      if (b.k === t.own) continue;
      const owner = t.own ? byKey.get(t.own) : null;
      if (owner && inside(owner, b, byKey)) continue;
      if (!overlaps(b, t)) continue;
      const k = b.k + ">" + (t.own || "-");
      if (!pairs.covers.includes(k)) pairs.covers.push(k);
      // A box over words that belong to no landmark is still a box over words, and it needs a
      // name to print even when there is no owner to name beside it.
      if (!pairs.names[k])
        pairs.names[k] = [name(b), owner ? name(owner) : "the page"];
    }
  return pairs;
}

/**
 * What is wrong with one page's boxes, given the boxes committed for it. Everything is passed in,
 * so a test can hand it boxes instead of a browser.
 * @param {{name: string, expect: string}} page
 * @param {any} want the committed boxes
 * @param {any} got what the browser read
 * @param {{width: number, height: number}} viewport
 */
function compare(page, want, got, viewport) {
  const out = [];
  const add = (reason) => out.push({ page: page.name, reason });
  // Paired by key, not by tag and position: a landmark that gained a neighbour above it is the
  // same landmark, and a check that paired by position compared each box with its neighbour's.
  const before = new Map();
  for (const b of want.boxes) before.set(b.k, b);
  const after = new Map();
  for (const b of got.boxes) after.set(b.k, b);
  // What the page had and no longer has: a landmark that vanished is a page that lost something,
  // which is the one direction a change of words never goes. A key that is new is a page that
  // gained a section, and it is not a finding.
  for (const [k, a] of before)
    if (!after.has(k)) add(a.tag + " at " + k + " is gone");
  // Where the ones that are still there sit, and how wide they are.
  {
    for (const [k, a] of before) {
      const b = after.get(k);
      if (!b) continue;
      if (Math.abs(b.x - a.x) > SLACK)
        add(
          name(b) +
            " moved " +
            Math.round(Math.abs(b.x - a.x)) +
            " pixels " +
            (b.x > a.x ? "right" : "left"),
        );
      if (Math.abs(b.w - a.w) > Math.max(SLACK, a.w * WIDTH_SHARE))
        add(
          name(b) +
            " is " +
            Math.round(b.w) +
            " pixels wide, not " +
            Math.round(a.w),
        );
    }
  }
  // The order the landmarks come in, which is the page's structure: the ones it had must still be
  // in that order. A landmark added between two others is a page that gained something.
  const order = want.boxes.map((b) => b.k).filter((k) => after.has(k));
  let at = 0;
  for (const b of got.boxes) if (at < order.length && b.k === order[at]) at++;
  if (at < order.length) add(order[at] + " no longer comes where it did");
  // What does not fit the phone: a box past its right edge, and a page that scrolls sideways.
  for (const b of got.boxes)
    if (b.x < -1 || b.x + b.w > viewport.width + 1)
      add(
        name(b) +
          " runs off the screen: it ends at " +
          Math.round(b.x + b.w) +
          " of " +
          viewport.width,
      );
  if (got.scrollWidth > viewport.width + 1)
    add(
      "the page is " +
        got.scrollWidth +
        " pixels wide and scrolls sideways on a " +
        viewport.width +
        " pixel screen",
    );
  // Boxes on top of each other, and boxes over words that are not their own: the header over the
  // text is this rule. Both are compared with the pairs the page already had, because a page can
  // carry a deliberate overlap (a sticky table head, a caption on a picture) and a check that
  // called it a break would fail on a page nobody touched. What is new is what fails.
  const pairs = overlapsOf(got);
  for (const k of pairs.overlaps)
    if (!want.overlaps.includes(k))
      add(pairs.names[k][0] + " overlaps " + pairs.names[k][1]);
  for (const k of pairs.covers)
    if (!want.covers.includes(k))
      add(pairs.names[k][0] + " covers words that are not its own");
  return out;
}

/**
 * Run the check. Everything outside is passed in, so a test can hand it boxes and pages instead
 * of a browser.
 * @param {{root?: string, update?: boolean, read?: Function,
 *   serve?: Function, chrome?: string}} o
 */
async function main(o) {
  const root = o.root || ROOT;
  const list = plan(root);
  if (!list.pages.length)
    return { pages: 0, findings: [], error: "the visual check found no page" };
  const site = await (o.serve || serve)(root);
  const read = o.read || readPages;
  const findings = [];
  const errors = [];
  try {
    const got = await read({
      pages: list.pages.map((p) => p.name),
      url: (name) => site.url + "/" + name,
      chrome: o.chrome,
      width: list.viewport.width,
      height: list.viewport.height,
      scale: list.viewport.scale,
    });
    const seen = new Map(got.map((r) => [r.page, r]));
    for (const page of list.pages) {
      const r = seen.get(page.name);
      if (!r) {
        errors.push(page.name + ": the browser read nothing");
        continue;
      }
      if (r.error || !r.value) {
        errors.push(
          page.name + ": " + (r.error || "the page answered with nothing"),
        );
        continue;
      }
      const wrong = wrongPage(page, r.value);
      if (wrong) {
        errors.push(page.name + ": " + wrong);
        continue;
      }
      const file = boxFile(root, page.name);
      if (o.update) {
        // Record, but say what recording changes: the same comparison the check makes, printed
        // before the write, so the run's own output is the list of files it rewrites. A recorder
        // that answers "0 things moved" whatever it finds is not reporting anything, and the next
        // person reads that number as proof nothing moved.
        const want = baseline(file);
        if (!want)
          findings.push({
            page: page.name,
            reason: "no boxes committed for it",
          });
        else findings.push(...compare(page, want, r.value, list.viewport));
        const pairs = overlapsOf(r.value);
        const text =
          JSON.stringify(
            {
              page: page.name,
              expect: page.expect,
              viewport: list.viewport,
              overlaps: pairs.overlaps,
              covers: pairs.covers,
              boxes: r.value.boxes.map((b) => ({
                k: b.k,
                tag: b.tag,
                x: b.x,
                y: b.y,
                w: b.w,
                h: b.h,
                in: b.in,
              })),
            },
            null,
            2,
          ) + "\n";
        if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text)
          continue;
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, text);
        continue;
      }
      const want = baseline(file);
      if (!want) {
        findings.push({
          page: page.name,
          reason: "no boxes committed for it",
        });
        continue;
      }
      findings.push(...compare(page, want, r.value, list.viewport));
    }
  } finally {
    site.close();
  }
  if (errors.length)
    return {
      pages: list.pages.length,
      findings,
      error: errors.join("; "),
      update: !!o.update,
    };
  return {
    pages: list.pages.length,
    findings,
    error: null,
    update: !!o.update,
  };
}

/**
 * Why a page is not the page it is supposed to be, or nothing when it is.
 * @param {{expect: string}} page
 * @param {{title: string, boxes: any[]}} seen
 */
function wrongPage(page, seen) {
  if (!seen.title) return "it has no title at all";
  if (seen.title !== page.expect)
    return 'it is "' + seen.title + '", not "' + page.expect + '"';
  if (!seen.boxes.length) return "it has no landmark on it at all";
  return null;
}

/** Print what the check found, in the shape the other checks print, and set the exit code. */
function report(r) {
  const code = common.finish({
    name: "visual check",
    result: r,
    line: (f) => f.page + ": " + f.reason,
    summary: (x) =>
      x.findings.length +
      " thing" +
      (x.findings.length === 1 ? "" : "s") +
      " moved of " +
      x.pages +
      " pages",
  });
  // --update records on purpose: what it printed is what it is about to rewrite, not a failure.
  return r.update ? 0 : code;
}

/** The command line entry: the same check, over this repository. */
async function cli(o) {
  const code = report(await main(Object.assign({ root: ROOT }, o)));
  if (code) process.exitCode = code;
  return code;
}

if (require.main === module)
  // The version label is generated into the published tree by the Pages run and is not committed
  // (Irvan, 25 December 2026), so the check writes it first: the boxes it compares have to be the
  // page the site actually serves, header and all.
  require("./write_version_label.js").writeLabel("site") &&
    cli({ update: process.argv.includes("--update") }).then(() =>
      process.exit(),
    );

module.exports = {
  main,
  report,
  cli,
  plan,
  boxFile,
  baseline,
  compare,
  serve,
  readPages,
  COLLECTOR,
  wrongPage,
  COLLECTOR,
};
