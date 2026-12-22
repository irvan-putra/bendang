# bendang

Indonesia as a Civilization-style strategy game, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, translated into game language (gold yield is GDP). Write-ups: [the usaciv note](https://vanipy.com/bendang/notes/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**[Play](https://vanipy.com/bendang/)** · [Details](https://vanipy.com/bendang/details/) · [Roadmap](https://github.com/users/irvan-putra/projects/1)

The roadmap is the [Bendang roadmap board](https://github.com/users/irvan-putra/projects/1): one item per issue.

Two decisions shape what that board can still promise. The prototype pages are gone (14 December
2026): the standalone debug, bench, tile, world-tile, morph and lab pages measured things the game
never shipped, and they were blocking the game from being finished, so they were deleted and git
history keeps them. Roadmap items that were tried on them keep their goal and now say the
prototype is gone, so nobody starts by looking for a page that no longer exists. And the page
smoke check was rebuilt against the five pages that remain, because a page that measures nothing
should not keep code alive; the phone table it used to exercise through a deleted page is driven
directly now, with real empty, spanning, long and headerless tables, so those branches are still
checked rather than trusted. The 3D detector sweep went the same way (14 December 2026): it
compared the shipped view against a staged fork that no longer exists, so both sides of its
comparison were the same view and it could only ever report agreement. It was deleted and git
history keeps it.

![The realm picker: realm lines at their historical sites](docs/realm-picker.png)

## What it is

You start a realm on the map of Indonesia at a documented time and place, such as Srivijaya, Medang, Pasai or Gowa. You do not command it. You are the unknown factor: you nudge, you do not command. The game moves on its own and stops at a card when something happens, with a few options to choose from. Each option has a stated cost or gain, and every decline changes something too.

The realm's story follows the documented timeline through the early kingdoms, the colonial age, the independence struggle and the modern state. Real history stops at the end of 2023. From 2024 to 2100 the game is a fictional story, and every card says so ("A fictional story, not real history"). Where a card offers a path history did not take, it says the same. Money sizes that have no documented figure are marked "(estimate)".

During a game the map can be shown flat (2D), tilted (2.5D) or as an orbitable board (3D). In the fictional era the whole world is on the map, in every view.

Play it on a phone. Every screen is built for a 411 px wide view first.

## How it is built

A single static page (`site/index.html`, with its script in `site/page.js` and its data in `site/page-data.js`) and a headless rules core, split by topic into small files (`site/data-*.js` world data, `site/sim-*.js` simulation, `site/game-*.js` turn loop and realm-era decks, `site/events-*.js` modern deck, event serving and choices, `site/selftest.js`), loaded in the order `site/index.html` names them and also run in Node for tests and balance runs (`tools/`). No server, no accounts. Numbers shown to the player scale by era (treasury units, guilders, ORI, rupiah); the internal numbers stay small. The rules, the design settings and the sources behind each card are on the Details page, with their check dates.

## What runs

`mise run check` runs every check below, in this order, and stops at the first failure with the
step name CI prints. It is the real entry point: `npm run check` is an alias to it, and
`mise run check:python` runs one step on its own.

The tools come from `mise.toml` at exact versions, recorded in `mise.lock` with the download URL
and sha256 of each one, and the check prints them before it starts: node, python, ruff, pyright,
yamllint, actionlint, shellcheck, gitleaks, lychee, typos. Prettier, eslint and the other JavaScript
checkers come from `package.json` through `npm ci`; pytest, coverage and the libraries the tests
import come from `requirements-dev.txt` into `.tools/venv`. A fresh clone needs `mise run setup`
once. Without mise, `node tools/bootstrap.js` builds that same venv, which is all the Python side
of setup does; after it, `npm run pytest` runs the tests here rather than only in CI. Same binary on both sides is the point: a hand-installed tool one version off is what turned
a green laptop run into seven red pushes on 13 December 2026.

The commands in the table are the npm scripts each task calls, so one step runs with the pinned
tools as `mise run check:<step>`, for example `mise run check:python`.

The JavaScript coverage slices are not in it, because they cost minutes and CI runs them as their
own jobs; `mise run coverage` (or `bash tools/coverage.sh`) runs the same thing locally and ends
with the same gate.

`.github/workflows/code-checks.yml` runs `mise run check` on every push to `main` and on demand,
with mise installing from the lock (`mise install --locked`), so a tool the lockfile does not cover
fails the job instead of installing some other version.

| Check               | Command                                         | What it does                                                                                                                                                                                                                                                                                                              | What fails it                                                                                                                                                                                                                                                                 |
| ------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Script order        | `npm run order`                                 | The scripts `index.html` names are the order the files load in                                                                                                                                                                                                                                                            | a script loaded before what it uses                                                                                                                                                                                                                                           |
| Lint                | `npm run lint`                                  | ESLint over `site` and `tools`: the four core rules (no empty catch, no useless catch, no literal throw, no empty function) plus `local/no-inventing-fallback`                                                                                                                                                            | any error; the fallback rule is a warning until its 119 findings reach zero                                                                                                                                                                                                   |
| Format              | `npm run format`                                | Prettier over everything it is not told to skip                                                                                                                                                                                                                                                                           | a file it would rewrite                                                                                                                                                                                                                                                       |
| Spell check         | `npm run spell`                                 | typos over every page, every Markdown file and the prose in the game's scripts, read with espree first so identifiers are not read as words                                                                                                                                                                               | a misspelling, a run that found no text at all, or a checker that is not installed                                                                                                                                                                                            |
| Licence check       | `npm run licences`                              | every dependency's licence, the JavaScript tree and the Python tools, against the allowed list in `tools/licences.json`                                                                                                                                                                                                   | a licence that list does not carry, a package that states none, or a named exception whose package now says something else                                                                                                                                                    |
| Dead code           | `npm run dead_code`                             | a top-level function in a page's script, or an export in a tool, that no other file names                                                                                                                                                                                                                                 | a name nothing else uses, or a run that read no file                                                                                                                                                                                                                          |
| Duplication         | `npm run duplication`                           | jscpd over the game's scripts: clones of 70 tokens or more, against the threshold in `.jscpd.json`                                                                                                                                                                                                                        | duplicated lines over the threshold                                                                                                                                                                                                                                           |
| Dependency audit    | `npm run audit`                                 | npm audit for the JavaScript packages and pip-audit for the Python ones `requirements-dev.txt` declares                                                                                                                                                                                                                   | any advisory, at any severity, on either side, except one listed as accepted in `tools/audit_check.js`; a run that read no package; or an auditor that could not reach its service                                                                                            |
| Personal data       | `npm run pii`                                   | the files the repository carries, for an email address, an Indonesian mobile number and a card-shaped number; allowances are one value at a time in `tools/pii_allow.json`                                                                                                                                                | an address, number or card that is not allowed by name, or a run that read no file                                                                                                                                                                                            |
| Accessibility       | `npm run a11y`                                  | axe-core in headless Chrome over every page: what only a renderer can see, such as a label that is present but clipped or a contrast that fails                                                                                                                                                                           | any violation, or a page the browser could not read                                                                                                                                                                                                                           |
| Visual              | `npm run visual`                                | every page the site serves, listed in `tools/screenshots.json`, shot in headless Chrome at the phone's 411 by 891 CSS size at a device scale factor of 1 and quantised to 256 colours, then compared with the picture committed beside it in `tools/screenshots/`: layout, spacing and anything else only the pixels show | a page that moved by more than the threshold in `tools/screenshots.json`, a page with no picture, or a page the browser could not shoot. The pictures are taken where the check runs: the Visual baselines workflow, dispatched by hand when a change is meant to move a page |
| Mutation            | `npm run mutation`                              | each fault in `tools/mutants.json` planted in a checker in turn, with that checker's own tests run against it: a suite that passes against a broken checker is a suite nobody can trust                                                                                                                                   | a fault whose tests still pass, or an entry whose text has gone from its file                                                                                                                                                                                                 |
| Mutation, the game  | the Mutation run workflow, weekly               | Stryker over `site/save-text.js` with that module's own tests: mutants nobody would think to write, which is how a test that protects nothing is found                                                                                                                                                                    | a run that could not be carried out. Survivors are not a failure: they are listed in the tracking issue, grouped by what they mean                                                                                                                                            |
| HTML, CSS, Markdown | `npm run html` `npm run css` `npm run markdown` | html-validate, stylelint, markdownlint over the tracked files                                                                                                                                                                                                                                                             | any finding, or an empty file list                                                                                                                                                                                                                                            |
| YAML                | `npm run yaml`                                  | yamllint and actionlint over the tracked workflows                                                                                                                                                                                                                                                                        | any finding, or an empty file list                                                                                                                                                                                                                                            |
| Mise lock           | `npm run locked`                                | every `mise-action` step in the workflows passes `--locked`, so the job installs what `mise.lock` records and a tool the lock does not cover fails it                                                                                                                                                                     | a mise step without the flag, or a run that finds no mise step                                                                                                                                                                                                                |
| Types               | `npm run types`                                 | one TypeScript program per page, so scripts of different pages are never checked together                                                                                                                                                                                                                                 | any type error, named with the page it came from                                                                                                                                                                                                                              |
| Python              | `npm run python`                                | ruff (lint and format) and pyright over `tools` and `tests_py`                                                                                                                                                                                                                                                            | any finding                                                                                                                                                                                                                                                                   |
| Python tests        | `npm run pytest`                                | pytest under coverage.py                                                                                                                                                                                                                                                                                                  | a failing test, or under 100% line and branch coverage of `tools`                                                                                                                                                                                                             |
| Page smoke          | `npm run pages`                                 | every page in its table loads and draws                                                                                                                                                                                                                                                                                   | a page that throws or draws nothing                                                                                                                                                                                                                                           |
| Coverage            | `bash tools/coverage.sh`                        | c8 over the unit and data tests, the checker tools, a headless auto-play, a playthrough and a seeded sweep                                                                                                                                                                                                                | a gated file under 100%; the site and the rest of `tools` are reported only                                                                                                                                                                                                   |
| Page references     | `npm run page_refs`                             | every page's scripts, stylesheets, images and links resolve, written either as a path beside the page or as a full address, including a link split across two lines                                                                                                                                                       | a reference that does not resolve                                                                                                                                                                                                                                             |
| Local links         | `npm run links:local`                           | lychee offline: every tracked page and README, its paths and its fragments                                                                                                                                                                                                                                                | a broken link, or a run that checked no link at all                                                                                                                                                                                                                           |
| Web links           | `npm run links`                                 | the links in files that changed since their links last passed, recorded in `tools/link_record.json`                                                                                                                                                                                                                       | a broken link. Manual only, never on a push or a schedule (Irvan, 10 and 11 December 2026)                                                                                                                                                                                    |
| Data drift          | `npm run drift`                                 | the committed data matches what the builders produce                                                                                                                                                                                                                                                                      | data that no builder produces                                                                                                                                                                                                                                                 |
| Secret scan         | `npm run secrets`                               | gitleaks over every commit on every branch                                                                                                                                                                                                                                                                                | any hit that is not named in `.gitleaksignore` by fingerprint                                                                                                                                                                                                                 |
| CodeQL              | `codeql.yml`                                    | GitHub's own analysis of the JavaScript and Python                                                                                                                                                                                                                                                                        | findings appear on the Security tab; they do not gate the deploy                                                                                                                                                                                                              |
| Documented walk     | `node tools/golden_gate_check.js`               | every realm walks its documented choices                                                                                                                                                                                                                                                                                  | a documented choice disabled or unusable                                                                                                                                                                                                                                      |
| Lighthouse          | `lighthouse.yml`                                | the live pages, weekly and on demand, into `docs/lighthouse-history.json`                                                                                                                                                                                                                                                 | nothing: it reports and never fails                                                                                                                                                                                                                                           |

### Accepted advisories

Two advisories are accepted rather than fixed, each with a date and a reason, and each goes when a
fixed release exists. The machine-readable list, with the reasoning in full, is `ACCEPTED` in
`tools/audit_check.js`; the audit names every acceptance with its date in its own output, so a run
in CI shows what was excused.

- **CVE-2026-137940, Pillow 13.0.0** (22 December 2026). Dev-only dependency of two hand-run build
  tools, and the vulnerable ImageMath call is never used anywhere in this repository.
- **GHSA-g3hv-75wg-m249 and GHSA-c859-jr93-m5j4, minimatch** (22 December 2026). Reached only
  through Stryker, the dev-only mutation tool, which reads this repository's own glob patterns.

### What is not in that list

The unit, data, rule and property tests are not, and that is on purpose (Irvan, 14 December 2026).
The property tests are the newest of them: five statements that have to hold for every input, with
fast-check hunting for the input that breaks one, and a self test that plants a fault to prove the
statements have teeth. They are what the rules core, the data build, the checkers' own tests and
the lint rule's own tests are:
`npm run unit` runs them on their own, and they run in the Coverage job of the same workflow,
which is one of the jobs the deploy waits on. So a failing one still stops a deploy, without
making the local gate re-run what that job already proves.

### How it fails

- **A check that checks nothing is an error.** Every check that takes its file list from
  `git ls-files` runs `tools/have_files.sh` first, which fails when the list is empty, and the
  local link pass fails when it checked no link. A pathspec that stops matching, or a page
  whose links are all external (lychee `--offline` excludes those), fails the run instead of
  passing it.
- **An unmet expectation is a failure.** The page harness fails the run when an expectation it
  records is not met; it used to print them and exit zero.
- **Coverage is gated where it can hold, reported where it cannot.** `tools/coverage_gate.sh`
  names the files that must stay at 100% of lines, branches, functions and statements, and
  that list grows file by file. Everything else in `tools` is reported, and the site is
  reported, because the game's pages cannot hold 100 today. Python is gated at 100.
- **The secret scan has no rule or path allowlist.** The two hits the full-history scan found
  are the same false positive in `site/data-hyde.js`, a base64 data blob that happens to carry
  a 32-character window shaped like a Square access token at entropy 2.5. There is no Square
  account, key or call anywhere in this repo, the window sits inside encoded data that was
  regenerated since, and both findings are named one by one by fingerprint in `.gitleaksignore`
  so the scan still sees a real secret in that file. If a real secret ever turns up, the answer
  is to rotate it first and clean the history second.
- **The deploy waits for a green check, and publishes the tip of main or nothing.** `pages.yml`
  is triggered by Code checks finishing and does nothing unless it passed, and the scripted
  playthrough runs inside the deploy as well. It also stops when main has moved past the commit it was
  for. On 14 December 2026 two commits landed close together, an older run finished last, and it
  published the tree from before the prototype pages were deleted, which put every one of them
  back on the site for a minute; so the deploy compares what it checked out with the tip of main
  and stops with a notice naming both commits instead.
- **Links leave the machine only when a person asks.** The automatic link check is offline; the
  web check is a manual workflow, run by hand, and it fetches only the files whose links
  changed since they last passed.
- **What is skipped is written down where it is skipped.** `.gitignore`, `.prettierignore` and
  `lychee.toml` are the only places a path is left out of a check, and each says why. The spell
  check's word list is `typos.toml`, one word at a time with the reason beside it, and the two
  base64 datasets it does not read are named in `tools/spell_check.js`. The licence policy is
  `tools/licences.json`: every allowed licence with its reason, and every exception with what the
  package says, what it really carries and why.

## License

Code: AGPL-3.0 (see [LICENSE](LICENSE)). Boundary data: MIT per the [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, original source Badan Informasi Geospasial. Province statistics: figures as published by BPS, via Wikipedia's province tables. Borders on Realms over time: Cliopatria v0.2.2, Seshat Global History Databank, CC BY 4.0 (clipped, simplified and stored as change windows; release, hash and every change in [docs/borders-notice.md](docs/borders-notice.md)). The full attribution list, item by item, is in the [Credits](https://vanipy.com/bendang/details/#credits) section on the Details page.

---

Built with AI assistance. Not everything by Irvan.
