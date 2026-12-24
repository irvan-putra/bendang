#!/usr/bin/env node
// The README's realm-picker image, and the check that it still says what the game says.
//
// docs/realm-picker.png is the picker at Irvan's phone size, the nine realms with their first
// lines and their hint lines. Nothing in the image is typed in: it is a screenshot of the page
// the game serves. The text is free to change, and it changed nine times in one evening, so the
// image is tied to the text by a hash rather than by anybody remembering to look: this file
// records the hash of the picker's own words and the hash of the image, and fails when the words
// moved and the image did not (Irvan, 23 December 2026). The image also carries the version
// in its corner, and neither hash can see it: the words are the realms' lines and the corner is
// the page's own label, so the image aged quietly from v1.3.499 to v1.3.516 with every check
// green (24 December 2026). The record carries the version the shot was taken at, read from the
// page as it rendered, and the check fails when the page's version is not the one in the image.
//
//     node tools/picker_shot.js --record     shoot the picker and record both hashes
//     node tools/picker_shot.js              check the words and the image against the record
//
// The Chrome side of the shot is tools/shot_common.js, which this file shares with
// tools/version_label_shot.js.
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto"),
  vm = require("vm"),
  { SITE, open } = require("./shot_common");

const ROOT = path.resolve(__dirname, "..");
const IMAGE = path.join(ROOT, "docs", "realm-picker.png");
const RECORD = path.join(__dirname, "picker_shot.json");
const VIEW = { width: 411, height: 891, scale: 1 };
// The picker's order, the same list site/page.js builds the rows from. A realm the game does not
// start is not in the picker, so it is not in the hash either.
const REALMS = [
  "Perlak",
  "Kutai",
  "Srivijaya",
  "Pajajaran",
  "Medang",
  "Bali",
  "Gowa",
  "Ternate & Tidore",
  "Raja Ampat",
];

const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

/** The page's own version, read from the one line that owns it. */
function pageVersionNow() {
  const src = fs.readFileSync(path.join(SITE, "page.js"), "utf8");
  const m = src.match(/const VERSION = "(v[0-9]+\.[0-9]+\.[0-9]+)";/);
  return m ? m[1] : "";
}

