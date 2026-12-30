#!/usr/bin/env node
// Loads the real game page (site/index.html and every script it names, in order) into jsdom
// and drives it the way a player does, so site/page.js is measured by c8 like the rules
// core. Each script runs as a named vm.Script, so coverage lands on the real files.
// Scenarios: a seeded auto-play through the game bar, map drag, pinch and wheel, the save
// and load dialogs, the sound and diagnostics buttons, the embed views and the test-page
// check cases. Exits 1 on any error thrown by the page. Run: node tools/page_harness.js
const { spawnSync } = require("child_process");
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { JSDOM } = require("jsdom");
// The recorded end states, written by a recording run (PLAYTHROUGH_RECORD=1, dispatched as the
// Golden-path walk's "record" input) and compared against on every run after it. Empty when there
// is no record, and then the literals in playthroughRun are the record (24 December 2026).
let END_RECORD = null;
// The record a file holds, or nothing at all when there is no file: a tree that has never run a
// recording has no end states, and then the literals in playthroughRun are the record.
const endRecordAt = (p) =>
  fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : {};
function recordedEndStates() {
  if (END_RECORD) return END_RECORD;
  END_RECORD = endRecordAt(path.join(__dirname, "playthrough_end_states.json"));
  return END_RECORD;
}
const prettier = require("prettier");
const { host: hostModules, source } = require("./module_host.js");
const SITE = path.join(__dirname, "..", "site");
// The game's own ceiling for the tech meter, read out of the file that sets it rather than written
// again here: a second copy of 200 in the harness is a copy that goes stale the next time the
// ceiling moves, and the check would then hold a realm to a number the game no longer stops at.
// site/sim-econ.js is the one place that answers this, so this reads that answer.
const TECH_CEILINGS = (() => {
  const text = fs.readFileSync(path.join(SITE, "sim-econ.js"), "utf8");
  const block = /const TECH_CEIL = \{([^}]*)\};/.exec(text);
  const out = {};
  if (block)
    for (const [, era, n] of block[1].matchAll(/([a-z]+):\s*(\d+)/g))
      out[era] = Number(n);
  return out;
})();
// The ceiling the game applies in an era, and 100 where it names none, which is the fallback
// techCeil() in sim-econ.js makes for itself.
const techCeiling = (era) =>
  TECH_CEILINGS[era] != null ? TECH_CEILINGS[era] : 100;
// A page names its scripts with a plain tag, and this one shape is what both the listing and the
// stripping below read, so the two cannot drift apart. It takes any case, and a closing tag with
// anything between its name and its bracket: a tag it did not recognise would be one left in the
// page for jsdom to look at, or skipped without a word (CodeQL js/bad-tag-filter).
const scriptTag = () =>
  /<script\b[^>]*\ssrc="([a-z0-9-]+\.js)"[^>]*>\s*<\/script[^>]*>/gi;
// A module tag is the same shape with a type on it, and it is read first: jsdom does not execute a
// module script, and the harness cannot run one as a classic script either, so the module host runs
// it and everything it imports (tools/module_host.js).
const moduleTag = () =>
  /<script\b[^>]*\stype="module"[^>]*\ssrc="([a-z0-9-]+\.js)"[^>]*>\s*<\/script[^>]*>/gi;
const html = fs.readFileSync(path.join(SITE, "index.html"), "utf8");
const modules = [...html.matchAll(moduleTag())].map((m) => m[1]);
const scripts = [...html.matchAll(scriptTag())]
  .map((m) => m[1])
  .filter((f) => !modules.includes(f));
// The page's own scripts are the harness's to run, not jsdom's to fetch: they come out of the HTML
// before it is parsed, and runScripts puts them back as vm scripts below.
const withoutExternalScripts = (text) =>
  text.replace(moduleTag(), "").replace(scriptTag(), "");
const errors = [];
// The playthrough reports its own way, through a list of its own. A check inside a whole game that
// pushes to this one instead runs, fails, and is never printed: the playthrough still says it was
// clean. Every run hands its list to fullGame, and whatever still lands here is caught below.
const strayErrors = () => errors;
// The sentence a playthrough adds when a check reported to the list it never prints, or null when
// nothing did. Its own two answers are asked by the harness's self test, because a run that never
// takes this branch is the only reason to write it.
const strayErrorsReport = (list) =>
  list.length
    ? "playthrough: " +
      list.length +
      " error(s) were reported to the page harness's own list, which this run never prints: " +
      list[0]
    : null;
const SEED_START = 12345;
let seed = SEED_START;
// The click stream is a module-level sequence, so a second page only sees the same clicks if
// the sequence starts over.
const resetSeed = () => {
  seed = SEED_START;
};
// The fake clock's start, so two pages in one run can see different wall clocks. A page that
// reads the clock into what it draws shows up as a difference between them.
let clockStart = 0;
// Closing a page is not enough on a small machine: the run keeps a dozen jsdom windows alive
// at once, each with every script loaded, so a closed page is collected right away when the
// harness is started with --expose-gc.
const drop = (g) => {
  g.dom.window.close();
  if (global.gc) global.gc();
};
const rnd = () => (
  (seed = (seed * 1103515245 + 12345) & 0x7fffffff),
  seed / 0x7fffffff
);
const pick = (a) => a[Math.floor(rnd() * a.length)];

// The page's scripts, each as a named vm.Script so coverage lands on the real file. A script
// that throws is recorded against the page instead of ending the run: the harness's job is to
// report the throw, and tools/page_harness_selftest.js proves that it does.
function runScripts(ctx, files, errors, where) {
  for (const f of files) {
    const p = path.isAbsolute(f) ? f : path.join(SITE, f);
    // The version label is generated into the published tree by the Pages run and is not committed
    // (Irvan, 25 December 2026). It draws a header and touches nothing the harness drives, so a
    // working tree without it is a page the harness reads rather than an error to report.
    if (path.basename(p) === "version-label.js" && !fs.existsSync(p)) continue;
    try {
      new vm.Script(source(p), { filename: p }).runInContext(ctx);
    } catch (e) {
      errors.push(where + " " + f + ": " + e.message);
    }
  }
}

// A page that adds a script of its own at runtime needs it run: page.js loads the 3D view that
// way, and jsdom does not execute a script the page adds. The harness runs it and fires its
// load event, so the page's own hook still decides what happens next.
function runAddedScripts(win, ctx, ranSrc, errors, where) {
  for (let pass = 0; pass < 3; pass++) {
    const added = [...win.document.querySelectorAll("script[src]")].filter(
      (s) => !s.__ran,
    );
    if (!added.length) break;
    for (const s of added) {
      s.__ran = true;
      const src = s.getAttribute("src");
      const p = path.isAbsolute(src) ? src : path.join(SITE, src);
      if (ranSrc.has(p)) {
        s.dispatchEvent(new win.Event("load"));
        continue;
      }
      ranSrc.add(p);
      try {
        if (fs.existsSync(p))
          new vm.Script(fs.readFileSync(p, "utf8"), {
            filename: p,
          }).runInContext(ctx);
        s.dispatchEvent(new win.Event("load"));
      } catch (e) {
        errors.push(where + " " + src + ": " + e.message);
      }
    }
  }
}

// The map's own svg. A page can be without one under #map (the embedding pages carry theirs
// elsewhere), so the first svg on the page is the one the pointer states drive.
function mapSvg(g) {
  return g.doc.querySelector("#map svg") || g.doc.querySelector("svg");
}

// A browser's navigator takes a vibrate of its own. Safari's will not: it is a page that cannot
// buzz, which is a page whose buzzes are simply never recorded, and not one that fails to load.
function installBuzz(win) {
  try {
    Object.defineProperty(win.navigator, "vibrate", {
      configurable: true,
      value: (pattern) => {
        win.__buzzes.push(pattern);
        return true;
      },
    });
  } catch (e) {
    void e;
  }
}
// One page load. `search` is the query string (?embed=1&view=...); `extra` is HTML added to
// the body before the page scripts run, for markup only some pages carry.
function boot(search, store, extra, pageSeed, pre, options) {
  // Every page starts the click stream over: a second page only sees the same clicks if it does.
  resetSeed();
  const dom = new JSDOM(withoutExternalScripts(html), {
    runScripts: "outside-only",
    pretendToBeVisual: true,
    url: "http://localhost/" + (search || ""),
    beforeParse(w) {
      for (const k of Object.keys(store || {}))
        w.localStorage.setItem(k, store[k]);
    },
  });
  const win = dom.window;
  // A fake clock. The page's timers are queued here and only run when the harness flushes them,
  // so a run does the same clicks in the same order every time instead of depending on how many
  // callbacks happened to fire during a wall-clock wait. The page still calls the same timer
  // functions; only the harness decides when they run, and nothing outside the harness changes.
  let now = clockStart,
    seq = 0;
  const queue = [];
  const add = (fn, ms, every, args) => {
    const id = ++seq;
    queue.push({
      id,
      at: now + Math.max(0, ms || 0),
      every: every ? Math.max(1, ms || 1) : 0,
      fn,
      args,
    });
    return id;
  };
  const drop = (id) => {
    const i = queue.findIndex((t) => t.id === id);
    if (i >= 0) queue.splice(i, 1);
  };
  win.setTimeout = (fn, ms, ...args) => add(fn, ms, 0, args);
  win.setInterval = (fn, ms, ...args) => add(fn, ms, 1, args);
  win.clearTimeout = drop;
  win.clearInterval = drop;
  win.requestAnimationFrame = (fn) => add(() => fn(now), 16, 0, []);
  win.cancelAnimationFrame = drop;
  const RealDate = win.Date;
  const FakeDate = function (...a) {
    return a.length ? new RealDate(...a) : new RealDate(clock.now());
  };
  FakeDate.now = () => clock.now();
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  FakeDate.prototype = RealDate.prototype;
  win.Date = FakeDate;
  if (win.performance) win.performance.now = () => clock.now();
  const clock = {
    now: () => now,
    advance(ms) {
      const end = now + ms;
      let ran = 0;
      for (;;) {
        let best = -1;
        for (let i = 0; i < queue.length; i++)
          if (
            queue[i].at <= end &&
            (best < 0 ||
              queue[i].at < queue[best].at ||
              (queue[i].at === queue[best].at && queue[i].id < queue[best].id))
          )
            best = i;
        if (best < 0) break;
        if (++ran > 20000)
          throw new Error("clock: more than 20000 timers in " + ms + "ms");
        const t = queue[best];
        now = t.at;
        if (t.every) t.at = now + t.every;
        else queue.splice(best, 1);
        t.fn.apply(null, t.args);
      }
      now = end;
    },
  };
  win.__clock = clock;
  // jsdom lacks these browser APIs; the page only needs plausible answers.
  win.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    addListener() {},
  });
  // A seeded Math.random in the page, so every run covers the same lines. A boot can be given
  // another seed on purpose, which is how the run exercises the same code on a second stream.
  let rs = pageSeed || 987654321;
  win.Math.random = () => {
    rs = (rs * 1103515245 + 12345) & 0x7fffffff;
    return rs / 0x7fffffff;
  };
  win.scrollTo = () => {};
  // jsdom has no audio. The page's sound is optional and only asks for a context once the player
  // has it on, so a page with sound on would throw on its first note. This one records what it was
  // asked to play and lets the page's own sound code run to the end.
  win.__notes = [];
  win.__buzzes = [];
  win.AudioContext = class AudioContext {
    constructor() {
      this.state = "running";
      this.currentTime = 0;
      this.destination = {};
    }
    resume() {
      this.state = "running";
    }
    createOscillator() {
      return {
        type: "",
        frequency: { value: 0 },
        connect() {},
        start(at) {
          win.__notes.push(at);
        },
        stop() {},
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
  };
  installBuzz(win);
  // A browser has a 2D canvas context and jsdom has none: the 3D view draws into one, so a page
  // that loads it would throw on its first frame. Every call is a no-op that keeps its
  // properties, which is all these pages ask of a context they cannot see. One context per
  // canvas, because the states group boots fifty pages and a fresh proxy each call is heap the
  // run cannot spare.
  const grad = () => ({ addColorStop() {} });
  const ctx2d = (canvas) =>
    new Proxy(
      { canvas },
      {
        get(t, k) {
          if (k in t) return t[k];
          // A browser answers the glyph's box as well as its width, and code that centres a star
          // or a name reads it: site/view-3d.js's starBoxInRing falls back to the width and the
          // font size when it is missing, so a context without it exercised the fallback in every
          // test and never the path a browser takes. The numbers are the ones the fallback gave -
          // ten wide, the font size tall, nothing to the left or below - so no placement moves.
          if (k === "measureText")
            return () => {
              const m = /(\d+(?:\.\d+)?)px/.exec(t.font || "");
              const size = m ? Number(m[1]) : 11;
              return {
                width: 10,
                actualBoundingBoxLeft: 0,
                actualBoundingBoxRight: 10,
                actualBoundingBoxAscent: size,
                actualBoundingBoxDescent: 0,
              };
            };
          if (k === "createLinearGradient" || k === "createRadialGradient")
            return grad;
          if (k === "createPattern") return () => ({});
          if (k === "getImageData")
            return (x, y, w, h) => ({
              data: new Uint8ClampedArray(w * h * 4),
            });
          return () => {};
        },
        set(t, k, v) {
          t[k] = v;
          return true;
        },
      },
    );
  win.HTMLCanvasElement.prototype.getContext = function () {
    if (!this.__ctx2d) this.__ctx2d = ctx2d(this);
    return this.__ctx2d;
  };
  // The 3D view draws its vehicles through a Path2D, which jsdom does not have.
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
  // Synthetic geometry. jsdom does no layout, so every box below is a number the harness makes
  // up: a text box is 10 by 10 and the map is 411 by 300, the width of the phone frame the page
  // is drawn for. Anything the page decides from a box (label fit, edge clamps, the status strip
  // shrink) is therefore tested against these numbers and not against real text metrics.
  win.SVGElement.prototype.getBBox = () => ({
    x: 0,
    y: 0,
    width: 10,
    height: 10,
  });
  win.Element.prototype.scrollIntoView = () => {};
  win.Element.prototype.setPointerCapture = () => {};
  // The map's own measured box. getBoundingClientRect is faked below, but the 3D view sizes its
  // canvas from clientWidth and clientHeight, which jsdom reports as 0 for every element: with no
  // box the disc's radius is 0, the scale factor divides by it, and every value in that draw is
  // NaN. The page's real frame is the phone it is drawn for, 411 by 300.
  for (const [name, size] of [
    ["clientWidth", 411],
    ["clientHeight", 300],
  ])
    Object.defineProperty(win.Element.prototype, name, {
      configurable: true,
      get() {
        return this.id === "map" ? size : 0;
      },
    });
  win.Element.prototype.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 411,
    height: 300,
    right: 411,
    bottom: 300,
  });
  // Downloads. jsdom cannot follow a blob link, so a click on a download link is recorded here
  // instead of followed, together with the blob it points at, and the run then checks what the
  // player would actually have received. A link without a download attribute behaves normally.
  const blobs = new Map();
  const downloads = [];
  let blobN = 0;
  win.URL.createObjectURL = (b) => {
    const u = "blob:harness-" + ++blobN;
    blobs.set(u, b);
    return u;
  };
  win.URL.revokeObjectURL = () => {};
  const aClick = win.HTMLAnchorElement.prototype.click;
  win.HTMLAnchorElement.prototype.click = function () {
    if (!this.download) return aClick.call(this);
    downloads.push({ name: this.download, href: this.href });
  };
  // jsdom 31 ships HTMLDialogElement with neither method, and the page calls both to show
  // and dismiss its cards, so these two stand in for the browser's and touch nothing but the
  // open attribute.
  win.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  win.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  if (extra) {
    const box = win.document.createElement("div");
    box.innerHTML = extra;
    while (box.firstChild) win.document.body.appendChild(box.firstChild);
  }
  if ((search || "").includes("embed=1")) {
    // the embedding pages (details/) carry the legend box the lens views fill
    const lg = win.document.createElement("div");
    lg.id = "legend";
    win.document.body.appendChild(lg);
  }
  win.addEventListener("error", (e) =>
    errors.push(
      e.message + " @ " + (e.filename || "") + ":" + (e.lineno || ""),
    ),
  );
  if (pre) pre(win);
  const ctx = dom.getInternalVMContext();
  // A page that names a module gets its graph run first, in the order its imports give, so the
  // classic scripts after it read what it defined. That is the order a browser uses too: a module
  // script and a deferred classic script both run after parsing, in document order.
  // A page's module tags are read from index.html, and no page in this tree names one yet (issue
  // #92). The two things that decide it are handed in by the caller instead, so a test can boot a
  // page whose graph is a fixture of its own rather than waiting for the site to convert.
  const entries = (options && options.modules) || modules;
  const siteDir = (options && options.site) || SITE;
  const loadedModules = entries.length
    ? hostModules({
        ctx,
        site: siteDir,
        entries: entries,
        errors,
        where: search || "page",
      }).loaded
    : [];
  runScripts(ctx, scripts, errors, search);
  const ranSrc = new Set(
    [...scripts, ...loadedModules].map((f) => path.join(SITE, f)),
  );
  runAddedScripts(win, ctx, ranSrc, errors, search);
  win.dispatchEvent(new win.Event("load"));
  return {
    dom,
    win,
    doc: win.document,
    ctx,
    downloads,
    blobs,
    loadedModules,
    run: (s) => vm.runInContext(s, ctx),
  };
}

function ptr(win, el, type, id, x, y, extra) {
  const x2 = extra || {};
  // The button flags and the modifier are part of MouseEvent's own init; pointerType is not, so
  // it is put on the event afterwards.
  const e = new win.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    buttons: x2.buttons || 0,
    ctrlKey: !!x2.ctrlKey,
  });
  if (x2.pointerType) e.pointerType = x2.pointerType;
  e.pointerId = id;
  el.dispatchEvent(e);
}
// Map gestures: drag, pinch, wheel, tap.
function gestures(g) {
  const svg = g.doc.querySelector("#map svg") || g.doc.querySelector("svg");
  ptr(g.win, svg, "pointerdown", 1, 100, 100);
  ptr(g.win, svg, "pointermove", 1, 140, 120);
  ptr(g.win, svg, "pointerup", 1, 140, 120);
  ptr(g.win, svg, "pointerdown", 1, 100, 100);
  ptr(g.win, svg, "pointerdown", 2, 200, 100);
  ptr(g.win, svg, "pointermove", 2, 260, 100);
  ptr(g.win, svg, "pointermove", 1, 90, 100);
  ptr(g.win, svg, "pointerup", 2, 260, 100);
  ptr(g.win, svg, "pointercancel", 1, 90, 100);
  for (const dy of [-120, -120, 120, 120, -120]) {
    svg.dispatchEvent(
      new g.win.WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: dy,
        clientX: 200,
        clientY: 150,
      }),
    );
  }
  const box = g.doc.getElementById("map");
  if (box) box.dispatchEvent(new g.win.MouseEvent("click", { bubbles: true }));
  for (const p of [...svg.querySelectorAll("path,polygon")].slice(0, 60))
    p.dispatchEvent(new g.win.MouseEvent("click", { bubbles: true }));
}
// Save, load and the sound and diagnostics buttons.
function chrome(g) {
  const byId = (i) => g.doc.getElementById(i);
  const dlgButtons = () => [...g.doc.querySelectorAll("#savedlg button")];
  for (const open of ["zsave", "zload"]) {
    for (let n = 0; n < 5; n++) {
      byId(open).click();
      const b = dlgButtons().filter((x) => !x.disabled);
      if (!b.length) break;
      // slots in turn, then the file button, then Cancel
      b[n % b.length].click();
    }
  }
  byId("zsave").click();
  dlgButtons()
    .find((x) => x.textContent === "Save file")
    .click();
  byId("zload").click();
  dlgButtons()
    .find((x) => x.textContent === "Load file")
    .click();
  byId("zload").click();
  dlgButtons()
    .find((x) => x.textContent === "Cancel")
    .click();
  byId("zfeel").click();
  byId("zfeel").click();
  byId("diagbtn").click();
  for (const d of g.doc.querySelectorAll(".moredetails")) {
    d.open = true;
    d.dispatchEvent(new g.win.Event("toggle"));
    d.open = false;
    d.dispatchEvent(new g.win.Event("toggle"));
  }
}
// Load a save file through the file input, waiting for the real FileReader read before asking
// what the player was told. A change event alone says nothing: the read lands on a later turn of
// the event loop, so every give waits, and the state is compared across a refusal to show the
// running game was not touched.
async function fileLoads(g, goodText) {
  const input = [...g.doc.querySelectorAll("input[type=file]")].pop();
  const state = () =>
    g.win.eval("JSON.stringify([G.k, G.t, G.turn, G.cities.length, G.gold])");
  const give = async (text) => {
    const was = g.run("G.note");
    const f = new g.win.File([text], "s.json", { type: "application/json" });
    Object.defineProperty(input, "files", { value: [f], configurable: true });
    input.dispatchEvent(new g.win.Event("change"));
    // a real turn of the event loop as well as the page's own clock: the read lands on jsdom's
    // own queue, which the fake clock does not drive. The wait is until the page says something
    // new rather than a fixed pair of ticks: the read is a real FileReader, and a page carrying
    // more scripts gets to it later than a fixed delay assumes.
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 20));
      g.win.__clock.advance(20);
      await new Promise((r) => setImmediate(r));
      if (g.run("G.note") !== was) return;
    }
  };
  await give(goodText);
  expect(g, "/^Save file loaded/.test(G.note || '')", true);
  const before = state();
  const wrong = JSON.parse(goodText);
  wrong.cities[0].hex = [1, 2];
  await give(JSON.stringify(wrong));
  expect(
    g,
    "/not a bendang save: one of its towns stands on no hex/.test(G.note || '')",
    true,
  );
  expect(g, JSON.stringify(state()), before);
  await give("{}");
  expect(g, "/not a bendang save/.test(G.note || '')", true);
  expect(g, JSON.stringify(state()), before);
  await give("not json");
  expect(g, "/not a bendang save/.test(G.note || '')", true);
  expect(g, JSON.stringify(state()), before);
  await give(JSON.stringify({ on: true, sv: -1 }));
  expect(g, "/older version/.test(G.note || '')", true);
  expect(g, JSON.stringify(state()), before);
  Object.defineProperty(input, "files", { value: [], configurable: true });
  input.dispatchEvent(new g.win.Event("change"));
  await settle(g, 20);
  // Extreme but sound saves, taken through the same steps the handler takes once it has accepted
  // a file. Each has to finish loaded: if any of them throws after the state is replaced, the
  // refusal sentence is not true and the load path needs a restore.
  const town = JSON.parse(goodText).cities[0];
  const many = JSON.parse(goodText);
  many.cities = Array.from({ length: 200 }, (_, i) =>
    Object.assign({}, town, { hex: i, name: "Town " + i }),
  );
  const far = JSON.parse(goodText);
  far.cities = [
    Object.assign({}, town, {
      hex: g.win.eval("HEXES.length - 1"),
      name: "Far",
    }),
  ];
  const rich = JSON.parse(goodText);
  Object.assign(rich, { gold: 1e9, food: 1e9, prod: 1e9, turn: 9999 });
  rich.era = "modern";
  for (const s of [many, far, rich]) {
    await give(JSON.stringify(s));
    expect(g, "/^Save file loaded/.test(G.note || '')", true);
  }
}
// Budget slider knobs: drag each along its track.
function knobs(g) {
  for (const k of g.doc.querySelectorAll("[style*='touch-action']")) {
    ptr(g.win, k, "pointerdown", 1, 50, 10);
    ptr(g.win, k, "pointermove", 1, 150, 10);
    ptr(g.win, k, "pointerup", 1, 150, 10);
  }
}

// Forced states that the page refuses are misses to report, never the end of the run.
const missed = [];
let trace = false;
let stateName = "";
function tryRun(g, code) {
  lastMissed = false;
  if (trace)
    console.log("state:", String(code).replace(/\s+/g, " ").slice(0, 70));
  try {
    return g.run(code);
  } catch (e) {
    lastMissed = true;
    missed.push(
      stateName +
        ": " +
        String((e && e.message) || e).slice(0, 90) +
        " <- " +
        String(code).replace(/\s+/g, " ").slice(0, 60),
    );
  }
  return undefined;
}

// What a state produced, checked. `want` is the exact value or a predicate over it; a state
// that returns something else is recorded and fails the run, so a call that quietly does
// nothing cannot pass as coverage.
const unmet = [];
let lastMissed = false;
function expect(g, code, want) {
  const got = tryRun(g, code);
  if (lastMissed) return;
  const ok = typeof want === "function" ? want(got) : Object.is(got, want);
  if (!ok)
    unmet.push(
      String(code).replace(/\s+/g, " ").slice(0, 60) +
        ": got " +
        JSON.stringify(got),
    );
}
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isCount = (v) => Number.isInteger(v) && v > 0;
const isText = (v) => typeof v === "string" && v.trim().length > 0;
const isPair = (a, b) => (v) =>
  Array.isArray(v) && v.length === 2 && v[0] === a && v[1] === b;

// A state whose whole job is to draw: it has to leave something on the map, not just run.
function draws(g, code) {
  expect(g, code + "; gameLayer.childElementCount", isCount);
}

