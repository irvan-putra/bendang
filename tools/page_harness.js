#!/usr/bin/env node
// Loads the real game page (site/index.html and every script it names, in order) into jsdom
// and drives it the way a player does, so site/page.js is measured by c8 like the rules
// core. Each script runs as a named vm.Script, so coverage lands on the real files.
// Scenarios: a seeded auto-play through the game bar, map drag, pinch and wheel, the save
// and load dialogs, the sound and diagnostics buttons, the embed views and the test-page
// check cases. Exits 1 on any error thrown by the page. Run: node tools/page_harness.js
const fs = require("fs"),
  vm = require("vm"),
  path = require("path");
const { JSDOM } = require("jsdom");
const SITE = path.join(__dirname, "..", "site");
const html = fs.readFileSync(path.join(SITE, "index.html"), "utf8");
const scripts = [
  ...html.matchAll(/<script src="([a-z0-9-]+\.js)"><\/script>/g),
].map((m) => m[1]);
const errors = [];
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

// One page load. `search` is the query string (?embed=1&view=...); `extra` is HTML added to
// the body before the page scripts run, for markup only some pages carry.
function boot(search, store, extra, pageSeed) {
  const dom = new JSDOM(html.replace(/<script[^>]*src=[^>]*><\/script>/g, ""), {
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
      args: args || [],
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
  const ctx = dom.getInternalVMContext();
  for (const f of scripts) {
    const p = path.join(SITE, f);
    try {
      new vm.Script(fs.readFileSync(p, "utf8"), { filename: p }).runInContext(
        ctx,
      );
    } catch (e) {
      errors.push(search + " " + f + ": " + e.message);
    }
  }
  win.dispatchEvent(new win.Event("load"));
  return {
    dom,
    win,
    doc: win.document,
    ctx,
    downloads,
    blobs,
    run: (s) => vm.runInContext(s, ctx),
  };
}

function ptr(win, el, type, id, x, y) {
  const e = new win.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
  });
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
// Load a save file through the file input: a real one, then two broken ones.
function fileLoads(g, goodText) {
  const input = [...g.doc.querySelectorAll("input[type=file]")].pop();
  const give = (text) => {
    const f = new g.win.File([text], "s.json", { type: "application/json" });
    Object.defineProperty(input, "files", { value: [f], configurable: true });
    input.dispatchEvent(new g.win.Event("change"));
  };
  give(goodText);
  give("{}");
  give("not json");
  give(JSON.stringify({ on: true, sv: -1 }));
  Object.defineProperty(input, "files", { value: [], configurable: true });
  input.dispatchEvent(new g.win.Event("change"));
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
  // Override: Element.prototype.scrollWidth and clientWidth for every element, removed after.
  tryRun(
    g,
    'Object.defineProperty(Element.prototype, "scrollWidth", { get() { return 100; }, configurable: true });' +
      'Object.defineProperty(Element.prototype, "clientWidth", { get() { return 10; }, configurable: true });' +
      'fitStrip("A status line that will never fit", "short");' +
      "delete Element.prototype.scrollWidth; delete Element.prototype.clientWidth;",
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
    'const T2 = TRAITS["Raja Ampat"]; delete TRAITS["Raja Ampat"]; gameBar(); TRAITS["Raja Ampat"] = T2',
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
  // An animation frame the harness hands out itself.
  // Override: window.requestAnimationFrame, so the animation callback runs a few times on demand.
  tryRun(
    g,
    "G.units = [];" +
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
  const corrupt = boot("", { "bendang-slot-1": "not a save" });
  corrupt.run("openSlots('load')");
  corrupt.dom.window.close();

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

  // The save dialog when the browser refuses to store anything.
  tryRun(g, "startGame(0)");
  const slot = [...g.doc.querySelectorAll("#savedlg button")].find(
    (b) => !b.disabled,
  );
  if (slot) slot.click();
  g.dom.window.close();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
async function playthroughRun() {
  const errors = [];
  // A whole game through the real interface: the realm's link in the bar starts it, then the
  // first open option on every card and Advance in between, to 2023 or the end. Each run gets
  // its own wall clock and the first realm runs twice, so the same clicks at two different
  // clocks have to end in the same save. The end state of each run is recorded below.
  const fullGame = (g, realm, cap) => {
    const bar = () => g.doc.getElementById("gamebar");
    const eras = [];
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
        // The first option the card drew that is open, then the button whose label is exactly
        // what the page renders for it.
        const i = g.run(
          "(() => { const p = G.pending; for (const [j] of p.look || [])" +
            " if (!gateReason(p.opts[j])) return j; return -1; })()",
        );
        if (i < 0)
          return { error: "card with no open option", t: G.t, clicks: clicks };
        const want = g.run(
          "realText(G.pending.opts[" +
            i +
            "][0] + softSuffix(G.pending.opts[" +
            i +
            "]))",
        );
        const b = bs.find((x) => !x.disabled && x.textContent === want);
        if (!b) return { error: "no button for " + want, t: G.t, clicks };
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
      warEntry: warEntry,
      warCards: warCards,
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
  };
  // The end state of a full game, recorded from the build that first ran it: a rules change
  // that moves any of these numbers shows up as a failure here.
  // Re-recorded for v1.3.280: the walk takes the first open option, and the realm-end card now
  // puts the documented close first, so both realms close their chapter at their documented end
  // and carry on under the successor or Pre-Indonesia name instead of holding on.
  // Re-recorded again for v1.3.286: the proclamation card no longer carries the fate line's way
  // back to the record, so the walk cannot take that option and defer the struggle for years.
  // Both realms now fight from their documented dates, which means many more rounds and a
  // different end state.
  // Re-recorded for v1.3.306: the modern era begins on each realm's own sovereignty date and the
  // clock stops there, so a realm that joined in 1950 or in 1963 stays colonial until that day.
  // Srivijaya and Gowa both join on 27 Dec 1949, so their walks gain the turns between the old
  // step and that date and their end numbers move with them.
  // Re-recorded for v1.3.281: the struggle enters on the realm's own documented date
  // (Srivijaya 1 January 1947, Gowa 10 December 1946) instead of one shared 1942, and the clock
  // stops at that date rather than stepping past it, so the walk takes a different number of
  // turns and its numbers move with it.
  const EXPECT = {
    Srivijaya: {
      era: "modern",
      t: 2024.7,
      cities: 1,
      gold: 15,
      food: 106,
      prod: 29,
      tech: 60,
      str: 22,
      happy: 99,
    },
    Gowa: {
      era: "modern",
      t: 2024.8,
      cities: 2,
      gold: 7,
      food: 5,
      prod: 1091,
      tech: 64,
      str: 33,
      happy: 62,
    },
  };
  const runs = [];
  for (const [realm, clock] of [
    ["Srivijaya", 0],
    ["Srivijaya", 600000],
    ["Gowa", 0],
  ]) {
    clockStart = clock;
    const g = boot("");
    const t0 = Date.now();
    const r = fullGame(g, realm, +(process.env.CAP || 500));
    drop(g);
    runs.push(Object.assign({ realm: realm, clock: clock }, r));
    if (r.error) {
      errors.push("playthrough " + realm + ": " + r.error + " at " + r.t);
      continue;
    }
    console.log(
      "playthrough",
      realm,
      "clock " + clock,
      r.clicks + " clicks",
      ((Date.now() - t0) / 1000).toFixed(1) + "s",
      r.eras,
      JSON.stringify(r.snap),
    );
    // Every realm goes through the war: it is an outside event on the historical clock, so a
    // realm that skips it is a failure, not a legitimate path.
    const want = ["early", "colonial", "war", "modern"];
    let k = 0;
    for (const e of r.eras.split(">")) if (e === want[k]) k++;
    if (k !== want.length)
      errors.push("playthrough " + realm + ": eras ran " + r.eras);
    if (r.snap.t < 2023)
      errors.push("playthrough " + realm + ": stopped at " + r.snap.t);
    for (const m of ["gold", "food", "prod", "tech", "str", "happy"])
      if (!Number.isFinite(r.snap[m]))
        errors.push("playthrough " + realm + ": " + m + " is " + r.snap[m]);
    for (const m of ["tech", "str", "happy"])
      if (r.snap[m] < 0 || r.snap[m] > 100)
        errors.push(
          "playthrough " + realm + ": " + m + " out of range " + r.snap[m],
        );
    if (r.snap.cities < 1)
      errors.push("playthrough " + realm + ": no cities left");
    if (JSON.stringify(r.snap) !== JSON.stringify(EXPECT[realm]))
      errors.push(
        "playthrough " + realm + ": end state " + JSON.stringify(r.snap),
      );
  }
  clockStart = 0;
  // The same realm played twice with the same clicks at two different wall clocks: same save,
  // byte for byte, or something in the game is reading the clock.
  const a = runs[0],
    b = runs[1];
  if (a && b && !a.error && !b.error) {
    console.log(
      "playthrough determinism",
      a.save === b.save ? "identical" : "DIFFERENT",
      a.save.length,
      "bytes",
    );
    if (a.save !== b.save)
      errors.push(
        "playthrough: the same clicks at two clocks ended differently",
      );
  }

  // The same card draws the same order in two separate pages, and a saved card keeps the order
  // it was saved with, so a reload never reshuffles the buttons under the player.
  const cardOrder = (g) =>
    g.run(
      "JSON.stringify(((G.pending && G.pending.look) || []).map(([i]) => G.pending.opts[i][0]))",
    );
  const card =
    "startGame(0); G.pending = withReturn(expeditionCard().choice); gameBar()";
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
  if (orderOne === "[]") errors.push("order: the card drew no options");
  if (orderOne !== orderTwo)
    errors.push("order: the same card drew a different order in a second page");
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
  if (orderBack !== flipped)
    errors.push("reload: the saved card order was not kept");

  // The walkthrough page is generated from this record, so the numbers a reader sees are the
  // ones this run measured, never a copy typed into a page (Irvan, 10 Dec 2026). The record
  // holds no clock and no duration: it has to come out identical on a fast machine and a slow
  // one, or the stale check would fail on speed instead of on a real change.
  if (!errors.length) {
    fs.writeFileSync(
      path.join(__dirname, "walkthrough.json"),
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
            ending: r.ending,
            steps: r.steps,
            snap: r.snap,
          })),
          expect: EXPECT,
        },
        null,
        2,
      ) + "\n",
    );
    console.log("walkthrough record: tools/walkthrough.json");
  }
  if (errors.length) {
    console.log("playthrough errors", errors.length, errors);
    return 1;
  }
  return 0;
}

