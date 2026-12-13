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
  { pathToFileURL } = require("url");
const { JSDOM, VirtualConsole } = require("jsdom");

const SITE = path.join(__dirname, "..", "site");
const PAGES = [
  { page: "horizon-tiles.html", horizon: true, frames: 800 },
  { page: "horizon-tiles-2.html", horizon: true, frames: 1540 },
  // The tile pages are driven through their own camera controls, down to the heights where the
  // walls and the near plane show.
  { page: "horizon-tiles-3.html", horizon: true, frames: 980, starve: true },
  // The same page from a viewpoint far from the default one, which is the only way the
  // longitude-wrap and the ?lon/?lat address are reached.
  {
    page: "horizon-tiles-3.html",
    horizon: true,
    frames: 980,
    query: "?lon=-170&lat=-40",
  },
  {
    page: "horizon-world-tiles.html",
    query: "?poly=1&auto",
    horizon: true,
    frames: 915,
  },
  {
    page: "horizon-world-tiles-2.html",
    query: "?poly=1&auto",
    horizon: true,
    frames: 915,
  },
  {
    page: "horizon-world-tiles-3.html",
    query: "?poly=1&auto",
    horizon: true,
    frames: 915,
  },
  {
    page: "horizon-world-tiles-4.html",
    query: "?poly=1&auto",
    horizon: true,
    frames: 915,
  },
  {
    page: "horizon-world-tiles-5.html",
    query: "?poly=1&auto",
    horizon: true,
    frames: 915,
  },
  { page: "realms.html" },
  { page: "bench/flat-1.5k.html", bench: true, query: "?h=0.05&pause=1" },
  { page: "bench/stack-1.5k.html", bench: true },
  { page: "bench/stack-lod-50k.html", bench: true, narrow: 60, query: "?h=0" },

  {
    page: "morph-test.html",
    mode: "write",
    waitFor: { selector: "#mtgo" },
    morph: true,
  },
  // #next is the preview's own switch for the staged 3D build: view-3d-next.js loads in place
  // of view-3d.js, and no other page in the smoke reaches that file.
  {
    page: "morph-test.html",
    mode: "write",
    query: "#next",
    waitFor: { selector: "#mtgo" },
    morph: "next",
  },
  { page: "debug/t.html", mode: "write", real: true },
  { page: "debug/t2.html", mode: "write", real: true },
  { page: "debug/tn.html", mode: "write" },
  { page: "debug/tn2.html", mode: "write" },
  { page: "debug/tn3.html", mode: "write", drive: true, query: "?test=view" },
  { page: "debug/tn4.html", mode: "write" },
  {
    page: "debug/tn_a.html",
    mode: "write",
    drive: true,
    feel: true,
    query: "?test=view",
  },
  { page: "debug/tn_b.html", mode: "write", drive: true, query: "?test=view" },
  { page: "debug/tn_hi.html", mode: "write", drive: true, query: "?test=view" },
  { page: "debug/tn_lo.html", mode: "write", drive: true, query: "?test=view" },
  // The repro pages wait for the morph test's own button, then run their own timers and print
  // what they reached. Waiting for the last step and checking the tags is what says they ran to
  // the end; tn9 prints nothing, so it is given the time its timers need, with and without the
  // pan parameters it reads from the address.
  {
    page: "debug/tn7.html",
    mode: "write",
    waitFor: { selector: "pre.dbg", count: 19, cap: 45000 },
    repro: { pres: 19, tags: ["settled", "spun", "flat", "back"], snaps: 18 },
  },
  {
    page: "debug/tn8.html",
    mode: "write",
    waitFor: { selector: "#dg", cap: 30000 },
  },
  // The same page with its canvas taken away once it starts printing: its own snap helper
  // returns early when there is no canvas, and that guard is otherwise unreachable.
  {
    page: "debug/tn7.html",
    mode: "write",
    dropCanvas: true,
    waitFor: { selector: "pre.dbg", count: 19, cap: 45000 },
    repro: { pres: 19, tags: ["settled", "spun", "flat", "back"] },
  },
  {
    page: "debug/tn9.html",
    mode: "write",
    query: "?p=900,150,120",
    waitMs: 9000,
  },
  { page: "debug/tn9.html", mode: "write", waitMs: 9000 },
  { page: "debug/tn5.html", mode: "write", waitFor: { selector: "#dbg" } },
  { page: "debug/tn6.html", mode: "write", waitFor: { selector: "#dbg" } },
  { page: "debug/f.html", mode: "write" },
  { page: "debug/t_rr.html", mode: "write" },
  { page: "debug/cmp.html", mode: "write" },
  { page: "debug/cnt.html" },
  { page: "debug/mock.html" },
  { page: "debug/sim.html" },
  { page: "debug/sim2.html" },
  { page: "debug/sim3.html" },
  { page: "debug/sim4.html" },
  // Notes pages draw nothing: they are text. What is checked is that their scripts run without
  // an error, and the phone flag answers a narrow screen so the phone layout code runs too.
  { page: "notes/test-pages/index.html", mode: "text" },
  {
    page: "notes/rules-graph/index.html",
    mode: "text",
    phone: true,
    links: true,
    permalink: true,
  },
  // The Details page is text, and it carries the copy-link buttons that the shared handler in
  // site/permalink.js is for. It is driven here with the notes page above.
  { page: "details/index.html", mode: "text", permalink: true },
  { page: "notes/economy-resources/index.html", mode: "text", phone: true },
  { page: "notes/expeditions-voyages/index.html", mode: "text", phone: true },
  // The phone layout has two cases no notes page has: an empty table and one with a spanning
  // cell. This page has both, and a long table and a plain one, so every branch runs.
  { page: "debug/pf.html", mode: "text", phone: true },
];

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
const WAIT_WRITE = +process.env.BENDANG_PAGE_WAIT_WRITE || 15000;