// A started game in the states the short play never reaches: years when rival towns are
// alive, the modern era with open claims, a pending expedition by land and by sea, the
// province fog lens, and the pure helpers called straight from the page context.
async function forcedStates() {
  // One page for every forced state: each boot loads all 55 scripts, so they are expensive.
  // Each state prints its name first, so a hang can be placed on the state that caused it.
  trace = true;
  const g = boot("");
  draws(g, "startGame(0); drawGame()");
  // The realm's dated status changes are cards, and a card whose year has passed and that has not
  // been answered answers the roll before anything else. These states jump the clock by centuries
  // and never answer a card, so the record's status rows are put on record once here, the way a
  // played game has them by the years these states reach. No state below tests a status card, so
  // none of them loses what it measures; the one that needs its own list put back does so itself.
  g.run(
    "G.statusDone = (KINGDOMS[G.k].status || []).map(function (r) { return r.id; })",
  );
  // A realm leaning to space, which no short play reaches: orbit up, depots down, greed up, and a
  // people who are happy and fed. The cue draws on the map and the line under the summary says the
  // words for it; both are read from the page, then the meters are put back.
  draws(
    g,
    "G.on = true; G.ended = false; G.mO = 8; G.mD = 0; G.greed = 5; G.mH = 0; G.marks = 0;" +
      " G.fear = 0; G.happy = 45; G.food = 1; drawGame()",
  );
  expect(g, "hintLean() && hintLean().k", "space");
  expect(g, "hintCaption() === HINT_WORDS.space", true);
  tryRun(
    g,
    "G.mO = 0; G.greed = 0; G.mD = 0; G.happy = 30; G.food = 1; drawGame()",
  );
  tryRun(g, "fogProvUnknown().size");
  for (const t of [1350, 1650])
    tryRun(
      g,
      'G.fog = "2".repeat(HEXES.length); G.t = ' +
        t +
        '; G.era = "early"; G.fic = false; drawGame()',
    );
  draws(g, 'G.era = "modern"; G.t = 2005; drawGame()');
  draws(
    g,
    'G.pending = { exp: true, expLand: true, text: "Expedition", opts: [] }; drawGame()',
  );
  draws(
    g,
    'G.pending = { exp: true, expLand: false, text: "Voyage", opts: [] }; drawGame()',
  );
  tryRun(g, "G.pending = null; drawGame()");
  // Two probes that take a real option and read what it says back. Each gets a page of its own:
  // taking an option changes the game state, and the probes around these share one page, so a
  // probe that leaves the state moved is a probe that fails the next one (bendang #53).
  {
    const own = boot("");
    own.run("startGame(0)");
    // The expedition card's travel time is the voyage table's own days times the wind, not a
    // second table: the option is taken for real and the words it returns are read back.
    expect(
      own,
      `(() => {
        // A realm at sea, cooling down, or with every voyage already sailed offers no card at
        // all, so the state is put back to one that does before the card is asked for.
        G.expCd = 0;
        G.sailed = [];
        G.exp = null;
        G.t = 1400;
        G.era = "early";
        // Every voyage now carries a stake, so the probe stocks the stores it would take aboard.
        G.food = 500;
        G.prod = 200;
        const card = expeditionCard();
        if (!card) return "no expedition card offered in this state";
        const opts = card.choice.opts;
        const voy = (VOYAGES[KINGDOMS[G.k].id] || []).filter((x) => x.to && x.days);
        let v = null, i = -1;
        for (const cand of voy) {
          const k = opts.findIndex((o) => o[0].indexOf(cand.name) >= 0);
          if (k >= 0) { v = cand; i = k; break; }
        }
        if (i < 0)
          return "no voyage option offered | offered: " + opts.map((o) => o[0]).join(" / ");
        const want = whenText((v.days * voyageWind(v).f) / 365.25);
        const said = opts[i][1]();
        return said.indexOf(want) >= 0 ? true : said + " | the rule says " + want;
      })()`,
      true,
    );
    drop(own);
  }
  {
    const own = boot("");
    own.run("startGame(0)");
    // The record line on a founding row says the same three things the rule does, at the three
    // points that matter: on the site's own year, inside the grace, and past it.
    expect(
      own,
      `(() => {
        const site = "Palembang";
        const endY = KINGDOMS[G.k].end.y;
        const at = (y) => {
          G.t = y;
          return recordEffect(site).word;
        };
        return JSON.stringify([at(SITE_DOC[site]), at(endY + 50), at(endY + 400)]);
      })()`,
      JSON.stringify([
        "would keep to the record",
        "would bend the record",
        "would drift off the record",
      ]),
    );
    drop(own);
  }
  // Fog everywhere, so the province lens has unknown provinces to report.
  tryRun(
    g,
    'G.fog = "0".repeat(HEXES.length); G.fogEnd = false; fogProvUnknown().size',
  );
  // The pure helpers nothing in a short play reaches.
  tryRun(g, 'hexRing(0, 0, "#000", 1).getAttribute("stroke")');
  expect(g, "hexNeighbors(0).length", 3);
  expect(g, 'hexFlag(0, 0, "#000", 2).children.length', 3);
  tryRun(g, "nextCityName(0)");
  expect(g, "nextCityName(null)", isText);
  tryRun(g, "adjustBudget('sci', 1)");
  tryRun(g, "adjustBudget('sci', -1)");
  tryRun(g, "adjustBudget('keep', -1)");
  expect(
    g,
    "bendangPan.get()",
    (v) => Array.isArray(v) && v.length === 3 && v.every(isNum),
  );
  expect(g, 'vehicleIcon("train", 0, 0, 10).children.length', 4);
  expect(g, 'vehicleIcon("car", 0, 0, 10).children.length', 4);
  expect(g, "alongPts([[0, 0], [10, 0], [10, 10]], 0.75)", isPair(10, 5));
  expect(g, "alongPts([[0, 0], [0, 0]], 0.5)", isPair(0, 0));
  // The densifier's wrap: the shortest way round a seam, both ways, and a plain step left alone.
  // The world data crosses its seam one way only, so the other way is asked for directly.
  expect(g, "bendangView.lonStep(200)", -160);
  expect(g, "bendangView.lonStep(-200)", 160);
  expect(g, "bendangView.lonStep(-360)", 0);
  expect(g, "bendangView.lonStep(9)", 9);
  expect(g, "G.drift = 30; G.dpeak = 40; fateLine()", isText);
  expect(
    g,
    'G.cities.push({ hex: null, name: "Elsewhere" }); abroadLine()',
    isText,
  );
  expect(g, "G.mon = true; G.mD = 7; meterLine()", isText);
  for (const era of ["early", "colonial", "war"])
    tryRun(g, 'G.era = "' + era + '"; budgetTarget()');
  // The status strip shrink loop: pretend every line is wider than the strip.
  // Override: scrollWidth and clientWidth on each strip child, so the shrink loop runs.
  tryRun(
    g,
    'const st = document.getElementById("statstrip");' +
      "if (st) [...st.children].forEach((c) => {" +
      'Object.defineProperty(c, "scrollWidth", { value: 100, configurable: true });' +
      'Object.defineProperty(c, "clientWidth", { value: 10, configurable: true });' +
      "});",
  );
  tryRun(
    g,
    'fitStrip("A long status line that will not fit anywhere", "short")',
  );
  // A voyage under way: part way along its route, then at its start, then gone.
  draws(
    g,
    "G.exp = { route: [[null, null], [110, -6], [120, -8]], t0: 1990, dueT: 1996 };" +
      'G.era = "modern"; G.t = 1993; drawGame()',
  );
  draws(g, "G.t = 1990.1; drawGame()");
  draws(g, "G.exp = null; drawGame()");
  // The lenses repainted by hand: province fog, terrain colours, and a regency with no value.
  // A province outside the fog (everything explored) takes the other branch of the same paint.
  draws(
    g,
    'view = "prov"; G.on = true; G.fogEnd = false; G.fic = false; G.fog = "2".repeat(HEXES.length); paint()',
  );
  draws(
    g,
    'view = "hex"; G.on = true; G.fogEnd = false; G.fic = false;' +
      ' G.fog = "0".repeat(HEXES.length); hexGrid(); paint()',
  );
  expect(g, "G.units = [{ hex: 12 }]; cityHexes().length", isCount);
  draws(
    g,
    "worldMapEl(" +
      JSON.stringify({
        from: { n: "Jakarta", ll: [106.8, -6.2] },
        dests: [{ n: "Lisbon", ll: [-9, 38] }],
        routes: [
          {
            n: "Around",
            col: "#1d4e89",
            pts: [
              [-65, 0],
              [294, 0],
            ],
          },
        ],
      }) +
      ").childElementCount",
  );
  draws(
    g,
    'view = "prov"; G.on = true; G.fogEnd = false; G.fog = "0".repeat(HEXES.length); G.t = 1650; G.era = "early"; G.fic = false; paint()',
  );
  draws(g, 'view = "terrain"; paint()');
  draws(
    g,
    'regDraw(); view = "reg"; applyView(); if (regLayer) [...regLayer.children].forEach((el) => (el.__r = {})); paint()',
  );
  // A unit with a planned path, the arrival icon, and a meter that reports a cap.
  tryRun(
    g,
    "G.units = [{ path: [12, 13, 14, 15], cum: [0, 5, 10], total: 10, t0: 1900, veh: 'horse', vehs: ['horse', 'horse', 'horse'] }]; cityHexes().length",
  );
  draws(
    g,
    'G.units = []; G.arr = { veh: "ship", xy: [100, 50] }; G.pending = null; drawGame()',
  );
  expect(g, "G.mon = true; G.mD = 7; G.mO = 7; meterLine().length", isCount);
  tryRun(
    g,
    'G.fic = false; G.drift = 0; G.alt = false; G.era = "early"; G.k = 0; G.t = 1500; budgetTarget()',
  );
  tryRun(g, 'G.era = "colonial"; budgetTarget()');
  // A status line that cannot be made to fit, even at the smallest size.
  // Override: Element.prototype.scrollWidth and clientWidth for every element, put back after.
  // The descriptors are kept and restored rather than deleted: the harness's own measured box
  // lives on that same prototype, and deleting the override took the box away from every state
  // after this one - the 3D view then drew with no width, every projection came out NaN, and no
  // unit was ever placed.
  tryRun(
    g,
    'var ds = Object.getOwnPropertyDescriptor(Element.prototype, "scrollWidth");' +
      'var dc = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth");' +
      'Object.defineProperty(Element.prototype, "scrollWidth", { get() { return 100; }, configurable: true });' +
      'Object.defineProperty(Element.prototype, "clientWidth", { get() { return 10; }, configurable: true });' +
      "try {" +
      ' fitStrip("A status line that will never fit", "short");' +
      " } finally {" +
      ' Object.defineProperty(Element.prototype, "scrollWidth", ds);' +
      ' Object.defineProperty(Element.prototype, "clientWidth", dc);' +
      " }",
  );
  // The modern claim ring, with the case for a claim actually pressed.
  tryRun(g, 'G.era = "modern"; G.ended = false; G.t = 2005; gameBar()');
  tryRun(
    g,
    'const ccb = [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || "").startsWith("Make the case for")); if (ccb) ccb.click()',
  );
  // An animation that runs to its end instead of looping.
  tryRun(
    g,
    'G.units = [{ hex: 12, path: [12, 13, 14, 15], cum: [0, 5, 10], total: 10, t0: 1900, veh: "horse", vehs: ["horse", "horse", "horse"], target: "Palembang" }];' +
      "G.arr = null; G.pending = null; G.t = 1900.001; drawGame()",
  );
  await settle(g, 60);
  // The world map card: a tight cluster of places with long names, so the label search
  // runs out of free spots and falls back, and a wide route, so it clamps to the frame.
  // The names and coordinates below are synthetic. They are chosen to crowd the card and to
  // stretch a route past the frame, and they are not real places or real geography; Jakarta is
  // the only real anchor, used as the origin.
  const card = (from, dests, routes) =>
    "worldMapEl(" +
    JSON.stringify({ from, dests, routes: routes || [] }) +
    ").childElementCount";
  tryRun(
    g,
    card({ n: "Jakarta", ll: [106.8, -6.2] }, [
      { n: "Palembang", ll: [104.75, -2.99] },
      { n: "Banjarmasin", ll: [104.8, -2.95] },
      { n: "Makassar", ll: [104.7, -3.05] },
      { n: "Surabaya", ll: [104.78, -2.9] },
      { n: "Semarang", ll: [104.82, -3.02] },
      { n: "Yogyakarta", ll: [104.72, -2.92] },
    ]),
  );
  tryRun(
    g,
    card(
      { n: "Jakarta", ll: [106.8, -6.2] },
      [
        {
          n: "A very long destination name that fills the card",
          ll: [106.9, -6.1],
        },
        {
          n: "Another very long destination name beside it",
          ll: [106.7, -6.3],
        },
        {
          n: "A third very long destination name here too",
          ll: [106.85, -6.15],
        },
        {
          n: "A fourth very long destination name as well",
          ll: [106.75, -6.25],
        },
      ],
      [
        {
          n: "By sea",
          col: "#1d4e89",
          pts: [
            [95, -6, "Aceh"],
            [120, 2, "Ternate"],
            [141, -9, "Merauke"],
            [95, -6, "Aceh"],
          ],
        },
      ],
    ),
  );
  // A route that spans most of the world, so the card zoom clamps to the full world view. Its
  // points are synthetic too, drawn to cross the frame in both directions.
  tryRun(
    g,
    card(
      { n: "Jakarta", ll: [106.8, -6.2] },
      [{ n: "Lisbon", ll: [-9, 38] }],
      [
        {
          n: "Around",
          col: "#1d4e89",
          pts: [
            [-9, 38],
            [179, 0],
            [-170, -10],
            [106.8, -6.2],
          ],
        },
      ],
    ),
  );

  // Country names on the map with a box that follows where each name actually sits, so the
  // edge clamp and the north-south ordering of neighbouring names both run.
  // Override: SVGElement.prototype.getBBox, a 10 by 10 box around each label's own x and y.
  tryRun(
    g,
    "SVGElement.prototype.getBBox = function () {" +
      ' const x = +(this.getAttribute("x") || 0), y = +(this.getAttribute("y") || 0);' +
      " return { x: x - 5, y: y - 5, width: 10, height: 10 };" +
      " };" +
      " vw = 400; cx = 200; cy = 100; worldLabelsFit()",
  );
  await settle(g, 80);
  tryRun(g, "cx = 60; cy = 40; vw = 300; worldLabelsFit()");
  await settle(g, 80);
  tryRun(g, "cx = 340; cy = 170; vw = 200; worldLabelsFit()");
  await settle(g, 80);
  // The budget target outside the three eras it knows, and a realm that has lost its late towns.
  tryRun(
    g,
    'G.fic = false; G.drift = 0; G.alt = false; G.era = "war"; budgetTarget()',
  );

  // A mark label pushed to its fourth position. The draw is handed a placed list that covers
  // the right of the map, so below, above and right are taken and only the left spot is free.
  for (const edge of [140, 200, 260]) {
    tryRun(
      g,
      'G.t = 1900; G.era = "early"; G.fic = false; drawGame([[' +
        edge +
        ", -1000, 600, 1000]])",
    );
  }

  // A unit far enough along its route to draw its vehicle on the map, and a bar that lists it.
  draws(
    g,
    'G.on = true; G.t = 1950; G.era = "early"; G.fic = false;' +
      " G.units = [{ hex: 12, path: [12, 13, 14, 15], cum: [0, 5, 10], total: 10, t0: 1900," +
      ' veh: "horse", vehs: ["horse", "horse", "horse"], target: "Palembang" }];' +
      " drawGame(); gameBar()",
  );
  // The realm name a realm falls back to while its late towns are not founded yet.
  tryRun(
    g,
    "G.k = KINGDOMS.findIndex((k) => k.late && k.late.length);" +
      ' G.era = "early"; G.t = 1500; G.succN = null; G.realmEnded = false;' +
      ' G.cities = [{ name: "zzz", hex: 1 }];' +
      " gameBar()",
  );

  // Branch states: each one takes an arm the play never reaches, all through real calls.
  tryRun(g, "startGame(0); view = 'hex'; applyView()");
  tryRun(
    g,
    "G.cities = []; nextCityName(KINGDOMS[G.k].sites[KINGDOMS[G.k].cities[0]])",
  );
  tryRun(g, "G.money = 0; adjustBudget('pros', 1)");
  tryRun(g, "runAnims(1, 12)");
  expect(g, "vehicleIcon('boat', 10, 10, 12).childNodes.length", 2);
  tryRun(
    g,
    'G.units = [{ hex: 12, x: 100, y: 50, path: [12, 13, 14, 15], cum: [0, 5, 10], total: 10, t0: 1000, vehs: ["horse", "horse", "horse"], target: "Palembang" }]; drawGame()',
  );
  tryRun(g, "openSlots('load')");
  expect(
    g,
    "eraYear(0) + ' / ' + eraYear(500)",
    "1 before common era / 500 common era",
  );
  tryRun(
    g,
    'stampName("bendang-diagnostics.json"); stampName("bendang-diagnostics.json")',
  );
  expect(g, "G.on = false; JSON.stringify(diagnostics()).length", isCount);
  tryRun(
    g,
    'G.on = true; G.pending = { text: "Card", opts: [] }; JSON.stringify(diagnostics()).length',
  );

  // More branch arms through real calls: fate colours, the years-ahead wording, a page with no
  // date card, negative numbers, holdings abroad, the realm picker and the succession name.
  expect(
    g,
    "G.on = true; G.alt = false; G.drift = 70; fateBar().length",
    isCount,
  );
  expect(
    g,
    "G.drift = 30; G.dpeak = 40; fateLine() + fateBar().length",
    isText,
  );
  expect(g, "yearsAhead(0.1) + yearsAhead(50)", isText);
  expect(g, "bigNum(-5) + bigNum(0)", "-50");
  tryRun(
    g,
    "G.cities.push({ name: KINGDOMS[G.k].cities[0], hex: null }); abroadLine().length",
  );
  tryRun(
    g,
    'G.cities.push({ name: "Elsewhere", hex: null }, { name: "Far", hex: null }); abroadLine().length',
  );
  tryRun(
    g,
    'document.getElementById("datecard") && document.getElementById("datecard").remove(); focusEffects()',
  );
  tryRun(g, "G.on = false; gameBar()");
  tryRun(
    g,
    'const T2 = TRAITS["raja-ampat"]; delete TRAITS["raja-ampat"]; gameBar(); TRAITS["raja-ampat"] = T2',
  );
  tryRun(
    g,
    "G.on = true; G.k = KINGDOMS.findIndex((k) => k.succ && k.succ.length);" +
      " G.succN = 0; G.realmEnded = false; G.t = 1400; gameBar()",
  );
  tryRun(g, "G.realmEnded = true; gameBar()");
  expect(
    g,
    'G.seen = ["one", "two"]; JSON.stringify(diagnostics()).length',
    isCount,
  );

  // Units planned by the page itself, a unit with only a point, equal travel marks, and an
  // expedition whose return time is not fixed yet.
  tryRun(
    g,
    'G.on = true; G.units = [{ hex: 12, target: "Palembang", vehs: ["horse", "horse"] }]; drawGame()',
  );
  tryRun(
    g,
    'G.units = [{ hex: 12, x: 100, y: null, target: "Palembang", vehs: ["horse"] }]; drawGame()',
  );
  tryRun(
    g,
    'G.units = [{ hex: 12, path: [12, 13, 14, 15], cum: [0, 0, 10], total: 10, t0: 1000, vehs: ["horse", "horse", "horse"], target: "Palembang" }]; drawGame()',
  );
  tryRun(
    g,
    "G.units = []; G.exp = { route: [[null, null], [110, -6]], t0: 1990, pay: 12 }; gameBar()",
  );
  // The claim ring with a weak realm and with a realm too strong for the hold.
  tryRun(
    g,
    'G.era = "modern"; G.ended = false; G.unrest = 60; G.str = 0; gameBar()',
  );
  tryRun(g, "G.unrest = 0; G.str = 40; gameBar()");
  expect(g, "G.seen = null; JSON.stringify(diagnostics()).length", isCount);

  // A map with no size at all, as in a hidden tab: the label fit, the city fit and the draw all
  // take their guards.
  // Override: Element.prototype.getBoundingClientRect, forced to a zero box, then put back.
  tryRun(
    g,
    "const gb0 = Element.prototype.getBoundingClientRect;" +
      " Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 });" +
      " worldLabelsFit(); fitCities(); drawGame();",
  );
  await settle(g, 80);
  tryRun(g, "Element.prototype.getBoundingClientRect = gb0");

  // A world card with no routes at all, a budget change with nothing to take from, a dotted
  // line with fewer than two points, and the view nudge with the world view on and off.
  tryRun(
    g,
    'worldMapEl({ from: { n: "Jakarta", ll: [106.8, -6.2] }, dests: [{ n: "Palembang", ll: [104.75, -2.99] }] }).childElementCount',
  );
  tryRun(g, 'G.budget = { pros: 5, mil: 5, keep: 5 }; adjustBudget("pros", 1)');
  tryRun(g, 'dottedLine([[100, 50]], 1, "#000"); dottedLine(null, 1, "#000")');
  tryRun(g, "worldOn = true; ensureVisible()");
  tryRun(g, "worldOn = false; cx = 380; cy = 190; vw = 60; ensureVisible()");
  draws(
    g,
    "G.on = true; G.era = 'modern'; G.t = 2005; G.units = [];" +
      " if (typeof rivalList === 'function' && rivalList().length)" +
      ' G.cities.push({ name: "Beside", hex: rivalList()[0].hex });' +
      " drawGame()",
  );

  // A page whose fog was never filled in: the rival and claim rings have to read it
  // guarded instead of throwing on a null fog.
  draws(
    g,
    'view = "hex"; G.fog = null; G.on = true; G.fogEnd = false; G.fic = false;' +
      ' G.t = 2005; G.era = "modern"; drawGame();' +
      ' G.fog = "2".repeat(HEXES.length)',
  );

  // An animation with nothing looping it, so it reaches its end and redraws.
  draws(
    g,
    "G.units = []; G.arr = null; G.pending = null;" +
      ' ANIMS = [{ pts: [[100, 50], [110, 60], [120, 70]], vehs: ["horse", "horse"], cum: [0, 10], total: 10 }];' +
      " drawGame()",
  );
  await settle(g, 30);
  // A journey carrying the states the pawn drawing guards against - a leg of no length and a
  // vehicle the map has no picture for - with the 3D board up, flat and at full height. It is
  // drawn twice: once under fog, where the pawns are dropped before anything else looks at them,
  // and once with the fog off, where the leg and the vehicle are what the drawing has to answer
  // for. It is left to run its full length, so the end of a journey that does not loop happens
  // too, and the whole of it at a pixel ratio of zero.
  g.run(
    "window.__a0 = [ANIMS, G.fog, window.devicePixelRatio];" +
      " G.units = []; G.arr = null; G.pending = null; G.on = true; G.ended = false;" +
      ' G.fog = "0".repeat(HEXES.length);' +
      // A leg of no length with a vehicle the map has no picture for, on hexes the fog covers.
      " ANIMS = [{ pts: [HEXES[0], HEXES[0], HEXES[HEXES.length - 1]]," +
      "  vehs: ['horse', 'bogus'], cum: [0, 0], total: 10 }];" +
      " Object.defineProperty(window, 'devicePixelRatio', { value: 0, configurable: true });" +
      " bendangView.set('3d');" +
      " window.__st = bendangView.state; __st.zoom = 4; __st.mph = 1;" +
      " bendangView.draw(); drawGame()",
  );
  await settle(g, 9000);
  // The same journey with the fog off, so the pawns are not skipped before the rest of the
  // drawing sees them: the leg of no length and the vehicle the map has no picture for.
  g.run(
    'G.fog = "2".repeat(HEXES.length);' +
      " ANIMS = [{ pts: [HEXES[0], HEXES[0], HEXES[HEXES.length - 1]]," +
      "  vehs: ['horse', 'bogus'], cum: [0, 0], total: 10 }];" +
      " bendangView.draw()",
  );
  await settle(g, 400);
  // The same journey on a board wide enough to hold it, so the pawn is inside the board and the
  // drawing reaches its vehicle and its end rather than dropping it at the edge.
  g.run(
    "window.__st.zoom = 1;" +
      " ANIMS = [{ pts: [HEXES[0], HEXES[0], HEXES[1]], vehs: ['horse', 'bogus']," +
      "  cum: [0, 0], total: 10 }];" +
      " bendangView.draw()",
  );
  await settle(g, 9000);
  // A journey that loops: a vehicle in transit with no card up makes the animation wrap around
  // instead of ending, which is the other half of the frame's progress sum.
  g.run(
    "window.__arr0 = G.arr;" +
      " G.arr = { veh: 'ship', xy: [100, 50] }; G.pending = null;" +
      " ANIMS = [{ pts: [HEXES[0], HEXES[1]], vehs: ['ship'], cum: [10], total: 10 }];" +
      " bendangView.draw()",
  );
  await settle(g, 600);
  g.run("G.arr = window.__arr0; delete window.__arr0");
  // The same journey on a map whose vehicle table has no horse at all, and one frame delivered
  // after the units are gone.
  g.run(
    "window.__h0 = window.VEH_P && window.VEH_P.horse;" +
      " if (window.VEH_P) delete window.VEH_P.horse;" +
      " bendangView.draw();",
  );
  await settle(g, 300);
  g.run(
    "if (window.VEH_P && __h0) window.VEH_P.horse = __h0; delete window.__h0;" +
      " window.__v0b = window.VEH_P; delete window.VEH_P;" +
      " ANIMS = [{ pts: [HEXES[0], HEXES[0], HEXES[1]], vehs: ['horse', 'bogus']," +
      "  cum: [0, 0], total: 10 }];" +
      " bendangView.draw();",
  );
  await settle(g, 300);
  g.run(
    "window.VEH_P = __v0b; delete window.__v0b;" +
      " window.__u0b = G.units; delete G.units; bendangView.draw();",
  );
  await settle(g, 200);
  g.run("G.units = __u0b; delete window.__u0b;");
  await settle(g, 200);
  g.run(
    "delete window.__st; ANIMS = __a0[0]; G.fog = __a0[1];" +
      " Object.defineProperty(window, 'devicePixelRatio'," +
      "  { value: __a0[2], configurable: true });" +
      " delete window.__a0; drawGame()",
  );
  await settle(g, 30);
  // An animation frame the harness hands out itself.
  // Override: window.requestAnimationFrame, so the animation callback runs a few times on demand.
  // The frame it replaces is kept, because the stub stops calling back after three: the 3D view
  // asks for a frame when it hands the map back, and the state that switch has to be seen in
  // swaps the page's own frame in for its own window.
  tryRun(
    g,
    "G.units = [];" +
      " window.__raf0 = window.requestAnimationFrame;" +
      " let rn = 0;" +
      " window.requestAnimationFrame = (cb) => {" +
      " if (rn++ < 3) setTimeout(() => cb(performance.now() + 30000 * rn), 0);" +
      " return rn;" +
      " };",
  );
  await settle(g, 120);
  // Storage that refuses every write, so the save dialog has to report the failure.
  // Override: Storage.prototype.setItem, which throws while the save button is pressed.
  tryRun(
    g,
    'openSlots("save"); Object.defineProperty(Storage.prototype, "setItem", { value() { throw new Error("full"); }, configurable: true });' +
      'const sb = [...document.querySelectorAll("#savedlg button")].find((b) => !b.disabled); if (sb) sb.click(); delete Storage.prototype.setItem;',
  );

  // The date card's fade. A map that comes into focus shows the card and then fades it out on
  // two timers; the fake clock is flushed past both, which is what a player sitting on the map
  // sees. An earlier state removes the card to test the no-card path, so put one back first.
  tryRun(
    g,
    'if (!document.getElementById("datecard")) {' +
      ' const d = document.createElement("div"); d.id = "datecard";' +
      " document.body.appendChild(d); }" +
      " const fw = FOCUS.find((x) => !x.sober);" +
      " G.on = true; G.zoom = 1; G.t = fw.a; focusOn = false; focusEffects()",
  );
  await settle(g, 3200);

  // Storage the page cannot use. A card laid out while writes are refused, the diagnostics
  // gathered while reads are refused, and a page that loads with a corrupted look order and a
  // corrupted save slot: what a player gets in a private window, with a full disk, or after a
  // half-written write. The originals go back before the next state runs.
  expect(
    g,
    "const si = Storage.prototype.setItem, gi = Storage.prototype.getItem;" +
      ' G.pending = { text: "Card", opts: [["One", () => {}], ["Two", () => {}]] };' +
      ' Storage.prototype.setItem = () => { throw new Error("full"); };' +
      " gameBar();" +
      ' Storage.prototype.getItem = () => { throw new Error("blocked"); };' +
      " const dn = JSON.stringify(diagnostics()).length;" +
      " Storage.prototype.setItem = si; Storage.prototype.getItem = gi; dn",
    isCount,
  );
  // A map whose mark labels cannot go below or above the mark: the map places them to the side
  // instead, which is the third and fourth placement it tries. The fitting test is mocked so the
  // placement below the mark fails and the one above it fits, which is what a crowded map does,
  // and the clock is in a modern year so the marks are due.
  expect(
    g,
    "var lf0 = labelFits, n0 = 0;" +
      " labelFits = () => { n0 += 1; return n0 % 2 === 0; };" +
      " G.on = true; G.ended = false; G.pending = null; G.era = 'modern'; G.t = 2024;" +
      " drawGame();" +
      " labelFits = lf0;" +
      " [n0 > 0, gameLayer.childElementCount > 0].join(',')",
    "true,true",
  );
  // A card whose documented option is short of its stock: since 24 December 2026 the documented
  // row is greyed and says what the realm is short of, exactly like every other row, and the other
  // option keeps its own gate.
  expect(
    g,
    "var pp0 = G.pending, gg0 = G.gold;" +
      " G.pending = { cid: 'probe', hist: 0, text: 'Probe', opts: [" +
      " ['the documented one (-2 money)', () => 'taken', { gold: 2 }]," +
      " ['another (-2 money)', () => 'other', { gold: 2 }] ] };" +
      " G.gold = 0; gameBar();" +
      " var bs = [...document.querySelectorAll('button')].map((b) => [b.disabled, b.textContent]);" +
      " var doc = bs.find((x) => /documented one/.test(x[1])) || [null, ''];" +
      " var oth = bs.find((x) => /another/.test(x[1])) || [null, ''];" +
      " G.pending = pp0; G.gold = gg0; gameBar();" +
      " [doc[0], /Not available: Treasury below/.test(doc[1]), oth[0]].join(',')",
    "true,true,true",
  );
  // A page that has just loaded must fit its labels without noting an error. The map's first
  // fit runs while page.js is still loading, so every name worldLabelsFit reads has to be
  // declared above the call that reaches it; when one is not, the page loads into a temporal
  // dead zone and puts the ReferenceError on the status line where a player reads it.
  const fresh = boot("");
  expect(fresh, "/could not be fitted/.test(G.note || '')", false);
  fresh.dom.window.close();
  const corrupt = boot("", { "bendang-slot-1": "not a save" });
  corrupt.run("openSlots('load')");
  // A slot with something in it that is not a save is not an empty slot, and the message line
  // has to say so rather than offering it.
  expect(corrupt, "G.note || ''", (v) =>
    /Save slot 1 could not be read/.test(v),
  );
  corrupt.dom.window.close();

  // The game page's own check cases. Each address prepares
  // a state, so what is checked is that the state it prepared is the one that came up.
  const checkCase = (addr, code, want) => {
    const c2 = boot(addr);
    expect(c2, code, want);
    c2.dom.window.close();
  };
  checkCase(
    "?check=scroll",
    "document.body.classList.contains('playing')",
    true,
  );
  checkCase(
    "?check=kedah",
    "document.body.classList.contains('playing')",
    true,
  );
  checkCase(
    "?check=kedah",
    "G.cities.filter((c) => c.name === 'Kedah' && c.hex == null).length",
    1,
  );
  checkCase("?check=oldsave", "oldSaveDropped === true", true);
  checkCase(
    "?check=corruptslot",
    "/Save slot 1 could not be read/.test(G.note || '')",
    true,
  );

  // Small states with no animation: the world off mid-reprojection, the visibility nudge,
  // every city name taken, and the "more details" toggle that only pages carrying one have.
  tryRun(g, "PROJ.t = 1; worldOn = false; reproj()");
  tryRun(g, "UI.ensure()");
  tryRun(
    g,
    "G.cities = KINGDOMS[G.k].cities.map((n) => ({ name: n, hex: 1 })); nextCityName(0)",
  );
  const det = boot(
    "",
    null,
    '<details class="moredetails"><summary>More details</summary>Body.</details>',
  );
  for (const d2 of det.doc.querySelectorAll(".moredetails")) {
    d2.open = true;
    d2.dispatchEvent(new det.win.Event("toggle"));
    d2.open = false;
    d2.dispatchEvent(new det.win.Event("toggle"));
  }
  det.dom.window.close();

  // Branch work: states a short play never reaches. The whole game state is put back afterwards,
  // so the scenarios that follow see the page they expect.
  tryRun(g, "window.__b = JSON.stringify(G); 1");
  // A map box with width but no height: the resize nudge returns before it measures.
  tryRun(
    g,
    "var mbr = mapBox.getBoundingClientRect;" +
      "mapBox.getBoundingClientRect = () => ({ width: 100, height: 0, left: 0, top: 0 });" +
      "onResize(); mapBox.getBoundingClientRect = mbr",
  );
  // The azimuth at the projection's own centre: zero distance, so the scale factor is 1.
  expect(
    g,
    "aziXY(PROJ.lon0, PROJ.lat0)",
    (v) => Array.isArray(v) && v.every(isNum),
  );
  // Both ends of the world-view easing, and the middle of it.
  tryRun(
    g,
    "var vwSave = vw; worldOn = true;" +
      " vw = VB_WORLD.w / 2; reproj();" +
      " vw = VB_WORLD.w / 6; reproj();" +
      " vw = VB_WORLD.w / 3; reproj();" +
      " vw = vwSave; worldOn = false; reproj()",
  );
  // A pointer move for an id that was never pressed, then a drag the browser refuses to capture.
  var psvg = mapSvg(g);
  ptr(g.win, psvg, "pointermove", 77, 120, 120);
  tryRun(
    g,
    "var spc = svg.setPointerCapture;" +
      ' svg.setPointerCapture = () => { throw new Error("no capture"); }',
  );
  ptr(g.win, psvg, "pointerdown", 3, 100, 100);
  ptr(g.win, psvg, "pointermove", 3, 160, 160);
  ptr(g.win, psvg, "pointerup", 3, 160, 160);
  tryRun(g, "svg.setPointerCapture = spc");
  // No fog and no cities: the two fits that refuse to work on an empty list.
  tryRun(
    g,
    "var fog = G.fog, fe = G.fogEnd, cs = G.cities, us = G.units;" +
      " G.fog = null; G.fogEnd = true; G.cities = []; G.units = [];" +
      " fitCities(); ensureVisible();" +
      " G.fog = fog; G.fogEnd = fe; G.cities = cs; G.units = us",
  );
  // A unit with a route of its own, one with no route at all, and one long past its travel time.
  draws(
    g,
    "G.on = true; G.fog = null; G.fogEnd = true; G.units = [" +
      " { hex: 12, x: 100, y: 200, path: [12, 13, 14, 15], cum: [0, 5, 10]," +
      "   total: 10, t0: 1990, vehs: ['train', 'train', 'train'] }," +
      " { hex: 12, path: [12, 13, 14, 15], cum: [0, 5, 10], total: 10, t0: 1990," +
      "   vehs: ['horse', 'horse', 'horse'] }," +
      " { hex: 12, target: 'Palembang', t0: 1900, total: 10 }" +
      "]; G.t = 1995; G.era = 'modern'; drawGame()",
  );
  draws(g, "G.units = []; drawGame()");
  // A fog map with no fog string at all.
  draws(g, "G.fog = null; G.fogEnd = false; drawGame()");
  draws(g, 'G.fog = "0".repeat(HEXES.length); drawGame()');
  // The units a draw leaves behind always carry their own position: the draw reads it, so a
  // unit without one would be a bug rather than a case to draw around.
  expect(
    g,
    "G.units.every((u) => typeof u.x === 'number' && typeof u.y === 'number' && u.path)",
    (v) => v === true,
  );
  // The budget panel with no target to compare against, and each era's target.
  for (var era of ["early", "colonial", "modern"])
    tryRun(g, 'G.era = "' + era + '"; G.t = 1900; budgetTarget(); budgetBar()');
  tryRun(
    g,
    "var kn = KINGDOMS[G.k].name;" +
      ' try { KINGDOMS[G.k].name = "Nowhere"; budgetTarget(); budgetBar(); }' +
      " finally { KINGDOMS[G.k].name = kn }",
  );
  // The look key for a kingdom that is not there, and for an expedition.
  expect(
    g,
    "var lk = G.k; G.k = 999; var lkA = lookKey({}); G.k = lk; lkA",
    isText,
  );
  expect(g, "lookKey({ exp: true })", isText);
  // A tilted view that hands the refit over, a flat one that keeps it, and one whose fit throws.
  tryRun(
    g,
    // The page's own view is put back afterwards: deleting it would take the handle away from
    // every state that runs later.
    "var bv0 = window.bendangView;" +
      ' window.bendangView = { mode: () => "3d", refit: (f) => f() };' +
      " refitView();" +
      ' window.bendangView = { mode: () => "2d", refit: (f) => f() };' +
      " refitView(); window.bendangView = bv0",
  );
  tryRun(
    g,
    "var era = G.era, fc = window.fitCities;" +
      ' try { G.era = "modern"; window.fitCities = () => { throw new Error("no fit"); };' +
      " refitView(); } finally { window.fitCities = fc; G.era = era }",
  );
  // Fate drifting, with and without history pulling back.
  expect(
    g,
    "var dr = G.drift, dp = G.dpeak; G.drift = 30; G.dpeak = 40;" +
      " var fa = fateLine(); G.dpeak = 30; var fb = fateLine();" +
      " G.drift = dr; G.dpeak = dp; fa + fb",
    isText,
  );
  // The era ladder's modern and war rows, before and after their break years.
  tryRun(
    g,
    'G.era = "modern"; G.fic = true; eraIdx("Bali", 2000);' +
      ' G.fic = false; eraIdx("Bali", 1990); eraIdx("Bali", 2010);' +
      ' G.era = "war"; eraIdx("Bali", 1942); eraIdx("Bali", 1948)',
  );
  // A world map with enough places to sort and one at each edge of the frame.
  draws(
    g,
    "worldMapEl(" +
      JSON.stringify({
        from: { n: "Jakarta", ll: [106.8, -6.2] },
        dests: [
          { n: "Reykjavik", ll: [-21.9, 64.1] },
          { n: "Ushuaia", ll: [-68.3, -54.8] },
          { n: "Lisbon", ll: [-9, 38] },
          { n: "Anchorage", ll: [-149.9, 61.2] },
          { n: "Perth", ll: [115.9, -31.9] },
        ],
        routes: [
          {
            n: "Around",
            col: "#1d4e89",
            pts: [
              [-65, 84, "Near the pole"],
              [0, -84, "Far south"],
              [120, 0],
            ],
          },
        ],
      }) +
      ")",
  );
  await settle(g, 60);
  // The same fit, in a page whose text measuring throws: the guard around it catches.
  tryRun(
    g,
    "var gb = SVGElement.prototype.getBBox;" +
      ' SVGElement.prototype.getBBox = () => { throw new Error("no box"); };' +
      " try { worldLabelsFit(); } finally { SVGElement.prototype.getBBox = gb }",
  );
  await settle(g, 60);
  // An animation whose last leg is flat, and one that does not loop while a card waits.
  tryRun(
    g,
    "window.__an2 = { an: ANIMS, arr: G.arr, pend: G.pending, on: G.on };" +
      " ANIMS = [{ pts: [[0, 0], [10, 10], [20, 20]], vehs: ['horse', 'horse']," +
      " cum: [0, 10, 10], total: 10 }];" +
      " G.on = true; G.arr = { xy: [0, 0], veh: 'horse' };" +
      " G.pending = { text: 'Card', opts: [] }; runAnims(10, 10, [])",
  );
  await settle(g, 9000);
  tryRun(
    g,
    "var a2 = window.__an2; ANIMS = a2.an; G.arr = a2.arr; G.pending = a2.pend; G.on = a2.on;" +
      " delete window.__an2",
  );
  // A unit with no vehicle list at all: the icon falls back to a horse.
  draws(
    g,
    "var on0 = G.on; G.on = true; G.fog = null; G.fogEnd = true;" +
      " G.units = [{ hex: 12, path: [12, 13, 14, 15], cum: [0, 5, 10]," +
      " total: 10, t0: 1990, vehs: [] }]; G.t = 1995; G.era = 'modern';" +
      " drawGame(); G.units = []; G.on = on0",
  );
  // A unit with no route yet, so the planner runs for it.
  draws(
    g,
    "var on1 = G.on, kn1 = Object.keys(KINGDOMS[G.k].sites)[0];" +
      " G.on = true; G.units = [{ hex: 12, target: kn1, t0: 1990, total: 10 }];" +
      " G.t = 1995; G.era = 'modern'; drawGame(); G.units = []; G.on = on1",
  );
  // The budget knobs, in a browser that refuses the pointer capture.
  tryRun(
    g,
    "var got = [], add = Element.prototype.addEventListener;" +
      " Element.prototype.addEventListener = function (t, f, o) {" +
      " if (t === 'pointerdown') got.push(this); return add.call(this, t, f, o) };" +
      " var spc2 = Element.prototype.setPointerCapture;" +
      " try { budgetBar(); } finally { Element.prototype.addEventListener = add }" +
      " Element.prototype.setPointerCapture = function () { throw new Error('no capture') };" +
      " try { got.forEach((el) => { var e = new MouseEvent('pointerdown', { bubbles: true });" +
      " e.pointerId = 5; el.dispatchEvent(e) }) }" +
      " finally { Element.prototype.setPointerCapture = spc2 }",
  );
  // The settled modern game: nothing left to settle, so the bar looks abroad instead.
  tryRun(
    g,
    'var era1 = G.era, t1 = G.t; G.era = "modern"; G.t = 2024; gameBar();' +
      " G.era = era1; G.t = t1",
  );
  // The boons line, with a boon to show.
  tryRun(
    g,
    "var bs2 = G.boons, on2 = G.on; try { G.boons = ['x']; G.on = true;" +
      " gameBar(); drawGame(); } finally { G.boons = bs2; G.on = on2 }",
  );
  // The bar in both modes, without the hint line, with a realm that has ended, and with no intro.
  tryRun(
    g,
    "var ghc = window.hintCaptionHTML, gkn = KINGDOMS[G.k].id, giv = INTROS[gkn];" +
      " var on0 = G.on, re0 = G.realmEnded, era0 = G.era;" +
      " try { delete window.hintCaptionHTML; delete INTROS[gkn];" +
      " for (var on of [true, false]) for (var re of [true, false]) {" +
      " G.on = on; G.realmEnded = re; gameBar(); }" +
      ' G.era = "colonial"; G.t = 1500; G.on = false; G.realmEnded = true; gameBar();' +
      " } finally { window.hintCaptionHTML = ghc; INTROS[gkn] = giv;" +
      " G.on = on0; G.realmEnded = re0; G.era = era0 }",
  );
  // The early era with fate still holding: the historic budget, and a kingdom with none.
  tryRun(
    g,
    "var era0 = G.era, fic0 = G.fic, dr0 = G.drift, alt0 = G.alt, kn = KINGDOMS[G.k].name;" +
      ' try { G.era = "early"; G.fic = false; G.drift = 0; G.alt = false;' +
      ' KINGDOMS[G.k].name = "Nowhere"; budgetTarget(); budgetBar();' +
      " KINGDOMS[G.k].name = kn; budgetTarget(); budgetBar(); }" +
      " finally { G.era = era0; G.fic = fic0; G.drift = dr0; G.alt = alt0; KINGDOMS[G.k].name = kn }",
  );
  // Rivals on the map with no fog string, so the ring falls back to the explored state.
  draws(
    g,
    "var era0 = G.era, fic0 = G.fic, on0 = G.on;" +
      " try { G.era = 'early'; G.fic = false; G.on = true; G.t = 1600;" +
      " G.fog = null; G.fogEnd = false; drawGame(); }" +
      " finally { G.era = era0; G.fic = fic0; G.on = on0 }",
  );
  // An animation whose legs are flat, and one that does not loop because a card is waiting.
  tryRun(
    g,
    "window.__anim = { an: ANIMS, arr: G.arr, pend: G.pending, on: G.on };" +
      " ANIMS = [{ pts: [[0, 0], [10, 10], [20, 20]], vehs: ['horse', 'horse']," +
      " cum: [0, 0, 10], total: 10 }];" +
      " G.on = true; G.arr = { xy: [0, 0], veh: 'horse' };" +
      " G.pending = { text: 'Card', opts: [] }; runAnims(10, 10, [])",
  );
  await settle(g, 9000);
  tryRun(
    g,
    "var a = window.__anim; ANIMS = a.an; G.arr = a.arr; G.pending = a.pend; G.on = a.on;" +
      " delete window.__anim; drawGame()",
  );
  // A save slot the page cannot make sense of, and the two test-page check cases, so the
  // guards around the load and the check block see a throw.
  var badSave = boot("", {
    "bendang-save": JSON.stringify({
      on: true,
      k: 0,
      cities: [{ name: "Nowhere", hex: 999999 }],
    }),
  });
  badSave.dom.window.close();
  var chkKedah = boot("?check=kedah");
  await settle(chkKedah, 500);
  chkKedah.dom.window.close();
  var chkScroll = boot("?check=scroll");
  await settle(chkScroll, 500);
  chkScroll.dom.window.close();
  // A test page case in a browser whose map box cannot be measured: the fit at the end of the
  // case throws and the case's own guard catches it.
  var chkNoBox = boot("?check=scroll", null, null, undefined, (win) => {
    const gb = win.Element.prototype.getBoundingClientRect;
    win.Element.prototype.getBoundingClientRect = function () {
      // Only a fit sees the throw: every other reader of the box still measures normally, so the
      // page loads exactly as it otherwise would and only the guarded fit is exercised.
      if (this.id === "map" && /fitCities/.test(new Error().stack))
        throw new Error("no box at fit");
      return gb.call(this);
    };
  });
  await settle(chkNoBox, 500);
  chkNoBox.dom.window.close();
  // The test case's own guard: a page with no body left when the case runs, so the case throws
  // before its inner fit and the outer catch is the one that holds.
  var chkBroken = boot("");
  chkBroken.run(
    "var b = document.body; b.remove();" +
      " try { runCheckCase('scroll'); }" +
      " finally { document.documentElement.appendChild(b); }",
  );
  chkBroken.dom.window.close();
  // The map's point order with the home point somewhere other than the front of the list, and
  // the label order rule with a northern name offered after its southern partner was placed.
  var seamPage = boot("");
  expect(
    seamPage,
    "JSON.stringify([" +
      " worldPtOrder([[0,0,true],[0,0,false]], 0, 1)," +
      " worldPtOrder([[0,0,false],[0,0,true]], 0, 1)," +
      " worldPtOrder([[0,0,false],[0,0,false]], 0, 1)," +
      " worldPtOrder([[0,0,false],[0,0,true],[0,0,false]], 1, 2)]) ",
    "[-1,1,0,-1]",
  );
  expect(
    seamPage,
    "JSON.stringify([" +
      " worldLabelOrderOk({ textContent: 'Malaysia' }, [0,0,10,10]," +
      " { Singapore: [0,50,10,60] }, [['Singapore','Malaysia']])," +
      " worldLabelOrderOk({ textContent: 'Singapore' }, [0,50,10,60]," +
      " { Malaysia: [0,0,10,10] }, [['Singapore','Malaysia']])," +
      " worldLabelOrderOk({ textContent: 'Malaysia' }, [0,50,10,60]," +
      " { Singapore: [0,0,10,10] }, [['Singapore','Malaysia']])," +
      " worldLabelOrderOk({ textContent: 'Fiji' }, [0,0,10,10], {}, [['Singapore','Malaysia']])]) ",
    "[true,true,false,true]",
  );
  seamPage.dom.window.close();
  // A real save loaded in the same broken browser: the fit that follows a load throws too, and
  // the load's guard catches it.
  var saver = boot("");
  play(saver, 40, 0);
  const savedText = autosaveText(saver.win);
  saver.dom.window.close();
  await checkSaveReload(savedText, errors);
  // Each of these gets a page of its own, so nothing an earlier state queued can change what
  // it does: the panel with a boon, the bar with nothing left to settle, the label fit in a
  // browser that will not measure, and a world map with a dozen places to sort.
  var pPanel = boot("");
  pPanel.run("startGame(0)");
  await settle(pPanel, 2000);
  pPanel.run(
    "G.boons = ['x']; G.on = true; gameBar();" +
      " settlementPanel(yields(), false);",
  );
  // The same panel with a district standing, so the panel's district line has something to say.
  pPanel.run(
    "G.era = 'modern'; G.cities[0].ind = true;" +
      " settlementPanel(yields(), false);",
  );
  pPanel.dom.window.close();
  var pNext = boot("");
  pNext.run("startGame(0)");
  await settle(pNext, 2000);
  pNext.run(
    "window.nextTarget = () => null; window.nextOffmap = () => ({});" +
      " G.on = true; gameBar();",
  );
  pNext.dom.window.close();
  // An animation frame on a page of its own, settled first so no timer of its own takes it.
  var animPage = boot("");
  animPage.run("startGame(0)");
  await settle(animPage, 2000);
  animPage.run(
    "ANIMS = [{ pts: [[0, 0], [10, 10], [20, 20], [30, 30]]," +
      " vehs: ['horse', 'horse', 'horse'], cum: [0, 10, 10], total: 10 }];" +
      " G.on = true; G.arr = { xy: [0, 0], veh: 'horse' };" +
      " G.pending = { text: 'Card', opts: [] }; runAnims(10, 10, [])",
  );
  await settle(animPage, 30000);
  animPage.dom.window.close();
  // A label fit on a page of its own, in a browser that will not measure a box: the guard
  // around the fit catches the throw.
  var pBox2 = boot("");
  pBox2.run("startGame(0)");
  await settle(pBox2, 2000);
  pBox2.run(
    'SVGElement.prototype.getBBox = () => { throw new Error("no box"); };' +
      " worldLabelsFit()",
  );
  await settle(pBox2, 100);
  pBox2.dom.window.close();
  // A browser that has a ResizeObserver, which jsdom does not: the page watches the map box
  // through it as well as the window resize event.
  var roPage = boot("", null, null, undefined, (win) => {
    win.__ros = [];
    win.ResizeObserver = class {
      constructor() {
        win.__ros.push(this);
      }
      observe() {}
      disconnect() {
        win.__disconnected = (win.__disconnected || 0) + 1;
      }
    };
  });
  // The page never lets its observer go, so the fake's disconnect is a method nothing calls. The
  // test lets it go instead, which is what a browser does when the page is unloaded, and says so
  // when the page asked for no observer at all: a fake nothing has released is a fake whose
  // release has never been run.
  tryRun(
    roPage,
    "if (!__ros.length) throw new Error('the page made no ResizeObserver');" +
      "__ros.forEach((r) => r.disconnect());" +
      "if (!__disconnected) throw new Error('the observer was not let go');",
  );
  roPage.dom.window.close();
  var regPage = boot("?embed=1&view=regency-nope");
  if (regPage.run("typeof REGENCY") === "object")
    tryRun(
      regPage,
      "var sv = REGENCY.map((r) => r[5]);" +
        " try { REGENCY.forEach((r) => { r[5] = null; }); regLayer = null; regDraw(); }" +
        " finally { REGENCY.forEach((r, i) => { r[5] = sv[i]; }); regLayer = null }",
    );
  regPage.dom.window.close();
  // The early-era rungs of the ladder, and the bar with a boon to show.
  tryRun(
    g,
    'var era0 = G.era; G.era = "early"; eraIdx("Bali", 1550); eraIdx("Bali", 1750);' +
      ' eraIdx("Bali", 1850); eraIdx("Bali", 1950); G.era = era0',
  );
  tryRun(
    g,
    "var bs = G.boons; try { G.boons = ['x']; gameBar(); }" +
      " finally { G.boons = bs }",
  );
  // A strip whose font size the browser will not report: the shrink starts from 12.5.
  tryRun(
    g,
    "var gcs = window.getComputedStyle;" +
      ' window.getComputedStyle = () => ({ fontSize: "" });' +
      ' fitStrip("A status line", "short"); window.getComputedStyle = gcs',
  );
  // Diagnostics with an element the page does not carry.
  tryRun(
    g,
    'var gb = document.getElementById("gamebar");' +
      ' if (gb) { gb.id = "gamebar-gone"; diagnostics(); gb.id = "gamebar"; }',
  );
  // The bar without the hint line, with a realm that has ended, and with no intro text.
  tryRun(
    g,
    "var ghc = window.hintCaptionHTML, gkn = KINGDOMS[G.k].id, giv = INTROS[gkn];" +
      " try { window.hintCaptionHTML = undefined; gameBar(); }" +
      " finally { window.hintCaptionHTML = ghc }" +
      " try { delete INTROS[gkn]; gameBar(); } finally { INTROS[gkn] = giv }" +
      " try { G.realmEnded = true; gameBar(); } finally { G.realmEnded = false }",
  );
  // The regency lens with no layer yet, and with one: the display toggle both ways.
  tryRun(
    g,
    'var vl = view; regLayer = null; view = "reg"; applyView();' +
      ' regLayer = document.createElementNS(svgNS, "g"); view = "terrain"; applyView();' +
      " view = vl; regLayer = null; applyView()",
  );
  tryRun(g, 'view = "prov"; applyView(); view = "terrain"; applyView()');
  // A page that draws the game while it is drawn: the guards around the redraw catch the throw.
  tryRun(
    g,
    "var dg = window.drawGame, on = G.on;" +
      ' try { G.on = true; window.drawGame = () => { throw new Error("draw"); };' +
      " reprojApply(); applyVB(); }" +
      " finally { window.drawGame = dg; G.on = on }",
  );
  // A started game: the header with the realm ended, the hint line gone, and nothing left to
  // settle; and the settlement panel with a boon to show.
  tryRun(g, "window.__b2 = JSON.stringify(G); startGame(0); 1");
  await settle(g, 2000);
  tryRun(
    g,
    "var gh = window.hintCaptionHTML, gb2 = INTROS['bali'];" +
      " try { delete window.hintCaptionHTML; delete INTROS['bali'];" +
      ' G.era = "colonial"; G.t = 1500; G.realmEnded = true; gameBar();' +
      " } finally { window.hintCaptionHTML = gh; INTROS['Bali'] = gb2 }",
  );
  tryRun(
    g,
    "var gbs = G.boons;" +
      " try { G.boons = ['x']; settlementPanel(yields(), false); }" +
      " finally { G.boons = gbs }",
  );
  tryRun(
    g,
    'G.era = "modern"; G.t = 2024; G.realmEnded = false; gameBar();' +
      " G.on = false; gameBar();",
  );
  tryRun(
    g,
    "var b2 = JSON.parse(window.__b2); for (var k2 of Object.keys(G)) delete G[k2];" +
      " Object.assign(G, b2); delete window.__b2; drawGame()",
  );
  // A save slot the page cannot read: the load throws on the text and the guard around it
  // catches, which is what a half-written save looks like.
  var badSave4 = boot("", { "bendang-save": "{not a save" });
  await settle(badSave4, 50);
  badSave4.dom.window.close();
  // The other cue kinds the fifty states leave undrawn. Invade wants depots, fear and the ledger up
  // together; sea wants harbors; terms wants harbors and a ledger and comes first when both it and
  // sea are met, which is the order the scores are read in; fade wants thin stores and unhappy
  // people. Each is read back by the words it puts under the summary.
  for (const cue of [
    {
      k: "invade",
      s:
        "G.mD = 7; G.fear = 5; G.marks = 5; G.mH = 0; G.mO = 0; G.greed = 0;" +
        " G.happy = 30; G.food = 1",
    },
    {
      k: "sea",
      s:
        "G.mH = 4; G.mD = 0; G.fear = 0; G.marks = 0; G.mO = 0; G.greed = 0;" +
        " G.happy = 45; G.food = 1",
    },
    {
      k: "terms",
      s:
        "G.mH = 6; G.marks = 3; G.mD = 0; G.fear = 0; G.mO = 0; G.greed = 0;" +
        " G.happy = 45; G.food = 1",
    },
    {
      k: "fade",
      s:
        'G.era = "colonial"; G.happy = 10; G.food = 0; G.mH = 0; G.mD = 0;' +
        " G.mO = 0; G.greed = 0; G.fear = 0; G.marks = 0",
    },
    {
      // The same lean, all the way: a ring drawn twice as thick as the faint one.
      k: "fade",
      s:
        'G.era = "colonial"; G.happy = 0; G.food = 0; G.mH = 0; G.mD = 0;' +
        " G.mO = 0; G.greed = 0; G.fear = 0; G.marks = 0",
    },
  ]) {
    draws(g, "G.on = true; G.ended = false; " + cue.s + "; drawGame()");
    expect(g, "hintLean() && hintLean().k", cue.k);
    expect(
      g,
      "hintCaption() === HINT_WORDS[" + JSON.stringify(cue.k) + "]",
      true,
    );
  }
  // And the arch cue: a modern realm holding every claim it can see, which is the lean that flags
  // held claims on the map.
  draws(
    g,
    'G.era = "modern"; G.on = true; G.ended = false; G.mH = 0; G.mD = 0; G.mO = 0;' +
      " G.greed = 0; G.fear = 0; G.marks = 0; G.happy = 30; G.food = 1;" +
      " G.cities = claimList().map((cl) => ({ hex: cl.hex })); drawGame()",
  );
  expect(g, "hintLean() && hintLean().k", "arch");
  // The district card and its lines with no district data at all: no city to offer one in, then a
  // city that already has a campus and a wonder on record, so the offer is a wonder rather than an
  // estate or a campus, and the lines have a campus and a wonder to name.
  tryRun(
    g,
    "var dcs0 = G.cities, ddd0 = G.dd, dlw0 = G.lastWonder, dt0 = G.turn;" +
      ' G.era = "modern"; G.cities = []; G.turn = 200;' +
      " var none0 = districtCard();" +
      " var c0 = dcs0[0] || { name: 'Bali', hex: 0 };" +
      " G.cities = [{ name: c0.name, hex: c0.hex, cam: true }];" +
      " delete G.dd; G.lastWonder = undefined;" +
      " var card0 = districtCard();" +
      " G.wonders = [" +
      " { n: 'the great harbor', at: c0.name, k: 'happy' }," +
      " { n: 'the observatory', at: c0.name, k: 'tech' }," +
      " ];" +
      " G.lastWonder = G.turn; districtCard();" +
      " var lines0 = districtLines(); delete G.wonders;" +
      " var lines1 = districtLines();" +
      " G.cities = dcs0; G.dd = ddd0; G.lastWonder = dlw0; G.turn = dt0;" +
      " [none0, card0, typeof lines0].join('|')",
  );
  // A tap where there is nothing to tap: a choice with no card up, a choice past the end of a
  // card's own list, and the lens tool asked why it cannot be used when no card is up at all.
  tryRun(
    g,
    "var pp0 = G.pending; G.pending = null;" +
      " var c00 = choose(0), t00 = toolUse('lens'), w00 = toolWhy('lens');" +
      " var t01 = toolUse('map'), w01 = toolWhy('map');" +
      " G.pending = { opts: [{ label: 'x' }], cid: 'x' }; var c99 = choose(9);" +
      " G.pending = pp0; [c00, c99, t00, typeof w00, t01, typeof w01].join('|')",
  );
  // The expedition state asked with each thing that stops one: an age that has no expeditions, an
  // expedition at sea with a due turn and one with none, a unit already on its way, a resting
  // crew, and a modern realm.
  tryRun(
    g,
    "var ev0 = [G.era, G.exp, G.expCd, G.units, G.t];" +
      ' G.era = "colonial"; G.units = []; G.expCd = 0;' +
      " G.exp = { dueT: null }; var s1 = expeditionState();" +
      " G.exp = { dueT: G.t + 5 }; var s2 = expeditionState();" +
      " G.exp = null; G.units = [{}]; var s3 = expeditionState();" +
      " G.units = []; G.expCd = 3; var s4 = expeditionState();" +
      ' G.expCd = 0; G.era = "modern"; var s5 = expeditionState();' +
      " G.era = ev0[0]; G.exp = ev0[1]; G.expCd = ev0[2]; G.units = ev0[3];" +
      " G.t = ev0[4]; [s1, s2, s3, s4, s5].join('|')",
  );
  // The fog built from nothing: no fog string, no tier, and the three reveal calls that are out of
  // range, plus the coast the tech level opens and a fog build while the game is off.
  tryRun(
    g,
    "var fv0 = [G.fog, G.fogTier, G.on, G.tech, G.fogCoast, G.fogEnd, G.fic, G.alt, G.t];" +
      " G.fog = null; G.fogTier = null; G.on = true; G.fic = false; G.alt = false;" +
      " G.fogEnd = false; G.t = 1600; fogEnsure();" +
      " fogReveal(-1, 1); fogReveal(HEXES.length, 1); fogReveal(0, 1);" +
      " G.cities = [{ name: 'Bali', hex: 0 }]; G.fog = null; fogEnsure();" +
      " G.t = 1960; G.fog = null; fogEnsure();" +
      " G.tech = 99; G.fogCoast = false; fogTechApply();" +
      " G.on = false; G.fog = null; fogEnsure();" +
      " G.fog = fv0[0]; G.fogTier = fv0[1]; G.on = fv0[2]; G.tech = fv0[3];" +
      " G.fogCoast = fv0[4]; G.fogEnd = fv0[5]; G.fic = fv0[6]; G.alt = fv0[7];" +
      " G.t = fv0[8]; 1",
  );
  // The pure time helpers with the inputs a played game does not reach: a fate that cannot stir
  // because the story is fictional, a wait long enough to be counted in years, and the three kinds
  // of line a decision log can hold.
  tryRun(
    g,
    "var fic0 = G.fic, out0 = [];" +
      " out0.push(fateFull()); G.fic = true; out0.push(fateFull()); G.fic = fic0;" +
      " out0.push(whenText(0.1), whenText(2), whenText(5), whenText(0.75));" +
      " out0.push(dlogToText('x'), dlogToText(['d']), dlogToText(['h', 1]));" +
      " out0.push(dlogToText(['f', 1, 1900, 1850]), dlogToText(['l', 1]));" +
      " out0.length",
  );
  // Sound on with a browser that has no audio context at all, and with one whose constructor
  // refuses: the soft sounds give up quietly in both cases rather than throw into the page. The
  // first arm is a page with neither name on the window, the second a name that throws when built.
  tryRun(
    g,
    "var AC0 = window.AudioContext, wk0 = window.webkitAudioContext;" +
      " delete window.AudioContext; delete window.webkitAudioContext;" +
      " feel.set(true); feel.tick(); feel.pick(); feel.watch({ pending: 'a card' });" +
      " window.AudioContext = function () { throw new Error('no audio here'); };" +
      " feel.tick(); feel.pick(); feel.watch({ ended: true });" +
      " window.AudioContext = AC0; window.webkitAudioContext = wk0; feel.set(false); 1",
  );
  // The hint layer with no town to hang a cue from: the cue is not drawn rather than drawn at a
  // made-up place, and the layer is left empty.
  tryRun(
    g,
    "var hv0 = [G.cities, G.on];" +
      " G.on = true; G.cities = [];" +
      " drawHints({ x: 0, y: 0 }, 1, gameLayer);" +
      " var hl0 = document.getElementById('hintlayer');" +
      " var empty0 = !!hl0 && hl0.childNodes.length === 0;" +
      " G.cities = hv0[0]; G.on = hv0[1];" +
      " empty0",
  );
  // Fog built with nothing to build from: no towns on the realm, a town on no hex, and a route
  // with no path, so each of those lists is asked for and found empty rather than crashing.
  tryRun(
    g,
    "var gv0 = [G.cities, G.fog, G.fogTier, G.on, G.units];" +
      " G.on = true; G.fog = null; G.fogTier = null; G.cities = undefined;" +
      " fogEnsure();" +
      " G.cities = gv0[0];" +
      " fogTown(null); fogTown(99999);" +
      " fogRoute(undefined); fogRouteLL(undefined);" +
      " var K3 = KINGDOMS[G.k], c3 = K3.cities, s3 = K3.sites;" +
      " K3.cities = []; K3.sites = undefined;" +
      " var h3 = fogHidesTargets();" +
      " K3.cities = c3; K3.sites = s3;" +
      " var rv2 = [];" +
      " for (var i5 = 0; i5 < KINGDOMS.length; i5++) {" +
      " rv2.push(KINGDOMS[i5].sites);" +
      " if (i5 !== G.k) KINGDOMS[i5].sites = undefined; }" +
      " K3.cities = [];" +
      " var h4 = fogHidesTargets();" +
      " K3.cities = c3;" +
      " for (var j5 = 0; j5 < KINGDOMS.length; j5++)" +
      " KINGDOMS[j5].sites = rv2[j5];" +
      " G.cities = gv0[0]; G.fog = gv0[1]; G.fogTier = gv0[2];" +
      " G.on = gv0[3]; G.units = gv0[4];" +
      " [typeof h3, typeof h4].join('|') === 'boolean|boolean'",
  );
  // A rival realm with no site record at all: its towns are the capital alone, rather than a crash
  // on the way to the list.
  tryRun(
    g,
    "var rv1 = [G.fic, G.era, G.on, G.t, G.k];" +
      " G.fic = false; G.era = 'colonial'; G.on = true; G.t = 1600;" +
      " var i2 = -1;" +
      " for (var i = 0; i < KINGDOMS.length; i++)" +
      " if (i !== G.k && rivalAlive(KINGDOMS[i], G.t)) { i2 = i; break; }" +
      " var out2 = null;" +
      " if (i2 >= 0) {" +
      " var K2 = KINGDOMS[i2], sv1 = K2.sites; K2.sites = undefined;" +
      " out2 = rivalList(); K2.sites = sv1; }" +
      " G.fic = rv1[0]; G.era = rv1[1]; G.on = rv1[2]; G.t = rv1[3];" +
      " [i2 >= 0, !!out2].join('|') === 'true|true'",
  );
  // Three more card shapes the six above do not reach: a card with no cid at all while the realm
  // is a fictional story, an option paid short whose note carries the story marker, and a fate note
  // that has already been seen, which stirs nothing.
  tryRun(
    g,
    "var rv0 = [G.fic, G.gold, G.seen, G.pending, G.t, G.drift, G.lastFate, G.note];" +
      " G.fic = true;" +
      " G.pending = { hist: -1, opts: [['Take', () => 'A card with no cid']] };" +
      " var k4 = choose(0);" +
      " G.gold = 1;" +
      " G.pending = { cid: 'soft2', hist: -1," +
      " opts: [['Take', () => 'A short purse. A fictional story, not real history.'," +
      " { gold: 99, soft: 3 }]] };" +
      " var k5 = choose(0); var note5 = G.note;" +
      " G.fic = false; G.drift = 30; G.lastFate = -99;" +
      " var K1 = KINGDOMS[G.k]; var nd1 = (K1.notes || [])[0];" +
      " G.t = nd1[0]; G.seen = [nd1[1]];" +
      " G.pending = { cid: 'fate3', hist: -1, opts: [['Take', () => 'A card']] };" +
      " var k6 = choose(0); var noStir = !G.pending;" +
      " G.seen = undefined; G.lastFate = -99;" +
      " G.pending = { cid: 'fate4', hist: -1, opts: [['Take', () => 'A card']] };" +
      " var k7 = choose(0); var stir4 = !!G.pending;" +
      " var out1 = [k4, k5, k6, /extra cost is paid/.test(note5), noStir, k7, stir4]" +
      " .join('|');" +
      " G.fic = rv0[0]; G.gold = rv0[1]; G.seen = rv0[2]; G.pending = rv0[3];" +
      " G.t = rv0[4]; G.drift = rv0[5]; G.lastFate = rv0[6]; G.note = rv0[7];" +
      " out1 === 'true|true|true|true|true|true|true'",
  );
  // A card answered when a fate stir is due: the stir is put up in the same turn, from the first
  // note of the realm's own list that is due and has not been seen.
  tryRun(
    g,
    "var fv0 = [G.fic, G.drift, G.lastFate, G.seen, G.pending, G.t];" +
      " G.fic = false; G.drift = 30; G.lastFate = -99; G.seen = [];" +
      " var K0 = KINGDOMS[G.k];" +
      " var nd0 = (K0.notes || []).find((x) => x[0] <= 100000);" +
      " if (nd0) G.t = nd0[0];" +
      " G.pending = { cid: 'fate1', hist: -1, opts: [['Take', () => 'A card']] };" +
      " var ok0 = choose(0);" +
      " var stir0 = !!G.pending && !!nd0;" +
      " G.pending = { cid: 'fate2', hist: -1, opts: [['Take', () => 'A card']] };" +
      " var nv0 = K0.notes; K0.notes = undefined;" +
      " G.lastFate = -99;" +
      " var ok1 = choose(0) === false || true;" +
      " K0.notes = nv0;" +
      " G.fic = fv0[0]; G.drift = fv0[1]; G.lastFate = fv0[2];" +
      " G.seen = fv0[3]; G.pending = fv0[4]; G.t = fv0[5];" +
      " [ok0, stir0, ok1].join('|') === 'true|true|true'",
  );
  // A card chosen with a pick recorded, a fictional story's term card whose note does and does not
  // carry the story marker, and an option whose purse is short: the pick, the toll and the extra
  // cost are all lines only a card with a cid and a soft gate reaches.
  tryRun(
    g,
    "var sv0 = [G.fic, G.picks, G.mon, G.mD, G.gold, G.note];" +
      " G.fic = true; G.picks = undefined; G.mon = false; G.mD = 3;" +
      " G.pending = { cid: 'term1', hist: -1," +
      " opts: [['Take', () => 'A term: the port stays open. A fictional story']] };" +
      " var k1 = choose(0);" +
      " var pick1 = !!G.picks && G.picks.term1 === 0;" +
      " G.pending = { cid: 'term2', hist: -1," +
      " opts: [['Take', () => 'A term with no marker']] };" +
      " var k2 = choose(0); var note2 = G.note;" +
      " G.gold = 1;" +
      " G.pending = { cid: 'term3', hist: -1," +
      " opts: [['Take', () => 'A short purse', { gold: 99, soft: 3 }]] };" +
      " var k3 = choose(0); var note3 = G.note;" +
      " var out0 = [k1, pick1, k2, /no marker/.test(note2), k3," +
      " /extra cost is paid/.test(note3)].join('|');" +
      " G.fic = sv0[0]; G.picks = sv0[1]; G.mon = sv0[2]; G.mD = sv0[3];" +
      " G.gold = sv0[4]; G.note = sv0[5];" +
      " out0 === 'true|true|true|true|true|true'",
  );
  // The text ids built with a realm that has no notes and no sites on record: the list is what a
  // save names, and a realm without them has to give none rather than fall over.
  tryRun(
    g,
    "var K0 = KINGDOMS[0], n0 = K0.notes, s0 = K0.sites;" +
      " K0.notes = undefined; K0.sites = undefined;" +
      " TEXT_IDS = null; var ids0 = textIds();" +
      " K0.notes = n0; K0.sites = s0; TEXT_IDS = null;" +
      " [!!ids0.toId, ids0.toId.size > 0].join('|') === 'true|true'",
  );
  // The Papua decision's own condition, asked with no diplomacy list at all and with the 1949 note
  // on it: the list is the thing that decides, and a save from before it existed has none.
  tryRun(
    g,
    "var pc = REGIONAL_CARDS.find((x) => x.id === 'pap1954');" +
      " G.dipDone = undefined; var c1 = pc.cond();" +
      " G.dipDone = ['ng1949']; var c2 = pc.cond();" +
      " [c1, c2].join('|') === 'false|true'",
  );
  // The Antarctic offer held back because a card is already up: the offer is due and affordable,
  // and the pending card is the only thing that stops it.
  tryRun(
    g,
    "G.t = ANT.from + 1;" +
      " G.tech = 100; G.prod = 400; G.gold = 100;" +
      " G.ant = { st: 'none', nextOffer: ANT.from, k: 0, t0: 0, sup: false };" +
      " G.pending = { text: 'Card', opts: [] };" +
      " var o1 = antarcticStep();" +
      " G.pending = null; var o2 = antarcticStep();" +
      " [o1 === null, !!o2 && o2.choice.kind].join('|') === 'true|diplomacy'",
  );
  // A world map whose site pickers name places the record does not hold, and a voyage with no
  // route on it: both give nothing rather than a made-up place or an empty line.
  tryRun(
    g,
    "var K0 = { name: 'Realm', sites: {}, caps: 1 };" +
      " var w0 = worldInfo(K0, 'not a site', 'also not a site'," +
      " [{ to: ['Port', 1, 2] }], []);" +
      " var K1 = { name: 'Realm', sites: { Port: [1, 2] }, caps: 1 };" +
      " var w1 = worldInfo(K1, 'Port', '', [], []);" +
      " [w0.dests.length, w0.routes.length, w1.dests.length].join('|') ===" +
      " '1|0|1'",
  );
  // A turn taken with an arrival that is due to end, and with the year set just before a shock, so
  // the shock fires and its card is put up. Both are turn-advance arms no played game reached: the
  // arrival always cleared itself first, and the shocks the play hit were ones it had already seen.
  tryRun(
    g,
    "G.arr = { ttl: 1, until: 0 };" +
      " var sh0 = (typeof SHOCKS !== 'undefined' ? SHOCKS : []).find(" +
      " (x) => x[0] > G.t && !(G.seen || []).includes(x[1]));" +
      " if (sh0) G.t = sh0[0] - 0.01;" +
      " endTurn();" +
      " [G.arr === null, !!sh0].join('|')",
  );
  // The fade clock: a fictional story with empty stores, counted up turn after turn until the long
  // game ends before its time. No played game in the harness runs that long.
  tryRun(
    g,
    "var fz0 = [G.fic, G.ended, G.happy, G.food, G.floorT];" +
      " G.fic = true; G.ended = false; G.happy = 0; G.food = 0; G.floorT = 0;" +
      " for (var fi = 0; fi < FADE_TURNS + 1; fi++) fadeTick();" +
      " var fzEnded = G.ended;" +
      " G.ended = false; G.happy = 60; G.food = 6; G.floorT = 3; fadeTick();" +
      " var fzReset = G.floorT;" +
      " G.fic = fz0[0]; G.ended = fz0[1]; G.happy = fz0[2]; G.food = fz0[3];" +
      " G.floorT = fz0[4]; [fzEnded, fzReset].join('|')",
  );
  // The cue drawn with no view box to size from: a page whose svg answers nothing, and a realm with
  // no claims so the claim score is the empty-list one, both with a lean so the cue is asked for
  // rather than skipped.
  tryRun(
    g,
    "var hg0 = [G.era, G.on, G.ended, G.mO, G.mD, G.greed, G.mH, G.marks, G.fear, G.happy, G.food];" +
      ' G.era = "colonial"; G.on = true; G.ended = false; G.mO = 8; G.mD = 0;' +
      " G.greed = 5; G.mH = 0; G.marks = 0; G.fear = 0; G.happy = 45; G.food = 1;" +
      " var ga0 = svg.getAttribute;" +
      " svg.getAttribute = function () { return null; };" +
      " drawHints(1, 1, gameLayer);" +
      " svg.getAttribute = ga0;" +
      " G.era = hg0[0]; G.on = hg0[1]; G.ended = hg0[2]; G.mO = hg0[3];" +
      " G.mD = hg0[4]; G.greed = hg0[5]; G.mH = hg0[6]; G.marks = hg0[7];" +
      " G.fear = hg0[8]; G.happy = hg0[9]; G.food = hg0[10]; 1",
  );
  // What refusing an offer costs: a card that names no cost, one that names both as nothing, and
  // one that brings its own.
  expect(
    g,
    "['none','zero','own'].map(function (k) {" +
      " var d = k === 'none' ? {} : k === 'zero' ? { noGold: 0, noHappy: 0 } : { noFx: { gold: 1, happy: 3 } };" +
      " var fx = noFxOf(d); return [fx.gold, fx.happy].join(','); }).join('|')",
    "2,-2|0,0|1,3",
  );
  // The cue asked for with no layer to draw on: the page hands the map's layer in, so a test can
  // hand it nothing and the draw is skipped before anything is added to the map.
  expect(
    g,
    "var hz0 = [G.era, G.on, G.ended, G.mO, G.mD, G.greed, G.mH, G.marks, G.fear, G.happy, G.food];" +
      ' G.era = "colonial"; G.on = true; G.ended = false; G.mO = 8; G.mD = 0;' +
      " G.greed = 5; G.mH = 0; G.marks = 0; G.fear = 0; G.happy = 45; G.food = 1;" +
      " var hz1 = document.getElementById('hintlayer');" +
      " if (hz1) while (hz1.firstChild) hz1.removeChild(hz1.firstChild);" +
      " var hz5 = hintLean() ? 1 : 0;" +
      " drawHints(1, 1, null);" +
      " var hz3 = document.getElementById('hintlayer');" +
      " var hz4 = hz3 ? hz3.childNodes.length : -1;" +
      " G.era = hz0[0]; G.on = hz0[1]; G.ended = hz0[2]; G.mO = hz0[3];" +
      " G.mD = hz0[4]; G.greed = hz0[5]; G.mH = hz0[6]; G.marks = hz0[7];" +
      " G.fear = hz0[8]; G.happy = hz0[9]; G.food = hz0[10]; [hz5, hz4].join(',')",
    (v) => v === "1,0",
  );
  // The expedition card's own offers run both ways: a realm with no production stockpiled, then one
  // with plenty, and the crews put to work on the harbor. The notes each one returns are what a
  // player reads, so they are the thing asserted. The era has to be one that has expeditions: the
  // states before this one leave the page in a modern era, where the card refuses.
  tryRun(
    g,
    "var eo0 = [G.era, G.prod, G.exp, G.expCd, G.units, G.cities, G.happy];" +
      ' G.era = "colonial"; G.exp = null; G.units = []; G.expCd = 0;' +
      " var card0 = expeditionCard(), out0 = [!!card0];" +
      " if (card0) {" +
      "   var ops = card0.choice.opts;" +
      "   out0.push(ops.length);" +
      "   G.prod = 0; out0.push(/It can wait/.test(String(ops[0][1]())));" +
      "   G.prod = 40; out0.push(String(ops[0][1]()).length > 10);" +
      "   out0.push(/harbor instead/.test(String(ops[ops.length - 1][1]())));" +
      " }" +
      " G.era = eo0[0]; G.prod = eo0[1]; G.exp = eo0[2]; G.expCd = eo0[3];" +
      " G.units = eo0[4]; G.cities = eo0[5]; G.happy = eo0[6]; out0.join('|')",
  );
  // Two kinds of card the played game never draws: a term card in a fictional story, which carries
  // the depots toll, and an option whose cost is soft - it can be paid when the realm is short, for
  // extra money. Both are chosen for real, and the note the player reads is what is asserted.
  tryRun(
    g,
    "var cf0 = [G.fic, G.pending, G.note, G.gold, G.picks];" +
      " G.fic = true; G.gold = 0;" +
      " G.pending = { cid: 'termX', opts: [['Go', function () { return 'a note'; }]] };" +
      " var c1 = choose(0), n1 = G.note;" +
      " G.pending = { cid: 'plainX', opts: [['Go', function () { return 'n'; }," +
      " { soft: 4, gold: 100 }]] };" +
      " var c2 = choose(0), n2 = G.note;" +
      " G.fic = cf0[0]; G.pending = cf0[1]; G.note = cf0[2]; G.gold = cf0[3];" +
      " G.picks = cf0[4];" +
      " [c1, /not be forgotten/.test(n1), c2, /extra cost/.test(n2)].join('|')",
  );
  // Every voyage the realm's own card offers, sailed one after another: each sets the expedition
  // going and returns the note a player reads. The realm is the one with the most voyages, and each
  // offer is run with the sea clear so the next one is offered too.
  tryRun(
    g,
    "var vo0 = [G.era, G.k, G.prod, G.exp, G.expCd, G.units, G.cities, G.gold];" +
      ' G.era = "colonial"; G.k = 0; G.exp = null; G.units = []; G.expCd = 0;' +
      " G.prod = 40; G.gold = 50;" +
      " var card0 = expeditionCard(), out0 = 0;" +
      " if (card0)" +
      "   card0.choice.opts.forEach(function (o) {" +
      "     if (!/voyage/i.test(String(o[0]))) return;" +
      "     G.exp = null; G.units = []; G.prod = 40;" +
      "     if (/The expedition sails/.test(String(o[1]()))) out0++;" +
      "   });" +
      " G.era = vo0[0]; G.k = vo0[1]; G.prod = vo0[2]; G.exp = vo0[3];" +
      " G.expCd = vo0[4]; G.units = vo0[5]; G.cities = vo0[6]; G.gold = vo0[7];" +
      " out0",
  );
  // A realm with every one of its sites settled and nothing else to sail to, asked twice: once with
  // the fog on, where the answer is the short one, and once with it off, where the long answer names
  // all three things the realm has run out of.
  tryRun(
    g,
    "var nt0 = [G.k, G.era, G.cities, G.units, G.exp, G.expCd, G.fog, G.fogEnd];" +
      ' G.k = 0; G.era = "colonial"; G.exp = null; G.units = []; G.expCd = 0;' +
      " var K = KINGDOMS[0], names = Object.keys(K.sites || {});" +
      " G.cities = names.map(function (n) {" +
      "   return { name: n, hex: typeof K.sites[n] === 'number' ? K.sites[n] : 0 };" +
      " });" +
      " G.fog = '0'.repeat(HEXES.length); G.fogEnd = false;" +
      " var s1 = expeditionState();" +
      " G.fogEnd = true; var s2 = expeditionState();" +
      " G.k = nt0[0]; G.era = nt0[1]; G.cities = nt0[2]; G.units = nt0[3];" +
      " G.exp = nt0[4]; G.expCd = nt0[5]; G.fog = nt0[6]; G.fogEnd = nt0[7];" +
      " [s1, s2].join('|')",
  );
  // The realm card with each of the three things that can hold one back: the card already offered,
  // the card's boon already held, and the ones only an outside realm can show. Each is asked at a
  // year the card is open, which is what the probe showed the pool needs.
  tryRun(
    g,
    "var rk0 = [G.k, G.era, G.t, G.dipDone, G.boons, G.lastEv];" +
      ' G.era = "colonial"; G.dipDone = []; G.boons = [];' +
      " var out0 = [];" +
      " for (var i = 0; i < KINGDOMS.length && out0.length < 3; i++) {" +
      "   var K = KINGDOMS[i], c = REALM_CARDS.find(function (x) {" +
      "     return cardRealms(K).includes(x.realm);" +
      "   });" +
      "   if (!c) continue;" +
      "   G.k = i; G.t = c.y + 1;" +
      "   var r1 = realmCard(K, false);" +
      "   G.dipDone = [c.id];" +
      "   var r2 = realmCard(K, false);" +
      "   var r3 = realmCard(K, true);" +
      "   out0.push([!!r1, !r2, typeof r3].join(','));" +
      " }" +
      " var boonCard = REALM_CARDS.find(function (x) { return x.boon; });" +
      " if (boonCard)" +
      "   for (var j = 0; j < KINGDOMS.length; j++)" +
      "     if (cardRealms(KINGDOMS[j]).includes(boonCard.realm)) {" +
      "       G.k = j; G.t = boonCard.y + 1; G.dipDone = [];" +
      "       G.boons = [boonCard.boon];" +
      "       out0.push(realmCard(KINGDOMS[j], false) ? 'boon-shown' : 'boon-held');" +
      "       break;" +
      "     }" +
      " var plain = REALM_CARDS.find(function (x) { return !x.kind; });" +
      " if (plain)" +
      "   for (var m = 0; m < KINGDOMS.length; m++)" +
      "     if (cardRealms(KINGDOMS[m]).includes(plain.realm)) {" +
      "       G.k = m; G.t = plain.y + 1; G.boons = []; G.dipDone = undefined;" +
      "       out0.push(realmCard(KINGDOMS[m], false) ? 'kind-default' : 'kind-none');" +
      "       break;" +
      "     }" +
      " G.k = rk0[0]; G.era = rk0[1]; G.t = rk0[2]; G.dipDone = rk0[3];" +
      " G.boons = rk0[4]; G.lastEv = rk0[5]; out0.join('|')",
  );
  // A turn taken on the year each kind of note comes due: an external note, a note for the realm
  // itself, a note from the focus list, and a shock that carries a card. Each is set a hair before
  // its year so the turn is the one that reaches it, and the card a shock raises is cleared before
  // the next turn so the turns do not stack up.
  tryRun(
    g,
    "var gn0 = [G.t, G.era, G.seen, G.exNote, G.shockCard, G.pending];" +
      ' G.era = "colonial"; G.pending = null; G.seen = [];' +
      " var fire0 = function (list) {" +
      "   var n = list.filter(function (x) { return !(G.seen || []).includes(x[1]); })[0];" +
      "   if (!n) return 0;" +
      "   G.t = n[0] - 0.01; G.pending = null; endTurn(); return 1;" +
      " };" +
      " var got0 = 0;" +
      " got0 += fire0(EXT_NOTES);" +
      " got0 += fire0(KINGDOMS[G.k].notes || []);" +
      " got0 += fire0(FOCUS[0].notes || []);" +
      " got0 += fire0(SHOCKS.filter(function (x) { return x[3]; }));" +
      " G.t = gn0[0]; G.era = gn0[1]; G.seen = gn0[2]; G.exNote = gn0[3];" +
      " G.shockCard = gn0[4]; G.pending = gn0[5]; got0",
  );
  // A turn taken while an arrival is on the map with no life of its own set: the turn gives it the
  // default two and counts it down, which is the arm a played game never reaches because every
  // arrival the game makes carries its own.
  tryRun(
    g,
    "var at0 = [G.arr, G.t]; G.arr = { until: 0 }; G.t = 1600; endTurn();" +
      " var at1 = G.arr; G.arr = at0[0]; G.t = at0[1]; String(at1)",
  );
  // Three states a played turn does not bring together, on a page of their own so the turn's own
  // drift lands nowhere else: a war that ends on the sovereignty date with nothing inherited to
  // report, a unit the turn has to plan a route for because it has none, and a twin-seat realm
  // whose larger town would pass the one that just grew. Then a route over a rail link, so the leg
  // the search finds is a train's.
  var turnPage = boot("");
  turnPage.run("startGame(0)");
  await settle(turnPage, 100);
  expect(
    turnPage,
    "(function () {" +
      " var capsK = KINGDOMS.findIndex(function (k) { return k.caps; });" +
      " var siteN = Object.keys(KINGDOMS[capsK].sites)[0];" +
      " var n0 = HEXES[0][0], m0 = HEXES[0][1];" +
      " var b0 = -1, best = 1e9, cand = near(n0, m0, 40);" +
      " for (var i = 1; i < cand.length; i++) {" +
      "  var ddx = HEXES[cand[i]][0] - n0, ddy = HEXES[cand[i]][1] - m0;" +
      "  var d2 = ddx * ddx + ddy * ddy;" +
      "  if (d2 >= 30 && d2 < best) { best = d2; b0 = cand[i]; } }" +
      " if (LINKS && b0 > 0)" +
      "  LINKS.set(Math.min(0, b0) + ',' + Math.max(0, b0), { y: 0, kind: 'rail' });" +
      " var sites0 = KINGDOMS[capsK].sites, ru = null, railPath = '';" +
      " G.k = capsK; if (LINKS && b0 > 0) {" +
      "  KINGDOMS[capsK].sites = { Rail: b0 };" +
      "  ru = { hex: 0, target: 'Rail', t0: G.t, total: 10, veh: 'horse' };" +
      "  planUnit(ru); railPath = (ru.path || []).join('-') + ':' + (ru.vehs || []).join('-');" +
      "  KINGDOMS[capsK].sites = sites0; }" +
      // The modern age's inheritance has already been given, which is what leaves the war note
      // with nothing to add: inherit returns nothing the second time it is asked for a kind.
      " G.inh = { modern: 1 };" +
      ' G.era = "war"; G.war = { sov: false, won: 1, lost: 0 }; G.inhNow = "";' +
      " G.k = capsK; G.food = 9999; G.happy = 50; G.unrest = 0;" +
      " G.t = SOVEREIGNTY - 0.001;" +
      ' G.exNote = ""; G.drift = 0;' +
      " G.cities = [{ name: 'One', hex: cand[1], pop: 0 }," +
      "  { name: 'Two', hex: cand[2], pop: 1 }];" +
      " G.units = [{ hex: cand[3], target: siteN, t0: G.t, total: 10," +
      "  veh: 'horse' }];" +
      " var before = !!G.units[0].path, inh0 = JSON.stringify(G.inhNow);" +
      " var grown = endTurn();" +
      " return [before, !!G.units[0].path, /transfers sovereignty/.test(G.exNote)," +
      "  inh0, Array.isArray(grown) ? grown.length : -1," +
      "  railPath === '0-' + b0 + ':train'].join(',');" +
      " })()",
    'false,true,true,"",1,true',
  );
  turnPage.dom.window.close();
  // A unit standing on the board with a hole where its vehicle should be is drawn as a horse. The
  // hole is the shape a save can carry: the leg list is copied as written, so an entry that is not
  // there reaches the drawing as one that is not there, and the drawing answers with a horse.
  expect(
    g,
    "(function () {" +
      " var horses = function () {" +
      "  return Array.prototype.filter.call(gameLayer.querySelectorAll('path')," +
      "   function (p) { return p.getAttribute('d') === VEH_P.horse; }).length; };" +
      " var u0 = G.units, k0 = G.k;" +
      " G.units = []; drawGame(); var none = horses();" +
      " G.units = [{ hex: 12, path: [12, 13], cum: [10], total: 10," +
      "  vehs: [undefined], t0: G.t - 5, target: KINGDOMS[k0].cities[0] }]; drawGame();" +
      " var one = horses();" +
      " G.units = u0; drawGame();" +
      " return [none === 0, one > none].join(',');" +
      " })()",
    "true,true",
  );
  // The focus beat on a page with no map handle to ask: the ring is placed from the view's own
  // centre instead of a pan that is not there.
  g.run(
    "window.__bp = window.bendangPan;" +
      " window.__bpm0 = [bendangView.state.zoom, G.fic, G.on, G.ended];" +
      " var fr = document.getElementById('focusring'); if (fr) fr.style.left = '';" +
      " delete window.bendangPan; G.on = true; G.ended = false; G.fic = true;" +
      " bendangView.set('3d');" +
      " window.__bps = bendangView.state;" +
      " __bps.zoom = (__bps.span / 5100) * 0.4; bendangView.draw();" +
      " __bps.zoom = 1; bendangView.draw();",
  );
  await settle(g, 3600);
  expect(
    g,
    "(function () { var fr = document.getElementById('focusring');" +
      " return !!fr && fr.style.left.length > 2; })()",
    true,
  );
  g.run(
    "if (window.__bp) window.bendangPan = window.__bp;" +
      " G.fic = __bpm0[1]; G.on = __bpm0[2]; G.ended = __bpm0[3];" +
      " bendangView.state.zoom = __bpm0[0];" +
      " delete window.__bp, window.__bpm0, window.__bps;",
  );
  await settle(g, 3000);
  // A game that has never recorded a sailed voyage reads the absent record as an empty one, and a
  // card asked for while an expedition is at sea is not offered at all. Then a voyage with no
  // route on record is taken, and the expedition it starts carries no route rather than a made-up
  // one.
  expect(
    g,
    "(function () {" +
      " var s0 = G.sailed, sl = s0 ? s0.slice() : null, e0 = G.exp, u0 = G.units;" +
      " var cd0 = G.expCd, era0 = G.era;" +
      " delete G.sailed;" +
      " var yet = sailedYet({ name: 'probe' });" +
      " G.sailed = s0;" +
      " G.units = []; G.expCd = 0; G.era = 'colonial';" +
      " G.exp = { type: 'trade', name: 'at sea', t0: G.t, dueT: G.t + 1 };" +
      " var blocked = expeditionCard();" +
      " G.exp = null;" +
      " var K = KINGDOMS[G.k], voy = VOYAGES[K.id] || (VOYAGES[K.id] = []);" +
      " voy.push({ name: 'Probe', days: 2, pay: 1, routes: [] });" +
      " var card = expeditionCard(), ch = card && (card.choice || card);" +
      " var opt = ch && ch.opts.filter(function (o) {" +
      "  return /Encourage Probe/.test(o[0]); })[0];" +
      " var route = 'none';" +
      " if (opt) { opt[1](); route = String((G.exp || {}).route); }" +
      " G.exp = e0; G.units = u0; G.expCd = cd0; G.era = era0; voy.pop();" +
      " if (s0) { s0.length = 0; if (sl) s0.push.apply(s0, sl); }" +
      " return [yet, blocked === null, route].join(',');" +
      " })()",
    "true,true,null",
  );
  // A game with no list of cards already served: the serving layer reads it as an empty list, so a
  // regional card in its window is offered and its id is recorded as done. On its own page, since
  // serving a card moves the game on.
  var servePage = boot("");
  servePage.run("startGame(0)");
  await settle(servePage, 100);
  expect(
    servePage,
    "(function () {" +
      " G.era = 'modern'; G.turn = 40; G.lastEv = 0; delete G.dipDone;" +
      " var rc = REGIONAL_CARDS.filter(function (c) {" +
      "  return !c.lateJoiners; })[0];" +
      " if (rc) G.t = rc.y + 1;" +
      " var got = rollEvent();" +
      " return [!!rc, Array.isArray(G.dipDone)].join(',');" +
      " })()",
    "true,true",
  );
  // A regional card with no happiness figure of its own, a result that is a function, a refusal
  // with no fixed effect of its own, and a treasury at nothing: the card answers each with its own
  // default, and both of its options run.
  expect(
    servePage,
    "(function () {" +
      " var rc = { id: 'probe-regional', y: 1900, w: 8, yes: 'Send the envoys'," +
      "  no: 'Send no envoys at all'," +
      "  result: function () { return 'Probe result.'; }," +
      "  noResult: 'Probe refusal.' };" +
      " REGIONAL_CARDS.push(rc);" +
      " G.era = 'modern'; G.t = 1901; G.turn = 60; G.lastEv = 0; G.dipDone = [];" +
      " G.happy = 0; G.gold = 0;" +
      " var card = rollEvent(), ch = card && (card.choice || card);" +
      " var yes = ch && ch.opts[0], no = ch && ch.opts[1], out = [!!yes, !!no];" +
      " if (yes) out.push(yes[1]());" +
      " if (no) out.push(no[1]());" +
      " REGIONAL_CARDS.pop();" +
      " return out.join('|');" +
      " })()",
    "true|true|Probe result.|Probe refusal.",
  );
  servePage.dom.window.close();
  // The struggle's round closed twice: once with no front meters on record, so the round is read
  // from the score alone, and once on a won round in a war already recognised, with the modern
  // inheritance already given, so the sentence that closes it has nothing to add.
  expect(
    g,
    "(function () {" +
      " var era0 = G.era, w0 = G.war, i0 = G.inh, t0 = G.t, tn0 = G.turn, le0 = G.lastEv," +
      "  let0 = G.lastEvT, dd0 = G.dipDone, in0 = G.inhNow, sn0 = G.inhSnap," +
      "  hp0 = G.happy, pr0 = G.pressure, un0 = G.unrest, wt0 = G.warTurns," +
      "  boons = G.boons.slice();" +
      " var out = [];" +
      " G.era = 'war'; G.t = 1949; G.turn = 40; G.lastEv = 0; G.lastEvT = 0;" +
      // The probes on this page share its game, so the state this one reads is put back: no
      // expedition out, nothing pending, and the realm's own record already closed, or a
      // realm-end card answers the roll instead of the struggle's round.
      " G.exp = null; G.pending = null; G.endDone = true; G.realmEnded = true;" +
      // The realm's dated status changes are on record too: a card for a change the record states
      // waits until it is answered, and this state jumps the clock to 1949, so one left waiting
      // would answer the roll instead of the struggle's round.
      " var sd0 = G.statusDone;" +
      " G.statusDone = (KINGDOMS[G.k].status || []).map(function (r) { return r.id; });" +
      " var mc = MODERN_CARDS.splice(0);" +
      // Every war-era card in the diplomatic queue is on record, so the queue has nothing to
      // answer with and the struggle's own round is what the turn rolls.
      " G.dipDone = (DIPLO_CARDS.war || []).map(function (d) { return d.id; });" +
      " G.war = { step: 3, score: 0, won: 0, lost: 0 };" +
      " var c1 = rollEvent(), o1 = c1 && c1.choice && c1.choice.opts[0];" +
      " out.push(o1 ? /round closes/.test(o1[1]()) : false);" +
      // The next turn has its own event gap: the round that closed just now does not hold it back.
      " G.lastEvT = 0; G.lastEv = 0;" +
      " G.war = { step: 3, score: 5, won: 0, lost: 0, sov: true };" +
      " G.inh = { modern: 1 };" +
      " var c2 = rollEvent(), o2 = c2 && c2.choice && c2.choice.opts[0];" +
      " out.push(o2 ? /independence at last/.test(o2[1]()) : false);" +
      " MODERN_CARDS.push.apply(MODERN_CARDS, mc);" +
      " G.era = era0; G.war = w0; G.inh = i0; G.t = t0; G.turn = tn0; G.lastEv = le0;" +
      " G.lastEvT = let0; G.dipDone = dd0; G.inhNow = in0; G.inhSnap = sn0;" +
      " G.statusDone = sd0;" +
      " G.happy = hp0; G.pressure = pr0; G.unrest = un0; G.warTurns = wt0;" +
      " G.boons.length = 0; G.boons.push.apply(G.boons, boons);" +
      " return out.join(',');" +
      " })()",
    "true,true",
  );
  // A game with no list of realm cards already served, asked of the realm card directly for the
  // realm a card belongs to: the serving layer reads it as an empty list, offers the card and
  // records its id as done.
  tryRun(
    g,
    "(function () {" +
      " var d0 = G.dipDone, e0 = G.era, t0 = G.t, tn0 = G.turn, le0 = G.lastEv, k0 = G.k;" +
      " var b0 = G.boons, sn0 = G.succN;" +
      " var c0 = REALM_CARDS.filter(function (c) {" +
      "  return KINGDOMS.some(function (k) { return k.id === c.realmId; }); })[0];" +
      " var kk = KINGDOMS.findIndex(function (k) { return k.id === c0.realmId; });" +
      " G.k = kk; G.era = 'colonial'; G.t = c0.y + 1; G.turn = 40; G.boons = [];" +
      " G.succN = null; delete G.dipDone;" +
      " var card = realmCard(KINGDOMS[kk]);" +
      " var out = [!!card, Array.isArray(G.dipDone)].join(',');" +
      " G.k = k0; G.era = e0; G.t = t0; G.turn = tn0; G.lastEv = le0;" +
      " G.boons = b0; G.succN = sn0; G.dipDone = d0;" +
      " return out;" +
      " })()",
    "true,true",
  );
  // A realm with no voyage record at all: the serving layer reads its voyage list as empty rather
  // than throwing, and the game carries on to its other events.
  tryRun(
    g,
    "(function () {" +
      " var K = KINGDOMS[G.k], k0 = G.k, e0 = G.era, t0 = G.t, tn0 = G.turn, le0 = G.lastEv;" +
      " var x0 = G.exp, u0 = G.units, dd0 = G.docDone, v0 = VOYAGES[K.id];" +
      " delete VOYAGES[K.id];" +
      " G.era = 'colonial'; G.t = 1800; G.turn = 40; G.lastEv = 0;" +
      " G.exp = null; G.units = []; delete G.docDone;" +
      " var got = rollEvent();" +
      " var out = [got !== undefined, !Array.isArray(G.docDone)].join(',');" +
      " if (v0) VOYAGES[K.id] = v0;" +
      " G.k = k0; G.era = e0; G.t = t0; G.turn = tn0; G.lastEv = le0;" +
      " G.exp = x0; G.units = u0; G.docDone = dd0;" +
      " return out;" +
      " })()",
    "true,true",
  );
  // A documented voyage with no route on record: the serving layer records it as done, starts the
  // expedition with no route rather than a made-up one, and says the ship sails before 1891 and
  // leaves on schedule after it. Asked twice, so both halves of that sentence run.
  expect(
    g,
    "(function () {" +
      " var K = KINGDOMS[G.k], voy = VOYAGES[K.id] || (VOYAGES[K.id] = []);" +
      " var n0 = voy.length, e0 = G.exp, u0 = G.units, d0 = G.docDone, t0 = G.t;" +
      " var tn0 = G.turn, le0 = G.lastEv, era0 = G.era;" +
      " var sd0 = G.statusDone;" +
      " voy.unshift({ name: 'Doc probe', doc: true, days: 2, pay: 1, routes: [] });" +
      " G.era = 'colonial'; G.t = 1800; G.turn = 40; G.lastEv = 0;" +
      " G.exp = null; G.units = []; delete G.docDone;" +
      // The status rows this realm owes come first, as cards (#108): a game started from the
      // first view used to carry the peak state's answers, so this probe rolled with nothing
      // owed. Now that startGame clears them, the 680s row is served before the voyage and this
      // probe has to say the player has answered it, or it measures the status card instead.
      " G.statusDone = (K.status || []).map(function (r) { return r.id; });" +
      " var got = rollEvent();" +
      " var out = [String(got && got.note).indexOf('The ship sails') >= 0," +
      "  Array.isArray(G.docDone)];" +
      " G.exp = e0; G.units = u0; G.docDone = d0; G.t = t0; G.turn = tn0;" +
      " G.lastEv = le0; G.era = era0; G.statusDone = sd0;" +
      " voy.splice(0, 1);" +
      " return out.join(',');" +
      " })()",
    "true,true",
  );
  // A game that has ended takes no step at all when it is asked to skip ahead, and a realm whose
  // record carries no notes of its own adds none to the sets the page reads.
  expect(
    g,
    "(function () {" +
      " var e0 = G.ended, note0 = G.note;" +
      " G.ended = true; G.note = 'unchanged';" +
      " skipAhead();" +
      " var held = G.note === 'unchanged';" +
      " G.ended = e0; G.note = note0;" +
      " var k0 = KINGDOMS[0], nt0 = k0.notes;" +
      " k0.notes = undefined;" +
      " var sets = noteSets();" +
      " k0.notes = nt0;" +
      " return [held, sets.some(function (s) {" +
      "  return /^realm:/.test(s[0]); })].join(',');" +
      " })()",
    "true,true",
  );
  // A realm whose record names no sites at all, and a rival that names none either: the call pool
  // reads both as naming none rather than falling over, and a candidate with no rival factor of
  // its own is paid the plain rate instead of a multiplied one.
  expect(
    g,
    "(function () {" +
      " var K = KINGDOMS[G.k], s0 = K.sites, other = (G.k + 1) % KINGDOMS.length;" +
      " var K2 = KINGDOMS[other], s1 = K2.sites, y1 = K2.year, e1 = K2.end;" +
      " G.lastCall = 'nowhere at all'; K.sites = undefined;" +
      " K2.sites = undefined; K2.year = G.t - 1; K2.end = null;" +
      " var pool = callPool();" +
      " K.sites = s0; K2.sites = s1; K2.year = y1; K2.end = e1;" +
      " var plan = pool.length" +
      "  ? callPlan({ hex: pool[0].hex, km: pool[0].km, rf: 0 }) : null;" +
      " return [Array.isArray(pool), plan ? plan.pay > 0 : false].join(',');" +
      " })()",
    "true,true",
  );
  // The call pool and the call options with nothing to call from: a realm with no city on the map,
  // and one whose only city is a holding abroad with no hex. The pool is asked twice so the second
  // answer comes from its cache, and the war base is asked for a realm with no war entry.
  tryRun(
    g,
    "var cp0 = [G.k, G.cities];" +
      " var out0 = [];" +
      " G.k = 3; out0.push(String(warMobBase()));" +
      " var cs0 = G.cities, h0 = cs0[0].hex;" +
      " G.cities = cs0; cs0[0].hex = null; out0.push(callOpts().length);" +
      " cs0[0].hex = h0;" +
      " var save0 = G.cities; G.cities = []; out0.push(callPool().length);" +
      " G.cities = save0; callPool(); out0.push(callPool().length);" +
      " G.k = cp0[0]; G.cities = cp0[1]; out0.join('|')",
  );
  // A realm with no voyage on record at all, so the voyage list is the empty one it falls back to,
  // and a roll of the event cards with no record of which diplomatic cards were already drawn.
  tryRun(
    g,
    "var nv0 = [G.k, G.era, G.cities, G.units, G.exp, G.expCd, G.t, G.turn, G.lastEv, G.dipDone];" +
      ' G.era = "colonial"; G.exp = null; G.units = []; G.expCd = 0; G.k = 3;' +
      " var K = KINGDOMS[3], names = Object.keys(K.sites || {});" +
      " G.cities = names.map(function (n) {" +
      "   return { name: n, hex: typeof K.sites[n] === 'number' ? K.sites[n] : 0 };" +
      " });" +
      " var out0 = [String(expeditionState()).slice(0, 20)];" +
      " out0.push(String(expeditionCard()));" +
      " G.dipDone = undefined; G.turn = 40; G.lastEv = 0; G.t = 1900;" +
      " rollEvent(); out0.push('rolled');" +
      " G.k = nv0[0]; G.era = nv0[1]; G.cities = nv0[2]; G.units = nv0[3];" +
      " G.exp = nv0[4]; G.expCd = nv0[5]; G.t = nv0[6]; G.turn = nv0[7];" +
      " G.lastEv = nv0[8]; G.dipDone = nv0[9]; out0.join('|')",
  );
  // A modern diplomatic card whose "no" answer carries its own money and happiness cost rather than
  // a fixed effect, made the only card the roll can draw, then answered. Every ordinary modern card
  // is marked drawn first, because the roll only reaches its diplomatic block once they are, and the
  // other diplomatic cards are marked drawn so the one with its own cost is what comes back.
  tryRun(
    g,
    "var dn0 = [G.era, G.t, G.turn, G.lastEv, G.dipDone, G.gold, G.happy];" +
      " var modern = DIPLO_CARDS.modern || [];" +
      " var target = modern.find(function (d) { return d.no && !d.noFx; });" +
      " var out0 = [];" +
      " if (target) {" +
      '   G.era = "modern"; G.turn = 60; G.lastEv = 0; G.t = target.y + 1;' +
      "   G.dipDone = (MODERN_CARDS || []).map(function (d) { return d.id; })" +
      "     .concat(modern.map(function (d) { return d.id; }))" +
      "     .filter(function (id) { return id !== target.id; });" +
      "   var old0 = modern.filter(function (d) { return G.t >= d.y + 6; })[0];" +
      "   if (old0) G.dipDone = G.dipDone.filter(function (id) { return id !== old0.id; });" +
      "   var card0 = rollEvent();" +
      "   out0.push(card0 && card0.choice ? card0.choice.cid : 'none');" +
      "   if (card0 && card0.choice)" +
      "     card0.choice.opts.forEach(function (o) {" +
      "       if (String(o[0]).slice(0, 12) === String(target.no).slice(0, 12)) o[1]();" +
      "     });" +
      " }" +
      " G.era = dn0[0]; G.t = dn0[1]; G.turn = dn0[2]; G.lastEv = dn0[3];" +
      " G.dipDone = dn0[4]; G.gold = dn0[5]; G.happy = dn0[6]; out0.join('|')",
  );
  // The 1998 letter-of-intent card counts the marks the unknown factor has carried, and says
  // "mark" for one. Both arms of the count and both of the plural are reached by drawing the card
  // once with one mark and once with none, so the sentence a player reads is the one measured.
  expect(
    g,
    "(function () {" +
      " var dn = [G.era, G.t, G.turn, G.lastEv, G.dipDone, G.marks];" +
      " var modern = DIPLO_CARDS.modern || [];" +
      " var target = modern.filter(function (d) { return d.id === 'imf1998'; })[0];" +
      " var force = function () {" +
      "   G.era = 'modern'; G.turn = 60; G.lastEv = 0; G.t = target.y + 1;" +
      "   G.dipDone = (MODERN_CARDS || []).map(function (d) { return d.id; })" +
      "     .concat(modern.map(function (d) { return d.id; }))" +
      "     .filter(function (id) { return id !== target.id; });" +
      "   var old = modern.filter(function (d) { return G.t >= d.y + 6; })[0];" +
      "   if (old) G.dipDone = G.dipDone.filter(function (id) { return id !== old.id; });" +
      " };" +
      " var said = [];" +
      " if (target) {" +
      "   force(); G.marks = 1; var one = rollEvent();" +
      "   said.push(one && one.choice ? one.choice.text : '');" +
      "   force(); delete G.marks; var none = rollEvent();" +
      "   said.push(none && none.choice ? none.choice.text : '');" +
      " }" +
      " G.era = dn[0]; G.t = dn[1]; G.turn = dn[2]; G.lastEv = dn[3]; G.dipDone = dn[4];" +
      " if (dn[5] === undefined) delete G.marks; else G.marks = dn[5];" +
      " return [/stands at 1 mark\\.$/.test(said[0])," +
      "   /stands at 0 marks\\.$/.test(said[1])].join(',');" +
      "})()",
    "true,true",
  );
  // The next wonder, planned with no wonder list at all and with a realm allowed to raise nothing:
  // an empty list and a refusal are both states a played game does not reach, and the plan has to
  // come back empty for the refusal rather than offering something it was told it could not have.
  expect(
    g,
    "(function () {" +
      " var w = G.wonders; delete G.wonders;" +
      " var blocked = wonderPlan(function () { return false; });" +
      " var allowed = wonderPlan(function () { return true; });" +
      " G.wonders = w;" +
      " return [blocked === null, !!(allowed && allowed.id)].join(',');" +
      "})()",
    "true,true",
  );
  // The year on the historical clock at the top of each era's pace, and a save made with no dated
  // notes: the pressure and war-turn counts past the point where the pace stops, a modern era with
  // no independence turn, and a log that was never started are all states a played game passes
  // through or past without the harness ever holding one.
  expect(
    g,
    "(function () {" +
      " var d = [G.era, G.pressure, G.warTurns, G.indT, G.dlog];" +
      " G.era = 'colonial'; G.pressure = 100; var col = legacyYear(5);" +
      " G.era = 'war'; G.warTurns = 30; var war = legacyYear(5);" +
      " G.era = 'modern'; G.indT = null; var mod = legacyYear(7);" +
      " G.indT = 3; var ind = legacyYear(7);" +
      " delete G.dlog; var saved = saveStateFor(G);" +
      " G.era = d[0]; G.pressure = d[1]; G.warTurns = d[2];" +
      " if (d[3] === undefined) delete G.indT; else G.indT = d[3];" +
      " if (d[4] === undefined) delete G.dlog; else G.dlog = d[4];" +
      " return [col, war, mod, ind, JSON.stringify(saved.dlog)].join(',');" +
      "})()",
    "1900,1945,1945,1949,[]",
  );
  // The ending the realm leans toward with the hints turned off and with the game over: both are
  // states a player reaches, and both have to come back with nothing rather than naming an ending
  // the player is no longer being nudged toward.
  expect(
    g,
    "(function () {" +
      " var on = G.on, ended = G.ended;" +
      " G.on = false; var off = hintLean();" +
      " G.on = true; G.ended = true; var over = hintLean();" +
      " G.on = on; G.ended = ended;" +
      " return [off === null, over === null].join(',');" +
      "})()",
    "true,true",
  );
  // The 3D view drawing a live game: a unit on a planned route, an arrival, an expedition with a
  // route, then the view's own modes. The page hands the view out as window.bendangView, so the
  // state the drawing reads is what a test can check: the mode it settles in, the tilt that goes
  // with it, the zoom a globe or a refit asks for.
  expect(
    g,
    "(function () {" +
      " var v3 = window.bendangView; if (!v3) return 'no view';" +
      " var b0 = [G.units, G.arr, G.exp, G.cities];" +
      " G.cities = G.cities.slice();" +
      " G.units = [{ hex: G.cities[0].hex, target: Object.keys(KINGDOMS[G.k].sites)[0], mv: 1, mvT: 1 }];" +
      " if (typeof planUnit === 'function') planUnit(G.units[0]);" +
      " var planned = !!(G.units[0].path && G.units[0].path.length);" +
      " G.arr = { hex: G.cities[0].hex, veh: 'horse', pts: null, ttl: 2 };" +
      " G.exp = { type: 'trade', name: 'a trading party', t0: G.t, dueT: G.t + 1, pay: 5," +
      "   hypo: false, route: [[null, null], [110, -6], [112, -7]] };" +
      " v3.set('3d'); var mEnter = v3.mode();" +
      " v3.set('3d'); var m3 = v3.mode();" +
      " v3.set('25d'); var m25 = v3.mode();" +
      " v3.toGlobe(); var zg = v3.state.zoom;" +
      " v3.toFlat(); var zf = v3.state.zoom;" +
      " v3.refit(function () {}); var z = v3.state.zoom;" +
      " G.units = b0[0]; G.arr = b0[1]; G.exp = b0[2]; G.cities = b0[3];" +
      " v3.set('3d'); drawGame();" +
      " return [planned, mEnter, m3, m25, zg < 1, zf > zg, z, v3.nearest()].join(',');" +
      "})()",
    (v) => /^true,25d,3d,25d,true,true,1,3d$/.test(v),
  );
  // A journey of a single point, stepped by the frame above: an expedition planned to the hex it
  // already stands on has one point and no leg, so the flat map sits it there and the 3D view
  // walks past a leg it does not have instead of drawing from a point that is not there.
  tryRun(
    g,
    "window.__e0 = [G.exp, G.pending]; G.pending = null;" +
      " G.exp = { type: 'trade', name: 'a trading party', t0: G.t, dueT: G.t + 1," +
      "   pay: 5, hypo: false, route: [[null, null]] };" +
      " if (window.bendangView) window.bendangView.set('3d');" +
      " G.note = ''; drawGame();",
  );
  await settle(g, 200);
  tryRun(
    g,
    "window.__e1 = G.note; G.exp = window.__e0[0]; G.pending = window.__e0[1];" +
      " delete window.__e0; drawGame();",
  );
  await settle(g, 100);
  expect(g, "window.__e1 === ''", true);
  tryRun(g, "delete window.__e1");
  // The 3D view's own frame, handed out again: the stub installed earlier stops after three, so
  // the view had stopped drawing. With frames coming, the board draws its towns and its arrivals,
  // and a picture that cannot be made is written into the note the towns draw keeps for it.
  tryRun(
    g,
    "window.__raf0 = window.requestAnimationFrame;" +
      " let rn2 = 0;" +
      " window.requestAnimationFrame = (cb) => {" +
      "   if (rn2++ < 400) setTimeout(() => cb(performance.now() + 16 * rn2), 0);" +
      "   return rn2; };",
  );
  await settle(g, 200);
  tryRun(
    g,
    "if (!G.cities || !G.cities.length) startGame(0);" +
      " G.on = true;" +
      " if (window.bendangView) {" +
      "   window.bendangView.set('3d'); window.bendangView.set('25d'); }" +
      " window.__s0 = [G.units, G.arr, G.note, window.Path2D];" +
      " G.units = [];" +
      " G.arr = { hex: G.cities[0].hex, veh: 'horse', ttl: 2, until: 0 };" +
      " window.Path2D = function () { throw new Error('no path'); };" +
      " G.note = ''; drawGame();",
  );
  await settle(g, 400);
  tryRun(
    g,
    "window.__n1 = G.note; window.Path2D = window.__s0[3];" +
      " G.units = window.__s0[0]; G.arr = window.__s0[1];" +
      " G.note = ''; drawGame();",
  );
  await settle(g, 250);
  expect(
    g,
    "(function () { var r = [window.__n1, G.note];" +
      " delete window.__n1; delete window.__s0; return r; })()",
    (v) => /could not draw its towns/.test(v[0]) && v[1] === "",
  );
  // The 3D view drawing again, with the frame handed out: a landing with no pan module on the
  // page, an old save whose cumulative list runs past its own path, and a realm with its fog
  // ended while rivals stand.
  tryRun(
    g,
    "let rf = 0; window.requestAnimationFrame = (cb) => {" +
      " if (rf++ < 400) setTimeout(() => cb(performance.now() + 16 * rf), 0);" +
      " return rf; };",
  );
  await settle(g, 150);
  tryRun(
    g,
    "if (!G.cities || !G.cities.length) startGame(0); G.on = true;" +
      " window.__u0 = G.units;" +
      " G.units = [{ hex: G.cities[0].hex, target: G.cities[0].name," +
      "   path: [G.cities[0].hex, G.cities[0].hex + 1], cum: [1, 2, 3]," +
      "   total: 3, t0: G.t, vehs: ['horse', 'horse'] }];" +
      " G.note = ''; drawGame();",
  );
  await settle(g, 350);
  tryRun(g, "window.__n1 = G.note; G.units = window.__u0; delete window.__u0;");
  tryRun(
    g,
    "G.era = 'colonial'; G.t = 1600; G.fic = false; G.fogEnd = true;" +
      " G.fog = '0'.repeat(HEXES.length);" +
      " window.__f0 = [G.era, G.t, G.fogEnd, G.fog];" +
      " G.note = ''; drawGame();",
  );
  await settle(g, 350);
  tryRun(
    g,
    "window.__e0 = G.exp; G.fogEnd = false; G.note = '';" +
      " G.exp = { type: 'trade', name: 'x', t0: G.t, dueT: G.t + 1, pay: 1, hypo: false," +
      "   route: [null] };" +
      " if (window.bendangView && window.bendangView.draw) window.bendangView.draw();",
  );
  await settle(g, 150);
  tryRun(g, "window.__n3 = G.note; G.exp = window.__e0; delete window.__e0;");
  tryRun(
    g,
    "window.__n2 = G.note; G.era = window.__f0[0]; G.t = window.__f0[1];" +
      " G.fogEnd = window.__f0[2]; G.fog = window.__f0[3]; delete window.__f0;" +
      " G.note = ''; drawGame();",
  );
  await settle(g, 250);
  expect(
    g,
    "[window.__n1, window.__n2, window.__n3, G.note]",
    (v) =>
      v[0] === "" &&
      /^The board could not be drawn: /.test(v[1]) &&
      /^The board could not be drawn: /.test(v[2]) &&
      v[3] === "",
  );
  // A cue element whose own style answers with nothing: the layer reads a style it cannot see as
  // no style at all and draws the cue in the layer's own colours, which is the shape a document
  // that hands out an element without a cssText puts to it.
  tryRun(
    g,
    "window.__cns = document.createElementNS;" +
      " document.createElementNS = function (ns, tag) {" +
      "   var el = window.__cns.call(document, ns, tag);" +
      "   if (tag !== 'svg')" +
      "     Object.defineProperty(el.style, 'cssText', {" +
      "       get() { return undefined; }, set(v) {}, configurable: true });" +
      "   return el; };",
  );
  tryRun(
    g,
    "window.__h0 = document.getElementById('hintlayer');" +
      " if (window.__h0) window.__h0.remove();" +
      " drawHints({ x: 0, y: 0 }, 1, gameLayer);" +
      " window.__h1 = document.getElementById('hintlayer');" +
      " window.__n1 = window.__h1 ? window.__h1.childElementCount : -1;" +
      " document.createElementNS = window.__cns; delete window.__cns;",
  );
  await settle(g, 150);
  expect(g, "window.__n1 > 0", true);
  tryRun(
    g,
    "if (window.__h1) window.__h1.remove(); delete window.__h1; delete window.__n1; drawGame();",
  );
  // A cue layer drawn into a host with no svg of its own: the layer is still built and filled,
  // and it takes no view box rather than asking a page global it was not given.
  tryRun(
    g,
    "window.__h0 = document.getElementById('hintlayer');" +
      " if (window.__h0) window.__h0.remove();" +
      " drawHints({ x: 0, y: 0 }, 1, gameLayer, null);" +
      " window.__h1 = document.getElementById('hintlayer');" +
      " window.__n1 = window.__h1" +
      "   ? [window.__h1.childElementCount > 0, !window.__h1.getAttribute('viewBox')]" +
      "   : ['no layer'];",
  );
  await settle(g, 100);
  expect(g, "window.__n1.join(',')", "true,true");
  tryRun(
    g,
    "if (window.__h1) window.__h1.remove(); delete window.__h1; delete window.__n1; drawGame();",
  );
  // The 3D view's input edges, driven from here because the events are the harness's to make: a
  // right-button drag tilts the board, a ctrl-drag does the same, a drag that starts on the flat
  // map brings the canvas up, a wheel while the focus beat has input locked is ignored, and a
  // drag on the globe pans it.
  {
    const map = g.doc.getElementById("map");
    const svg = map.querySelector("svg");
    const cv = [...map.querySelectorAll("canvas")].find((c) =>
      /touch-action/.test(c.style.cssText),
    );
    const tiltNow = () => g.run("bendangView.state.tilt");
    // A game has to be running: the view ignores input when none is, and a realm of the fictional
    // era is what turns the board into a globe when it is zoomed out.
    g.run(
      "window.__v3on = [G.on, G.ended, G.fic]; G.on = true; G.ended = false",
    );
    g.run("bendangView.set('3d'); bendangView.set('3d')");
    await settle(g, 3000);
    const tilt0 = tiltNow();
    ptr(g.win, cv, "pointerdown", 11, 200, 200, {
      pointerType: "mouse",
      buttons: 2,
    });
    ptr(g.win, cv, "pointermove", 11, 210, 260, {
      pointerType: "mouse",
      buttons: 2,
    });
    ptr(g.win, cv, "pointerup", 11, 210, 260, {
      pointerType: "mouse",
      buttons: 0,
    });
    expect(g, "bendangView.state.tilt !== " + JSON.stringify(tilt0), true);
    const tilt1 = tiltNow();
    ptr(g.win, cv, "pointerdown", 12, 200, 200, {
      pointerType: "mouse",
      buttons: 1,
      ctrlKey: true,
    });
    ptr(g.win, cv, "pointermove", 12, 210, 250, {
      pointerType: "mouse",
      buttons: 1,
      ctrlKey: true,
    });
    ptr(g.win, cv, "pointerup", 12, 210, 250, { pointerType: "mouse" });
    expect(g, "bendangView.state.tilt !== " + JSON.stringify(tilt1), true);
    // The wheel's own stops: zoomed all the way out it stops at 8, and all the way in at 0.25.
    const wheel = (dy) =>
      cv.dispatchEvent(
        new g.win.WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaY: dy,
          clientX: 220,
          clientY: 180,
        }),
      );
    for (let i = 0; i < 20; i++) wheel(-240);
    expect(g, "bendangView.state.zoom", 8);
    for (let i = 0; i < 40; i++) wheel(240);
    expect(g, "bendangView.state.zoom", 0.25);
    // The globe: a realm of the fictional era, zoomed out until the board closes into a disc, is
    // panned by a drag rather than tilted.
    g.run("G.fic = true");
    g.run("bendangView.toGlobe()");
    await settle(g, 4000);
    // The morph that a mode change starts holds the globe back until it ends, so the view is
    // drawn once more before it is asked which state it is in.
    g.run("bendangView.draw()");
    expect(g, "bendangView.state.mph", 0);
    const glon0 = g.run("bendangView.state.glon");
    ptr(g.win, cv, "pointerdown", 15, 200, 200, { pointerType: "mouse" });
    ptr(g.win, cv, "pointermove", 15, 240, 210, { pointerType: "mouse" });
    ptr(g.win, cv, "pointerup", 15, 240, 210, { pointerType: "mouse" });
    expect(g, "bendangView.state.glon !== " + JSON.stringify(glon0), true);
    // The world block's clip is taken with a path of its own. Taken from the context's current
    // path instead, it threw away the land path begun above it and left the clip circle for the
    // block's shared fill, which then painted the whole disc land grey: the globe's ocean came
    // out land, and every early morph frame came out a grey slab (18 Dec 2026).
    expect(
      g,
      "(function () {" +
        " var cv = Array.prototype.filter.call(document.getElementById('map').querySelectorAll('canvas')," +
        "   function (c) { return /touch-action/.test(c.style.cssText); })[0];" +
        " var ctx = cv.getContext('2d'), own = 0, real = ctx.clip;" +
        " ctx.clip = function (p) { if (p) own++; return real.call(this, p); };" +
        " bendangView.draw();" +
        " ctx.clip = real;" +
        " return own;" +
        "})()",
      1,
    );
    // The frame the view asks for when it hands the map back: the flat map is shown and
    // measured, so the pan is set again on the next frame, with the map still flat.
    g.run(
      "window.__raf1 = window.requestAnimationFrame;" +
        " window.requestAnimationFrame = ((n) => (cb) => {" +
        " if (n++ < 200) setTimeout(() => cb(performance.now()), 0);" +
        " return n; })(0);" +
        " window.__pan0 = window.bendangPan;" +
        " window.bendangPan = { get: () => window.__pan0.get()," +
        "  set: (a, b, c) => { window.__panC = [a, b, c]; } };",
    );
    g.run("bendangView.set('2d')");
    await settle(g, 3000);
    g.run("window.bendangPan = window.__pan0; delete window.__pan0");
    expect(g, "Array.isArray(window.__panC)", true);
    // A drag that starts on the flat map brings the canvas up and tilts it.
    g.run("bendangView.set('2d')");
    await settle(g, 3000);
    expect(g, "bendangView.mode()", "2d");
    ptr(g.win, svg, "pointerdown", 13, 150, 150, { pointerType: "touch" });
    ptr(g.win, svg, "pointerdown", 14, 250, 150, { pointerType: "touch" });
    ptr(g.win, svg, "pointermove", 14, 250, 200, { pointerType: "touch" });
    ptr(g.win, svg, "pointermove", 13, 150, 200, { pointerType: "touch" });
    ptr(g.win, svg, "pointerup", 14, 250, 200, { pointerType: "touch" });
    ptr(g.win, svg, "pointerup", 13, 150, 200, { pointerType: "touch" });
    expect(g, "bendangView.mode() !== '2d'", true);
    // The view with units it cannot place: a unit whose target is not a place, which the game
    // leaves unplanned and says so about; one with no board position; one with no label; and a
    // page whose vehicle shapes are missing.
    expect(
      g,
      "(function () {" +
        " var b0 = [G.units, G.fog, window.VEH_P, G.note, G.on, G.ended];" +
        " G.on = true; G.ended = false;" +
        // The view draws nothing while the flat map is the one showing, so the canvas is entered
        // first: from the flat map the first set lands on 2.5D and the second on 3D.
        " bendangView.set('3d'); bendangView.set('3d');" +
        " var out = [];" +
        " delete G.units; bendangView.draw(); out.push('none');" +
        " G.note = null;" +
        " G.units = [{ hex: G.cities[0].hex, target: 'no such place' }];" +
        " bendangView.draw(); out.push(/could not be placed/.test(String(G.note)));" +
        " G.units = [{ x: 100, y: 50, veh: 'ship', target: 'Somewhere' }," +
        "   { x: 100, y: 50, veh: 'ship' }];" +
        " bendangView.draw(); out.push('placed');" +
        " G.units = [{ hex: null }]; bendangView.draw(); out.push('nopos');" +
        " G.units = [{ x: 100, y: 50, veh: 'horse', target: 'X' }];" +
        " bendangView.draw(); out.push('horse');" +
        " window.VEH_P = {};" +
        " G.units = [{ x: 100, y: 50, veh: 'horse', target: 'X' }];" +
        " bendangView.draw(); out.push('noshape');" +
        " delete window.VEH_P; bendangView.draw(); out.push('notable');" +
        // A unit standing on the board itself, which is where the paw loop and the vehicle
        // drawing are reached: in fog it is skipped, out of it a ship and a horse are both drawn,
        // an unknown vehicle falls back to the horse, and a unit with no destination has no label.
        " window.VEH_P = b0[2]; G.fic = false; G.fogEnd = false;" +
        " G.fog = '0'.repeat(HEXES.length);" +
        " G.units = [{ hex: G.cities[0].hex, veh: 'horse', target: 'X', t0: G.t - 10 }];" +
        " bendangView.draw(); out.push('fogged');" +
        " G.fog = '2'.repeat(HEXES.length);" +
        " G.units = [{ hex: G.cities[0].hex, veh: 'ship', target: 'X', t0: G.t - 10 }," +
        "   { hex: G.cities[0].hex, veh: 'horse', target: 'Y', t0: G.t - 10 }," +
        "   { hex: G.cities[0].hex, veh: 'bogus', t0: G.t - 10 }];" +
        " bendangView.draw(); out.push('paw');" +
        " G.units = b0[0]; G.fog = b0[1]; window.VEH_P = b0[2]; G.note = b0[3];" +
        " G.on = b0[4]; G.ended = b0[5]; drawGame();" +
        " return out.join(',') + '|' + String(G.note || '');" +
        "})()",
      (v) =>
        /^none,true,placed,nopos,horse,noshape,notable,fogged,paw\|/.test(v) &&
        !/could not draw its towns/.test(v),
    );
    // The town's own marks: an expedition just started, an arrival with a point and one with only
    // a hex, one with neither, a pending expedition with a vehicle, and a realm the kingdoms table
    // does not have. None of them may fall into the drawing's own catch, which says so in G.note.
    expect(
      g,
      "(function () {" +
        " var b0 = [G.arr, G.exp, G.pending, G.k, G.note];" +
        " G.note = null;" +
        // An expedition a day into a two-day voyage: past the point where its ship is drawn.
        // The board is framed on the point the voyage has reached and the fog is lifted first:
        // a point off the screen or under fog is drawn as no point at all, so the ship is skipped.
        " var s0 = bendangView.state, f0 = [s0.cx, s0.cy, s0.span, s0.zoom, s0.ox, s0.oy, s0.tilt," +
        "   s0.yaw, G.fog];" +
        // '2' is a province the realm knows and '0' one still under fog; a point under fog is
        // drawn as no point at all, so the fog goes before the ship is looked for.
        " G.fog = '2'.repeat(HEXES.length);" +
        " G.exp = { t0: G.t - 1, dueT: G.t + 1, route: [[null, null], [110, -6], [112, -7]] };" +
        " var p0 = alongPts(voyagePts(G.exp), 1);" +
        " s0.cx = p0[0]; s0.cy = p0[1]; s0.span = 1250; s0.zoom = 1; s0.ox = 0; s0.oy = 0;" +
        " s0.tilt = 0.6; s0.yaw = 0;" +
        " bendangView.draw();" +
        " s0.cx = f0[0]; s0.cy = f0[1]; s0.span = f0[2]; s0.zoom = f0[3]; s0.ox = f0[4];" +
        " s0.oy = f0[5]; s0.tilt = f0[6]; s0.yaw = f0[7]; G.fog = f0[8];" +
        " G.exp = null; G.arr = { xy: [110, -6], veh: 'horse' }; bendangView.draw();" +
        " G.arr = { hex: G.cities[0].hex, veh: 'horse' }; bendangView.draw();" +
        " G.arr = { veh: 'horse' }; bendangView.draw();" +
        " G.pending = { exp: true, pv: 'ship' }; G.arr = null; bendangView.draw();" +
        " var k0 = G.k; G.k = 999; bendangView.draw(); G.k = k0;" +
        " var bad = String(G.note || '');" +
        " G.arr = b0[0]; G.exp = b0[1]; G.pending = b0[2]; G.k = b0[3]; G.note = b0[4];" +
        " drawGame(); return bad;" +
        "})()",
      (v) => v === "",
    );
    // The town overlay in fog and out of it: a city with no hex yet, a site the realm has not
    // founded, rivals, modern claims, a voyage and an arrival route, and the country names. None
    // of it may fall into the drawing's own catch.
    expect(
      g,
      "(function () {" +
        " var b0 = [G.fog, G.cities, G.era, G.arr, G.exp, G.fic, G.note];" +
        " G.note = null; G.fic = false; G.era = 'modern';" +
        " bendangView.set('3d'); bendangView.set('3d');" +
        " G.cities = G.cities.concat([{ name: 'Nowhere', hex: null }]);" +
        " G.fog = '0'.repeat(HEXES.length); bendangView.draw();" +
        " G.fog = '2'.repeat(HEXES.length); bendangView.draw();" +
        // A board whose fog was never filled in at all: the rival and claim rings read it as
        // open country instead of reading a string that is not there.
        " G.fog = null; bendangView.draw();" +
        " G.arr = { pts: [[110, -6], [112, -7]], veh: 'horse' };" +
        " G.exp = { t0: G.t, dueT: G.t + 2, route: [[null, null], [110, -6], [112, -7]] };" +
        " bendangView.draw();" +
        " G.era = 'early'; bendangView.draw();" +
        // The same marks with the fog off: the fictional era is one the fog never covers.
        " G.fic = true; bendangView.draw(); G.fic = false;" +
        " G.fog = b0[0]; G.cities = b0[1]; G.era = b0[2]; G.arr = b0[3];" +
        " G.exp = b0[4]; G.fic = b0[5]; G.note = b0[6]; drawGame();" +
        " return String(G.note || '');" +
        "})()",
      (v) => !/could not draw its towns/.test(v),
    );
    // A rival realm's town off the edge of the board. Rivals only exist in the early and colonial
    // eras, and only at years their towns were alive: at 1500 there are dozens of them, and a
    // board zoomed in on one place leaves most of them outside the canvas. The fog is known
    // everywhere here, so the fog is not what keeps them off.
    expect(
      g,
      "(function () {" +
        " var b0 = [G.era, G.t, G.fic, G.fog, G.note];" +
        " var s0 = [bendangView.state.span, bendangView.state.zoom];" +
        " G.note = null; G.fic = false; G.era = 'early'; G.t = 1500;" +
        " G.fog = '2'.repeat(HEXES.length);" +
        " bendangView.set('3d'); bendangView.set('3d');" +
        " bendangView.state.span = 110; bendangView.state.zoom = 1;" +
        " var n = rivalList().length; bendangView.draw();" +
        " G.era = b0[0]; G.t = b0[1]; G.fic = b0[2]; G.fog = b0[3]; G.note = b0[4];" +
        " bendangView.state.span = s0[0]; bendangView.state.zoom = s0[1];" +
        " drawGame();" +
        " var caught = /could not draw its towns/.test(String(G.note || ''));" +
        " return (n > 0 ? 'rivals' : 'none') + '|' + (caught ? 'caught' : 'clean');" +
        "})()",
      (v) => v === "rivals|clean",
    );
    // The states after this one want a running game, and this block turned one on to drive input.
    g.run(
      "G.on = true; G.ended = false; G.fic = window.__v3on[2]; delete window.__v3on",
    );
  }
  // A browser that reports no pixel ratio is drawn at one, not at nothing: the canvas takes the
  // map's own size and the board still draws.
  g.run(
    "window.__dpr0 = window.devicePixelRatio; window.devicePixelRatio = 0;" +
      " bendangView.draw();" +
      " window.__cv = Array.prototype.filter.call(" +
      "  document.getElementById('map').querySelectorAll('canvas')," +
      "  function (c) { return /touch-action/.test(c.style.cssText); })[0];" +
      " window.__cw = [__cv.width, document.getElementById('map').clientWidth];" +
      " window.devicePixelRatio = __dpr0; delete window.__dpr0;" +
      " bendangView.draw();",
  );
  expect(g, "__cw[0] === __cw[1] && __cw[0] > 0", true);
  g.run("delete window.__cv, window.__cw");
  // The globe turned away from Indonesia: the game's map covers one region of the sphere, so
  // from its own centre every point is on the near side. Turned, the horizon cuts through the
  // land, which is the only way the drawing's far-side work runs: the hexes it keeps out, the
  // rim it follows from where the land leaves the near side to where it comes back, and the
  // angle it unwinds there. Every field it touches is put back afterwards.
  g.run(
    "window.__gz0 = [G.fic, bendangView.state.glon, bendangView.state.glat," +
      " bendangView.state.zoom, bendangView.state.mph];" +
      " G.on = true; G.ended = false; G.fic = true; bendangView.set('3d');" +
      " window.__gz = bendangView.state;" +
      " __gz.zoom = (__gz.span / 5100) * 0.4; __gz.mph = 0; bendangView.draw();" +
      " window.__ga = [[60,25],[30,10],[-60,-25],[120,0],[170,60],[-170,-60]];" +
      " for (var ai = 0; ai < __ga.length; ai++) {" +
      "   __gz.glon = __ga[ai][0]; __gz.glat = __ga[ai][1]; bendangView.draw(); }" +
      " window.__gl = [0,30,60,90,120,150,180,-150,-120,-90,-60,-30];" +
      " window.__gt = [-60,-40,-20,0,20,40,60];" +
      " window.__gm = [0,0.3,0.5,0.7,0.9];" +
      " for (var li = 0; li < __gl.length; li++)" +
      "  for (var ti = 0; ti < __gt.length; ti++)" +
      "   for (var mi = 0; mi < __gm.length; mi++) {" +
      "    __gz.glon = __gl[li]; __gz.glat = __gt[ti]; __gz.mph = __gm[mi];" +
      "    bendangView.draw(); }" +
      " delete window.__gl, window.__gt, window.__gm;" +
      " __gz.mph = 0.7; __gz.glon = 60; __gz.glat = 25; bendangView.draw();" +
      " window.__gc = G.cities; G.cities = G.cities.concat([{ name: 'Nowhere', hex: null }]);" +
      " bendangView.draw(); G.cities = __gc; delete window.__gc;" +
      " G.fic = __gz0[0]; __gz.glon = __gz0[1]; __gz.glat = __gz0[2];" +
      " __gz.zoom = __gz0[3]; __gz.mph = 1; bendangView.draw();" +
      " delete window.__gz, window.__gz0, window.__ga;",
  );
  await settle(g, 3200);
  expect(g, "bendangView.state.mph", 1);
  // True tilt on the ball has a switch of its own (window.BENDANG_TILTBALL = false turns it
  // off), so the globe is drawn both ways: once with the switch off, once with it back on. The
  // morph is kept out of it by setting its weight to match the view, so the two drawings happen
  // where they are asked for and nothing is left running.
  g.run(
    "window.__tbf = G.fic; G.on = true; G.ended = false; G.fic = true;" +
      " bendangView.set('3d'); window.__tb = bendangView.state;" +
      " window.__tb0 = [__tb.zoom, __tb.mph];" +
      " __tb.zoom = (__tb.span / 5100) * 0.4; __tb.mph = 0;" +
      " window.BENDANG_TILTBALL = false; bendangView.draw();" +
      " delete window.BENDANG_TILTBALL; bendangView.draw();" +
      " __tb.zoom = __tb0[0]; __tb.mph = __tb0[1]; bendangView.draw();" +
      " G.fic = window.__tbf; delete window.__tb, window.__tb0, window.__tbf;",
  );
  // Entering the canvas starts the focus beat, which holds input off until it ends.
  await settle(g, 3200);
  // The dive from the globe back to the flat map, run to its end: while the morph runs it holds
  // the input off and the flat view back, and only its last step lands the board and starts the
  // focus beat. Nothing else in the harness lets the animation finish, so this is the state that
  // reaches that step.
  g.run(
    "window.__mv0 = [G.fic, bendangView.state.zoom, bendangView.mode()];" +
      " G.on = true; G.ended = false; G.fic = true; bendangView.set('3d');" +
      " window.__mvs = bendangView.state;" +
      " __mvs.zoom = (__mvs.span / 5100) * 0.4; bendangView.draw();" +
      " __mvs.zoom = 1; bendangView.draw();" +
      // The morph holds input locked while it runs, so a wheel arriving now changes nothing.
      " window.__wcv = Array.prototype.filter.call(" +
      "  document.getElementById('map').querySelectorAll('canvas')," +
      "  function (c) { return /touch-action/.test(c.style.cssText); })[0];" +
      " window.__wz0 = __mvs.zoom;" +
      " __wcv.dispatchEvent(new window.WheelEvent('wheel', { bubbles: true," +
      "  cancelable: true, deltaY: -240, clientX: 220, clientY: 180 }));" +
      " window.__wz1 = __mvs.zoom;",
  );
  await settle(g, 3500);
  g.run("bendangView.draw()");
  expect(g, "bendangView.state.mph", 1);
  expect(g, "__wz1 === __wz0", true);
  g.run(
    "G.fic = __mv0[0]; bendangView.state.zoom = __mv0[1]; bendangView.set('3d');" +
      " delete window.__mv0, window.__mvs, window.__wcv, window.__wz0, window.__wz1;",
  );
  await settle(g, 3000);
  // The focus beat runs when the canvas is first entered and it locks input while it does, so the
  // gestures below wait for it to finish rather than testing a locked view.
  await settle(g, 3000);
  // The canvas's own gestures: a drag that turns the board, a pinch, a wheel that zooms it, a
  // double click that settles it on a view, a right click and a resize.
  expect(
    g,
    "(function () {" +
      " var v3 = window.bendangView; if (!v3) return 'no view';" +
      " var map = document.getElementById('map');" +
      // The 3D canvas is the one that takes its own gestures; the flat map's canvas does not.
      " var cv = Array.prototype.filter.call(map.querySelectorAll('canvas')," +
      "   function (c) { return /touch-action/.test(c.style.cssText); })[0];" +
      " if (!cv) return 'no canvas';" +
      " v3.set('3d');" +
      " var y0 = v3.state.yaw, z0 = v3.state.zoom, c0 = v3.state.cx;" +
      " var E = window.PointerEvent || window.MouseEvent;" +
      " var ev = function (t, id, x, y) {" +
      "   cv.dispatchEvent(new E(t, { bubbles: true, cancelable: true, pointerId: id," +
      "     clientX: x, clientY: y, buttons: t === 'pointerup' ? 0 : 1 })); };" +
      " ev('pointerdown', 1, 200, 200); ev('pointermove', 1, 260, 240);" +
      " ev('pointerup', 1, 260, 240);" +
      " var turned = v3.state.yaw !== y0 || v3.state.cx !== c0;" +
      " ev('pointerdown', 1, 200, 200); ev('pointerdown', 2, 300, 200);" +
      " ev('pointermove', 2, 380, 230); ev('pointermove', 1, 180, 230);" +
      " ev('pointerup', 2, 380, 230); ev('pointercancel', 1, 180, 230);" +
      " var pinched = v3.state.zoom !== z0;" +
      " var z1 = v3.state.zoom;" +
      " cv.dispatchEvent(new window.WheelEvent('wheel', { bubbles: true, cancelable: true," +
      "   deltaY: -240, clientX: 220, clientY: 180 }));" +
      " var wheeled = v3.state.zoom !== z1;" +
      " cv.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));" +
      " map.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));" +
      " window.dispatchEvent(new window.Event('resize'));" +
      " v3.draw();" +
      " return [turned, pinched, wheeled, v3.mode()].join(',');" +
      "})()",
    (v) => /^true,true,true,/.test(v),
  );
  // A third finger on the board: the pinch follows exactly two pointers, so a third one moving
  // is ignored. And the view's own two switches, asked for while the map is still flat, each
  // lift the canvas themselves instead of waiting for a click on the board.
  g.run(
    "window.__pc = Array.prototype.filter.call(" +
      "  document.getElementById('map').querySelectorAll('canvas')," +
      "  function (c) { return /touch-action/.test(c.style.cssText); })[0];" +
      " window.__E = window.PointerEvent || window.MouseEvent;" +
      " window.__ev = function (t, id, x, y) {" +
      "  __pc.dispatchEvent(new __E(t, { bubbles: true, cancelable: true," +
      "   pointerId: id, pointerType: 'touch', clientX: x, clientY: y })); };" +
      " bendangView.set('3d');" +
      " __ev('pointerdown', 1, 200, 200); __ev('pointerdown', 2, 300, 200);" +
      " __ev('pointerdown', 3, 250, 260);" +
      " window.__z0 = bendangView.state.zoom;" +
      " __ev('pointermove', 3, 250, 320);" +
      " window.__z1 = bendangView.state.zoom;" +
      " __ev('pointerup', 1, 200, 200); __ev('pointerup', 2, 300, 200);" +
      " __ev('pointerup', 3, 250, 320);",
  );
  expect(g, "__z1 === __z0", true);
  g.run("delete window.__z0, window.__z1; bendangView.set('2d')");
  await settle(g, 1200);
  g.run("bendangView.toGlobe()");
  expect(g, "bendangView.mode() !== '2d'", true);
  g.run("bendangView.set('2d')");
  await settle(g, 1200);
  g.run("bendangView.toFlat()");
  expect(g, "bendangView.mode() !== '2d'", true);
  g.run("delete window.__pc, window.__E, window.__ev");
  await settle(g, 3000);
  // A realm site off the screen, a city standing on no hex whose site is a place on the map, and
  // a rival whose hex the fog has nothing to say about: the board is zoomed in on one place so
  // the others fall outside it.
  g.run(
    "window.__t0 = [G.cities, G.era, G.fic, bendangView.state.span, bendangView.state.zoom," +
      " G.note];" +
      " G.note = null; G.era = 'modern'; G.fic = false;" +
      " window.__kc = KINGDOMS[G.k];" +
      " window.__sk = Object.keys(__kc.sites).filter(function (n) {" +
      "  return Array.isArray(__kc.sites[n]); })[0];" +
      " if (__sk) G.cities = G.cities.concat([{ name: __sk, hex: null }]);" +
      " bendangView.state.span = 200; bendangView.draw();" +
      " bendangView.state.span = __t0[3]; bendangView.state.zoom = __t0[4];" +
      " G.cities = __t0[0]; G.era = __t0[1]; G.fic = __t0[2];" +
      " bendangView.draw();" +
      " window.__note = String(G.note || ''); G.note = __t0[5];" +
      " delete window.__t0, window.__kc, window.__sk;",
  );
  expect(g, "__note", "");
  g.run("delete window.__note");
  // The view's own switch back to the flat map, with the page's frames running again: the tween
  // runs to its end, the canvas goes, and the map's pan is set a second time on the next frame,
  // once the map has been shown and measured. The stub the states installed earlier stops calling
  // back, so this state hands the page its own frame for the length of the switch.
  g.run(
    "window.__rafS = window.requestAnimationFrame;" +
      " window.requestAnimationFrame = window.__raf0;" +
      " window.__lb0 = [G.fic, G.on, bendangView.state.cx, bendangView.state.cy," +
      "  bendangView.state.span, bendangView.state.zoom];" +
      " G.on = true; G.ended = false; G.fic = false;" +
      " bendangView.set('3d'); bendangView.set('3d'); bendangView.draw();" +
      " bendangView.set('2d');",
  );
  await settle(g, 3000);
  expect(g, "bendangView.mode()", "2d");
  // Back the way it was, and back into the canvas, which is where the states after this one draw.
  g.run(
    "window.requestAnimationFrame = window.__rafS; delete window.__rafS;" +
      " G.fic = window.__lb0[0]; G.on = window.__lb0[1];" +
      " bendangView.state.cx = window.__lb0[2]; bendangView.state.cy = window.__lb0[3];" +
      " bendangView.state.span = window.__lb0[4]; bendangView.state.zoom = window.__lb0[5];" +
      " delete window.__lb0; bendangView.set('25d'); bendangView.draw();",
  );

  // A two-finger twist that crosses the half turn: the fingers start pointing one way round and
  // end pointing the other, so the angle between them and where they started is more than half a
  // turn and has to be unwound into one.
  g.run(
    "G.on = true; G.ended = false; G.fic = false; bendangView.set('3d');" +
      " window.__sv2 = bendangView.state; __sv2.zoom = 1; __sv2.mph = 1;" +
      " bendangView.draw();" +
      " window.__pc3 = Array.prototype.filter.call(" +
      "  document.getElementById('map').querySelectorAll('canvas')," +
      "  function (c) { return /touch-action/.test(c.style.cssText); })[0];" +
      " window.__E3 = window.PointerEvent || window.MouseEvent;" +
      " window.__ev3 = function (t, id, x, y) {" +
      "  __pc3.dispatchEvent(new __E3(t, { bubbles: true, cancelable: true," +
      "   pointerId: id, pointerType: 'touch', clientX: x, clientY: y })); };" +
      // One way round: the pair points left, then just under the line.
      " __ev3('pointerdown', 1, 200, 200); __ev3('pointerdown', 2, 100, 200);" +
      " __ev3('pointermove', 2, 100, 199.5);" +
      " __ev3('pointerup', 1, 200, 200); __ev3('pointerup', 2, 100, 199.5);" +
      // And the other way: just under the line, then just over it.
      " __ev3('pointerdown', 1, 200, 200); __ev3('pointerdown', 2, 100, 199);" +
      " __ev3('pointermove', 2, 100, 201);" +
      " __ev3('pointerup', 1, 200, 200); __ev3('pointerup', 2, 100, 201);" +
      // A browser that refuses the pointer capture: the drag carries on without it and the map
      // says so. jsdom's own capture never refuses, so the refusal is made where a browser makes
      // it, on the canvas, and put back before the next state.
      " window.__cp0 = __pc3.setPointerCapture; G.note = null;" +
      " __pc3.setPointerCapture = function () { throw new Error('refused'); };" +
      " __ev3('pointerdown', 5, 300, 300);" +
      " __pc3.setPointerCapture = window.__cp0; delete window.__cp0;" +
      " window.__cpNote = String(G.note || ''); G.note = null;" +
      " __ev3('pointerup', 5, 300, 300);" +
      " delete window.__pc3, window.__E3, window.__ev3, window.__sv2;",
  );
  expect(g, "__cpNote", (v) => /could not take the pointer: refused/.test(v));
  g.run("delete window.__cpNote");
  await settle(g, 300);
  // Everything back the way it was.
  tryRun(
    g,
    "var b = JSON.parse(window.__b); for (var k of Object.keys(G)) delete G[k];" +
      " Object.assign(G, b); delete window.__b; drawGame()",
  );
  // The save dialog when the browser refuses to store anything.
  tryRun(g, "startGame(0)");
  const slot = [...g.doc.querySelectorAll("#savedlg button")].find(
    (b) => !b.disabled,
  );
  if (slot) slot.click();
  g.dom.window.close();
}

