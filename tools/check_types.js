// Type check: every page is its own program, because scripts of different pages
// share global names and the browser never loads them together.
// Scripts that no page loads are checked on their own.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

// Every file under a directory, as paths relative to it, in a stable order.
function walk(dir, base) {
  const root = base === undefined ? dir : base;
  const out = [];
  for (const name of fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, name.name);
    if (name.isDirectory()) out.push(...walk(full, root));
    else out.push(path.relative(root, full).split(path.sep).join("/"));
  }
  return out;
}

// check() takes the tree it reads and the tsc it runs, so the tests can hand it a small one with
// a type error in it and see the failure path, which a clean tree never reaches.
function check(opts) {
  const root = opts.root,
    site = opts.site,
    tsc = opts.tsc;
  const pages = fs
    .readdirSync(site)
    .filter((f) => f.endsWith(".html") && !f.startsWith("_"));
  const programs = [];
  const seen = new Set();
  for (const p of pages) {
    const html = fs.readFileSync(path.join(site, p), "utf8");
    const files = [
      ...html.matchAll(/<script src="([A-Za-z0-9_.-]+\.js)"[^>]*>/g),
    ]
      .map((m) => m[1])
      // The version label is generated into the tree the Pages run publishes, so it is not in
      // this one; a page that names it is still checked, without it. The script order, page
      // harness, page smoke and version guard checks all skip it the same way.
      .filter(
        (f) => f !== "version-label.js" || fs.existsSync(path.join(site, f)),
      );
    if (!files.length) continue;
    programs.push({ name: p, files });
    files.forEach((f) => seen.add(f));
  }
  // Scripts the game page adds itself (page.js sets script.src) run inside the game page.
  const game = programs.find((x) => x.name === "index.html");
  const dynamic = [
    ...fs
      .readFileSync(path.join(site, "page.js"), "utf8")
      .matchAll(/\.src = "([\w.-]+\.js)"/g),
  ];
  for (const m of dynamic)
    if (!seen.has(m[1])) (game.files.push(m[1]), seen.add(m[1]));
  // A page that loads the game's own page.js is the game page or a copy of it (flood-lab.html is
  // one, byte for byte with three blocks inserted), so it gets the game's whole list. Without this
  // its program holds page.js and none of the data files page.js loads itself, and every REGENCY
  // read in it is an error that the game page does not have.
  for (const prog of programs)
    if (prog !== game && prog.files.includes("page.js"))
      prog.files = [...game.files];
  // Every script the site holds, at any depth, that no page names: a notes page's own script or a
  // tool's core would otherwise be checked only if some page happened to load it.
  for (const f of walk(site)) {
    if (f.endsWith(".js") && !f.startsWith("_") && !seen.has(f))
      programs.push({ name: f, files: [f] });
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "types-"));
  const errors = new Set();
  for (const prog of programs) {
    const cfg = {
      compilerOptions: {
        allowJs: true,
        checkJs: true,
        noEmit: true,
        target: "es2020",
        lib: ["es2020", "dom"],
        skipLibCheck: true,
        strict: false,
        types: [],
      },
      files: [
        path.join(root, "types", "globals.d.ts"),
        path.join(root, "types", "node-shims.d.ts"),
        ...prog.files.map((f) => path.join(site, f)),
      ],
    };
    const file = path.join(tmp, "tsconfig.json");
    fs.writeFileSync(file, JSON.stringify(cfg));
    const r = spawnSync(tsc, ["-p", file, "--pretty", "false"], {
      encoding: "utf8",
    });
    for (const line of r.stdout.split("\n"))
      if (/error TS/.test(line)) errors.add(line);
  }
  fs.rmSync(tmp, { recursive: true });
  return { programs, errors };
}

function cli(opts) {
  const root = opts && opts.root ? opts.root : path.join(__dirname, "..");
  const { programs, errors } = check({
    root,
    site: path.join(root, "site"),
    // tsc comes from this repo, not from the tree being read: a test tree has no node_modules.
    tsc:
      (opts && opts.tsc) ||
      path.join(__dirname, "..", "node_modules", ".bin", "tsc"),
  });
  for (const e of [...errors].sort()) console.log(e);
  console.log(`${programs.length} programs, ${errors.size} type errors`);
  return errors.size ? 1 : 0;
}

module.exports = { check, cli };
if (require.main === module) process.exit(cli());
