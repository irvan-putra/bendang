// The two pieces every checker of this shape needs, so they are written once: the walk that lists
// the files a check reads, and the ending that prints what it found and sets the exit code.
//
// A check that reads files hands the walk a folder, the directory names to skip and a test for
// what it reads. A check that reports a list of findings hands the ending the name it goes by, the
// result, and one line per finding. Everything else about a check is its own.
const fs = require("fs"),
  path = require("path");

/**
 * Every file under a root that a check reads, as paths relative to it, in a stable order.
 * @param {string} root
 * @param {{skip: Set<string>, accept: (name: string, rel: string) => boolean}} o
 */
function walk(root, o) {
  const out = [];
  const visit = (dir, rel) => {
    for (const e of fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      const next = rel ? rel + "/" + e.name : e.name;
      if (e.isDirectory()) {
        if (!o.skip.has(e.name)) visit(path.join(dir, e.name), next);
      } else if (o.accept(e.name, next)) out.push(next);
    }
  };
  visit(root, "");
  return out;
}

/**
 * Print a check's result and answer with the exit code it deserves: one for an error it could not
 * get past, one for a finding, none for a clean run. `line` says how one finding reads.
 * @param {{name: string, result: Object, line: Function, summary: Function}} o
 */
function finish(o) {
  const r = o.result;
  if (r.error) {
    console.log(o.name + ": " + r.error);
    return 1;
  }
  for (const f of r.findings) console.log(o.line(f));
  console.log(o.summary(r));
  return r.findings.length ? 1 : 0;
}

module.exports = { walk, finish };
