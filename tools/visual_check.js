#!/usr/bin/env node
// The pages as pixels: every page in the list is screenshotted in headless Chrome at a phone's
// size and compared with the picture committed beside it. A page that moved by more than a few
// pixels fails, and the difference is written out so a person can look at what moved.
//
// Why this exists next to the HTML, CSS and accessibility checks: those read the source. A change
// to a stylesheet, a font that stops loading, a table that stops fitting a phone, an element that
// overlaps another: all of it passes every one of them and none of it is visible until somebody
// looks. This is the check that looks.
//
// Two things it learned the hard way, both now guards rather than comments:
//
// The pages are served over HTTP, not opened as files. details/index.html embeds the game page in
// an iframe by the relative address "../?embed=1&view=terrain", which over file:// is the site
// folder, so the shot was the page with a directory listing inside it: a picture of nothing that
// compared equal to another picture of nothing. Served, that address is the map the page means.
//
// Every shot is checked against the page it is supposed to be before it is compared: the document
// title has to be the one the list names, and the document must not be a directory listing. A
// baseline of the wrong page is worse than no baseline, because it passes.
//
// The size is Irvan's phone, because that is where he plays: a Galaxy A24, 411 by 891 CSS pixels
// at a device scale factor of 2.625, which is its 1080 by 2340 screen. The pictures are therefore
// 1079 by 2339. A desktop window is not shot: it would double the pictures and the minutes for a
// size he does not use.
//
// Run: node tools/visual_check.js            compare every page with its picture
//      node tools/visual_check.js --update   rewrite the pictures from what is there now
// Exit code 1 on a page that moved, a page that is not the page, or no page at all.
const common = require("./check_common.js"),
  fs = require("fs"),
  http = require("http"),
  path = require("path"),
  { spawn, spawnSync } = require("child_process"),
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
const SHRINK = path.join(__dirname, "shrink_shot.py");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

/** The pages this check looks at, the phone it looks at them on, and how far they may move. */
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

/**
 * Serve the site over HTTP for the length of the run. A page's own relative addresses only mean
 * what they mean on a server: over file:// the iframe in details/index.html is the folder.
 * Answers with the address pages are reached at, and how to stop it.
 */
function serve(root) {
  const site = path.join(root || ROOT, "site");
  const server = http.createServer((req, res) => {
    let file = path.join(site, decodeURIComponent(req.url.split("?")[0]));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory())
      file = path.join(file, "index.html");
    if (!fs.existsSync(file)) {
      res.writeHead(404);
      res.end("not here");
      return;
    }
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] || "application/octet-stream",
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () =>
      resolve({
        url: "http://127.0.0.1:" + server.address().port,
        close: () => {
          server.closeAllConnections();
          server.close();
        },
      }),
    );
  });
}

/** The flags every shot and every page read is taken with. */
function flags(o, extra) {
  return [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--hide-scrollbars",
    // Nothing off this machine, the server excepted: a page that embeds a live remote frame
    // paints whatever that frame has loaded by the time the shot is taken.
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--virtual-time-budget=4000",
  ].concat(extra, [o.url]);
}

/**
 * Run the browser once and answer with what it wrote and said. Asynchronous on purpose: the site
 * is served from this process, so a synchronous child would block the server that child is
 * waiting on.
 * @param {string[]} args
 */
