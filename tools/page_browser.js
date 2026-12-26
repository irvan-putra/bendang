#!/usr/bin/env node
// One headless Chrome, a tab per page, and one script run in each: the part of a check that needs
// a real browser, written once. tools/a11y_browser.js runs axe through it and tools/visual_check.js
// reads the pages' boxes through it, so the two cannot drift in how they launch, size, drive or
// close a browser.
//
// The protocol is the browser's own, over node's own WebSocket: no client library, nothing to
// install, nothing to keep in step with Chrome.
const fs = require("fs"),
  os = require("os"),
  path = require("path"),
  { spawn } = require("child_process");

const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

/** The browser's DevTools address, read from the line it prints when it is ready. */
function devtoolsUrl(stderr, onReady) {
  const m = String(stderr).match(/DevTools listening on (ws:\/\/\S+)/);
  if (m) onReady(m[1]);
}

/** Remove the throwaway browser profile. The browser is still writing it when it is killed. */
function cleanup(dir, rm) {
  try {
    (rm || fs.rmSync)(dir, { recursive: true, force: true, maxRetries: 5 });
  } catch (e) {
    void e;
  }
}

/**
 * The browser itself, on a throwaway profile: its process, and the DevTools address it prints when
 * it is ready.
 * @param {string} chrome the browser to run
 * @param {string} dir the profile directory it writes into
 */
async function launch(chrome, dir) {
  const child = spawn(
    chrome,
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
  return {
    url,
    kill: () => child.kill(),
  };
}

/**
 * One connection to the browser's protocol: `send` asks and answers by id, `once` waits for one
 * event, and `close` lets go.
 * @param {string} url the browser's DevTools address
 */
async function connect(url) {
  const sock = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let id = 0;
  sock.addEventListener("message", (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const answer = pending.get(msg.id);
      if (typeof answer === "function") answer(msg);
      pending.delete(msg.id);
    }
    const wait = msg.method && listeners.get(msg.method);
    if (typeof wait === "function") {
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
  return {
    send,
    once: (method) => new Promise((resolve) => listeners.set(method, resolve)),
    close: () => sock.close(),
  };
}

/**
 * Open every page in its own tab, size the tab when a size is given, run the script and answer
 * with what it returned: one entry per page, `value` or `error`. One browser for the whole run,
 * because a browser per page costs more than the pages do.
 * @param {{pages: string[], url: Function, script: string, chrome?: string,
 *   width?: number, height?: number, scale?: number, rm?: Function,
 *   launch?: Function, connect?: Function}} o
 */
async function inPages(o) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bendang-browser-"));
  const browser = await (o.launch || launch)(o.chrome || CHROME, dir);
  const { send, once, close } = await (o.connect || connect)(browser.url);
  const out = [];
  try {
    for (const page of o.pages) {
      const target = await send("Target.createTarget", { url: "about:blank" });
      const sessionId = (
        await send("Target.attachToTarget", {
          targetId: target.result.targetId,
          flatten: true,
        })
      ).result.sessionId;
      await send("Page.enable", {}, sessionId);
      // The size the check asks for, when it asks for one: a headless browser started with
      // --window-size still lays the page out at 500 pixels wide, so the phone's width only
      // happens here.
      if (o.width)
        await send(
          "Emulation.setDeviceMetricsOverride",
          {
            width: o.width,
            height: o.height,
            deviceScaleFactor: o.scale || 1,
            mobile: true,
          },
          sessionId,
        );
      const loaded = once("Page.loadEventFired");
      await send("Page.navigate", { url: o.url(page) }, sessionId);
      await loaded;
      const r = await send(
        "Runtime.evaluate",
        { expression: o.script, awaitPromise: true, returnByValue: true },
        sessionId,
      );
      out.push({ page, value: answer(r).value, error: answer(r).error });
      await send("Target.closeTarget", { targetId: target.result.targetId });
    }
  } finally {
    close();
    browser.kill();
    cleanup(dir, o.rm);
  }
  return out;
}

/**
 * What one evaluated script answered, as the value or the reason there is none.
 * @param {any} r the protocol's answer
 */
function answer(r) {
  const value = r.result ? r.result.result : null;
  return {
    value: value ? value.value : null,
    error: r.error ? r.error.message : null,
  };
}

module.exports = {
  inPages,
  launch,
  connect,
  answer,
  devtoolsUrl,
  cleanup,
  CHROME,
};
