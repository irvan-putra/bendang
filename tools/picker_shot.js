#!/usr/bin/env node
// The README's realm-picker image, and the check that it still says what the game says.
//
// docs/realm-picker.png is the picker at Irvan's phone size, the nine realms with their first
// lines and their hint lines. Nothing in the image is typed in: it is a screenshot of the page
// the game serves. The text is free to change, and it changed nine times in one evening, so the
// image is tied to the text by a hash rather than by anybody remembering to look: this file
// records the hash of the picker's own words and the hash of the image, and fails when the words
// moved and the image did not (Irvan, 23 December 2026).
//
//     node tools/picker_shot.js --record     shoot the picker and record both hashes
//     node tools/picker_shot.js              check the words and the image against the record
const fs = require("fs"),
  http = require("http"),
  path = require("path"),
  os = require("os"),
  crypto = require("crypto"),
  vm = require("vm"),
  { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const SITE = path.join(ROOT, "site");
const IMAGE = path.join(ROOT, "docs", "realm-picker.png");
const RECORD = path.join(__dirname, "picker_shot.json");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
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

function serve() {
  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".png": "image/png",
  };
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split("?")[0]);
    const f = path.join(SITE, p === "/" ? "index.html" : p);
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

async function shoot() {
  const server = await serve();
  const port = server.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "picker-"));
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
    { url: "http://127.0.0.1:" + port + "/index.html" },
    s,
  );
  await loaded;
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
  await send("Target.closeTarget", { targetId: t.result.targetId });
  sock.close();
  child.kill();
  server.close();
  return { png: Buffer.from(shot.result.data, "base64"), clip };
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
  const { png, clip } = await shoot();
  fs.writeFileSync(IMAGE, png);
  fs.writeFileSync(
    RECORD,
    JSON.stringify(
      {
        note:
          "The hash of the picker's own words and of docs/realm-picker.png, written by " +
          "tools/picker_shot.js --record. The words are the nine realms' first lines and hint " +
          "lines in the picker's order; the image is a screenshot of that list at Irvan's phone " +
          "size. A text change without a new image fails the check.",
        viewport: VIEW,
        clip: {
          width: Math.round(clip.width),
          height: Math.round(clip.height),
          rows: clip.rows,
        },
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
