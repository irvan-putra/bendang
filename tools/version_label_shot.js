#!/usr/bin/env node
// A phone-size screenshot of one page, scrolled to the bottom, for checking the version label
// (Irvan, 24 December 2026: the version must stay visible while scrolling on every bendang page).
//
// It serves site/ the way the published site is served, drives headless Chrome over the same
// protocol tools/picker_shot.js uses, emulates Irvan's phone (411 by 891 at 2.625), scrolls to the
// end of the page and captures the viewport as it then looks.
//
// Run: node tools/version_label_shot.js index.html /tmp/game.png
//      node tools/version_label_shot.js details/ /tmp/details.png
//      node tools/version_label_shot.js index.html /tmp/mid.png 0.5   (half way down)
const fs = require("fs"),
  http = require("http"),
  path = require("path"),
  os = require("os"),
  { spawn } = require("child_process");

const SITE = path.join(__dirname, "..", "site");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const VIEW = { width: 411, height: 891, scale: 2.625 };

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
    let f = path.join(SITE, p);
    if (p.endsWith("/")) f = path.join(f, "index.html");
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

async function shoot(pagePath) {
  const server = await serve();
  const port = server.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vlabel-"));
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
      pending.get(m.id)(m);
      pending.delete(m.id);
    }
    const w = m.method && listeners.get(m.method);
    if (w) {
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
  const t = await send("Target.createTarget", { url: "about:blank" });
  const s = (
    await send("Target.attachToTarget", {
      targetId: t.result.targetId,
      flatten: true,
    })
  ).result.sessionId;
  await send("Page.enable", {}, s);
  await send(
    "Emulation.setDeviceMetricsOverride",
    {
      width: VIEW.width,
      height: VIEW.height,
      deviceScaleFactor: VIEW.scale,
      mobile: true,
    },
    s,
  );
  const loaded = new Promise((r) => listeners.set("Page.loadEventFired", r));
  await send(
    "Page.navigate",
    { url: "http://127.0.0.1:" + port + "/" + pagePath },
    s,
  );
  await loaded;
  await new Promise((r) => setTimeout(r, 700));
  const scrolled = await send(
    "Runtime.evaluate",
    {
      expression: `(() => {
        const at = ${JSON.stringify(process.argv[4] || "bottom")};
        const max = document.documentElement.scrollHeight - innerHeight;
        window.scrollTo(0, at === "bottom" ? max : Math.round(max * Number(at)));
        const el = document.querySelector(".version-bar") || document.querySelector("#maptop");
        const r = el ? el.getBoundingClientRect() : null;
        return {
          y: Math.round(scrollY),
          height: document.documentElement.scrollHeight,
          bar: el ? { text: el.textContent.replace(/[ \n\t]+/g, " ").trim(), top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) } : null,
        };
      })()`,
      returnByValue: true,
    },
    s,
  );
  await new Promise((r) => setTimeout(r, 300));
  const shot = await send("Page.captureScreenshot", { format: "png" }, s);
  await send("Target.closeTarget", { targetId: t.result.targetId });
  sock.close();
  child.kill();
  server.close();
  return {
    png: Buffer.from(shot.result.data, "base64"),
    info: scrolled.result.result.value,
  };
}

async function main() {
  const [pagePath, out] = process.argv.slice(2);
  if (!pagePath || !out)
    throw new Error("usage: node tools/version_label_shot.js <page> <out.png>");
  const { png, info } = await shoot(pagePath);
  fs.writeFileSync(out, png);
  console.log(
    out +
      ": scrolled to " +
      info.y +
      " of " +
      info.height +
      ", bar " +
      JSON.stringify(info.bar),
  );
}

main().catch((e) => {
  console.error(String(e && e.message ? e.message : e));
  process.exit(1);
});
