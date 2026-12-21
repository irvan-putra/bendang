#!/usr/bin/env node
// The far-founding playthrough the design page asks for (#7): the same policy twice, once taking a
// far shore when one is offered and once never taking it, with the medians of production, money,
// tech and happiness before and after. Two marks are reported: 2023, the end of the documented
// record, and 2100, the game's own last year. The change starts in 2024 with the story step, so a
// 2023 reading cannot show it and the pair is what makes that visible.
//   node tools/far_playthrough.js [--games 4]
// The two arms differ in one choice only: tools/core_sim.js's `far` policy takes a far shore at
// most once a decade, `faroff` is the same policy with that choice never taken.
const { spawnSync } = require("child_process"),
  fs = require("fs"),
  os = require("os"),
  path = require("path");
const arg = (name, dflt) => {
  const i = process.argv.indexOf("--" + name);
  return i < 0 ? dflt : process.argv[i + 1];
};
const games = +arg("games", 4);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "far-play-"));
function arm(policy) {
  const out = path.join(dir, policy + ".json");
  const r = spawnSync(
    process.execPath,
    [
      path.join(__dirname, "core_sim.js"),
      "run",
      "--games",
      String(games),
      "--until",
      "2200",
      "--policy",
      policy,
      "--out",
      out,
    ],
    {
      encoding: "utf8",
      env: Object.assign({}, process.env, { MARKS: "2023,2100" }),
    },
  );
  if (r.status !== 0) {
    process.stderr.write(r.stderr || "the " + policy + " arm failed\n");
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(out, "utf8"));
}
const median = (v) => {
  const s = v.slice().sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const row = (games, mark, key) => {
  const v = games.filter((g) => g.snaps[mark]).map((g) => g.snaps[mark][key]);
  return v.length ? median(v) : "no games";
};
const on = arm("far"),
  off = arm("faroff"),
  founded = on.reduce((n, g) => n + (g.farFounded || 0), 0);
const marks = ["2023", "2100"],
  keys = ["prod", "gold", "tech", "happy", "cities"],
  names = {
    prod: "production",
    gold: "money",
    tech: "tech",
    happy: "happiness",
    cities: "towns",
  };
const lines = [
  "## Far-founding playthrough (#7)",
  "",
  games * 18 +
    "-game scripted playthrough: the same policy twice, once founding a far shore at most once a",
  "decade and once never doing so. Medians over " +
    games * 9 +
    " games an arm (9 realms x " +
    games +
    " seeds). " +
    founded +
    " far foundings in the far arm, 0 in the other.",
  "",
];
for (const mark of marks) {
  lines.push("| at " + mark + " | far arm | faroff arm |", "|---|---|---|");
  for (const k of keys)
    lines.push(
      "| " +
        names[k] +
        " | " +
        row(on, mark, k) +
        " | " +
        row(off, mark, k) +
        " |",
    );
  lines.push("");
}
lines.push(
  "The change starts in 2024 with the story step, so the 2023 row is identical by construction and",
  "the 2100 row is what the far founding does.",
);
const report = lines.join("\n");
console.log(report);
fs.writeFileSync(path.join(dir, "report.md"), report + "\n");
process.stderr.write("wrote " + path.join(dir, "report.md") + "\n");
