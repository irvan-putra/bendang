const fs = require("fs"),
  path = require("path"),
  espree = require("espree"),
  g = require("./lint_globals.js").collect();
const SITE = path.join(__dirname, "..", "site");
const html = fs.readFileSync(path.join(SITE, "index.html"), "utf8");
const order = [...html.matchAll(/<script src="([a-z0-9-]+\.js)"/g)].map(
  (m) => m[1],
);
const pos = {};
order.forEach((f, i) => (pos[f] = i));
let issues = [],
  notloaded = new Set();
for (const [n, f] of Object.entries(g)) {
  if (f !== "index.html" && !(f in pos)) notloaded.add(f);
}
for (const f of order) {
  const ast = espree.parse(fs.readFileSync(path.join(SITE, f), "utf8"), {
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
if (issues.length) process.exitCode = 1;
const all = fs
  .readdirSync(SITE)
  .filter((f) => /\.(html|js)$/.test(f))
  .map((f) => [f, fs.readFileSync(path.join(SITE, f), "utf8")])
  .concat(
    fs
      .readdirSync(__dirname)
      .filter((f) => f.endsWith(".js"))
      .map((f) => [
        "tools/" + f,
        fs.readFileSync(path.join(__dirname, f), "utf8"),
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
