#!/usr/bin/env node
// Personal data in the files the repository carries: an email address, an Indonesian mobile
// number, or a number shaped like a payment card.
//
// The repository is public, so a real address or number in it is published the moment it lands.
// What this reads is text, and it looks for three shapes a person's details actually take:
//
// - an email address, except the ones named in tools/pii_allow.json and the ones at a domain RFC
//   2606 reserves for documentation, which are nobody's address by definition;
// - a mobile number written the way a person writes one, +62 8xx with the separators left in;
// - sixteen digits that pass the Luhn check, which is what makes a number a card number rather
//   than a run of digits in encoded data.
//
// What it deliberately does not do: guess at names, streets or a NIK. A NIK is sixteen digits and
// so is a row of a data table, and a check that cries wolf on the data files is a check nobody
// reads. Every allowance is one value with the reason beside it, never a folder.
//
// Run: node tools/pii_check.js
// Exit code 1 on a finding, or when the check read no file at all.
const common = require("./check_common.js"),
  fs = require("fs"),
  path = require("path");

const ROOT = path.join(__dirname, "..");
const ALLOW = path.join(__dirname, "pii_allow.json");
const SKIP = new Set([
  "node_modules",
  ".git",
  ".tools",
  "coverage",
  ".lighthouseci",
]);
// What is not text: images, fonts, archives and the encoded data blobs. The blobs are long runs of
// digits and letters, and a window in one is not a person's number.
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|zip|gz|pdf|mp4|wasm)$/i;
// The tables whose content is an encoded pattern rather than words: the HYDE rows are one character
// per hex over a 64-character alphabet, so a window in them can spell anything, an address-shaped
// run included. Both the script and its JSON source (bendang #86) are the same rows.
const DATA = new Set([
  "site/data-hyde.js",
  "site/data-hyde.json",
  "site/data-world-yields.js",
]);

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// RFC 2606 keeps these for documentation and testing: example.com, .net and .org, and the .test,
// .invalid and .localhost top-level names. Nobody's address is at one of them, so an address there
// is a placeholder, which is what a fixture or an example needs, not a person's details. A
// subdomain of one is the same thing; a domain that only starts with "example" is not.
const RESERVED_EMAIL =
  /@(?:[A-Za-z0-9-]+\.)*(?:example\.(?:com|net|org)|test|invalid|localhost)$/i;
const PHONE = /\+62[\s-]?8(?:[\s-]?[0-9]){7,11}/g;
// Sixteen digits standing on their own, starting with an issuer prefix a real card uses, and
// passing Luhn. A run inside a longer number is not a card: a timestamp is fourteen digits, and a
// window in a row of data is not a number anybody can pay with.
const CARD =
  /(?<![0-9A-Za-z])(?:[2-6][0-9]{3})(?:[ -]?[0-9]{4}){3}(?![0-9A-Za-z])/g;

/**
 * Whether an address is somebody's: one at a reserved domain is documentation, not a person.
 * @param {string} addr the address as it was written
 */
function personalEmail(addr) {
  return !RESERVED_EMAIL.test(addr);
}

/** The Luhn check, which is what separates a card number from a row of digits. */
function luhn(digits) {
  let sum = 0,
    dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return digits.length === 16 && sum % 10 === 0;
}

/** Every text file the check reads, as paths relative to the root, in a stable order. */
function filesUnder(root) {
  return common.walk(root, {
    skip: SKIP,
    accept: (name, rel) => !BINARY.test(name) && !DATA.has(rel),
  });
}

/** The findings in one file's text: one per shape, with the line it sits on. */
function findingsIn(rel, text, allow) {
  const out = [];
  const add = (kind, value, index) => {
    if (allow[value]) return;
    const line = text.slice(0, index).split("\n").length;
    out.push({ file: rel, line, kind, value });
  };
  for (const m of text.matchAll(EMAIL))
    if (personalEmail(m[0])) add("email address", m[0], m.index);
  for (const m of text.matchAll(PHONE))
    add("mobile number", m[0].trim(), m.index);
  for (const m of text.matchAll(CARD)) {
    const digits = m[0].replace(/[ -]/g, "");
    if (luhn(digits)) add("card-shaped number", digits, m.index);
  }
  return out;
}

/**
 * Run the check. Takes its root and its allowance so a test can hand it a fixture tree.
 * @param {{root?: string, allowFile?: string}} o
 */
function main(o) {
  const allow = JSON.parse(
    fs.readFileSync(o.allowFile || ALLOW, "utf8"),
  ).allowed;
  const files = filesUnder(o.root);
  if (!files.length)
    return {
      files: 0,
      findings: [],
      error: "the personal-data check found no file",
    };
  const findings = [];
  for (const rel of files)
    findings.push(
      ...findingsIn(
        rel,
        fs.readFileSync(path.join(o.root, rel), "utf8"),
        allow,
      ),
    );
  // The named skips that are actually in the tree, so a growing list is visible in the run's own
  // line rather than only in this file.
  const skipped = [...DATA]
    .filter((rel) => fs.existsSync(path.join(o.root, rel)))
    .sort();
  return { files: files.length, skipped, findings, error: null };
}

/**
 * The line the check prints: the findings, the files it read, and the files it skipped by name, so a
 * growing skip list is visible in every run rather than only in this file.
 * @param {{files: number, skipped: string[], findings: object[]}} x the run's result
 * @returns {string} the line
 */
function summary(x) {
  return (
    x.findings.length +
    " personal-data " +
    (x.findings.length === 1 ? "finding" : "findings") +
    " in " +
    x.files +
    " files" +
    (x.skipped.length
      ? ", " +
        x.skipped.length +
        " skipped by name (" +
        x.skipped.join(", ") +
        ")"
      : "")
  );
}

/** The report and the command line entry, in the shape every check of this kind prints. */
const { report, cli } = common.reportAndCli({
  name: "personal-data check",
  root: ROOT,
  main,
  line: (f) => `${f.file}:${f.line}: ${f.kind} ${f.value}`,
  summary,
});

if (require.main === module) cli({});

module.exports = {
  main,
  cli,
  report,
  summary,
  filesUnder,
  findingsIn,
  personalEmail,
  luhn,
};
