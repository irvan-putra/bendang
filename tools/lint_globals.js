// Names that the game's scripts share as globals: every top-level function, class, const, let
// and var in
// site/*.js and in the inline scripts of site/index.html. ESLint reads this so no-undef can
// catch real typos.
// Dev tool for CI only; nothing here ships.
const fs = require("fs"),
  path = require("path"),
  espree = require("espree");
const SITE = path.join(__dirname, "..", "site");
function names(code, into, file) {
  // set on window, read as a global
  for (const m of code.matchAll(/\bwindow\.([A-Za-z_$][\w$]*)\s*=[^=]/g))
    into[m[1]] = file;
  const ast = espree.parse(code, { ecmaVersion: 2022, sourceType: "script" });
  const w = (x) => {
    if (x.type === "Identifier") into[x.name] = file;
    else if (x.type === "ObjectPattern")
      x.properties.forEach((p) => w(p.value || p.argument));
    else if (x.type === "ArrayPattern") x.elements.forEach((e) => e && w(e));
    else if (x.type === "AssignmentPattern") w(x.left);
    else if (x.type === "RestElement") w(x.argument);
  };
  for (const n of ast.body) {
    if (n.type === "FunctionDeclaration" || n.type === "ClassDeclaration")
      into[n.id.name] = file;
    if (n.type === "VariableDeclaration")
      n.declarations.forEach((d) => w(d.id));
  }
}
function collect(site) {
  const dir = site || SITE;
  const g = {};
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".js") || f.startsWith("_")) continue;
    names(fs.readFileSync(path.join(dir, f), "utf8"), g, f);
  }
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  for (const m of html.matchAll(
    /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g,
  ))
    names(m[1], g, "index.html");
  return g;
}
module.exports = { collect, names };
if (require.main === module)
  console.log(Object.keys(collect()).length + " shared names");
