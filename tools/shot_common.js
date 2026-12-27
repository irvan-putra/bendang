#!/usr/bin/env node
// The headless-Chrome machinery the screenshot tools share: serve site/ the way the published site
// is served, open Chrome on one tab at a phone's size, load a page in it, and hand back a session
// that can run a script in the page and capture a screenshot.
//
// tools/version_label_shot.js carries the one shot that is left; this machinery lives here so a fix
// to the way shots are taken is a fix to it (Irvan, 24 December 2026: one definition, not two).
const fs = require("fs"),
  http = require("http"),
  path = require("path"),
  os = require("os"),
  { spawn } = require("child_process");

const SITE = path.join(__dirname, "..", "site");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

/** A static server over site/, the way the published site is served. */
function serve() {
  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".png": "image/png",
    ".svg": "image/svg+xml",
  };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/" || p.endsWith("/")) p = p + "index.html";
    // Held inside the site folder by construction: a request that climbs out is a 404.
    const f = path.resolve(SITE, "." + p);
    const rel = path.relative(path.resolve(SITE), f);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      res.writeHead(404);
      res.end("no");
      return;
    }
    fs.readFile(f, (e, d) => {
      if (e) {
        res.writeHead(404);
        res.end("no");
        return;
      }
      res.writeHead(200, {
        "content-type": types[path.extname(f)] || "application/octet-stream",
      });
      res.end(d);
    });
  });
  return new Promise((r) => server.listen(0, () => r(server)));
}

/**
 * Chrome on one tab, at `view`'s size, with `page` loaded and settled.
 *
 * `send` speaks Chrome's protocol to that tab; `close` shuts the tab, the browser and the server
 * down. `settleMs` is time for the page's own scripts to draw after the load event.
 */
async function open({ view, page, settleMs = 0 }) {
  const server = await serve();
  const port = server.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shot-"));
  const child = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--remote-debugging-port=0",
      "--user-data-dir=" + dir,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let buf = "";
  const wsUrl = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.stderr.on("data", (d) => {
      buf += d.toString();
      const m = buf.match(/ws:\/\/[^\s]+/);
      if (m) resolve(m[0]);
    });
  });
  const sock = new WebSocket(wsUrl);
  const pending = new Map(),
    listeners = new Map();
  let id = 0;
  sock.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const answer = pending.get(m.id);
      if (typeof answer === "function") answer(m);
      pending.delete(m.id);
    }
    const w = m.method && listeners.get(m.method);
    if (typeof w === "function") {
      listeners.delete(m.method);
      w(m);
    }
  });
  const send = (method, params, sessionId) =>
    new Promise((res) => {
      const i = ++id;
      pending.set(i, res);
      sock.send(JSON.stringify({ id: i, method, params, sessionId }));
    });
  await new Promise((r) => sock.addEventListener("open", r));
  const target = await send("Target.createTarget", { url: "about:blank" });
  const targetId = target.result.targetId;
  const session = (
    await send("Target.attachToTarget", { targetId, flatten: true })
  ).result.sessionId;
  await send("Page.enable", {}, session);
  await send(
    "Emulation.setDeviceMetricsOverride",
    {
      width: view.width,
      height: view.height,
      deviceScaleFactor: view.scale,
      mobile: true,
    },
    session,
  );
  const loaded = new Promise((r) => listeners.set("Page.loadEventFired", r));
  await send(
    "Page.navigate",
    { url: "http://127.0.0.1:" + port + "/" + page },
    session,
  );
  await loaded;
  if (settleMs) await new Promise((r) => setTimeout(r, settleMs));
  const close = async () => {
    await send("Target.closeTarget", { targetId });
    sock.close();
    child.kill();
    server.close();
  };
  return { send, session, targetId, port, close };
}

/**
 * A first view open in the page, with one expression evaluator. Both first-view checks need
 * exactly this, and they carried their own copy of it: fourteen lines and 126 tokens that the
 * duplication check counted twice (28 December 2026). The viewport and the page are the same in
 * both, so they live here rather than being passed in and kept in step by hand.
 * @param {{open?: Function}} [o] the opener, so a test can hand in a page that answers
 */
async function firstViewSession(o = {}) {
  const s = await (o.open || open)({
    view: { width: 411, height: 891, scale: 1 },
    page: "index.html",
    settleMs: 400,
  });
  const ev = async (expression) => {
    const r = await s.send(
      "Runtime.evaluate",
      { expression, returnByValue: true },
      s.session,
    );
    return r.result.result.value;
  };
  return { s, ev };
}

module.exports = { SITE, CHROME, serve, open, firstViewSession };
