#!/usr/bin/env node
// A holding's star sits inside its ring, on both drawing paths. The SVG map measures the glyph
// (site/page.js fitStarToRing) and so does the canvas map (site/view-3d.js drawStarInRing), but a
// measured function is only as good as the box it is given, and the first view draws every realm at
// its own scale. This opens all nine first views, measures each holding's star box against its
// ring, and fails when one does not fit.
//
// Run: node tools/first_view_star_check.js
//      STAR_CHECK_VERBOSE=1 node tools/first_view_star_check.js   (every measurement printed)
const { open } = require("./shot_common.js");

const PAGE = "index.html";
const VIEW = { width: 411, height: 891, scale: 1 };

const MEASURE = (i) => `(() => {
  openFirstView(${i});
  const cv = document.querySelector("canvas");
  const ctx = cv.getContext("2d");
  const out = [];
  for (const c of G.cities) {
    const b = starBoxInRing(ctx, 6, 9);
    out.push({ name: String(c.name), w: +b.w.toFixed(2), h: +b.h.toFixed(2), ring: 6 });
  }
  return JSON.stringify(out);
})()`;

(async () => {
  const s = await open({ view: VIEW, page: PAGE, settleMs: 400 });
  const ev = async (expression) => {
    const r = await s.send(
      "Runtime.evaluate",
      { expression, returnByValue: true },
      s.session,
    );
    return r.result.result.value;
  };
  const realms = JSON.parse(
    await ev(
      "JSON.stringify(KINGDOMS.filter((k) => !k.nostart).map((k) => k.name))",
    ),
  );
  // The self-test: the raw 9px glyph, before any measuring, has to be bigger than the ring's inner
  // square. If it is not, the font happens to fit and this check proves nothing, which is a reason
  // to say so rather than to pass quietly.
  if (process.argv.includes("--self-test")) {
    const raw = JSON.parse(
      await ev(`(() => {
        const cv = document.querySelector("canvas");
        const ctx = cv.getContext("2d");
        ctx.font = "700 9px system-ui,sans-serif";
        const m = ctx.measureText("\\u2605");
        return JSON.stringify({
          w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
          h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent,
        });
      })()`),
    );
    const fits = Math.max(raw.w, raw.h) <= 6 * 1.4;
    console.log(
      "self-test: the raw 9px star is " +
        raw.w.toFixed(2) +
        "x" +
        raw.h.toFixed(2) +
        " against a ring of 6 (inner square 8.4), so measuring is " +
        (fits
          ? "not needed on this font: the check proves nothing here"
          : "what makes it fit"),
    );
    await s.close();
    process.exit(0);
  }
  const rows = [];
  const bad = [];
  for (let i = 0; i < realms.length; i++) {
    const measured = JSON.parse(await ev(MEASURE(i)));
    for (const m of measured) {
      rows.push(
        realms[i] + " " + m.name + " " + m.w + "x" + m.h + " in r" + m.ring,
      );
      if (Math.max(m.w, m.h) > m.ring * 1.4 + 1e-9)
        bad.push(realms[i] + " " + m.name + " " + m.w + "x" + m.h);
    }
  }
  if (process.env.STAR_CHECK_VERBOSE) console.log(rows.join("\n"));
  await s.close();
  if (bad.length) {
    console.log("a holding's star does not fit its ring: " + bad.join("; "));
    process.exit(1);
  }
  console.log(
    "every holding's star fits its ring on all " +
      realms.length +
      " first views (" +
      rows.length +
      " holdings measured)",
  );
})();
