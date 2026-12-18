// The browser half of the accessibility check: launch headless Chrome, drive it over the DevTools
// protocol with node's own WebSocket, and run axe-core in each page. Its own file because it is
// the part that cannot be unit-tested without a browser; tools/a11y_check.js holds the part that
// can, and the coverage gate names that one.
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawn } = require("child_process");

const AXE = path.join(
  __dirname,
  "..",
  "node_modules",
  "axe-core",
  "axe.min.js",
);
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

/** The browser's DevTools address, read from the line it prints when it is ready. */
function devtoolsUrl(stderr, onReady) {
  const m = String(stderr).match(/DevTools listening on (ws:\/\/\S+)/);
  if (m) onReady(m[1]);
}

/**
 * Run axe against one page in a browser that is already running, and answer with its violations.
 * @param {{send: Function, navigate: Function}} cdp
 * @param {string} axeSource
 */
async function axeInPage(cdp, axeSource) {
  await cdp.navigate();
  const r = await cdp.send("Runtime.evaluate", {
    expression:
      axeSource + "\n;axe.run(document, {resultTypes:['violations']})",
    awaitPromise: true,
    returnByValue: true,
  });
  const value = r.result && r.result.result && r.result.result.value;
  if (!value || !Array.isArray(value.violations))
    throw new Error("axe answered with nothing");
  return value.violations;
}

/**
 * One browser for every page: launch it, attach a tab per page, run axe, close it. Answers with a
 * list of `{file, violations}` and one `error` per page that could not be read.
 */
async function auditAll(o) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-a11y-"));
  const child = spawn(
    o.chrome || CHROME || CHROME,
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
  let buffer = "";
  const url = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.stderr.on("data", (d) => {
      buffer += d.toString();
      devtoolsUrl(buffer, resolve);
    });
  });
  const sock = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let id = 0;
  sock.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
    const wait = msg.method && listeners.get(msg.method);
    if (wait) {
      listeners.delete(msg.method);
      wait();
    }
  });
  const send = (method, params, sessionId) =>
    new Promise((resolve) => {
      const i = ++id;
      pending.set(i, resolve);
      sock.send(JSON.stringify({ id: i, method, params, sessionId }));
    });
  await new Promise((resolve) => sock.addEventListener("open", resolve));
  const axeSource = fs.readFileSync(AXE, "utf8");
  const results = [];
  try {
    for (const rel of o.pages) {
      const target = await send("Target.createTarget", { url: "about:blank" });
      const sessionId = (
        await send("Target.attachToTarget", {
          targetId: target.result.targetId,
          flatten: true,
        })
      ).result.sessionId;
      await send("Page.enable", {}, sessionId);
      const loaded = new Promise((resolve) =>
        listeners.set("Page.loadEventFired", resolve),
      );
      const navigate = async () => {
        await send(
          "Page.navigate",
          { url: "file://" + path.join(o.root, "site", rel) },
          sessionId,
        );
        await loaded;
      };
      try {
        const violations = await axeInPage(
          { send: (m, p) => send(m, p, sessionId), navigate },
          axeSource,
        );
        results.push({ file: "site/" + rel, violations, error: null });
      } catch (e) {
        results.push({ file: "site/" + rel, violations: [], error: e.message });
      }
      await send("Target.closeTarget", { targetId: target.result.targetId });
    }
  } finally {
    sock.close();
    child.kill();
    // The browser is still writing its profile when it is killed; a profile left behind in /tmp is
    // not worth failing a check over.
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    } catch (e) {
      void e;
    }
  }
  return results;
}

module.exports = { auditAll, axeInPage, devtoolsUrl };