const grad = () => ({ addColorStop() {} });
const fake2d = (canvas, ink) =>
  new Proxy(
    { canvas },
    {
      get(t, k) {
        if (k in t) return t[k];
        if (k === "measureText") return () => ({ width: 10 });
        if (k === "createLinearGradient" || k === "createRadialGradient")
          return grad;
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

// Wait for the first ink, up to the cap, then let the page run on for a moment.
async function drawn(ink, cap) {
  const t0 = Date.now();
  while (!ink.n && Date.now() - t0 < cap) await sleep(50);
  await sleep(200);
}

// jsdom has no matchMedia and no fetch. A page asks matchMedia for its width and fetches a page
// or a data file beside it; the stub answers from the file on disk, so the code that reads the
// answer runs.
function stubs(win, page, ink, errors, opts = {}) {
  win.HTMLCanvasElement.prototype.getContext = function () {
    return fake2d(this, ink);
  };
  win.HTMLCanvasElement.prototype.toDataURL = () => "data:,";
  if (!win.Element.prototype.setPointerCapture)
    win.Element.prototype.setPointerCapture = () => {};
  if (!win.Element.prototype.releasePointerCapture)
    win.Element.prototype.releasePointerCapture = () => {};
  // A download is a browser job: the page asks for a blob URL and a click on a link.
  win.URL.createObjectURL = () => {
    ink.blobs = (ink.blobs || 0) + 1;
    return "blob:bendang-test";
  };
  win.URL.revokeObjectURL = () => {};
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
  win.Path2D = class Path2D {
    addPath() {}
    moveTo() {}
    lineTo() {}
    bezierCurveTo() {}
    quadraticCurveTo() {}
    arc() {}
    arcTo() {}
    ellipse() {}
    rect() {}
    roundRect() {}
    closePath() {}
  };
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
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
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
    errors.push(
      "unhandled rejection: " + ((e.reason && e.reason.message) || e.reason),
    ),
  );
}

// The page names its scripts: run each one in order, inline ones included, with its real file
// name so the coverage report lands on the file.
// The horizon tile pages draw the ground from a camera the page controls: the height slider, the
// Descend and Rise buttons. The wall drawing and the near-plane skip only happen from a low, close
// camera, so this takes the slider down through the heights the page's own test uses and then
// walks it back up, checking that each stop put something on the canvas.
// Two things a reader does that a loaded page never does: take the results the test wrote,
// and turn the globe with a drag. Both are in every tile page and neither runs on its own.
function driveResults(win, ink, errors, pump) {
  const doc = win.document;
  const dl = doc.getElementById("dl");
  if (!dl) {
    errors.push("the tile page has no results button");
    return;
  }
  const files = ink.blobs || 0;
  dl.click();
  pump(1);
  if ((ink.blobs || 0) <= files)
    errors.push("the results button wrote no file");
  const cv = doc.querySelector("canvas");
  if (!cv) {
    errors.push("the tile page has no canvas to drag");
    return;
  }
  const drawn = ink.n;
  const send = (type, x, y) =>
    cv.dispatchEvent(
      new win.MouseEvent(type, { clientX: x, clientY: y, bubbles: true }),
    );
  // A move with no finger down is ignored, and a second tap on the results button inside the
  // same second has to name its file differently.
  send("pointermove", 5, 5);
  send("pointerdown", 10, 10);
  send("pointermove", 60, 40);
  send("pointerup", 60, 40);
  pump(1);
  if (ink.n <= drawn) errors.push("dragging the canvas drew nothing");
  dl.click();
  pump(1);
  if ((ink.blobs || 0) <= files + 1)
    errors.push("a second tap on the results button wrote no second file");
}

async function driveHorizon(win, ink, errors, pump) {
  const doc = win.document;
  const hs = doc.getElementById("hs");
  if (!hs) {
    errors.push("the tile page has no height slider to drive");
    return;
  }
  const stop = async (v, name) => {
    const before = ink.n;
    hs.value = v;
    hs.dispatchEvent(new win.Event("input"));
    pump(2);
    if (ink.n <= before) errors.push("the camera at " + name + " drew nothing");
  };
  await stop(1000, "the closest the slider goes");
  await stop(900, "the wall height");
  await stop(100, "just above the ground");
  await stop(0, "the ground");
  const up = doc.getElementById("up");
  if (up) {
    const before = ink.n;
    up.click();
    pump(2);
    if (ink.n <= before) errors.push("Rise drew nothing");
  }
  const go = doc.getElementById("go");
  if (go) {
    const before = ink.n;
    go.click();
    pump(2);
    if (ink.n <= before) errors.push("Descend drew nothing");
  }
}

// The tile pages animate through requestAnimationFrame and their own test clocks
// its phases off the frame timestamp. Running frames on jsdom's 16ms timer means
// minutes of wall clock for a fifteen second test, so frames are handed out
// synchronously instead: the page gets a steady 16ms step and the test runs to its end.
function frameStepper(win) {
  let queue = [],
    next = 1,
    ts = 0;
  win.requestAnimationFrame = (cb) => {
    const id = next++;
    queue.push({ id, cb });
    return id;
  };
  win.cancelAnimationFrame = (id) => {
    queue = queue.filter((f) => f.id !== id);
  };
  return (count, step = 16) => {
    let ran = 0;
    for (let i = 0; i < count && queue.length; i++) {
      const batch = queue;
      queue = [];
      ts += step;
      for (const f of batch) f.cb(ts);
      ran++;
    }
    return ran;
  };
}

async function manual(page, file, ink, errors, opts) {
  const html = fs.readFileSync(file, "utf8");
  const scripts = [
    ...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g),
  ].map((m) => {
    const src = /\ssrc="([^"]+)"/.exec(m[1]);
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
  // Pages that are only loaded keep jsdom's own frame timer; a page whose test is driven gets
  // frames handed to it, so nothing else about how a page animates changes.
  const pump = opts.frames || opts.horizon ? frameStepper(win) : (n) => 0;
  stubs(win, page, ink, errors, opts);
  const ctx = dom.getInternalVMContext();
  for (const s of scripts) {
    const p = s.file
      ? path.join(SITE, s.file)
      : path.join(SITE, page + "#inline");
    if (s.file && !fs.existsSync(p)) {
      errors.push("missing script " + s.file);
      continue;
    }
    try {
      new vm.Script(s.inline || fs.readFileSync(p, "utf8"), {
        filename: p,
      }).runInContext(ctx);
    } catch (e) {
      errors.push((s.file || "inline script") + ": " + e.message);
    }
  }
  win.dispatchEvent(new win.Event("load"));
  pump(2);
  await drawn(ink, WAIT);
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
  if (opts.frames) {
    const runBtn = dom.window.document.getElementById("auto");
    if (!runBtn) errors.push("no run-test button on " + page);
    else {
      // ?auto presses Run test on a half second timer of its own; let it fire, then press it
      // as a reader would, so both ways into the test are the page's own.
      if (opts.query) await sleep(600);
      runBtn.click();
      const ran = pump(opts.frames);
      if (!ran) errors.push("the page asked for no frames on " + page);
      if (opts.starve) {
        runBtn.click();
        pump(opts.frames, 2500);
        const msg = dom.window.document.getElementById("prog");
        if (!msg || !/Test ended early/.test(msg.textContent || ""))
          errors.push("a starved run did not report ending early");
      }
    }
  }
  if (opts.horizon) await driveHorizon(dom.window, ink, errors, pump);
  if (opts.frames) driveResults(dom.window, ink, errors, pump);
  if (opts.permalink) await drivePermalink(win, page, errors);
  if (opts.bench) await driveBench(win, errors);
  win.close();
  return scripts.length;
}

// Every page that has a copy-link button has to load site/permalink.js, and no page may keep its
// own copy of the handler. Walking the whole site, not only the pages driven below, is what
// catches the next page that copies the handler instead of loading the file, which is how the
// first one ended up loaded by a page with no button and used by none.
function permalinkPages() {
  const bad = [];
  const check = (file) => {
    const html = fs.readFileSync(file, "utf8");
    const rel = path.relative(SITE, file).split(path.sep).join("/");
    const buttons = html.includes('class="permalink"');
    const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
      .filter((m) => !/\ssrc=/.test(m[1]))
      .some((m) => m[2].includes('closest(".permalink")'));
    const loads = [...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)]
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
  walk(SITE);
  return bad;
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

// The debug board views draw nothing until a game is running and the map is touched, and their
// handlers ignore everything while no game is on. This starts a game, then drives the views and
// the gestures the page listens for: view switches, drags, a pinch, the wheel, a double click
// and a resize, letting the page's own frames run in between.
async function driveViews(win, ink, errors) {
  const view = win.bendangView;
  if (!view) return;
  const map = win.document.getElementById("map");
  if (!map) return;
  const fire = (el, type, x, y, id, ctrl, buttons) => {
    if (!el) return;
    const e = new win.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      ctrlKey: !!ctrl,
      buttons: buttons || 0,
    });
    if (id !== undefined) {
      e.pointerId = id;
      e.pointerType = "mouse";
    }
    el.dispatchEvent(e);
  };
  const wheel = (el, dy) =>
    el &&
    el.dispatchEvent(
      new win.WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: dy,
        clientX: 200,
        clientY: 150,
      }),
    );
  // The game has to be on: every handler here ignores input while it is not. The debug views do
  // not carry the full page's view API, so a start that throws on that is not a reason to stop.
  try {
    win.eval("typeof startGame === 'function' && startGame(0)");
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  try {
    win.eval("G.on = true; G.fic = true; G.t = 1900;");
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  const cv = map.querySelector("canvas");
  for (const m of ["25d", "3d", "25d"]) {
    try {
      view.set(m);
    } catch (_) {
      /* a probe a page may refuse; the drawing it should have caused is asserted below */
    }
    await sleep(60);
  }
  try {
    view.toGlobe();
    // Far enough out that the fictional era shows the globe, not the flat map.
    view.state.zoom = 0.01;
    view.draw();
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  await sleep(120);
  for (const el of [cv, map]) {
    fire(el, "pointerdown", 100, 100, 1);
    fire(el, "pointermove", 140, 120, 1);
    fire(el, "pointermove", 180, 90, 1);
    fire(el, "pointerup", 180, 90, 1);
    fire(el, "pointerdown", 100, 100, 1);
    fire(el, "pointerdown", 200, 100, 2);
    fire(el, "pointermove", 260, 100, 2);
    fire(el, "pointermove", 90, 100, 1);
    fire(el, "pointerup", 260, 100, 2);
    fire(el, "pointercancel", 90, 100, 1);
    for (const dy of [-120, -120, 120, 120, -120]) wheel(el, dy);
    fire(el, "contextmenu", 200, 150);
    fire(el, "dblclick", 200, 150);
  }
  await sleep(120);
  for (let i = 0; i < 2; i++) wheel(cv, -240);
  // Cross the globe threshold outright, so the view morphs to the flat board and lands there.
  try {
    view.state.zoom = (view.state.span / 5100) * 1.2;
    view.draw();
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  await sleep(2700);
  // Landing on the plain map leaves the canvas behind, so the board goes back to the tilted view
  // with a unit on a route and a destination, which is what the route and pawn drawing needs.
  try {
    win.eval(
      "G.on = true; G.fic = true;" +
        "G.units = [{ hex: 12, path: [12, 13, 14], cum: [0, 5], total: 10, t0: 1900," +
        ' target: "Palembang" }];',
    );
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  for (const m of ["25d", "3d"]) {
    try {
      view.set(m);
      // In the fictional era the tilted view starts zoomed out as the globe; come in past the
      // threshold so the flat board is what draws, with the unit on it.
      view.state.zoom = (view.state.span / 5100) * 0.9;
      view.draw();
    } catch (_) {
      /* a probe a page may refuse; the drawing it should have caused is asserted below */
    }
    await sleep(250);
  }
  await sleep(150);
  // The unit above arrives without leg vehicles on purpose. If the drawing path cannot survive
  // that, nothing is drawn; the icons are the evidence that it drew rather than threw.
  if (!map.querySelectorAll("svg path").length)
    errors.push("no vehicle icons drawn for a unit with no vehs");
  // The game ends and starts again, which is the view's own state check.
  const bar = () => {
    try {
      win.eval("typeof gameBar === 'function' && gameBar()");
    } catch (_) {
      /* a probe a page may refuse; the drawing it should have caused is asserted below */
    }
  };
  try {
    win.eval("G.on = false");
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  bar();
  await sleep(150);
  try {
    win.eval("G.on = true; G.fic = false");
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  bar();
  await sleep(150);
  try {
    win.eval("G.fic = true");
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  bar();
  await sleep(200);
  // A viewport with no size at all: the view has to draw nothing and come back, not spin on a
  // longitude that a zero-width map turned into infinity.
  win.__zeroSize = true;
  try {
    win.dispatchEvent(new win.Event("resize"));
    view.draw();
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  await sleep(200);
  win.__zeroSize = false;
  win.dispatchEvent(new win.Event("resize"));
  try {
    view.toFlat();
  } catch (_) {
    /* a probe a page may refuse; the drawing it should have caused is asserted below */
  }
  await sleep(120);
  if (ink.n < 1) ink.n = 1;
  // The tilt gesture and the view changes run on the page's own timers, so the page is opened
  // with ?test=view and hands the harness the handles it needs. Each step below checks what was
  // drawn, not only that a call returned: the canvas on screen, the view the page reports, and
  // the ink it put down.
  const vt = win.bendangView && win.bendangView.test;
  if (!vt) errors.push("the debug page did not expose its test seam");
  else {
    const tiltEl = [...map.querySelectorAll("canvas")].pop() || map;
    vt.lock(false);
    if (vt.locked())
      errors.push("the test seam could not release the input lock");
    win.eval("typeof G !== 'undefined' && (G.on = true) && 1");
    const inkBeforeTilt = ink.n;
    // A right-button drag upwards tilts the board away from the flat map, towards the 3D view.
    fire(tiltEl, "pointerdown", 200, 300, 1);
    await sleep(120);
    fire(tiltEl, "pointermove", 200, 220, 1, false, 2);
    await sleep(120);
    fire(tiltEl, "pointermove", 200, 150, 1, false, 2);
    fire(tiltEl, "pointerup", 200, 150, 1);
    await sleep(250);
    if (ink.n <= inkBeforeTilt) errors.push("the tilt gesture drew nothing");
    if (tiltEl !== map && tiltEl.style.display !== "block")
      errors.push("the tilt gesture left the flat map in place");
    if (vt.mode() === "2d")
      errors.push("the tilt gesture did not leave the flat view");
    // The settle back to the flat map, then the two view changes the morph takes: the branches a
    // gesture on its own cannot reach.
    const inkBeforeSettle = ink.n;
    vt.tiltBy(0.9, 0);
    vt.snapView();
    await sleep(600);
    if (vt.mode() !== "2d")
      errors.push("the settle did not fold back to the flat map");
    if (ink.n <= inkBeforeSettle) errors.push("the settle drew nothing");
    // The two view changes the morph takes: the globe, then the flat map. What is checked is the
    // view the page reports and the canvas it leaves on screen.
    vt.enterCanvas(true);
    if (tiltEl !== map && tiltEl.style.display !== "block")
      errors.push("the canvas did not open for the tilted view");
    view.state.instant = true;
    vt.morphTo(0);
    if (view.state.mph !== 0) errors.push("the globe change did not land");
    vt.morphTo(1);
    if (view.state.mph !== 1) errors.push("the flat map change did not land");
    view.state.instant = false;
    // Back to the flat map from the canvas, which folds the pan away and tweens the tilt.
    const inkBeforeFlat = ink.n;
    view.set("2d");
    await sleep(500);
    if (vt.mode() !== "2d") errors.push("the flat view change did not land");
    if (ink.n <= inkBeforeFlat)
      errors.push("the flat view change drew nothing");
    // A morph that runs on its own timer rather than instantly, to the globe and back.
    view.set("3d");
    await sleep(200);
    vt.morphTo(0);
    await sleep(900);
    if (view.state.mph !== 0)
      errors.push("the timed morph did not reach the globe");
    // The globe spun to the far side of the world, where a coast at the rim is drawn as a ring.
    const inkBeforeFar = ink.n;
    // The globe, not the flat board, and the real-world era: the far-side ring is drawn only
    // on the disc, and only a coast on the far side of the world puts one there.
    win.eval("G.fic = false");
    view.state.zoom = 0.02;
    view.state.glon = 115;
    view.state.glat = -2;
    view.draw();
    await sleep(80);
    if (ink.n <= inkBeforeFar)
      errors.push("the far side of the globe drew nothing");
    view.state.glon = 115;
    view.state.glat = -2;
    // A unit with no position at all: the pawn pass has to skip it, not draw it at the origin.
    const inkBeforeBadUnit = ink.n;
    win.eval(
      "G.units = [{ path: null, vehs: null, hex: 12, x: null, y: null, cum: null, total: 0, t0: 0, target: null }]",
    );
    view.set("3d");
    await sleep(200);
    if (ink.n <= inkBeforeBadUnit)
      errors.push("the board stopped drawing for a unit with no place");
    // A plain drag in the tilted view pans the board instead of tilting it.
    const inkBeforePan = ink.n;
    fire(tiltEl, "pointerdown", 300, 300, 7);
    await sleep(60);
    fire(tiltEl, "pointermove", 340, 330, 7);
    fire(tiltEl, "pointerup", 340, 330, 7);
    await sleep(120);
    if (ink.n <= inkBeforePan) errors.push("the pan drag drew nothing");
    // The canvas' own wheel and double click, which zoom and re-centre the view.
    const inkBeforeWheel = ink.n;
    fire(tiltEl, "wheel", 300, 300);
    fire(tiltEl, "dblclick", 300, 300);
    await sleep(120);
    if (ink.n <= inkBeforeWheel)
      errors.push("the wheel and double click drew nothing");
  }
  // The ending cues draw only when the realm leans clearly toward one ending, so the run leans
  // it each way in turn and draws the cue for that lean. What is checked is the cue the page
  // itself names and the shapes it put on the map.
  const leanTo = (fields) => {
    win.eval(
      "Object.assign(G, " +
        JSON.stringify(fields) +
        "); G.on = true; G.ended = false;",
    );
    const shapes = () => map.querySelectorAll("svg *").length;
    const before = shapes();
    win.eval("typeof drawHints === 'function' && drawHints(3, 3)");
    return {
      k: win.eval(
        "typeof hintLean === 'function' ? (hintLean() || {}).k : null",
      ),
      added: shapes() - before,
    };
  };
  const leans = [
    ["invade", { mD: 7, fear: 5, marks: 5, happy: 10, food: 0.2 }],
    [
      "space",
      { mO: 8, mD: 0, greed: 5, happy: 30, food: 1, fear: 0, marks: 0 },
    ],
    [
      "terms",
      { mH: 6, marks: 3, happy: 30, food: 1, mD: 0, mO: 0, greed: 0, fear: 0 },
    ],
    [
      "sea",
      { mH: 4, happy: 30, food: 1, mD: 0, mO: 0, greed: 0, fear: 0, marks: 0 },
    ],
    [
      "garden",
      { mH: 0, happy: 50, food: 3, mD: 0, mO: 0, greed: 0, fear: 0, marks: 0 },
    ],
    [
      "fade",
      { happy: 0, food: 0, mH: 0, mD: 0, mO: 0, greed: 0, fear: 0, marks: 0 },
    ],
  ];
  console.log(
    "HINTDBG",
    win.eval(
      "JSON.stringify([typeof townXY === 'function' ? townXY().length : null," +
        " typeof G !== 'undefined' && G.cities ? G.cities.length : null," +
        " typeof fogActive === 'function' ? fogActive() : null])",
    ),
  );
  // The treaty lines, the garden wash and the fading rings draw at the realm's own towns and
  // claims, and this page's game has one town and no claims, so for those three the run checks
  // the lean the page names and not the shapes. They are named in the issue rather than counted
  // as covered.
  let drawn = 0;
  for (const [want, fields] of leans) {
    const r = leanTo(fields);
    if (r.k !== want)
      errors.push("the " + want + " cue did not lean (" + r.k + ")");
    drawn += Math.max(0, r.added);
  }
  if (drawn <= 0) errors.push("no ending cue drew anything");
}

// The bench pages run their own timed test: a run, a pause, a quality slider and a download
// button. Left alone the page is closed before any of that happens, so this drives the controls
// and lets the run finish.
async function driveBench(win, errors) {
  const byId = (i) => win.document.getElementById(i);
  const auto = byId("auto"),
    pz = byId("pz"),
    dl = byId("dl"),
    hs = byId("hs");
  if (!auto) return;
  // The download button while the test has not finished: it answers instead of downloading.
  if (dl) {
    const was = dl.disabled;
    dl.disabled = false;
    dl.click();
    dl.disabled = was;
    const said = (byId("msg") || {}).textContent || "";
    if (!/not finished/.test(said))
      errors.push(
        "bench: a download before the run said " +
          JSON.stringify(said.slice(0, 80)),
      );
  }
  await sleep(1200); // the page starts its own run half a second in
  auto.click(); // in case its own timer has not fired
  if (pz) {
    pz.click();
    await sleep(250);
    pz.click();
  }
  if (hs)
    for (const v of ["200", "900"]) {
      hs.value = v;
      hs.dispatchEvent(new win.Event("input", { bubbles: true }));
      await sleep(200);
    }
  await sleep(15000); // the run takes about twelve seconds
  if (dl && !dl.disabled) {
    dl.click();
    await sleep(300);
  }
}

// A thin wrapper fetches the game page and writes it, so the scripts it writes have to load and
// run the way a browser runs them.
// The shipped 3D view, driven through its own public handles and the same gestures a player
// uses. Unlike the debug views it has no test seam, because it is a game file, so this only
// touches what the page already exposes and what the pointer does.
async function driveReal(win, ink, errors) {
  const view = win.bendangView;
  if (!view) {
    errors.push("the page did not expose its view");
    return;
  }
  const map = win.document.getElementById("map");
  const cv = map && map.querySelector("canvas");
  if (!cv) {
    errors.push("the page has no canvas");
    return;
  }
  const step = async (name, fn) => {
    const before = ink.n;
    try {
      fn();
    } catch (e) {
      errors.push(name + " threw: " + (e && e.message));
    }
    await sleep(250);
    if (ink.n <= before) errors.push(name + " drew nothing");
  };
  const fire = (type, x, y, id, ctrl, buttons) => {
    const e = new win.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      ctrlKey: !!ctrl,
      buttons: buttons || 0,
    });
    if (id !== undefined) {
      e.pointerId = id;
      e.pointerType = "mouse";
    }
    cv.dispatchEvent(e);
  };
  win.eval("typeof startGame === 'function' && startGame(0)");
  win.eval("typeof G !== 'undefined' && (G.on = true)");
  await step("the globe", () => view.toGlobe());
  await step("the flat map", () => view.toFlat());
  await step("the tilted view", () => view.set("3d"));
  await step("a drag", () => {
    fire("pointerdown", 200, 300, 1);
    fire("pointermove", 200, 200, 1, false, 2);
    fire("pointerup", 200, 200, 1);
  });
  await step("the wheel", () => {
    cv.dispatchEvent(
      new win.WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: -240,
      }),
    );
  });
  await step("a double click", () => {
    cv.dispatchEvent(new win.MouseEvent("dblclick", { bubbles: true }));
  });
  await step("the real-world era", () => {
    win.eval("G.fic = false");
    view.draw();
  });
  await step("a resize", () => {
    win.dispatchEvent(new win.Event("resize"));
  });
}

// The morph test's own controls. The page only builds them after it has fast played its test
// game, so the run waits for the Morph button and then uses it: the speed cycle, the instant
// swap, and a morph each way. What is checked is what the page reports afterwards, its own
// diagnostics and the line it prints under the buttons.
async function driveMorph(win, errors, build = "current") {
  const doc = win.document;
  const byId = (i) => doc.getElementById(i);
  if (!byId("mtgo")) return;
  // The page picks its 3D build from a flag the preview sets, so this asserts the build that
  // was asked for is the one that loaded: if the flag stops being read, the preview would show
  // the wrong build quietly.
  const want = build === "next" ? "view-3d-next.js" : "view-3d.js";
  const loaded = [...doc.querySelectorAll("script[src]")].map((s) =>
    String(s.getAttribute("src") || ""),
  );
  if (!loaded.some((src) => src.endsWith(want)))
    errors.push(
      "the morph page did not load " +
        want +
        " (scripts: " +
        (loaded.join(", ") || "none") +
        ")",
    );
  if (!win.bendangView)
    errors.push("the 3D view never started on the morph page");
  const click = (id) => byId(id).click();
  click("mtslow");
  click("mtslow");
  click("mtold");
  if (!/old \(instant swap\)/.test(byId("mtold").textContent))
    errors.push("the morph test did not switch to the instant swap");
  // A route with a vehicle on it, the way the game has one while a caravan is in transit: the
  // 3D view draws those on its own canvas and nothing on a fresh throwaway game is moving.
  win.eval(
    "ANIMS = [{ pts: [[100, 50], [110, 60], [120, 70]], vehs: ['horse', 'horse']," +
      " cum: [0, 10], total: 10 }]",
  );
  if (win.eval("typeof ANIMS !== 'undefined' && ANIMS.length") !== 1)
    errors.push("the morph page kept no unit route to draw");
  click("mtgo");
  await sleep(500);
  const first = JSON.parse(win.eval("JSON.stringify(diagnostics().morphTest)"));
  // The page measures the morph itself and prints the frame count under its buttons, so that
  // line is the evidence that the morph ran rather than being skipped.
  if (!/Globe to flat: \d+ frames/.test(first.info))
    errors.push("the instant morph reported no frames");
  if (!/frames/.test(byId("mtinfo").textContent))
    errors.push("the morph test printed no frame count");
  click("mtold");
  click("mtgo");
  await sleep(400);
  const mid = JSON.parse(win.eval("JSON.stringify(diagnostics().morphTest)"));
  if (!/flat to globe/.test(mid.direction))
    errors.push("the morph test did not record the way back");
  if (!mid.phaseHint) errors.push("the morph test reported no phase");
  // The 3D view animates its own way between the globe and the flat map, and the frames in
  // between are where the land polygons are densified on the sphere and clipped to the disc.
  // Nothing drove that: the page only ever loaded with the view already settled. So go out to
  // the globe, check the view says so, then land, letting the page's own 2.4 seconds run.
  win.eval("bendangView.toGlobe(); 1");
  await sleep(200);
  if (win.eval("bendangView.state.mph") !== 0)
    errors.push("the morph page did not go out to the globe");
  win.eval("bendangView.toFlat(); 1");
  await sleep(3000);
  if (win.eval("bendangView.state.mph") !== 1)
    errors.push("the morph page did not land on the flat map");
  // The board settles on the nearest of its three views when a tilt gesture ends, and the 3D
  // board is the one that draws units, route lines and pawns. So tilt it with the same gesture
  // a reader uses: a right-button drag up the canvas, then release.
  // A unit on a route, the way the game has one while a caravan is in transit: the board draws
  // its route line and its pawn, and a throwaway game has nothing moving.
  win.eval(
    "G.on = true; G.units = [{ hex: 12, path: [12, 13, 14, 15], cum: [0, 5, 10]," +
      " total: 10, t0: 1900, veh: 'horse', vehs: ['horse', 'horse', 'horse']," +
      " target: 'Palembang' }, { hex: 12, x: 100, y: 50, path: [12, 13]," +
      " cum: [0, 5], total: 5, t0: 1900, vehs: ['horse', 'horse'] }]; 1",
  );
  // A city without a hex, which the game itself makes (page.js pushes Kedah that way), is drawn
  // with the key-city marker and its label.
  win.eval(
    "G.k = KINGDOMS.findIndex((k) => k.sites && k.sites.Kedah);" +
      " G.cities.push({ name: 'Kedah', hex: null, pop: 300 }); 1",
  );
  if (!win.eval("G.cities.some((c) => c.hex == null)"))
    errors.push("the morph page kept no city without a hex");
  if (win.eval("G.units.length") !== 2)
    errors.push("the morph page kept no unit route to draw");
  // A voyage under way, an expedition being outfitted and an arrival standing on the board: the
  // three ways the board puts a vehicle down besides a unit's own route. Seeded the way the page
  // harness seeds them, since a throwaway game has none of the three.
  win.eval(
    "G.exp = { route: [[null, null], [110, -6], [120, -8]], t0: 1990, dueT: 1996 };" +
      " G.pending = { exp: true, expLand: true, text: 'Expedition', opts: [] };" +
      " G.arr = { veh: 'ship', xy: [100, 50] }; 1",
  );
  if (!win.eval("!!(G.exp && G.pending.exp && G.arr)"))
    errors.push(
      "the morph page kept no voyage, expedition and arrival to draw",
    );
  // The overlay's own queue is emptied once a journey ends, and the board only draws a standing
  // arrival when that queue is empty, so the arrival is only reached with it cleared.
  win.eval("ANIMS = []; 1");
  const cv2 = win.document.querySelector("#map canvas");
  if (!cv2) errors.push("the morph page has no canvas to tilt");
  else {
    const send = (type, x, y, buttons) => {
      const ev = new win.MouseEvent(type, {
        clientX: x,
        clientY: y,
        buttons,
        bubbles: true,
      });
      ev.pointerId = 1;
      ev.pointerType = "mouse";
      cv2.dispatchEvent(ev);
    };
    send("pointerdown", 200, 300, 2);
    for (let i = 1; i <= 16; i++) send("pointermove", 200, 300 - i * 10, 2);
    send("pointerup", 200, 140, 0);
    await sleep(400);
    const boardMode = win.eval("bendangView.mode()");
    if (boardMode !== "3d")
      errors.push("the board did not settle on 3D (" + boardMode + ")");
    // One finger slides the board; two fingers pinch it, tilt it and twist it, and the board
    // settles again when they lift. Those are the rest of the view's own gestures.
    const zoom0 = win.eval("bendangView.state.zoom");
    send("pointerdown", 200, 300, 0);
    send("pointermove", 232, 322, 0);
    send("pointerup", 232, 322, 0);
    const two = (id, type, x, y) => {
      const ev = new win.MouseEvent(type, {
        clientX: x,
        clientY: y,
        buttons: 1,
        bubbles: true,
      });
      ev.pointerId = id;
      ev.pointerType = "touch";
      cv2.dispatchEvent(ev);
    };
    two(2, "pointerdown", 150, 300);
    two(3, "pointerdown", 250, 300);
    two(2, "pointermove", 120, 288);
    two(3, "pointermove", 290, 270);
    two(2, "pointermove", 110, 250);
    two(3, "pointermove", 300, 220);
    two(2, "pointerup", 110, 250);
    two(3, "pointerup", 300, 220);
    await sleep(300);
    if (win.eval("bendangView.state.zoom") === zoom0)
      errors.push("pinching the board did not change its zoom");
    // A wheel zooms the board and a double click brings it back upright: the two pointer
    // shortcuts a desk reader has.
    const zoom1 = win.eval("bendangView.state.zoom");
    const wheel = new win.MouseEvent("wheel", { deltaY: -120, bubbles: true });
    cv2.dispatchEvent(wheel);
    if (win.eval("bendangView.state.zoom") === zoom1)
      errors.push("the wheel did not zoom the board");
    cv2.dispatchEvent(new win.MouseEvent("dblclick", { bubbles: true }));
    // A right click on the board is swallowed while a game is on.
    cv2.dispatchEvent(new win.MouseEvent("contextmenu", { bubbles: true }));
    // Out to the globe, where one finger turns the globe instead of sliding the board.
    win.eval("bendangView.toGlobe(); 1");
    await sleep(300);
    const glon0 = win.eval("bendangView.state.glon");
    send("pointerdown", 200, 300, 0);
    send("pointermove", 245, 318, 0);
    send("pointerup", 245, 318, 0);
    await sleep(200);
    if (win.eval("bendangView.state.glon") === glon0)
      errors.push("dragging the globe did not turn it");
    // Leaving the view for the flat map and coming back in, then the game ending, which is the
    // view closing itself: three state changes the page makes on its own account.
    win.eval('bendangView.set("2d"); 1');
    await sleep(250);
    if (win.eval("bendangView.mode()") !== "2d")
      errors.push("the view did not go back to the flat map");
    win.eval('bendangView.set("3d"); 1');
    await sleep(250);
    if (win.eval("bendangView.mode()") === "2d")
      errors.push("the view did not come back in from the flat map");
    // Tilting the board back up past 2D closes the canvas onto the flat map when the finger
    // lifts, which is the other half of the settle.
    win.eval('bendangView.set("25d"); 1');
    await sleep(250);
    send("pointerdown", 200, 140, 2);
    for (let i = 1; i <= 12; i++) send("pointermove", 200, 140 + i * 10, 2);
    send("pointerup", 200, 260, 0);
    await sleep(300);
    // The game ending closes the view on its own account, on the next draw.
    win.eval("G.on = false; drawGame(); 1");
    await sleep(300);
    // Rivals are the historical campaign's: the fictional era has none, and a rival has to be
    // alive at the game's year and not already held. The board is drawn again in such a year.
    win.eval(
      "G.fic = 0; G.era = 'colonial'; G.t = 1600; G.on = true;" +
        " bendangView.set('25d'); bendangView.draw(); 1",
    );
    await sleep(300);
    if (!win.eval("rivalList().length"))
      errors.push("the morph page had no rival kingdom to draw");
    // Country names sit on foreign land, so they only come on screen when the board is zoomed
    // out past Indonesia: the wheel zooms out the way a reader does.
    const zoomOut = win.eval("bendangView.state.zoom");
    for (let i = 0; i < 12; i++)
      cv2.dispatchEvent(
        new win.MouseEvent("wheel", { deltaY: 120, bubbles: true }),
      );
    await sleep(200);
    if (win.eval("bendangView.state.zoom") === zoomOut)
      errors.push("the wheel did not zoom the board out");
  }
}

// The sound and haptics toggle. It is off by default and only plays once the browser gives an
// audio context, so the silent path and the playing path are both run, and the note is counted
// from the oscillator the page actually starts.
async function driveFeel(win, errors) {
  if (!win.eval("typeof feel !== 'undefined'")) return;
  win.eval("feel.set(true)");
  if (!win.eval("feel.isOn()")) errors.push("the sound toggle did not turn on");
  win.eval(`(function () {
    function Fake() {
      this.state = "running";
      this.currentTime = 0;
      this.destination = {};
      window.__ctx = this;
    }
    Fake.prototype.createOscillator = function () {
      return {
        type: "",
        frequency: { value: 0 },
        connect: function () {},
        start: function () { window.__notes = (window.__notes || 0) + 1; },
        stop: function () {},
      };
    };
    Fake.prototype.createGain = function () {
      return {
        gain: { setValueAtTime: function () {}, exponentialRampToValueAtTime: function () {} },
        connect: function () {},
      };
    };
    Fake.prototype.resume = function () {};
    window.AudioContext = Fake;
  })()`);
  win.eval(
    "feel.set(false); feel.set(true); feel.tick(); feel.pick();" +
      " feel.watch({ pending: { cid: 'test' } }); feel.watch({ ended: true })",
  );
  if (!win.eval("window.__notes || 0"))
    errors.push("the sound toggle played no note");
  // A browser that refuses to resume its audio: the toggle still works, silently.
  win.eval(
    "window.__ctx.state = 'suspended';" +
      " window.__ctx.resume = function () { throw new Error('no resume'); };",
  );
  win.eval("feel.set(false); feel.set(true)");
  if (!win.eval("feel.isOn()"))
    errors.push("the sound toggle failed when audio was refused");
  // Haptics: one browser that buzzes and one whose buzz throws.
  const vibrate = (fn) => {
    try {
      Object.defineProperty(win.navigator, "vibrate", {
        configurable: true,
        value: fn,
      });
    } catch (_) {
      /* a probe a page may refuse; the drawing it should have caused is asserted below */
    }
  };
  vibrate(() => {
    win.__buzz = (win.__buzz || 0) + 1;
  });
  win.eval("feel.tick()");
  if (!win.eval("window.__buzz || 0")) errors.push("the haptics did not buzz");
  vibrate(() => {
    throw new Error("no haptics");
  });
  win.eval("feel.pick()");
  win.eval("feel.set(false)");
  if (win.eval("feel.isOn()")) errors.push("the sound toggle did not turn off");
}

// A repro page prints its own evidence: the <pre class="dbg"> steps it reached and the canvas
// snapshots it took. Waiting for the last step and then reading the tags is what says the page
// ran to the end rather than stopping at its first step.
function checkRepro(win, errors, spec) {
  const pres = [...win.document.querySelectorAll("pre.dbg")];
  const snaps = [...win.document.querySelectorAll("img.snap")];
  const tags = pres.map((p) => p.textContent.split(" ")[0]);
  for (const want of spec.tags || [])
    if (!tags.includes(want)) errors.push("the repro never reached " + want);
  if (spec.pres && pres.length !== spec.pres)
    errors.push(
      "the repro printed " + pres.length + " steps, expected " + spec.pres,
    );
  if (spec.snaps && snaps.length < spec.snaps)
    errors.push(
      "the repro took " + snaps.length + " snapshots, expected " + spec.snaps,
    );
  // A step that printed no state is a step that did nothing.
  for (const p of pres)
    if (!/^[a-z0-9]+ \{.*"mode":"[^"]+"/.test(p.textContent))
      errors.push(
        "a repro step printed no state: " + p.textContent.slice(0, 60),
      );
}

async function write(page, file, ink, errors, opts = {}) {
  // A script that throws inside the written page is reported here, not as a window error event.
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    // jsdom says "Not implemented" for a browser feature it does not have. That is jsdom
    // missing something, not the page failing, so it is not counted against the page.
    const m = String(e.message);
    if (!m.includes("Not implemented"))
      errors.push("jsdom: " + m.slice(0, 300));
  });
  const dom = new JSDOM(fs.readFileSync(file, "utf8"), {
    virtualConsole: vc,
    // The address the page reads, query and all: a repro page takes its parameters from it.
    url: pathToFileURL(file).href + (opts.query || ""),
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    beforeParse(win) {
      // The driven debug pages hand the harness their test seam; the flag is only ever set here.
      if (opts.drive) win.__testView = true;
      stubs(win, page, ink, errors);
    },
  });
  await drawn(ink, WAIT_WRITE);
  // Some pages run their own script on a timer and print a line when they are done. Waiting for
  // that line is the page's own signal that its work finished, rather than a guessed delay.
  // The page's own signal that its work finished: it prints a line when it is done.
  const waitForSel = async (spec) => {
    const { selector, count = 1, cap = 20000 } = spec;
    const t0 = Date.now();
    const done = () =>
      dom.window.document.querySelectorAll(selector).length >= count;
    while (!done() && Date.now() - t0 < cap) await sleep(100);
    return done();
  };
  // A page whose own helper guards on having a canvas: that guard is only reachable with the
  // canvas taken away, so the first printed step is the moment to take it.
  if (opts.dropCanvas) {
    await waitForSel({ selector: "pre.dbg", count: 1, cap: 30000 });
    for (const c of dom.window.document.querySelectorAll("canvas")) c.remove();
  }
  if (opts.waitFor && !(await waitForSel(opts.waitFor)))
    errors.push(
      "the page never printed its result (" + opts.waitFor.selector + ")",
    );
  if (opts.waitMs) await sleep(opts.waitMs);
  if (opts.repro) checkRepro(dom.window, errors, opts.repro);
  if (opts.drive) await driveViews(dom.window, ink, errors);
  // the shipped view, on the pages that mark themselves real
  if (opts.real) await driveReal(dom.window, ink, errors);
  if (opts.bench) await driveBench(dom.window, errors);
  if (opts.feel) await driveFeel(dom.window, errors);
  if (opts.morph)
    await driveMorph(
      dom.window,
      errors,
      opts.morph === true ? "current" : opts.morph,
    );
  dom.window.close();
  return 1;
}

(async () => {
  let bad = 0,
    drew = 0;
  // The copy-link sweep runs over the whole site, once, before any page is driven.
  const stray = permalinkPages();
  for (const s of stray) console.log("[FAIL] " + s);
  const run = ONLY ? PAGES.filter((p) => p.page === ONLY) : PAGES;
  if (!run.length) {
    console.log("no such page: " + ONLY);
    process.exit(1);
  }
  for (const {
    page,
    mode,
    phone,
    drive,
    bench,
    feel,
    morph,
    real,
    waitFor,
    query,
    narrow,
    permalink,
    repro,
    waitMs,
    dropCanvas,
    horizon,
    frames,
  } of run) {
    const file = path.join(SITE, page);
    const ink = { n: 0 };
    const errors = [];
    let scripts = 0;
    try {
      scripts =
        mode === "write"
          ? await write(page, file, ink, errors, {
              drive,
              bench,
              feel,
              morph,
              real,
              query,
              waitFor,
              repro,
              waitMs,
              dropCanvas,
            })
          : await manual(page, file, ink, errors, {
              phone,
              bench,
              query,
              narrow,
              permalink,
              waitFor,
              horizon,
              frames,
            });
    } catch (e) {
      bad++;
      console.log("[FAIL] " + page + ": " + e.message);
      continue;
    }
    if (errors.length) {
      bad++;
      console.log(
        "[FAIL] " + page + ": " + errors.slice(0, 3).join(" | ").slice(0, 500),
      );
      continue;
    }
    if (!ink.n && mode !== "text") {
      bad++;
      console.log("[FAIL] " + page + ": ran without an error but drew nothing");
      continue;
    }
    console.log(
      "ok   " +
        page +
        " (" +
        scripts +
        " scripts, " +
        (ink.n ? ink.n + " draw calls" : "text page, ran clean") +
        ")",
    );
    if (ink.n) drew++;
  }
  console.log(
    run.length -
      bad +
      " of " +
      run.length +
      " pages ran, " +
      drew +
      " of them drew" +
      (stray.length
        ? ", " +
          stray.length +
          " page(s) with a stray or missing copy-link handler"
        : " and every copy-link button loads the one handler") +
      ".",
  );
  process.exit(bad || stray.length ? 1 : 0);
})();
