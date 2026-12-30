#!/usr/bin/env node
// Crawls the deployed site: every page the repository carries has to be live, and every internal
// reference on it has to answer. This is the half of the link work that only the live site can
// answer, because it sees what was actually deployed rather than what is in the tree.
//
// It reads attributes rather than anchors, so a full address written across two lines cannot hide
// from it, and it fetches with a cache-busting query so a CDN cannot answer for the origin.
//   node tools/crawl_live.js                       report and fail on anything that is not 200
//   node tools/crawl_live.js --report-only         report and still exit 0
//   node tools/crawl_live.js --base https://example.test/bendang/
// Exit code 1 when a page or a reference does not answer 200, unless --report-only.
const fs = require("fs"),
  path = require("path");
const {
  pagesUnder,
  refsOf,
  resolve,
  BASE,
  SITE,
} = require("./check_page_refs.js");

const arg = (name, fallback) => {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const stamp = String(Date.now());
const POOL = 8;
const TRIES = 2;

/** One URL, with the cache-buster, retried once: a cold edge is not a broken page. */
async function statusOf(url, tries = TRIES) {
  const target = url + (url.includes("?") ? "&" : "?") + "v=" + stamp;
  try {
    const r = await fetch(target, {
      redirect: "follow",
      headers: { "user-agent": "bendang-crawl/1.0" },
    });
    if (r.status < 500 || tries <= 1) return r.status;
  } catch (e) {
    if (tries <= 1) return e.message;
  }
  // One more try: a cold edge is not a broken page, and the last try answers either way.
  return statusOf(url, tries - 1);
}

/** The bytes the live site serves for a file, with the same cache-buster. */
async function bodyOf(url) {
  const target = url + (url.includes("?") ? "&" : "?") + "v=" + stamp;
  const r = await fetch(target, {
    redirect: "follow",
    headers: { "user-agent": "bendang-crawl/1.0" },
  });
  if (r.status !== 200) return null;
  // The bytes, not the text. A PDF or a PNG is not UTF-8, and reading one as text and writing it
  // back changes its length (355108 bytes of PDF read and re-encoded is 611753), so every binary
  // file the site references read as a mismatch against its own tree copy on every run.
  return Buffer.from(await r.arrayBuffer());
}

/** Fetch a list of URLs with a small pool, keeping the answers in the order asked. */
async function statuses(urls) {
  const out = new Map();
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const url = urls[next++];
      out.set(url, await statusOf(url));
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(POOL, urls.length) }, worker),
  );
  return out;
}

// The options are arguments rather than module-level, so the tests can drive a crawl of a fixture
// tree with a stubbed fetch instead of the live site.
async function crawl(opts = {}) {
  const base = (opts.base || BASE).replace(/\/?$/, "/");
  const site = opts.site || SITE;
  const reportOnly = !!opts.reportOnly;
  const pages = pagesUnder(site);
  const pageStatus = await statuses(pages.map((p) => base + p));
  const failures = [];
  for (const page of pages) {
    const status = pageStatus.get(base + page);
    if (status !== 200)
      failures.push({
        page,
        target: page,
        status,
        what: "the page itself",
      });
  }

  const wanted = new Map(); // url -> pages that reference it
  for (const page of pages) {
    if (pageStatus.get(base + page) !== 200) continue;
    const html = fs.readFileSync(path.join(site, page), "utf8");
    for (const raw of refsOf(html)) {
      const r = resolve(base, page, raw);
      if (r.kind !== "site") continue;
      const url = base + r.file;
      if (!wanted.has(url)) wanted.set(url, []);
      wanted.get(url).push(page);
    }
  }

  const refStatus = await statuses([...wanted.keys()]);
  for (const [url, from] of wanted) {
    const status = refStatus.get(url);
    if (status === 200) continue;
    for (const page of from)
      failures.push({
        page,
        target: url.slice(base.length),
        status,
        what: "a reference",
      });
  }

  // A 200 is not proof that the deploy published this tree: a deploy that stops at its guard
  // leaves the previous tree being served, and every page still answers 200. So every file the
  // crawl asked for is compared, byte for byte, against the tree it is standing in - which the
  // workflow checks out at the commit that deployed.
  const served = [...pages.map((p) => [base + p, p])];
  for (const [url] of wanted) served.push([url, url.slice(base.length)]);
  for (const [url, file] of served) {
    const status = pageStatus.get(url) || refStatus.get(url);
    if (status !== 200) continue;
    let local;
    try {
      local = fs.readFileSync(path.join(site, file));
    } catch (e) {
      continue;
    }
    const live = await bodyOf(url);
    if (live && live.equals(local)) continue;
    failures.push({
      page: file,
      target: file,
      status: live
        ? live.length + " bytes, the tree has " + local.length
        : "no body",
      what: "the bytes served",
    });
  }

  for (const f of failures)
    console.log(
      "FAIL " +
        path.join("site", f.page) +
        ": " +
        f.what +
        " " +
        f.target +
        " answered " +
        f.status,
    );
  const live =
    pages.length - failures.filter((f) => f.what === "the page itself").length;
  const refs = wanted.size;
  if (failures.length === 0)
    console.log(
      "ok   " +
        live +
        " of " +
        pages.length +
        " pages live, and all " +
        refs +
        " references answer",
    );
  else
    console.log(
      "     " +
        live +
        " of " +
        pages.length +
        " pages live, " +
        refs +
        " references checked, " +
        failures.length +
        " failures",
    );
  if (reportOnly && failures.length)
    console.log("report-only: the failures above did not fail this run");
  return reportOnly ? 0 : failures.length ? 1 : 0;
}

if (require.main === module) {
  crawl({
    base: arg("base", BASE),
    site: arg("site", SITE),
    reportOnly: process.argv.includes("--report-only"),
  }).then((code) => {
    process.exitCode = code;
  });
}

module.exports = { crawl, statusOf, statuses, bodyOf };