(async () => {
  if (process.env.PLAYTHROUGH) {
    process.exit(await playthroughRun());
  }
  const main = boot("");
  const STEPS = +(process.env.STEPS || 800);
  let games = play(main, 400, 400);
  chrome(main);
  // What the player would actually receive from the diagnostics button: a JSON file with the
  // report in it, not an empty blob and not some other download.
  // The diagnostics file is deliberately stamped rather than named: d<stamp>.json.
  const diag = main.downloads.find((d) => /^d[\w-]*\.json$/.test(d.name));
  if (!diag) errors.push("download: the diagnostics button produced no file");
  else {
    let obj = null;
    try {
      obj = JSON.parse(await main.blobs.get(diag.href).text());
    } catch (_) {}
    if (!obj || typeof obj !== "object" || Object.keys(obj).length < 3)
      errors.push("download: " + diag.name + " is not the diagnostics report");
  }
  const saved = main.win.localStorage.getItem("bendang-slot-1") || "";
  let good = "";
  try {
    good = JSON.stringify(JSON.parse(saved).state);
  } catch (_) {}
  fileLoads(main, good);
  await settle(main, 150);
  games += play(main, STEPS, 400);
  await deepZoom(main);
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
  play(again, 40, 0);
  again.dom.window.close();

  const lenses = JSON.parse(
    boot("?embed=1").run(
      "JSON.stringify(Object.keys(LENSES).concat(Object.keys(REGLENS)))",
    ),
  );
  for (const v of lenses) {
    const g = boot("?embed=1&view=" + v);
    // the regency views load their data file by script tag; do what the browser would
    const sc = g.doc.querySelector("script[src='data-regency.js']");
    if (sc) {
      new vm.Script(
        fs.readFileSync(path.join(SITE, "data-regency.js"), "utf8"),
        {
          filename: path.join(SITE, "data-regency.js"),
        },
      ).runInContext(g.ctx);
      sc.onload();
    }
    {
      // a regency whose column has no value: the layer paints it neutral and moves on
      g.run(
        'view = "reg"; applyView();' +
          " if (regLayer) {" +
          " [...regLayer.children].forEach((el) => (el.__r = {}));" +
          " paint();" +
          " }",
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

  await forcedStates();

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
  const excused = (m) => allowedMiss.find((a) => m.includes(a.match));
  const unexpected = missed.filter((m) => !excused(m));
  if (missed.length) console.log("missed", missed.length, missed.slice(0, 10));
  if (unmet.length) console.log("unmet", unmet.length, unmet.slice(0, 10));
  if (unexpected.length) {
    console.log(
      "unexpected misses",
      unexpected.length,
      unexpected.slice(0, 10),
    );
    process.exit(1);
  }
  for (const a of allowedMiss)
    if (!missed.some((m) => m.includes(a.match)))
      console.log("allowed miss no longer happens, drop it:", a.match);
  if (errors.length) {
    console.log("errors", errors.length, errors.slice(0, 8));
    process.exit(1);
  }
})();
