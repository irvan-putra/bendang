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
  { open } = require("./shot_common"),
  { writeLabel } = require("./write_version_label");

// The label is generated, not committed, so a local shot writes it first (bendang; Irvan,
// 25 December 2026: the pipeline generates it into the tree it publishes).
writeLabel("site");

const VIEW = { width: 411, height: 891, scale: 2.625 };

async function shoot(pagePath) {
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
          bar: el ? { text: el.textContent, top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) } : null,
        };
      })()`,
      returnByValue: true,
    },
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