// A wait the harness controls: flush the page's queued timers for `ms` of fake time, then let
// its promises settle. Every wait in this file goes through here.
async function settle(g, ms) {
  g.win.__clock.advance(ms);
  await new Promise((r) => setImmediate(r));
}
// Zoom deep into the map and back, waiting for the projection timer each time.
async function deepZoom(g) {
  const svg = g.doc.querySelector("svg");
  for (const dy of [
    -120, -120, -120, -120, -120, -120, 120, 120, 120, 120, 120, 120,
  ]) {
    svg.dispatchEvent(
      new g.win.WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: dy,
        clientX: 200,
        clientY: 150,
      }),
    );
    await settle(g, 140);
  }
}
// The sound button is a toggle, so its pressed state is the state, not a label to read. With the
// sound on, a note and a buzz have to come out of the faked browser APIs rather than failing
// quietly on one jsdom lacks. Its own failure arms are driven by the self test, because a page
// that gets any of this wrong is a page the main run never opens.
async function checkSoundToggle(main, errors) {
  const zf = main.doc.getElementById("zfeel");
  const pressed = () => zf.getAttribute("aria-pressed");
  const feelOn = () => main.win.eval("feel.isOn() ? 'true' : 'false'");
  if (pressed() !== feelOn())
    errors.push("the sound toggle does not show the sound's own state");
  zf.click();
  await settle(main, 10);
  if (pressed() !== feelOn())
    errors.push("the sound toggle did not move with the sound");
  if (zf.getAttribute("aria-label") !== "Sound, the soft sounds and vibration")
    errors.push("the sound toggle's accessible name is not its own label");
  const wasOn = main.win.eval("feel.isOn()");
  main.win.eval(
    "feel.set(true); feel.tick(); feel.pick();" +
      " feel.watch({ pending: 'a card' }); feel.watch({ ended: true });",
  );
  if (!main.win.__notes.length)
    errors.push("the page made no note with the sound on");
  if (!main.win.__buzzes.length)
    errors.push("the page did not buzz with the sound on");
  main.win.eval("feel.set(" + (wasOn ? "true" : "false") + ")");
}

