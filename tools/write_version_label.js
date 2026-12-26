#!/usr/bin/env node
// Writes the version label every page under site/ carries, from the VERSION line in
// site/page.js, into the directory being published (bendang; Irvan, 25 December 2026).
//
// The label used to be a committed file written by tools/version_guard_check.js --record, and
// Irvan moved it here: "i prefer the pipeline run it if that means fewer check. Something can go
// wrong between you generate it and commit and push it." The Pages workflow runs this against the
// tree it is about to upload, so what publishes is generated from the exact tree being published,
// and the label is never a file anyone edits or commits.
//
// tools/version_record.json still answers the other question, whether a game file changed without
// the version moving; tools/version_guard_check.js writes and checks that record.
//
// Run: node tools/write_version_label.js [outDir]   (default: site)
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

/**
 * The VERSION line the game header reads, so there is one place to bump.
 * @param {string} [root] the tree to read it from: the repository's own by default, and a test's
 *   when it wants to see the other answer
 * @returns {string} the version, such as v1.3.551
 */
function versionFromPage(root = ROOT) {
  const page = fs.readFileSync(path.join(root, "site", "page.js"), "utf8");
  const m = /^const VERSION = "(v[0-9][0-9.]*)";$/m.exec(page);
  if (!m) throw new Error("site/page.js has no VERSION line to read");
  return m[1];
}

/**
 * The label: a small sticky row at the top of the page. It never covers a card or a button,
 * because it takes a row of its own in the flow rather than lying over the text. It is a
 * <header>, so it is a landmark: a bare div outside every landmark is an accessibility violation
 * on every page (the a11y check found it, 24 December 2026).
 */
function labelSource(version) {
  return `// Written by tools/write_version_label.js from the VERSION line in site/page.js.
// Do not edit by hand, and do not commit it: the Pages workflow generates it into the tree it
// publishes, so the label always names the tree that is live.
(function () {
  // realms.html loads this file, and tools/border_record_check.js runs the map's scripts in a
  // context with no page in it: a label that reached for the document at load would stop the
  // check from reading the map at all (it did, 24 December 2026).
  if (typeof document === "undefined") return;
  var VERSION = "${version}";
  function draw() {
    if (!document.body || document.querySelector(".version-bar")) return;
    // The game page carries its own sticky header, which already shows the version.
    if (document.getElementById("maptop")) return;
    var bar = document.createElement("header");
    bar.className = "version-bar";
    var name = document.createElement("span");
    name.className = "version-bar-name";
    name.textContent = (document.title || "bendang").split(":")[0].trim();
    var ver = document.createElement("span");
    ver.className = "version-bar-ver";
    ver.textContent = VERSION;
    bar.appendChild(name);
    bar.appendChild(ver);
    document.body.insertBefore(bar, document.body.firstChild);
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", draw);
  else draw();
})();
`;
}

function writeLabel(outDir) {
  const version = versionFromPage();
  const dir = path.resolve(ROOT, outDir || "site");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "version-label.js");
  fs.writeFileSync(file, labelSource(version));
  return { version, file };
}

module.exports = { versionFromPage, labelSource, writeLabel };

if (require.main === module) {
  const { version, file } = writeLabel(process.argv[2]);
  console.log("version label: " + version + " written to " + file);
}