/** The picker's words, exactly as the page composes a row: the name, its first line, its hint. */
function pickerText() {
  const src = fs.readFileSync(path.join(SITE, "sim-routes.js"), "utf8");
  const box = vm.runInNewContext(src + "\n({ INTROS, TRAITS })", {
    KINGDOMS: [],
    dateT: (y) => y,
  });
  // The realm's id, read the way tools/build_walkthrough.js reads it, so the two cannot disagree
  // about which realm a name is.
  const idOf = {};
  for (const f of fs.readdirSync(SITE)) {
    if (!/^data-realm-.*\.js$/.test(f)) continue;
    const t = fs.readFileSync(path.join(SITE, f), "utf8");
    const m = t.match(
      /KINGDOMS\.push\(\{\s*\n\s*id: "([^"]+)",\s*\n\s*name: "([^"]+)",/,
    );
    if (m) idOf[m[2]] = m[1];
  }
  const rows = REALMS.map((name) => {
    const id = idOf[name] || name;
    return [name, box.INTROS[id] || "", box.TRAITS[id] || ""].join("\u001f");
  });
  return rows.join("\n");
}

async function shoot() {
  const {
    send,
    session: s,
    close,
  } = await open({
    view: VIEW,
    page: "index.html",
  });
  // The picker is the start bar's realm list: the box that holds the rows, found from the first
  // realm's own link rather than by a selector nobody would keep true.
  const box = await send(
    "Runtime.evaluate",
    {
      expression: `(() => {
        const a = [...document.querySelectorAll("a")].find((x) => x.textContent === ${JSON.stringify(REALMS[0])});
        if (!a) return null;
        let row = a; while (row.parentElement && row.parentElement.children.length === 1) row = row.parentElement;
        const tl = a.parentElement.parentElement;
        const r = tl.getBoundingClientRect();
        return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, rows: tl.children.length };
      })()`,
      returnByValue: true,
    },
    s,
  );
  const clip = box.result.result.value;
  if (!clip || !clip.height)
    throw new Error("the picker's realm list was not found");
  // The image is the whole start screen, not the list alone: the map above it carries each realm's
  // name at its own site, which is what the README's caption promises.
  const size = await send(
    "Runtime.evaluate",
    {
      expression:
        "({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })",
      returnByValue: true,
    },
    s,
  );
  // The map above and the panel itself, and nothing below it: the footer and the help text are
  // not what the caption is about.
  const bottom = clip.y + clip.height;
  clip.x = 0;
  clip.y = 0;
  clip.width = VIEW.width;
  clip.height = Math.min(
    Math.ceil(bottom + 12),
    size.result.result.value.height,
  );
  const shot = await send(
    "Page.captureScreenshot",
    {
      format: "png",
      captureBeyondViewport: true,
      clip: {
        x: Math.round(clip.x),
        y: Math.round(clip.y),
        width: Math.round(clip.width),
        height: Math.round(clip.height),
        scale: 1,
      },
    },
    s,
  );
  // The version the shot carries, read from the page being captured rather than from the source,
  // so the record names what is in the image and not what the file said.
  const ver = await send(
    "Runtime.evaluate",
    {
      expression: `(() => {
        const el = [...document.querySelectorAll("body *")].find(
          (n) =>
            n.children.length === 0 &&
            /^v\\d+\\.\\d+\\.\\d+$/.test((n.textContent || "").trim()),
        );
        return el ? el.textContent.trim() : "";
      })()`,
      returnByValue: true,
    },
    s,
  );
  await close();
  return {
    png: Buffer.from(shot.result.data, "base64"),
    clip,
    version: ver.result.result.value || "",
  };
}

async function main() {
  const record = process.argv.includes("--record");
  const text = sha(pickerText());
  if (!record) {
    if (!fs.existsSync(RECORD))
      throw new Error(
        "no record: run node tools/picker_shot.js --record once and commit what it writes",
      );
    const rec = JSON.parse(fs.readFileSync(RECORD, "utf8"));
    const problems = [];
    if (rec.text_sha256 !== text)
      problems.push(
        "the picker's words have changed since docs/realm-picker.png was shot",
      );
    if (rec.image_sha256 !== sha(fs.readFileSync(IMAGE)))
      problems.push(
        "docs/realm-picker.png is not the image the record was made from",
      );
    // The corner of the image is the page's version, and a hash of the words cannot see it.
    const pageVersion = pageVersionNow();
    if (!rec.version)
      problems.push(
        "the record has no version, so it cannot say what the image's corner shows",
      );
    else if (pageVersion && rec.version !== pageVersion)
      problems.push(
        "docs/realm-picker.png shows " +
          rec.version +
          " and the page is " +
          pageVersion +
          ": the image is behind the game",
      );
    if (problems.length)
      throw new Error(
        problems.join("; ") +
          ": run node tools/picker_shot.js --record and commit the image and the record",
      );
    console.log(
      "picker image: the words and the image match the record (" +
        REALMS.length +
        " realms)",
    );
    return;
  }
  const { png, clip, version } = await shoot();
  const pageVersion = pageVersionNow();
  if (!version)
    throw new Error(
      "the page did not render a version in its corner: the shot cannot record one",
    );
  if (pageVersion && version !== pageVersion)
    throw new Error(
      "the page rendered " + version + " while page.js says " + pageVersion,
    );
  fs.writeFileSync(IMAGE, png);
  fs.writeFileSync(
    RECORD,
    JSON.stringify(
      {
        note:
          "The hash of the picker's own words and of docs/realm-picker.png, written by " +
          "tools/picker_shot.js --record. The words are the nine realms' first lines and hint " +
          "lines in the picker's order; the image is a screenshot of that list at Irvan's phone " +
          "size. A text change without a new image fails the check, and so does a version " +
          "bump without one: the record carries the version the image's corner shows.",
        viewport: VIEW,
        clip: {
          width: Math.round(clip.width),
          height: Math.round(clip.height),
          rows: clip.rows,
        },
        version,
        text_sha256: text,
        image_sha256: sha(png),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "picker image: shot " +
      Math.round(clip.width) +
      " by " +
      Math.round(clip.height) +
      ", " +
      clip.rows +
      " rows, words " +
      text.slice(0, 12),
  );
}

main().catch((e) => {
  console.error(String(e && e.message ? e.message : e));
  process.exit(1);
});