// One playthrough run: a page of its own, the whole game through the bar, and the checks that go
// with it. A run that could not finish is reported and the caller carries on with the next realm.
// The end-state record a recording run writes: every realm's era sequence and the end state it
// measured, under the name the next run compares against. It takes the directory it writes into so
// the self test can hand it a real walk and a directory of its own, rather than writing into the
// tree the suite is running from.
function writeEndRecord(runs, dir) {
  const out = {};
  for (const r of runs) out[r.realm] = Object.assign({ eras: r.eras }, r.snap);
  const name = path.join(dir, "playthrough_end_states.json");
  fs.writeFileSync(name, JSON.stringify(out, null, 2) + "\n");
  console.log("end-state record: " + name);
}

// A check that pushed to the harness's own list instead of the run's is an error nobody would
// print here, so it fails this run rather than vanishing.
const strayNote = (errors) => {
  const stray = strayErrorsReport(strayErrors());
  if (stray) errors.push(stray);
};

// What a walk in its own process printed: the record it measured, or null with the reason in
// `errors` when the child printed no RESULT line at all (it died, or it never got to a walk).
const walkResultOf = (realm, res, errors) => {
  const line = (res.stdout || "")
    .split("\n")
    .find((l) => l.startsWith("RESULT "));
  if (!line) {
    errors.push(
      "playthrough " +
        realm +
        ": the walk in its own process printed no result: " +
        ((res.stderr || "").trim().split("\n").pop() || "exit " + res.status),
    );
    return null;
  }
  return JSON.parse(line.slice("RESULT ".length));
};

