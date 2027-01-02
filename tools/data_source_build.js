// The shape every data builder shares (bendang #86): read the table's JSON source, render the
// script the page loads, format it with prettier, write it, and say what was written.
//
// Kept in one place because the builders are otherwise identical line for line, and a duplicated
// skeleton is the kind of copy that drifts: one builder learns a check and the other does not.
const fs = require("fs"),
  path = require("path"),
  prettier = require("prettier");

const ROOT = path.join(__dirname, "..");

/**
 * What went wrong, as a line: an error's own message when it has one, and the value itself when
 * something was thrown that is not an error.
 * @param {unknown} e what was thrown
 * @returns {string} the line
 */
function message(e) {
  return String(e && e.message ? e.message : e);
}

/**
 * A coordinate as these tables write it: one decimal place. JSON drops the ".0" from a whole
 * number, so the renderer puts it back; a value that is not a whole number prints exactly as it is
 * held, so nothing is ever rounded here.
 * @param {number} n the coordinate
 * @returns {string} the text the table carries
 */
function coord(n) {
  return Number.isInteger(n) ? n.toFixed(1) : String(n);
}

/**
 * Write a data script from its JSON source.
 * @param {{name: string, source: string, out: string, text: Function, say: Function,
 *   log?: Function, err?: Function}} o the builder: what it is called, where it reads and writes,
 *   how it renders the script, and what it says about the run
 * @returns {Promise<number>} 0 when written, 1 when the source could not be read
 */
async function build(o) {
  const log = o.log || console.log,
    err = o.err || console.error;
  try {
    const data = JSON.parse(fs.readFileSync(o.source, "utf8"));
    const text = await prettier.format(o.text(data), { filepath: o.out });
    fs.writeFileSync(o.out, text);
    log(
      o.name + ": " + o.say(data, text) + " -> " + path.relative(ROOT, o.out),
    );
    return 0;
  } catch (e) {
    err(o.name + ": " + message(e));
    return 1;
  }
}

/**
 * The command line every one of these builders has: --source and --out, defaulting to the shipped
 * pair, so a test can build into a tree of its own without writing over the file the site loads.
 * It calls the builder's own main, so the command line and the tests run the same function.
 * @param {{main: Function, source: string, out: string}} o the builder's main and its shipped pair
 */
function cli(o) {
  const arg = (name, dflt) => {
    const i = process.argv.indexOf("--" + name);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
  };
  o.main({ source: arg("source", o.source), out: arg("out", o.out) }).then(
    (code) => {
      process.exitCode = code;
    },
  );
}

module.exports = { ROOT, message, coord, build, cli };
