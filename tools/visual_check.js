#!/usr/bin/env node
// The pages as pixels: every page in the list is screenshotted in headless Chrome at a fixed size
// and compared with the picture committed beside it. A page that moves by more than a few pixels
// fails, and the difference is written out so a person can look at what moved.
//
// Why this exists next to the HTML, CSS and accessibility checks: those read the source. A change
// to a stylesheet, a font that stops loading, a grid that collapses at 1100 pixels, an element
// that overlaps another: all of it passes every one of them and none of it is visible until
// somebody looks. This is the check that looks.
//
// The game page is in the list, and it animates. It is frozen for the shot by the address it is
// opened with: the page reads ?still=1 and stops the morph and the turn clock. A page that cannot
// be frozen does not belong in this list, because a screenshot that differs every run teaches
// everyone to ignore the check.
//
// Run: node tools/visual_check.js            compare every page with its picture
//      node tools/visual_check.js --update   rewrite the pictures from what is there now
// Exit code 1 on a page that moved, or when no picture could be read at all.
const common = require("./check_common.js"),
  fs = require("fs"),
  path = require("path"),
  { spawnSync } = require("child_process"),
  { PNG } = require("pngjs"),
  pixelmatch = esmDefault(require("pixelmatch"));

/**
 * What a module exports, whether it is a CommonJS module or an ES module require hands back as
 * its namespace. pixelmatch is the second kind.
 * @param {any} m
 */
function esmDefault(m) {
  return m.default || m;
}

const ROOT = path.join(__dirname, "..");
const PICTURES = path.join(__dirname, "screenshots");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

/** The pages this check looks at, and the size it looks at them in. */
function plan(root) {
  return JSON.parse(
    fs.readFileSync(
      path.join(root || ROOT, "tools", "screenshots.json"),
      "utf8",
    ),
  );
}

/** The picture committed for one page, or nothing when it has never been taken. */
function baseline(file) {
  if (!fs.existsSync(file)) return null;
  return PNG.sync.read(fs.readFileSync(file));
}

/**
 * How far one picture is from another: the share of pixels that differ, and the image of where.
 * Two pictures of different sizes are all difference, which is a change of size and not a
 * difference of pixels.
 * @param {PNG} want
 * @param {PNG} got
 */
function compare(want, got) {
  if (want.width !== got.width || want.height !== got.height)
    return {
      share: 1,
      diff: null,
      size: [want.width, want.height, got.width, got.height],
    };
  const diff = new PNG({ width: want.width, height: want.height });
  const pixels = pixelmatch(
    want.data,
    got.data,
    diff.data,
    want.width,
    want.height,
    { threshold: 0.1 },
  );
  return { share: pixels / (want.width * want.height), diff, size: null };
}

/** Take one page's picture with the browser the accessibility check also uses. */
function shoot(o) {
  const file = path.join(o.dir, o.name.replace(/\//g, "-") + ".png");
  const url =
    "file://" +
    path.join(o.root, "site", o.name) +
    (o.query ? "?" + o.query : "");
  const r = spawnSync(
    o.chrome || CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      // Nothing off this machine: a page that embeds a live remote frame paints whatever that
      // frame has loaded by the time the shot is taken, which is a different picture every run.
      // Offline, the frame is the same empty box in the picture and in the comparison. The
      // checks are offline by design anyway; the live pages have their own runs.
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--force-device-scale-factor=1",
      "--window-size=" + o.width + "," + o.height,
      "--virtual-time-budget=4000",
      "--screenshot=" + file,
      url,
    ],
    { encoding: "utf8" },
  );
  if (r.error || !fs.existsSync(file))
    return {
      file: null,
      error: r.error ? r.error.message : "the browser wrote no picture",
    };
  return { file, error: null };
}

/**
 * Run the check. Everything outside is passed in, so a test can hand it pictures instead of a
 * browser.
 * @param {{root?: string, dir?: string, pictures?: string, update?: boolean,
 *   shoot?: Function}} o
 */
function main(o) {
  const root = o.root || ROOT;
  const list = plan(root);
  if (!list.pages.length)
    return { pages: 0, findings: [], error: "the visual check found no page" };
  const dir =
    o.dir ||
    fs.mkdtempSync(path.join(require("os").tmpdir(), "bendang-shots-"));
  const pictures = o.pictures || PICTURES;
  const shootOne = o.shoot || ((x) => shoot(Object.assign({ root, dir }, x)));
  const findings = [];
  const errors = [];
  for (const page of list.pages) {
    const shot = shootOne(page);
    if (shot.error) {
      errors.push(page.name + ": " + shot.error);
      continue;
    }
    const file = path.join(pictures, page.name.replace(/\//g, "-") + ".png");
    const got = PNG.sync.read(fs.readFileSync(shot.file));
    if (o.update) {
      fs.mkdirSync(pictures, { recursive: true });
      fs.copyFileSync(shot.file, file);
      continue;
    }
    const want = baseline(file);
    if (!want) {
      findings.push({
        page: page.name,
        share: 1,
        reason: "no picture committed for it",
      });
      continue;
    }
    const r = compare(want, got);
    if (r.share > list.threshold)
      findings.push({
        page: page.name,
        share: r.share,
        reason: r.size
          ? "size changed from " +
            r.size[0] +
            "x" +
            r.size[1] +
            " to " +
            r.size[2] +
            "x" +
            r.size[3]
          : "moved by " + (r.share * 100).toFixed(2) + "% of its pixels",
        diff: r.diff ? writeDiff(dir, page, r.diff) : null,
      });
  }
  if (errors.length)
    return { pages: list.pages.length, findings, error: errors.join("; ") };
  return { pages: list.pages.length, findings, error: null };
}

/** Where the difference is, so a person can look at it rather than at a number. */
function writeDiff(dir, page, diff) {
  const file = path.join(dir, page.name.replace(/\//g, "-") + "-diff.png");
  fs.writeFileSync(file, PNG.sync.write(diff));
  return file;
}

/** Print what the check found, in the shape the other checks print, and set the exit code. */
function report(r) {
  return common.finish({
    name: "visual check",
    result: r,
    line: (f) =>
      `${f.page}: ${f.reason}` +
      (f.diff ? " (difference at " + f.diff + ")" : ""),
    summary: (x) =>
      x.findings.length +
      " page" +
      (x.findings.length === 1 ? "" : "s") +
      " moved of " +
      x.pages,
  });
}

/** The command line entry: the same check, over this repository. */
function cli(o) {
  const code = report(main(Object.assign({ root: ROOT }, o)));
  if (code) process.exitCode = code;
  return code;
}

if (require.main === module) cli({ update: process.argv.includes("--update") });

module.exports = {
  main,
  cli,
  report,
  plan,
  baseline,
  compare,
  shoot,
  writeDiff,
  esmDefault,
};