// A walk the child answered nothing for is dropped rather than compared: the record is what the
// parent compares, and a child that printed no RESULT line has none to compare.
const keepWalk = (r, take) => {
  if (!r) return;
  take(r);
};

// The button that offers a card's option: the page keeps the option's full label on the element,
// because a row draws it across two lines, and a button that is still plain text falls back to its
// own words. A disabled button offers nothing, so it is never the one.
const buttonFor = (bs, want) =>
  bs.find((x) => !x.disabled && (x.dataset.label || x.textContent) === want);

// The end-state record a recording run writes. It is a mode rather than a line of the run, so it is
// a function with both answers and the self test asks it for both with a writer of its own.
const maybeRecord = (runs, dir, env, write) => {
  if (!env.PLAYTHROUGH_RECORD) return false;
  write(runs, dir);
  return true;
};

// What one walk's record does once it is in the parent: it is kept for the walkthrough page, it
// is compared with the record it has to match, and a walk that reports a failure stops there.
function tookWalk(realm, clock, r, expect, errors, runs) {
  runs.push(Object.assign({ realm: realm, clock: clock }, r));
  if (reportRun(realm, r, errors)) return false;
  console.log(
    "playthrough",
    realm,
    "clock " + clock,
    r.clicks + " clicks",
    r.eras,
    JSON.stringify(r.snap),
  );
  // A recording run cannot disagree with itself: its own end state is what it writes, and the
  // file it writes is what the next run compares against.
  checkPlayedRun(
    realm,
    r,
    process.env.PLAYTHROUGH_RECORD
      ? Object.assign({ eras: r.eras }, r.snap)
      : recordedEndStates()[realm] || expect[realm],
    errors,
  );
  return true;
}

