const fs = require("fs"),
  path = require("path"),
  espree = require("espree");

const SITE = path.join(__dirname, "..", "site");
const TOOLS = __dirname;

/**
 * The scripts index.html names, in order, and the problems with that order: a top-level use of
 * a name a later script defines, and a script that defines globals and is loaded by nothing.
 * Takes its two folders so a test can hand it a fixture tree instead of this repo.
 * @param {{site: string, tools: string, collect: Function}} o
 */
function main(o) {
  const g = o.collect(o.site);
  const html = fs.readFileSync(path.join(o.site, "index.html"), "utf8");
  const order = [...html.matchAll(/<script src="([a-z0-9-]+\.js)"/g)].map(
    (m) => m[1],
  );
  const pos = {};
  order.forEach((f, i) => (pos[f] = i));
  let issues = [],
    notloaded = new Set();
  for (const f of Object.values(g)) {
    if (f !== "index.html" && !(f in pos)) notloaded.add(f);
  }
  for (const f of order) {
    // The version label is generated into the published tree by the Pages run and is not committed
    // (Irvan, 25 December 2026). It defines nothing the page's order depends on, so a working tree
    // without it is read rather than reported.
    if (f === "version-label.js" && !fs.existsSync(path.join(o.site, f)))
      continue;
    const ast = espree.parse(fs.readFileSync(path.join(o.site, f), "utf8"), {
      ecmaVersion: 2022,
      sourceType: "script",
      loc: true,
    });
    // top-level statements that are not function/class declarations: scan identifiers
    const walk = (n, inFn, top) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) {
        n.forEach((x) => walk(x, inFn, top));
        return;
      }
      if (
        n.type === "FunctionDeclaration" ||
        n.type === "FunctionExpression" ||
        n.type === "ArrowFunctionExpression" ||
        n.type === "ClassDeclaration"
      ) {
        return;
      }
      if (
        n.type === "Identifier" &&
        g[n.name] &&
        g[n.name] !== f &&
        g[n.name] in pos &&
        pos[g[n.name]] > pos[f]
      )
        issues.push(
          `${f}:${n.loc.start.line} uses ${n.name} (defined later in ${g[n.name]})`,
        );
      for (const k in n) {
        if (k === "loc" || k === "type") continue;
        if (
          (n.type === "MemberExpression" && k === "property" && !n.computed) ||
          (n.type === "Property" && k === "key" && !n.computed)
        )
          continue;
        walk(n[k], inFn, top);
      }
    };
    walk(ast.body, false, true);
  }
  console.log(
    order.length +
      " scripts in index.html; " +
      issues.length +
      " top-level uses of a name defined in a later script",
  );
  console.log(issues.join("\n"));
  const all = fs
    .readdirSync(o.site)
    .filter((f) => /\.(html|js)$/.test(f))
    .map((f) => [f, fs.readFileSync(path.join(o.site, f), "utf8")])
    .concat(
      fs
        .readdirSync(o.tools)
        .filter((f) => f.endsWith(".js"))
        .map((f) => [
          "tools/" + f,
          fs.readFileSync(path.join(o.tools, f), "utf8"),
        ]),
    );
  const orphans = [...notloaded].filter(
    (f) => !all.some(([n, t]) => n !== f && t.includes(f)),
  );
  console.log(
    orphans.length +
      " script files that define globals and are referenced by no page or tool" +
      (orphans.length ? ": " + orphans.join(", ") : ""),
  );
  return { scripts: order.length, issues, orphans };
}

/** The command line entry: the same check, with the exit code set from what it found. */
function cli(o) {
  const r = main(
    Object.assign({ collect: require("./lint_globals.js").collect }, o),
  );
  if (r.issues.length) process.exitCode = 1;
  return r;
}

if (require.main === module) cli({ site: SITE, tools: TOOLS });

module.exports = { main, cli };
