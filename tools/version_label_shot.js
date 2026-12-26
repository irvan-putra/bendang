#!/usr/bin/env node
// A phone-size screenshot of one page, scrolled to the bottom, for checking the version label
// (Irvan, 24 December 2026: the version must stay visible while scrolling on every bendang page).
//
// It opens site/ in headless Chrome through tools/shot_common.js, emulates Irvan's phone
// (411 by 891 at 2.625), scrolls to the end of
// the page and captures the viewport as it then looks.
//
// Run: node tools/version_label_shot.js index.html /tmp/game.png
//      node tools/version_label_shot.js details/ /tmp/details.png
//      node tools/version_label_shot.js index.html /tmp/mid.png 0.5   (half way down)
const fs = require("fs"),
  { open: openTab } = require("./shot_common"),
  { writeLabel } = require("./write_version_label");

const VIEW = { width: 411, height: 891, scale: 2.625 };

/**
 * The script that runs in the page: scroll to `at` ("bottom" or a fraction of the way down), then
 * report where it landed and where the version bar is, which is what the tool prints.
 */
function scrollScript(at) {
  return `(() => {
        const at = ${JSON.stringify(at)};
        const max = document.documentElement.scrollHeight - innerHeight;
        window.scrollTo(0, at === "bottom" ? max : Math.round(max * Number(at)));
        const el = document.querySelector(".version-bar") || document.querySelector("#maptop");
        const r = el ? el.getBoundingClientRect() : null;
        return {
          y: Math.round(scrollY),
          height: document.documentElement.scrollHeight,
          bar: el ? { text: el.textContent, top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) } : null,
        };
      })()`;
}

/**
 * One shot: the page scrolled to `at`, captured as a PNG, with the scroll position and the bar's
 * box read back out of the page. `deps.open` is the browser machinery, so a test can hand in a tab
 * that answers without Chrome.
 * @param {string} pagePath the page, relative to site/
 * @param {string} at "bottom", or a fraction of the way down
 * @param {{open: Function}} [deps]
 */
async function shoot(pagePath, at, deps) {
  const { open } = deps || { open: openTab };
  const {
    send,
    session: s,
    close,
  } = await open({
    view: VIEW,
    page: pagePath,
    settleMs: 700,
  });
  const scrolled = await send(
    "Runtime.evaluate",
    { expression: scrollScript(at), returnByValue: true },
    s,
  );
  await new Promise((r) => setTimeout(r, 300));
  const shot = await send("Page.captureScreenshot", { format: "png" }, s);
  await close();
  return {
    png: Buffer.from(shot.result.data, "base64"),
    info: scrolled.result.result.value,
  };
}

/**
 * The run: one shot written to a file, with a line saying where it landed and where the bar was.
 * The arguments are handed in, so a test can drive the tool without the command line.
 * @param {{args?: string[], deps?: object, writeLabel?: Function, log?: Function, err?: Function}} [o]
 */
async function main(o) {
  const opt = Object.assign(
    { log: console.log, err: console.error, writeLabel },
    o,
  );
  const args = opt.args || process.argv.slice(2);
  const [pagePath, out] = args;
  if (!pagePath || !out) {
    opt.err("usage: node tools/version_label_shot.js <page> <out.png>");
    return 1;
  }
  try {
    // The label is generated, not committed, so a local shot writes it first (bendang; Irvan,
    // 25 December 2026: the pipeline generates it into the tree it publishes).
    opt.writeLabel("site");
    const { png, info } = await shoot(pagePath, args[2] || "bottom", opt.deps);
    fs.writeFileSync(out, png);
    opt.log(
      out +
        ": scrolled to " +
        info.y +
        " of " +
        info.height +
        ", bar " +
        JSON.stringify(info.bar),
    );
    return 0;
  } catch (e) {
    opt.err(String(e && e.message ? e.message : e));
    return 1;
  }
}

module.exports = { VIEW, scrollScript, shoot, main };
if (require.main === module) main().then((code) => process.exit(code));