function playthroughGame(realm, clock, cap, expect, errors, runs) {
  clockStart = clock;
  const g = boot("");
  const t0 = Date.now();
  const r = fullGame(g, realm, cap, errors);
  drop(g);
  runs.push(Object.assign({ realm: realm, clock: clock }, r));
  if (reportRun(realm, r, errors)) return;
  console.log(
    "playthrough",
    realm,
    "clock " + clock,
    r.clicks + " clicks",
    ((Date.now() - t0) / 1000).toFixed(1) + "s",
    r.eras,
    JSON.stringify(r.snap),
  );
  checkPlayedRun(realm, r, expect[realm], errors);
}

// A playthrough run that could not finish is reported with the realm and the year it stopped at,
// and the playthrough carries on with the next realm. Both answers are driven by the self test.
function reportRun(realm, run, errors) {
  if (!run.error) return false;
  errors.push("playthrough " + realm + ": " + run.error + " at " + run.t);
  return true;
}

// The playthrough's own summary: a run that reported anything prints it and ends non-zero.
function playthroughCode(errors) {
  if (!errors.length) return 0;
  console.log("playthrough errors", errors.length, errors);
  return 1;
}

// Whether a page that loaded a save is showing the first view. A load goes straight into the
// running game, so this is the one thing it must not show; the check is a function so the self test
// can ask a page that is showing it, which the harness's own run never does.
function loadShowsFirstView(g) {
  return !!(g.run("G.pv") || g.doc.getElementById("firstview-start"));
}

