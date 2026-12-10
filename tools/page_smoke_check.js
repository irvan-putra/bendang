#!/usr/bin/env node
// Loads the standalone test and prototype pages in jsdom and runs their scripts, so the drawing
// code in them is executed and measured by the coverage report, and a page that throws or draws
// nothing is named instead of sitting at 0% for ever.
// jsdom has no canvas, so a fake 2D context stands in: every drawing call is counted and does
// nothing, and every value reads back as a number or another fake. The count is what tells a page
// that still draws from a page whose script has quietly stopped drawing anything.
//   node tools/page_smoke_check.js            every page below, exit 1 when one fails
//   node tools/page_smoke_check.js --list     print the pages and stop
const fs = require("fs"),
  path = require("path"),
  vm = require("vm");
const { JSDOM } = require("jsdom");

const SITE = path.join(__dirname, "..", "site");
const PAGES = [
  "horizon-tiles.html",
  "horizon-tiles-2.html",
  "horizon-tiles-3.html",
  "horizon-world-tiles.html",
  "horizon-world-tiles-2.html",
  "horizon-world-tiles-3.html",
  "horizon-world-tiles-4.html",
  "horizon-world-tiles-5.html",
  "realms.html",
  "bench/flat-1.5k.html",
  "bench/stack-1.5k.html",
];

if (process.argv.includes("--list")) {
  for (const p of PAGES) console.log(p);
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
          return (x, y, w, h) => ({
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
// How long a page gets to draw. The world tile pages build tens of thousands of polygons, so
// they need longer than one frame.
const WAIT = +process.env.BENDANG_PAGE_WAIT || 2000;

async function load(page) {
  const file = path.join(SITE, page);
  const html = fs.readFileSync(file, "utf8");
  // Scripts run in the order the page names them, inline ones included: a bench page sets its
  // config in an inline script that the file after it reads. A page names its scripts relative
  // to itself, so "../data-hexes.js" from site/debug/ is site/data-hexes.js.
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
  const errors = [];
  const ink = { n: 0 };
  const dom = new JSDOM(html, {
    url: "https://vanipy.com/bendang/" + page,
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const win = dom.window;
  win.HTMLCanvasElement.prototype.getContext = function () {
    return fake2d(this, ink);
  };
  win.HTMLCanvasElement.prototype.toDataURL = () => "data:,";
  // jsdom has no matchMedia and no fetch. A page asks matchMedia for its width and fetches a
  // page or a data file beside it; the stub answers from the file on disk, so the code that
  // reads the answer runs.
  win.matchMedia = (q) => ({
    media: q,
    matches: false,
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
  win.addEventListener("error", (e) =>
    errors.push((e.message || "error") + " @" + (e.filename || "")),
  );
  // A promise a page does not catch is a page that stopped working just as quietly.
  win.addEventListener("unhandledrejection", (e) =>
    errors.push(
      "unhandled rejection: " + ((e.reason && e.reason.message) || e.reason),
    ),
  );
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
  // A few animation frames, so a page that draws on a frame runs its drawing code.
  await sleep(WAIT);
  win.close();
  return { page, scripts: scripts.length, errors, draws: ink.n };
}

(async () => {
  let bad = 0;
  for (const page of PAGES) {
    let r;
    try {
      r = await load(page);
    } catch (e) {
      bad++;
      console.log("[FAIL] " + page + ": " + e.message);
      continue;
    }
    if (r.errors.length) {
      bad++;
      console.log(
        "[FAIL] " +
          page +
          ": " +
          r.errors.slice(0, 3).join(" | ").slice(0, 500),
      );
      continue;
    }
    if (!r.draws) {
      bad++;
      console.log("[FAIL] " + page + ": ran without an error but drew nothing");
      continue;
    }
    console.log(
      "ok   " +
        page +
        " (" +
        r.scripts +
        " scripts, " +
        r.draws +
        " draw calls)",
    );
  }
  console.log(
    PAGES.length - bad + " of " + PAGES.length + " pages ran and drew.",
  );
  process.exit(bad ? 1 : 0);
})();