function runBrowser(chrome, args) {
  return new Promise((resolve) => {
    const child = spawn(chrome || CHROME, args, {
      stdio: ["ignore", "pipe", "ignore"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d.toString()));
    child.on("error", (e) => resolve({ out, error: e.message }));
    child.on("close", () => resolve({ out, error: null }));
  });
}

/** Take one page's picture with the browser the accessibility check also uses. */
async function shoot(o) {
  const file = path.join(o.dir, o.name.replace(/\//g, "-") + ".png");
  const r = await runBrowser(
    o.chrome,
    flags({ url: o.url, chrome: o.chrome }, [
      "--force-device-scale-factor=" + o.scale,
      "--window-size=" + o.width + "," + o.height,
      "--screenshot=" + file,
    ]),
  );
  if (r.error || !fs.existsSync(file))
    return {
      file: null,
      error: r.error ? r.error : "the browser wrote no picture",
    };
  return { file, error: null };
}

/**
 * Quantise one shot in place, through tools/shrink_shot.py. Every shot goes through it, whether it
 * is being compared or written, so a fresh shot and the committed picture are the same kind of
 * picture. Answers with the reason it could not, or null when it did.
 * @param {string} file
 * @param {Function} run
 */
function shrink(file, run) {
  const r = (run || spawnSync)("python3", [SHRINK, file], { encoding: "utf8" });
  if (r.error) return r.error.message;
  if (r.status !== 0)
    return "the picture was not shrunk: " + String(r.stderr || "").trim();
  return null;
}

/**
 * The page a shot was taken of, as the browser ended up with it: its title, and whether it is a
 * directory listing. Read from the page after its own scripts have run, which is the only way to
 * see a redirect that happened in the browser.
 */
async function pageAt(o) {
  const r = await runBrowser(o.chrome, flags({ url: o.url }, ["--dump-dom"]));
  if (r.error) return { title: null, listing: false, error: r.error };
  const m = r.out.match(/<title>([^<]*)<\/title>/);
  // --dump-dom serialises the DOM back to HTML, so a title with an ampersand in it comes back as
  // the entity. The page's own words are what the list names, so the entity is read back as the
  // character it stands for.
  const text = (t) =>
    t === null
      ? null
      : t
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, "&")
          .trim();
  return {
    title: text(m ? m[1] : null),
    listing: /Index of \//.test(r.out),
    error: null,
  };
}

/**
 * Why a page is not the page it is supposed to be, or nothing when it is.
 * @param {{expect: string}} page
 * @param {{title: ?string, listing: boolean}} seen
 */
function wrongPage(page, seen) {
  if (seen.listing) return "it is a directory listing, not the page";
  if (!seen.title) return "it has no title at all";
  if (seen.title !== page.expect)
    return 'it is "' + seen.title + '", not "' + page.expect + '"';
  return null;
}

/**
 * Run the check. Everything outside is passed in, so a test can hand it pictures and pages
 * instead of a browser.
 * @param {{root?: string, dir?: string, pictures?: string, update?: boolean, shoot?: Function,
 *   pageAt?: Function, serve?: Function}} o
 */
async function main(o) {
  const root = o.root || ROOT;
  const list = plan(root);
  if (!list.pages.length)
    return { pages: 0, findings: [], error: "the visual check found no page" };
  const dir =
    o.dir ||
    fs.mkdtempSync(path.join(require("os").tmpdir(), "bendang-shots-"));
  fs.mkdirSync(dir, { recursive: true });
  const pictures = o.pictures || PICTURES;
  const site = await (o.serve || serve)(root);
  const shootOne = o.shoot || shoot;
  const readPage = o.pageAt || pageAt;
  const findings = [];
  const errors = [];
  try {
    for (const page of list.pages) {
      const url = site.url + "/" + page.name;
      // Both at once: reading the page and shooting it are two browser runs that do not need
      // each other, and one after the other is what made 46 pages cost four minutes.
      const [seen, shot] = await Promise.all([
        readPage({ url, chrome: o.chrome }),
        shootOne({
          url,
          chrome: o.chrome,
          name: page.name,
          dir,
          width: list.viewport.width,
          height: list.viewport.height,
          scale: list.viewport.scale,
        }),
      ]);
      const wrong = seen.error ? null : wrongPage(page, seen);
      if (seen.error || wrong) {
        errors.push(page.name + ": " + (seen.error || wrong));
        continue;
      }
      if (shot.error) {
        errors.push(page.name + ": " + shot.error);
        continue;
      }
      const notShrunk = (o.shrink || shrink)(shot.file);
      if (notShrunk) {
        errors.push(page.name + ": " + notShrunk);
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
  } finally {
    site.close();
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
async function cli(o) {
  const code = report(await main(Object.assign({ root: ROOT }, o)));
  if (code) process.exitCode = code;
  return code;
}

if (require.main === module)
  cli({ update: process.argv.includes("--update") }).then(() => process.exit());

module.exports = {
  main,
  report,
  cli,
  plan,
  baseline,
  compare,
  serve,
  shoot,
  pageAt,
  wrongPage,
  writeDiff,
  esmDefault,
  shrink,
};