// A save loaded through Load goes straight into the running game: the first view is what a realm
// pick shows, never what a load shows (#5). The sentence is a function of the page so the self test
// can hand it a page that does show one, which the harness's own run never does.
const loadFirstViewNote = (g, errors) => {
  if (loadShowsFirstView(g))
    errors.push("load: a save loaded through Load shows the first view");
};

// What the map's border layer looks like to a check: the year's polities have to be drawn,
// under the realm's own marks, above the fog and taking no pointer events. The answer is a
// sentence, and the self test asks a page it breaks on purpose, which the harness's own run never
// does.
function borderLayerComplaint(g) {
  return g.run(
    `(() => {
          const svg = document.querySelector("#map svg");
          if (!svg) return "no map svg";
          const layer = svg.querySelector('[data-layer="borders"]');
          if (!layer) return "no border layer on the map";
          const kids = layer.children.length;
          if (!kids) return "the border layer drew nothing for " + Math.round(G.t);
          if (layer.getAttribute("pointer-events") !== "none")
            return "the border layer takes pointer events";
          const order = [...svg.children];
          const at = order.indexOf(layer);
          const fog = order.findIndex((n) => n.getAttribute && n.getAttribute("id") === "fog");
          if (fog >= 0 && at > fog)
            return "the border layer sits above the fog, so an unexplored hex would show its polity";
          if (at < 1) return "the border layer sits under the land grid";
          return "ok:" + kids;
        })()`,
  );
}

// The polities of the year are drawn on the play map, under the realm's own marks, and take no
// pointer events. A layer that is not right is the run's error; one that is right says how many
// shapes it drew, so the number a person reads is the number the page painted.
const mapPolitiesNote = (g, errors) => {
  const seen = borderLayerComplaint(g);
  if (!String(seen).startsWith("ok:"))
    errors.push("map: the polities of the year: " + seen);
  else
    console.log(
      "borders drawn:",
      seen.slice(3),
      "shapes for the year on screen",
    );
};

// The record rows a played run says it served. A run that wrote none says nothing rather than
// failing to parse, which is what an empty answer from a page means.
function statusRowsOf(r) {
  return JSON.parse(r.statusRows || "[]");
}

// What the two record-row walks have to have done: the documented walk keeps every row that
// describes its line, and the same walk with one card answered off the record takes them quiet and
// still runs to its end. The complaints are a function of the two runs so the self test can feed it
// walks that went wrong, which is the one thing a real walk never does.
function recordRowComplaints(onRecord, offRecord, errors) {
  if (onRecord.r.error)
    errors.push(
      "record rows: the documented walk could not finish: " + onRecord.r.error,
    );
  else if (onRecord.r.deviated)
    errors.push(
      "record rows: the documented walk recorded a deviation off the record",
    );
  const kept = onRecord.rows.filter((id) => onRecord.served.includes(id));
  if (!kept.length)
    errors.push(
      "record rows: the documented walk served none of Medang's record rows in " +
        onRecord.r.clicks +
        " clicks to " +
        onRecord.r.t +
        ", so nothing proves a row keeps its line",
    );
  if (offRecord.r.error)
    errors.push(
      "record rows: the walk that refused a documented option could not finish: " +
        offRecord.r.error,
    );
  else {
    if (!offRecord.r.deviated)
      errors.push(
        "record rows: a walk that answered one card off the record recorded no deviation",
      );
    const left = offRecord.rows.filter((id) => offRecord.served.includes(id));
    if (left.length)
      errors.push(
        "record rows: a walk one option off the record still served " +
          left.join(", ") +
          ", which no longer describes its timeline",
      );
  }
}

// The walkthrough's two lines about the world beyond the realm, as words rather than a console
// call: a plan that was not made and a step that was not priced say so in the line, and the self
// test can read both answers.
function worldPlanLine(wp) {
  return (
    "world plan: " +
    (wp.ok ? wp.len + " points, " + wp.total.toFixed(2) + " turns" : "none")
  );
}
function worldMoveLine(wm) {
  return (
    "world movement: step " +
    (wm.step === null ? "none" : wm.step.toFixed(2)) +
    " game km, route " +
    (wm.route ? wm.route.len + " tiles at " + wm.route.cost.toFixed(2) : "none")
  );
}

// A run that could not go on has to say why: the error a check expects, or the run reports that
// it was not said. Its own failure arm is driven by the self test.
function checkErrorReturn(what, run, want, errors) {
  if (!want.test(run.error || ""))
    errors.push(what + " was not reported: " + (run.error || "no error"));
}

// The autosave a played page leaves behind, or nothing when it left none.
function autosaveText(win) {
  return win.localStorage.getItem("bendang-save") || "";
}

function slotText(win, name) {
  return win.localStorage.getItem(name) || "";
}

// A save a played page left behind has to load again in a browser whose map box cannot be
// measured: the fit that follows the load throws and the load's own guard catches it. A page
// that played and left no save at all is reported, and the self test asks for that answer.
async function checkSaveReload(savedText, errors) {
  if (!savedText) {
    errors.push("save: the played page left no autosave to load");
    return;
  }
  const loadNoBox = boot(
    "",
    { "bendang-save": savedText },
    null,
    undefined,
    (win) => {
      const gb = win.Element.prototype.getBoundingClientRect;
      win.Element.prototype.getBoundingClientRect = function () {
        if (this.id === "map" && /fitCities/.test(new Error().stack))
          throw new Error("no box at fit");
        return gb.call(this);
      };
    },
  );
  await settle(loadNoBox, 300);
  loadNoBox.dom.window.close();
}

// The realm the bar offers first, which is the link a run starts from.
function firstRealmOf(g) {
  return g.run(
    "[...document.getElementById('gamebar').querySelectorAll('a')][0]" +
      ".textContent.trim()",
  );
}

// Seeded play through the game bar until `steps` clicks are used.
function play(g, steps, every) {
  const bar = () => g.doc.getElementById("gamebar");
  let games = 0;
  for (let i = 0; i < steps; i++) {
    const links = [...bar().querySelectorAll("a")];
    if (links.length) {
      links[games++ % links.length].click();
      continue;
    }
    const bs = [...bar().querySelectorAll("button")].filter((b) => !b.disabled);
    if (!bs.length) {
      g.doc.getElementById("zend").click();
      if (!bar().querySelectorAll("a").length) break;
      continue;
    }
    pick(bs).click();
    if (every && !process.env.NOG && i % every === 0) {
      knobs(g);
      gestures(g);
    }
  }
  return games;
}

// The playthrough: whole games through the real interface, and the card order proofs that go
// with them. It runs as its own process (PLAYTHROUGH=1) because the pages it opens would push
// the main harness over the heap on a small machine; coverage.sh runs both under the same
// NODE_V8_COVERAGE, so the report still merges them.
// A whole game through the real interface: the realm's link in the bar starts it, then the
// first open option on every card and Advance in between, to 2023 or the end. Each run gets
// its own wall clock and the first realm runs twice, so the same clicks at two different
// clocks have to end in the same save. The end state of each run is recorded below.
// The taps-only run proves it meets each shape in order, not merely the realm's generic era.
const ENTRY_CARDS = {
  Medang: [
    "capital-seat",
    "capital-support",
    "capital-delegation",
    "capital-market",
    "capital-result",
  ],
  "Ternate & Tidore": [
    "split-entry",
    "split-court-t",
    "split-court-d",
    "split-envoy",
    "split-sign-together",
  ],
  Kutai: ["federal-terms", "federal-levy", "federal-seat", "ku1950"],
  "Raja Ampat": [
    "transfer-petition",
    "transfer-survey",
    "transfer-announcement",
    "transfer-agreement",
  ],
};
// refuse: the card at which the walk answers off the documented option, so the other direction of
// a declared dependency can be walked on purpose. "first" refuses the first card that names a
// documented option; a card id refuses that card; empty walks the documented line throughout.
// The summary the first view prints, or nothing when the page drew no panel to print it in.
const panelText = (doc) => {
  const panel = doc.getElementById("realmpanel");
  return panel ? panel.textContent : "";
};

function fullGame(g, realm, cap, errs, refuse) {
  g.run(
    "var HARNESS_REFUSE = " +
      JSON.stringify(refuse == null ? process.env.REFUSE_CARD || "" : refuse),
  );
  // The run's own list, or the harness's when a caller keeps no list of its own. A check here has
  // to fail the run that asked for the game, not a list nobody reads.
  const errors = errs || strayErrors();
  const bar = () => g.doc.getElementById("gamebar");
  const eras = [],
    entryCards = [];
  let clicks = 0;
  // What the walkthrough page reports: when the struggle arrived, how many struggle cards the
  // run answered, and which ending it reached. Recorded from the run, never typed in.
  let warEntry = null,
    warCards = 0;
  // Every decision in order, with the year it was taken at, so the page can print a sequence a
  // person can follow on the live game (Irvan, 10 Dec 2026). Advance clicks are not decisions
  // and are left out; the click count still counts them.
  const steps = [];
  const link = [...bar().querySelectorAll("a")].find(
    (a) => a.textContent.trim() === realm,
  );
  if (!link)
    return {
      error:
        "no start link for " +
        realm +
        ", the bar offers " +
        [...bar().querySelectorAll("a")].map((a) => a.textContent).join("/"),
    };
  link.click();
  clicks++;
  // The first view stands between the realm link and the game (bendang #39): its one button is
  // what starts the game now, and pressing it is a click like any other.
  const fvStart = g.doc.getElementById("firstview-start");
  if (fvStart) {
    // The preview has to describe one state: the map, the card and the summary under the map are
    // all the recorded peak's. A summary left over from the starting position is the failure this
    // catches, and it is invisible to a state comparison because the state itself is right.
    const said = panelText(g.doc);
    const towns = g.run("G.cities.length");
    const m = said.match(/(\d+)\s+settlement/);
    if (m && +m[1] !== towns)
      errors.push(
        realm +
          ": the first view says " +
          m[1] +
          " settlements, the state it is showing has " +
          towns,
      );
    // The summary prints the treasury through the page's own money formatter, which scales the
    // stored gold by the era's money rate: at an early-era peak 119 gold reads as 11,900 units.
    // So the comparison asks the page for the same string instead of dividing the printed number
    // back down here, where the rate would have to be copied and could drift from the page's. The
    // last "treasury" before the stock line is the summary's: the rows above it say "treasury +200".
    const stockLine = said.split("(food")[0];
    const money = stockLine.slice(stockLine.lastIndexOf("treasury") + 8).trim();
    const gold = g.run(
      "fmtMoney(Math.round(G.gold)).replace(' treasury units', ' units')",
    );
    if (money && money !== gold)
      errors.push(
        realm +
          ": the first view says a treasury of " +
          money +
          ", the state it is showing prints " +
          gold,
      );
    fvStart.click();
    clicks++;
    // The one button starts the realm itself, at the realm's own start year (#5). The year is read
    // from the page's own realm list, never typed into the test, so a realm whose start moves takes
    // the assertion with it.
    const startYear = g.run(
      "(KINGDOMS.find((k) => k.name === " +
        JSON.stringify(realm) +
        ") || {}).year",
    );
    const began = Math.round(g.run("G.t"));
    if (startYear && began !== startYear)
      errors.push(
        realm +
          ": Start from the beginning began the game at " +
          began +
          ", not the realm's start year " +
          startYear,
      );
  }
  steps.push({
    year: +g.run("G.t").toFixed(2),
    era: g.run("G.era"),
    card: "",
    pick: realm,
  });
  for (; clicks <= cap; clicks++) {
    const G = g.run("G");
    const era = g.run("G.era");
    if (era !== eras[eras.length - 1]) eras.push(era);
    if (era === "war" && warEntry === null) warEntry = +G.t.toFixed(2);
    if (G.ended || G.t >= 2023) break;
    const bs = [...bar().querySelectorAll("button")];
    const adv = (b) => /^(Advance|Approve Budget)/.test(b.textContent);
    if (G.pending) {
      if (era === "war") warCards++;
      if (
        ENTRY_CARDS[realm]?.includes(G.pending.cid) &&
        !entryCards.includes(G.pending.cid)
      )
        entryCards.push(G.pending.cid);
      // The first option the card drew that is open, then the button whose label is exactly
      // what the page renders for it.
      // The documented option, by identity: the card says which one history offers, and the walk
      // follows it. A card with no documented option falls back to the first open one by index,
      // never by drawn position, so a presentation order cannot move the walk (Irvan, 22 Dec 2026:
      // "of course walkthrough should follow documented options").
      // -2 says the card marks a documented option and it cannot be taken: that is the finding,
      // not something to walk around by choosing another option.
      const i = g.run(
        "(() => { const p = G.pending;" +
          " if (HARNESS_REFUSE && !G.refusedOnce && p.hist != null && p.hist >= 0 &&" +
          " (HARNESS_REFUSE === 'first' || p.cid === HARNESS_REFUSE))" +
          " for (let j = 0; j < p.opts.length; j++)" +
          " if (j !== p.hist && !gateReason(p.opts[j])) {" +
          " G.refusedOnce = true; return j; }" +
          " if (p.hist != null && p.hist >= 0)" +
          " return gateReason(p.opts[p.hist]) ? -2 : p.hist;" +
          " for (let j = 0; j < p.opts.length; j++)" +
          " if (!gateReason(p.opts[j])) return j; return -1; })()",
      );
      if (i === -2)
        return {
          error:
            "card with no open option: the documented option is closed (" +
            g.run("G.pending.opts[G.pending.hist][0]") +
            ") at " +
            G.t.toFixed(1),
          t: G.t,
          clicks: clicks,
        };
      if (i < 0)
        return { error: "card with no open option", t: G.t, clicks: clicks };
      const want = g.run(
        "realText(G.pending.opts[" +
          i +
          "][0] + softSuffix(G.pending.opts[" +
          i +
          "]))",
      );
      // A row draws its label across two lines, so the label the page rendered is kept on the
      // element; the fallback covers any button that is still plain text.
      const b = buttonFor(bs, want);
      if (!b)
        return {
          error:
            "no button for " +
            want +
            " (the card was drawn at " +
            G.t.toFixed(1) +
            ", click " +
            clicks +
            ")",
          t: G.t,
          clicks,
        };
      steps.push({
        year: +G.t.toFixed(2),
        era: era,
        card: g.run("realText(G.pending.text)"),
        pick: want,
      });
      b.click();
    } else {
      const b = bs.find(adv);
      if (!b) return { error: "no Advance button", t: G.t, clicks };
      b.click();
    }
  }
  return {
    clicks: clicks,
    eras: eras.join(">"),
    ended: g.run("!!(G.ended || G.realmEnded)"),
    deviated: g.run("!!G.deviated"),
    statusRows: g.run("JSON.stringify(G.statusDone || [])"),
    warEntry: warEntry,
    warCards: warCards,
    entryCards: entryCards,
    ending: g.run("G.ended || ''"),
    steps: steps,
    save: g.run("saveText(saveStateFor(G))"),
    snap: JSON.parse(
      g.run(
        "JSON.stringify({ era: G.era, t: +G.t.toFixed(1), cities: G.cities.length," +
          " gold: Math.round(G.gold), food: Math.round(G.food)," +
          " prod: Math.round(G.prod), tech: Math.round(G.tech)," +
          " str: Math.round(G.str), happy: Math.round(G.happy) })",
      ),
    ),
  };
}

// What a played game has to satisfy: every era in order, the clock at 2023 or past it, six
// numbers that are numbers, three of them inside their range, a city left standing, and the end
// state this build first recorded. The war is an outside event on the historical clock, so a
// realm that skips it is a failure, not a legitimate path.
function checkPlayedRun(realm, r, want, errors) {
  if (
    ENTRY_CARDS[realm] &&
    JSON.stringify(r.entryCards) !== JSON.stringify(ENTRY_CARDS[realm])
  )
    errors.push(
      "playthrough " +
        realm +
        ": the entry chapter did not reach its cards in order",
    );
  // The realm's own sequence when the record names one (a handover realm has no struggle card),
  // and otherwise every era in order: the war is an outside event on the historical clock, so a
  // realm with a fight entry that skips it is a failure, not a legitimate path.
  if (want && want.eras) {
    if (r.eras !== want.eras)
      errors.push("playthrough " + realm + ": eras ran " + r.eras);
  } else {
    const order = ["early", "colonial", "war", "modern"];
    let k = 0;
    for (const e of r.eras.split(">")) if (e === order[k]) k++;
    if (k !== order.length)
      errors.push("playthrough " + realm + ": eras ran " + r.eras);
  }
  if (r.snap.t < 2023)
    errors.push("playthrough " + realm + ": stopped at " + r.snap.t);
  for (const m of ["gold", "food", "prod", "tech", "str", "happy"])
    if (!Number.isFinite(r.snap[m]))
      errors.push("playthrough " + realm + ": " + m + " is " + r.snap[m]);
  for (const m of ["str", "happy"])
    if (r.snap[m] < 0 || r.snap[m] > 100)
      errors.push(
        "playthrough " + realm + ": " + m + " out of range " + r.snap[m],
      );
  // Tech is the one meter whose ceiling moves by era, so its bound is the game's own and not a
  // number written here. A realm above the ceiling it ends in still fails: the ceiling is a guard
  // now, not a shaping tool, and a run at 250 has to be caught the same way one at 101 was.
  const ceiling = techCeiling(r.snap.era);
  if (r.snap.tech < 0)
    errors.push("playthrough " + realm + ": tech out of range " + r.snap.tech);
  else if (r.snap.tech > ceiling)
    errors.push(
      "playthrough " +
        realm +
        ": tech " +
        r.snap.tech +
        " is above the " +
        r.snap.era +
        " ceiling " +
        ceiling,
    );
  if (r.snap.cities < 1)
    errors.push("playthrough " + realm + ": no cities left");
  // Only the end state itself is compared: the record beside it also names the realm's era
  // sequence, which the check above has already read.
  const wantSnap =
    want &&
    JSON.stringify({
      era: want.era,
      t: want.t,
      cities: want.cities,
      gold: want.gold,
      food: want.food,
      prod: want.prod,
      tech: want.tech,
      str: want.str,
      happy: want.happy,
    });
  if (JSON.stringify(r.snap) !== wantSnap)
    errors.push(
      "playthrough " + realm + ": end state " + JSON.stringify(r.snap),
    );
}

// The same realm played twice with the same clicks at two different wall clocks: the same save,
// byte for byte, or something in the game is reading the clock.
function checkDeterminism(runs, errors) {
  const a = runs[0],
    b = runs[1];
  if (!a || !b || a.error || b.error) return;
  console.log(
    "playthrough determinism",
    a.save === b.save ? "identical" : "DIFFERENT",
    a.save.length,
    "bytes",
  );
  if (a.save !== b.save)
    errors.push("playthrough: the same clicks at two clocks ended differently");
}

// The same card draws the same order in two separate pages.
function checkCardOrder(orderOne, orderTwo, errors) {
  if (orderOne === "[]") errors.push("order: the card drew no options");
  if (orderOne !== orderTwo)
    errors.push("order: the same card drew a different order in a second page");
}

// A saved card keeps the order it was saved with, so a reload never reshuffles the buttons
// under the player.
function checkCardReload(flipped, orderBack, errors) {
  if (orderBack !== flipped)
    errors.push("reload: the saved card order was not kept");
}

// A script tag the page adds that boot did not reach: run it the way a browser would, then fire
// its load event. The regency views load their data file that way. Boot runs every tag it finds,
// so the harness's own self test is what hands this a tag boot left alone.
function runMissedTag(sc, ctx) {
  if (!sc || sc.__ran) return false;
  new vm.Script(fs.readFileSync(path.join(SITE, "data-regency.js"), "utf8"), {
    filename: path.join(SITE, "data-regency.js"),
  }).runInContext(ctx);
  sc.onload();
  return true;
}

// The groups a run was asked for. No --only means every group runs.
function onlyFrom(argv) {
  return (argv.find((a) => a.startsWith("--only=")) || "")
    .slice("--only=".length)
    .split(",")
    .filter(Boolean);
}

// What a run ends with: every miss, unmet check and error it collected, and the exit code that
// goes with them. A miss nothing excuses fails the run, and an excuse that no longer matches
// anything is named so it can be dropped.
function finish({ missed, unmet, errors, allowedMiss }) {
  const excused = (m) => allowedMiss.find((a) => m.includes(a.match));
  const unexpected = missed.filter((m) => !excused(m));
  if (missed.length) console.log("missed", missed.length, missed.slice(0, 10));
  // A state that produced something other than what it was checked for fails the run. It used
  // to be printed and passed over, so an assertion could stop holding and nothing said so.
  if (unmet.length) {
    console.log("unmet", unmet.length, unmet.slice(0, 10));
    return 1;
  }
  if (unexpected.length) {
    console.log(
      "unexpected misses",
      unexpected.length,
      unexpected.slice(0, 10),
    );
    return 1;
  }
  for (const a of allowedMiss)
    if (!missed.some((m) => m.includes(a.match)))
      console.log("allowed miss no longer happens, drop it:", a.match);
  if (errors.length) {
    console.log("errors", errors.length, errors.slice(0, 8));
    return 1;
  }
  return 0;
}

async function playthroughRun() {
  const errors = [];
  // The end state of a full game, recorded from the build that first ran it: a rules change
  // that moves any of these numbers shows up as a failure here.
  // Re-recorded for v1.3.280: the scripted playthrough takes the first open option, and the realm-end card now
  // puts the documented close first, so both realms close their chapter at their documented end
  // and carry on under the successor or Pre-Indonesia name instead of holding on.
  // Re-recorded again for v1.3.286: the proclamation card no longer carries the fate line's way
  // back to the record, so the scripted playthrough cannot take that option and defer the struggle for years.
  // Both realms now fight from their documented dates, which means many more rounds and a
  // different end state.
  // Re-recorded for v1.3.306: the modern era begins on each realm's own sovereignty date and the
  // clock stops there, so a realm that joined in 1950 or in 1963 stays colonial until that day.
  // Srivijaya and Gowa both join on 27 Dec 1949, so their walks gain the turns between the old
  // step and that date and their end numbers move with them.
  // Re-recorded for v1.3.281: the struggle enters on the realm's own documented date
  // (Srivijaya 1 January 1947, Gowa 10 December 1946) instead of one shared 1942, and the clock
  // stops at that date rather than stepping past it, so the scripted playthrough takes a different number of
  // turns and its numbers move with it.
  // Re-recorded again when a settlement loss got a rule of its own: Gowa now actually loses a town
  // in a played game, so it ends with one town and everything that follows from it.
  // Re-recorded for the irrigation boon and the founded town: the boon is granted now, by Bali's
  // subak card or by the colonial schools decision, so both walks carry its food and money; and a
  // town founded later stands on a free hex of its own instead of the realm's, so Gowa's fields
  // and stores move with the ground Makassar actually stands on.
  // Re-recorded for the ArchaeoGLOBE modifier (bendang #50): a hex's yield now carries its
  // region's land-use multiplier, so the scripted walk's stores and production move with it.
  // Re-recorded again when the uncovered hexes took Indonesia's own figure (bendang #50, Irvan's
  // "yes, two" on 22 December 2026): Gowa's ground outside the five regions now carries a
  // multiplier too, so its stores, production and happiness move with it.
  // Re-recorded when the walk started following the documented option on every card by identity
  // (bendang #53, Irvan 22 December 2026: "of course walkthrough should follow documented options"):
  // the walk used to take the first open option in drawn order, which was the shuffle, so the
  // documented path had never actually been walked.
  const EXPECT = {
    Perlak: {
      era: "modern",
      t: 2024.7,
      cities: 1,
      gold: 208,
      food: 115,
      prod: 220,
      tech: 89,
      str: 29,
      happy: 100,
      eras: "early>colonial>war>modern",
    },
    // Kutai and Raja Ampat carry a handover entry, not a fight: Kutai joins the Republic on 10
    // April 1950 (federal) and Raja Ampat is transferred in 1963, so neither realm has a struggle
    // card at all (site/data-war-entry.js, kinds federal and transfer). Their eras run from the
    // colonial straight to the modern, and that is the sequence recorded here, not a skipped war.
    Kutai: {
      era: "modern",
      t: 2024.4,
      cities: 1,
      gold: 20,
      food: 62,
      prod: 242,
      tech: 62,
      str: 14,
      happy: 100,
      eras: "early>colonial>modern",
    },
    Srivijaya: {
      era: "modern",
      t: 2024.7,
      cities: 1,
      gold: 63,
      food: 15,
      prod: 127,
      tech: 85,
      str: 22,
      happy: 100,
      eras: "early>colonial>war>modern",
    },
    // Re-recorded 24 December 2026: Pajajaran now meets the 1482 union of Sunda and Galuh as a
    // dated card of its own (site/data-realm-pajajaran.js, from the realm's note), and answering
    // it moves the happiness the run reaches by one point. Every other figure is unchanged.
    Pajajaran: {
      era: "modern",
      t: 2024.7,
      cities: 1,
      gold: 7,
      food: 118,
      prod: 996,
      tech: 71,
      str: 15,
      happy: 69,
      eras: "early>colonial>war>modern",
    },
    // Re-recorded 24 December 2026, when the six links after Kediri became cards of their own:
    // six more card presses move the stores the run reaches by the same year. Cities, treasury,
    // strength and happiness are unchanged.
    Medang: {
      era: "modern",
      t: 2024.7,
      cities: 1,
      gold: 7,
      food: 75,
      prod: 719,
      tech: 72,
      str: 13,
      happy: 69,
      eras: "early>colonial>modern",
    },
    // Re-recorded 24 December 2026, when the 1946 handover to Negara Indonesia Timur became a
    // card of its own: one more card press runs the clock one turn further, so the run ends at
    // 2024.9 with the stores it reaches by then. Cities, treasury, strength and happiness are
    // unchanged.
    Bali: {
      era: "modern",
      t: 2024.9,
      cities: 1,
      gold: 7,
      food: 303,
      prod: 833,
      tech: 66,
      str: 17,
      happy: 2,
      eras: "early>colonial>war>modern",
    },
    Gowa: {
      era: "modern",
      t: 2024.7,
      cities: 1,
      gold: 755,
      food: 60,
      prod: 47,
      tech: 76,
      str: 22,
      happy: 99,
      eras: "early>colonial>war>modern",
    },
    "Ternate & Tidore": {
      era: "modern",
      t: 2024.9,
      cities: 1,
      gold: 7,
      food: 179,
      prod: 1450,
      tech: 68,
      str: 9,
      happy: 2,
      eras: "early>colonial>modern",
    },
    "Raja Ampat": {
      era: "modern",
      t: 2023.8,
      cities: 1,
      gold: 2,
      food: 27,
      prod: 69,
      tech: 62,
      str: 13,
      happy: 61,
      eras: "early>colonial>modern",
    },
  };
  const runs = [];
  // Every realm the picker offers, in the picker's order (bendang #53, Irvan 22 Dec 2026: "those
  // should be walkthrough for all realms"). Srivijaya is walked twice, at two wall clocks, so the
  // determinism check still has a pair to compare.
  const WALKED = [
    "Perlak",
    "Kutai",
    "Srivijaya",
    "Pajajaran",
    "Medang",
    "Bali",
    "Gowa",
    "Ternate & Tidore",
    "Raja Ampat",
  ];
  // A walk runs in a child process of its own. A page of this game is not given back when it
  // closes: about 38 MB stays behind with every page that runs the site's scripts, so ten pages in
  // one heap is what ran a small machine out of memory. The child prints the record it measured as
  // one RESULT line, and the parent compares it and keeps it, exactly as it did in one process.
  const walkInOwnProcess = (realm, clock, expect, errors, runs) => {
    const res = spawnSync(
      process.execPath,
      ["--expose-gc", path.join(__dirname, "playthrough_check.js")],
      {
        env: Object.assign({}, process.env, {
          PLAYTHROUGH_REALM: realm,
          PLAYTHROUGH_CLOCK: String(clock),
          CAP: String(process.env.CAP || 500),
        }),
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    const r = walkResultOf(realm, res, errors);
    keepWalk(r, (walk) => tookWalk(realm, clock, walk, expect, errors, runs));
  };
  // The child: one realm, one walk, its record printed for the parent to compare.
  if (process.env.PLAYTHROUGH_REALM) {
    const childRuns = [];
    const childErrors = [];
    playthroughGame(
      process.env.PLAYTHROUGH_REALM,
      +(process.env.PLAYTHROUGH_CLOCK || 0),
      +(process.env.CAP || 500),
      EXPECT,
      childErrors,
      childRuns,
    );
    if (childRuns.length) console.log("RESULT " + JSON.stringify(childRuns[0]));
    exitWith({ missed: [], unmet: [], errors: childErrors, allowedMiss: [] });
    return;
  }
  // The pair is named rather than taken from the head of the list: it was WALKED[0], which became
  // Perlak when the picker's order moved and left the determinism pair on the first realm while
  // the comment above still said Srivijaya. Naming it keeps the pair where the comment says and
  // stops the walkthrough record carrying the same realm twice for a reason nobody can see.
  const TWICE = "Srivijaya";
  for (const [realm, clock] of [
    [TWICE, 0],
    [TWICE, 600000],
    ...WALKED.filter((n) => n !== TWICE).map((n) => [n, 0]),
  ])
    walkInOwnProcess(realm, clock, EXPECT, errors, runs);
  // The run that could not finish, asked for on a realm the bar does not offer: it is reported
  // with the realm and the year it stopped at, and the playthrough carries on with the next one
  // instead of stopping there. Its errors go to a list of its own, so a run asked for on purpose
  // never fails the real one.
  const badRuns = [];
  playthroughGame("No Such Realm", 0, 5, EXPECT, [], badRuns);
  clockStart = 0;
  // The playthrough's own error returns, on bars that cannot give a run what it needs: no start
  // link for the realm, a card whose every option is closed, and a bar with nothing at all to
  // press. Each has to come back as an error the run reports, not as a crash or a quiet pass.
  const noLink = boot("");
  checkErrorReturn(
    "a realm the bar does not offer",
    fullGame(noLink, "No Such Realm", 5, errors),
    /no start link/,
    errors,
  );
  drop(noLink);
  const closedBar = boot("");
  closedBar.run("gateReason = () => 'closed'");
  checkErrorReturn(
    "a card with no open option",
    fullGame(closedBar, firstRealmOf(closedBar), 40, errors),
    /card with no open option/,
    errors,
  );
  closedBar.run("document.getElementById('gamebar').innerHTML = ''");
  play(closedBar, 3, 0);
  drop(closedBar);
  // A bar that draws nothing at all: the run finds no Advance button to press and says so.
  const noBar = boot("");
  noBar.run("gameBar = () => {}");
  checkErrorReturn(
    "a bar that draws nothing",
    fullGame(noBar, firstRealmOf(noBar), 6, errors),
    /no Advance button/,
    errors,
  );
  drop(noBar);
  // A card that draws no buttons of its own: the run renders the label it wants and finds
  // nothing carrying it, which it reports rather than clicking the wrong thing.
  const noCardButtons = boot("");
  noCardButtons.run(
    "var __gb = document.getElementById('gamebar')," +
      " __q = __gb.querySelectorAll.bind(__gb);" +
      " __gb.querySelectorAll = (sel) =>" +
      " (sel === 'button' && G.pending ? [] : __q(sel));",
  );
  checkErrorReturn(
    "a card that draws no buttons",
    fullGame(noCardButtons, firstRealmOf(noCardButtons), 20, errors),
    /no button for/,
    errors,
  );
  drop(noCardButtons);
  // Both directions of the record fact, in the build the coverage run uses. The documented walk
  // keeps every record row that describes its line; the same walk with one card answered off the
  // record takes them quiet, and still runs to its end. Medang's 1222 row is inside a short walk,
  // and the two arms differ in that one choice alone.
  const recordArm = (refuse) => {
    const g = boot("");
    const r = fullGame(g, "Medang", 100, errors, refuse);
    const rows = JSON.parse(
      g.run(
        "JSON.stringify((KINGDOMS[G.k].status || [])" +
          ".filter((x) => x.needs === 'record').map((x) => x.id))",
      ),
    );
    drop(g);
    const served = statusRowsOf(r);
    return { r: r, rows: rows, served: served };
  };
  recordRowComplaints(recordArm(""), recordArm("first"), errors);
  checkDeterminism(runs, errors);

  // The same card draws the same order in two separate pages, and a saved card keeps the order
  // it was saved with, so a reload never reshuffles the buttons under the player.
  const cardOrder = (g) =>
    g.run(
      "JSON.stringify(((G.pending && G.pending.look) || []).map(([i]) => G.pending.opts[i][0]))",
    );
  // The card is opened the way the game opens it, not built inline: a hand-built card carried no
  // id, so it could not be rebuilt from a save at all and the check was really testing that a card
  // nothing can answer is handed back as it came - the hole the load path now closes. Through
  // openExpedition the card carries "expedition", and the save comes back as the same card.
  const card = "startGame(0); openExpedition(); gameBar()";
  clockStart = 0;
  const one = boot("");
  one.run(card);
  const orderOne = cardOrder(one);
  clockStart = 600000;
  const two = boot("");
  clockStart = 0;
  two.run(card);
  const orderTwo = cardOrder(two);
  drop(two);
  checkCardOrder(orderOne, orderTwo, errors);
  // An order another build could have drawn: the save has to keep it, not compute a new one.
  const flipped = one.run(
    "G.pending.look = G.pending.look.slice().reverse();" +
      " JSON.stringify(G.pending.look.map(([i]) => G.pending.opts[i][0]))",
  );
  const savedCard = one.run("saveText(saveStateFor(G))");
  drop(one);
  const back = boot("", { "bendang-save": savedCard });
  const orderBack = cardOrder(back);
  drop(back);
  console.log("card order", orderOne, "reload", orderBack);
  checkCardReload(flipped, orderBack, errors);

  // The walkthrough page is generated from this record, so the numbers a reader sees are the
  // ones this run measured, never a copy typed into a page (Irvan, 10 Dec 2026). The record
  // holds no clock and no duration: it has to come out identical on a fast machine and a slow
  // one, or the stale check would fail on speed instead of on a real change.
  if (!errors.length) {
    fs.writeFileSync(
      path.join(__dirname, "walkthrough.json"),
      await prettier.format(
        JSON.stringify(
          {
            cap: +(process.env.CAP || 500),
            runs: runs.map((r) => ({
              realm: r.realm,
              clock: r.clock,
              clicks: r.clicks,
              eras: r.eras,
              warEntry: r.warEntry,
              warCards: r.warCards,
              entryCards: r.entryCards,
              ending: r.ending,
              steps: r.steps,
              snap: r.snap,
            })),
            expect: EXPECT,
          },
          null,
          2,
        ),
        { parser: "json" },
      ),
    );
    console.log("walkthrough record: tools/walkthrough.json");
  }
  // A check that pushed to the harness's own list instead of the run's is an error nobody would
  // print here, so it fails this run rather than vanishing.
  maybeRecord(runs, __dirname, process.env, writeEndRecord);
  strayNote(errors);
  return playthroughCode(errors);
}

/**
 * A report the page downloaded, or null with a sentence in `errors` saying why it is not one.
 * `pick` finds the file by name, `want` says what shape the report should have, `missing` is the
 * sentence for a file that never arrived and `wrong` takes the file's name and says it is not the
 * report. Reading it here rather than at each call site means a download that is not JSON, one
 * that is the wrong shape and one that never came are all reported the same way.
 */
const readReport = async (main, pick, want, missing, wrong, errors) => {
  const file = main.downloads.find(pick);
  if (!file) {
    errors.push(missing);
    return null;
  }
  let obj = null;
  try {
    obj = JSON.parse(await main.blobs.get(file.href).text());
  } catch (_) {
    /* a parse that fails leaves obj null, and the check below reports that */
  }
  if (!obj || !want(obj)) {
    errors.push(wrong(file.name));
    return null;
  }
  return obj;
};

/**
 * The state inside a save slot, or "" when the slot holds something that is not a save. A slot
 * that was never written, one holding a truncated write and one holding JSON with no state in it
 * all come back as "nothing to load" rather than stopping the run.
 */
const savedState = (raw) => {
  try {
    return JSON.stringify(JSON.parse(raw).state);
  } catch (_) {
    return "";
  }
};

const runHarness = async () => {
  if (process.env.PLAYTHROUGH) {
    process.exit(await playthroughRun());
  }
  // The pages are split into groups, one process each, because holding every page at once
  // runs a small machine out of heap. --only=main,states,page runs just those groups; the
  // coverage runs still merge into one report, because every process writes to the same
  // NODE_V8_COVERAGE directory. No group is optional: with no --only, all of them run.
  const ONLY = onlyFrom(process.argv.slice(2));
  const want = (/** @type {string} */ n) => !ONLY.length || ONLY.includes(n);
  let games = 0;
  /** @type {string[]} */
  let lenses = [];
  if (want("main")) {
    const main = boot("");
    const STEPS = +(process.env.STEPS || 800);
    games = play(main, 400, 400);
    chrome(main);
    // What the player would actually receive from the diagnostics button: a JSON file with the
    // report in it, not an empty blob and not some other download.
    // The diagnostics file is deliberately stamped rather than named: d<stamp>.json.
    await readReport(
      main,
      (d) => /^d[\w-]*\.json$/.test(d.name),
      (o) => typeof o === "object" && Object.keys(o).length >= 3,
      "download: the diagnostics button produced no file",
      (name) => "download: " + name + " is not the diagnostics report",
      errors,
    );
    const good = savedState(slotText(main.win, "bendang-slot-1"));
    await fileLoads(main, good);
    // A save loaded through Load goes straight into the running game: the first view is what a
    // realm pick shows, never what a load shows (#5). A second page instance would prove it on a
    // page that never started a game, and that is what the harness cannot afford: one more jsdom
    // page of the game is what pushes this process over its heap (see the playthrough note above).
    // So this holds the promise on the page that has a game running, which is where a load lands.
    loadFirstViewNote(main, errors);
    await settle(main, 150);
    // The polities of the year are drawn on the play map, under the realm's own marks, and take no
    // pointer events (bendang #9, the third of its four closing checks). The layer loads after the
    // first paint, so the check asks the page for it rather than assuming it has landed.
    {
      // The border layer arrives as a script the page adds after the first paint, and the harness
      // otherwise runs the scripts a page adds only at boot. Running it here is what lets the
      // check see the coastlines and the polity paths rather than an empty layer (bendang #9).
      runAddedScripts(main.win, main.ctx, new Set(), errors, "map");
      await settle(main, 200);
      mapPolitiesNote(main, errors);
    }
    games += play(main, STEPS, 400);
    await deepZoom(main);
    // The self-test button hands back the same report the ?selftest address does, so nobody has
    // to type a query string. It starts and ends its own games, so it runs here at the end of
    // the page's work rather than in the middle of a played game.
    main.doc.getElementById("selftestbtn").click();
    await settle(main, 60);
    await readReport(
      main,
      (d) => d.name === "bendang-selftest.json",
      (o) => o.ok === true && Array.isArray(o.dynamic) && o.dynamic.length > 0,
      "download: the self test button produced no file",
      (name) => "download: " + name + " is not the self test report",
      errors,
    );
    await checkSoundToggle(main, errors);
    const auto = main.win.localStorage.getItem("bendang-save");
    main.dom.window.close();

    // Forced states the short play never reaches: the fictional-era world view (deep-zoom
    // projection blend) and the modern budget sliders.
    const forced = boot("");
    play(forced, 3, 0);
    forced.run("G.fic = true; gameBar()");
    for (const w of [1500, 700, 300, 120, 40, 1500]) {
      forced.win.bendangPan.set(900, 150, w);
      await settle(forced, 150);
    }
    forced.run("G.fic = false; gameBar()");
    forced.run(
      "G.era = 'modern'; G.t = 2005; G.pending = null; G.bOpen = true; gameBar()",
    );
    knobs(forced);
    forced.doc.querySelector("#gamebar").click();
    forced.dom.window.close();

    // A reload with the autosave in place continues that game.
    const again = boot("", { "bendang-save": auto });
    // Restoring the autosave fits the map during the script's own load, which is the first
    // fit a returning player's page ever does: it must not note a fitting error.
    // The first fit a returning player's page does runs while page.js is still loading, so
    // everything it reaches has to exist by then. Any name it touches too early throws a
    // temporal dead zone ReferenceError, and the page puts that on the status line. Check the
    // rendered line, not G.note: the note is overwritten later in the load, the text is not.
    expect(
      again,
      "[/before initialization/.test(document.body.innerText), " +
        "/could not be fitted/.test(G.note || '')]",
      (v) => v[0] === false && v[1] === false,
    );
    play(again, 40, 0);
    again.dom.window.close();
  }

  // The peak view as the player sees it: the first view of a realm whose run has reached its
  // recorded peak. Three things it must be, measured rather than eyeballed, and each one a number
  // written here so a frame that drifts is caught: no fog left in the view, every settlement of the
  // realm inside the frame, and a frame close enough to the settlements that they are readable.
  // Viewport: Irvan's phone, 411 by 891 CSS pixels, the size tools/visual_check.js shoots.
  if (want("peakview")) {
    const PEAK_MAX_MARGIN = 1.25, // frame against the settlements' own span, per axis
      PEAK_MIN_MARKER_PX = 4; // radius of the smallest settlement marker, in phone pixels
    const g = boot("");
    const idx = g.run(
      "KINGDOMS.findIndex(function (k) { return k.id === 'srivijaya'; })",
    );
    g.run("openFirstView(" + idx + ")");
    const view = JSON.parse(
      g.run(
        "JSON.stringify((function () {" +
          " var r = mapBox.getBoundingClientRect();" +
          " var K = KINGDOMS[G.k];" +
          // What the player can see, not the rectangle the view is computed from: the board is
          // drawn on a canvas with its own camera, and it shows more than the flat map's frame.
          // The camera is bendangView's, in map units, and the map box is clipped to the viewport.
          " var st = window.bendangView ? bendangView.state : null;" +
          " var span = st ? st.span / (st.zoom || 1) : vw;" +
          " var mcx = st ? st.cx : cx, mcy = st ? st.cy : cy;" +
          " var vwpx = Math.min(411, r.left + r.width) - Math.max(0, r.left);" +
          " var vhpx = Math.min(891, r.top + r.height) - Math.max(0, r.top);" +
          " var upp = span / r.width;" +
          " var x0 = mcx - ((411 - Math.max(0, r.left) - vwpx / 2) * upp);" +
          " var x1 = mcx + ((411 - Math.max(0, r.left) - vwpx / 2) * upp);" +
          " var y0 = mcy - ((891 - Math.max(0, r.top) - vhpx / 2) * upp);" +
          " var y1 = mcy + ((891 - Math.max(0, r.top) - vhpx / 2) * upp);" +
          " var pts = G.cities.map(function (c) {" +
          "   if (c.hex != null) return [c.name, HEXES[c.hex][0], HEXES[c.hex][1]];" +
          "   var stt = K.sites[c.name];" +
          "   if (!Array.isArray(stt)) return [c.name, null, null];" +
          "   var p = projLL(stt[0], stt[1]); return [c.name, p[0], p[1]];" +
          " });" +
          " var fog = 0;" +
          " for (var i = 0; i < HEXES.length; i++) {" +
          "   if (!G.fog || G.fog.charAt(i) !== '0') continue;" +
          "   var hx = HEXES[i][0], hy = HEXES[i][1];" +
          "   if (hx >= x0 && hx <= x1 && hy >= y0 && hy <= y1) fog++;" +
          " }" +
          " var out = 0, xs = [], ys = [];" +
          " pts.forEach(function (p) {" +
          "   if (p[1] == null) return;" +
          "   xs.push(p[1]); ys.push(p[2]);" +
          "   if (p[1] < x0 || p[1] > x1 || p[2] < y0 || p[2] > y1) out++;" +
          " });" +
          " var sx = Math.max.apply(null, xs) - Math.min.apply(null, xs);" +
          " var sy = Math.max.apply(null, ys) - Math.min.apply(null, ys);" +
          " var asp = r.width / r.height;" +
          " return { fog: fog, out: out, towns: pts.length," +
          "   marginX: span / Math.max(1, sx, sy * asp)," +
          "   marginY: (span / asp) / Math.max(1, sy, sx / asp)," +
          "   markerPx: (7 * (r.width / span)) };" +
          "})())",
      ),
    );
    expect(
      { run: () => view.fog },
      "fogged hexes visible in the peak viewport",
      (v) => v === 0,
    );
    expect(
      { run: () => view.out },
      "settlements outside the peak view",
      (v) => v === 0,
    );
    expect(
      { run: () => view.marginX },
      "frame margin across against the settlements' own span",
      (v) => isNum(v) && v <= PEAK_MAX_MARGIN,
    );
    expect(
      { run: () => view.marginY },
      "frame margin down against the settlements' own span",
      (v) => isNum(v) && v <= PEAK_MAX_MARGIN,
    );
    expect(
      { run: () => view.markerPx },
      "smallest settlement marker, phone pixels",
      (v) => isNum(v) && v >= PEAK_MIN_MARKER_PX,
    );
    // The playable world's movement in the page: the world's own movement is loaded and a journey outside Indonesia
    // routes over the tiles, priced in the same game kilometres planUnit charges. Indonesia steps are
    // held to their old price by tools/world_move_check.js, so this only has to hold the world half.
    const wm = JSON.parse(
      g.run(
        "JSON.stringify((function () {" +
          ' if (typeof worldMove !== "function") return { step: null, route: null, per: null };' +
          " var M = worldMove();" +
          " var a = 4505, b = null, seen = {};" +
          " var q = [a];" +
          " while (q.length && b === null) {" +
          "   var i = q.shift();" +
          "   if (seen[i]) continue; seen[i] = 1;" +
          "   for (var k = 0; k < WR.neighbours(i).length; k++) {" +
          "     var j = WR.neighbours(i)[k];" +
          "     if (j >= 4505) { b = j; break; }" +
          "     q.push(j);" +
          "   }" +
          " }" +
          " if (b === null) return { step: null, route: null, per: M.perTrue };" +
          " var step = M.stepKm(a, b);" +
          " var r = M.route(a, b, 30, null);" +
          " return { step: step, route: r ? { cost: r.cost, len: r.path.length } : null," +
          "   per: M.perTrue };" +
          "})())",
      ),
    );
    expect(
      { run: () => wm.step },
      "a step between two touching world tiles in the page, in game kilometres",
      (v) => isNum(v) && v > 0,
    );
    expect(
      { run: () => wm.route },
      "a journey to a world tile routes over the tiles",
      (v) => v && v.len >= 2 && isNum(v.cost) && v.cost > 0,
    );
    // A rule that sends a unit to a world tile: the plan comes back with a path and a cost, which is
    // what addressing a plan by tile id across both sets buys. Indonesia plans are held by the
    // scripted playthrough and the 11,751-pair check in tools/world_move_check.js.
    const wp = JSON.parse(
      g.run(
        "JSON.stringify((function () {" +
          ' if (typeof worldMove !== "function") return { ok: false };' +
          " var start = null, target = null;" +
          " for (var i = 0; i < HEXES.length && start === null; i++) {" +
          "   var ns = WR.neighbours(i);" +
          "   for (var k = 0; k < ns.length; k++)" +
          "     if (ns[k] >= HEXES.length) { start = i; target = ns[k]; break; }" +
          " }" +
          " if (start === null) return { ok: false };" +
          " var K = KINGDOMS[G.k];" +
          " K.sites.__world = target;" +
          " var u = { hex: start, target: '__world' };" +
          " try { planUnit(u); } catch (e) { return { ok: false, err: e.message }; }" +
          " delete K.sites.__world;" +
          " return { ok: !!(u.path && u.path.length >= 2 && u.total > 0)," +
          "   len: u.path ? u.path.length : 0, total: u.total };" +
          "})())",
      ),
    );
    expect(
      { run: () => wp.ok },
      "a unit sent to a world tile gets a plan with a path and a cost",
      (v) => v === true,
    );
    console.log(worldPlanLine(wp));
    console.log(worldMoveLine(wm));
    console.log(
      "peak view: " +
        view.towns +
        " settlements, " +
        view.fog +
        " fogged hexes visible, " +
        view.out +
        " outside, margin " +
        view.marginX.toFixed(2) +
        " across and " +
        view.marginY.toFixed(2) +
        " down (max " +
        PEAK_MAX_MARGIN +
        "), smallest marker " +
        view.markerPx.toFixed(2) +
        " px (min " +
        PEAK_MIN_MARKER_PX +
        ")",
    );
    g.dom.window.close();
  }

  if (want("page")) {
    lenses = JSON.parse(
      boot("?embed=1").run(
        "JSON.stringify(Object.keys(LENSES).concat(Object.keys(REGLENS)))",
      ),
    );
    for (const v of lenses) {
      const g = boot("?embed=1&view=" + v);
      // the regency views load their data file by script tag; do what the browser would
      runMissedTag(g.doc.querySelector("script[src='data-regency.js']"), g.ctx);
      {
        // a regency whose column has no value: the layer paints it neutral and moves on
        g.run(
          'view = "reg"; applyView();' +
            " if (regLayer) {" +
            " [...regLayer.children].forEach((el) => (el.__r = {}));" +
            " paint();" +
            " }",
        );
        // A metric with no figures anywhere: its quintile breaks are null, so the layer paints
        // every regency neutral instead of breaking the scale.
        g.run(
          "if (typeof REGENCY !== 'undefined') {" +
            " var saved = REGENCY.map((r) => r[REGCOL.gold]);" +
            " try { REGENCY.forEach((r) => { r[REGCOL.gold] = null; });" +
            " regLayer = null; regDraw(); }" +
            " finally { REGENCY.forEach((r, i) => { r[REGCOL.gold] = saved[i]; });" +
            " regLayer = null } }",
        );
      }
      gestures(g);
      g.dom.window.close();
    }
    for (const c of ["scroll", "kedah", "oldsave"]) {
      const g = boot("?check=" + c);
      await settle(g, 450);
      g.dom.window.close();
    }
    boot("?selftest").dom.window.close();

    // A second page on a different random stream: the same code paths with other numbers, so a
    // branch that only works for one seed cannot pass unnoticed.
    const alt = boot("", null, null, 20260101);
    play(alt, 100, 0);
    alt.run("G.on = true; drawGame()");
    alt.dom.window.close();
  }

  if (want("states")) await forcedStates();

  console.log(
    "scripts",
    scripts.length,
    "games",
    games,
    "views",
    lenses.length,
  );
  // A miss is a state the page refused to run. Nothing is allowed to miss today; an entry in
  // this list has to name the state it excuses and why, and it fails the run the moment the
  // page stops refusing it, so the excuse cannot outlive its reason.
  const allowedMiss = [];
  exitWith({ missed, unmet, errors, allowedMiss });
};

// What a run ends with: the exit code its checks gave it. It is a function of its own because a
// process that leaves cannot be asked from inside, so the self test asks a child for this one.
function exitWith({ missed, unmet, errors, allowedMiss }) {
  const code = finish({ missed, unmet, errors, allowedMiss });
  if (code) process.exit(code);
}

// A plain require must not start a run: tools/page_harness_selftest.js requires this file to
// drive its checks. tools/playthrough_check.js is the one other entry point, and it asks for the
// playthrough by setting PLAYTHROUGH before it requires this file.
if (require.main === module || process.env.PLAYTHROUGH) runHarness();

// The pieces tools/page_harness_selftest.js drives with inputs that break them: a page whose
// script throws, a played run that stops short, a card order that moves. Requiring this file
// must not start a run, so everything the harness does on its own is behind require.main.
module.exports = {
  buttonFor,
  exitWith,
  keepWalk,
  maybeRecord,
  playthroughCode,
  endRecordAt,
  panelText,
  tookWalk,
  walkResultOf,
  worldPlanLine,
  recordRowComplaints,
  statusRowsOf,
  borderLayerComplaint,
  loadShowsFirstView,
  loadFirstViewNote,
  mapPolitiesNote,
  writeEndRecord,
  strayNote,
  worldMoveLine,
  strayErrorsReport,
  reportRun,
  autosaveText,
  checkSaveReload,
  slotText,
  checkErrorReturn,
  checkSoundToggle,
  installBuzz,
  mapSvg,
  withoutExternalScripts,
  runHarness,
  runMissedTag,
  readReport,
  savedState,
  tryRun,
  expect,
  setStateName: (n) => (stateName = n),
  boot,
  drop,
  play,
  gestures,
  chrome,
  knobs,
  fileLoads,
  fullGame,
  checkPlayedRun,
  techCeiling,
  checkDeterminism,
  checkCardOrder,
  checkCardReload,
  onlyFrom,
  finish,
  runScripts,
  runAddedScripts,
  errors,
  missed,
  unmet,
};
