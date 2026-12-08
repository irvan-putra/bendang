# bendang

Indonesia as a Civilization-style strategy game, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to
populate a Civilization-style game map with real United States data, translated into game language
(gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/kaji/bendang/usaciv/) ·
[The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**[Play](https://vanipy.com/bendang/)** · [Details](https://vanipy.com/bendang/details/) ·
[Roadmap](#roadmap)

![The realm picker: realm lines at their historical sites](docs/realm-picker.png)

## What it is

You start a realm on the map of Indonesia at a documented time and place, such as Srivijaya, Medang,
Pasai or Gowa. You do not command it. You are the unknown factor: you nudge, you do not command. The
game moves on its own and stops at a card when something happens, with a few options to choose from.
Each option has a stated cost or gain, and every decline changes something too.

The realm's story follows the documented timeline through the early kingdoms, the colonial age, the
independence struggle and the modern state. Real history stops at the end of 2023. From 2024 to 2100
the game is a fictional story, and every card says so ("A fictional story, not real history"). Where
a card offers a path history did not take, it says the same. Money sizes that have no documented
figure are marked "(estimate)".

During a game the map can be shown flat (2D), tilted (2.5D) or as an orbitable board (3D). In the
fictional era the whole world is on the map, in every view.

Play it on a phone. Every screen is built for a 411 px wide view first.

## Roadmap

Only planned or in-review items are listed; finished items are removed. Progress is on the
[Status page](https://vanipy.com/bendang/status/). Details and sources are on
[Details](https://vanipy.com/bendang/details/) and [Kaji](https://vanipy.com/kaji/).

- **1. In progress, code checks:** a separate CI workflow runs the script-order check, lint, type
  check, formatting and a coverage report, none blocking the deploy. Lint, type check and formatting
  cover every JavaScript file, including the game page script (now its own files), and formatting
  also covers HTML, JSON, CSS, YAML and docs. HTML, CSS, Markdown, workflow, shell and Python checks
  (with ruff format) are in. A link check (internal and external, with #fragments) is in too. Every
  line in every tracked text file is at most 100 characters, enforced by a check (long URLs and JSON
  string values are the only allowed exceptions). The Python tools have real tests at 100% coverage.
  Goal: 100% test coverage on all JavaScript with real tests, no ignore comments. Order: rules and
  game files, tools, then the drawing and page code through a headless browser (measured in Chrome
  and merged into the same report). Code that cannot be reached is listed for a decision, never
  hidden. Dev tooling stays out of the shipped site folder, and the deploy stays gated on the unit
  tests only. Making the golden-path walk block a deploy waits until the roadmap priorities have
  turned it green once.
- **2. Planned, broader checks:** mutation testing, property-based interface tests, security
  (dependency audit, secret and personal-data scan, code scanning), link check, spell check of docs
  and UI text, accessibility and speed of the pages with a size budget, dead-code and duplication
  detection, dependency licence check, and visual regression screenshots in headless Chrome. Only
  free tools with pinned versions; nothing that bills by usage. Each is added with its existing
  findings fixed or listed.
- **3. Planned, realm first view, preview mode:** after a realm is picked, a flash forward of what
  the player should be able to see themselves: the real game map in a late state, loaded read-only
  into the real game page, with a card and a "Start from the beginning" button, shown every time.
  Irvan picked this. Display only first; needs sourced research for each of the 9 realms and a look
  prototype for him to judge. [Review page](https://vanipy.com/kaji/bendang/first-view-review/).
- **4. Planned, stored playthrough and replay test:** each realm's previewed state comes from a
  stored playthrough (the choices are stored and replayed by the real rules, no separate drawing). A
  test replays it in the headless rules core and fails if the state cannot be reached, and re-runs
  whenever rules or data change. Sample play-throughs alone would not catch a lost path. The game
  must also gain the features that make the documented peak of each realm reachable.
- **5. Planned, far settlements (stage C, what remains):** settling outside Indonesia on the world
  map. Decided to have it on the plan, with these picks: any land tile, open from the start, new
  journeys with distance steps, the stored world-tile yield. Not built. Far settlements: the no-land
  yield is a new number later, ships are the player's choice, local peoples and unnamed foreign
  powers can hold far tiles, one card offers trading, cooperation and conquest, and merged
  settlements both keep their yield. No tile is closed: ice and water tiles can be settled too
  (ships, icebreakers, camps), and far tiles stay open in real-history eras as alternate timelines.
  Names: a documented place uses its real name (GeoNames first, then Wikidata, then OpenStreetMap);
  any other tile gets an invented, regional-sounding name picked by its surroundings, the same every
  game, and checked against real places, people and companies. Foreign powers in the fictional era
  get invented names with a type label (rule approved, type list not picked yet). Not built; no
  date. Decisions: [settling review](https://vanipy.com/kaji/bendang/settling-outside/),
  [names review](https://vanipy.com/kaji/bendang/far-settlement-names/). Antarctica stays the one
  holding on a world tile for now. Distance steps for world journeys arrive with it. Later: the
  world epilogue (conquering other powers in the fictional era). Tests:
  [test pages](https://vanipy.com/kaji/bendang/test-pages/).
- **6. Planned, documented places per realm:** founding the realm's documented places that the map
  does not hold yet (for example Tambralinga for Srivijaya), using their real names from the
  sources, and the off-map towns on world tiles through the far-settlement rules above.
- **7. Planned, owned-area display:** a realm-wide owned area shown in play. Display only: it has no
  yield effect until its numbers are designed and approved.
- **8. Planned, per-realm event checks:** a check for each realm that its documented peak events can
  be reached and still fire in play, run with the other tests.
- **9. Planned, after all features and fixes are done:** remeasure the money shortage behind the
  grey golden-border choices (about 80 card options, mostly late-game money), then decide. Review:
  [golden-border money shortage](https://vanipy.com/kaji/bendang/golden-border-money/). No economy
  numbers change without Irvan's approval.
- **10. Planned for 2027, version 2.x.x (after the References rewrite, not started):** one written
  model of the game rules (cards, options, gates, costs, effects) so the game and a checking tool
  read the same thing. Stage 1: a model extractor plus a test that runs the real code and the model
  on the same states and compares them. Stage 2, if stage 1 is worth it: the game itself reads the
  model, one source of truth. Then a graph and solver of reachable choices built on the trusted
  model (for questions such as the best tech reachable by a year, stuck states). Size, counted not
  tried: about 25 rule files and 5,000 lines, plus rules inside index.html; 57 modern, 25 diplomatic
  and 6 regional cards, about 150 to 200 card options and about 200 direct stat changes. Estimated
  effort: stage 1 about a third of the total, all of it roughly 1.5 to 3 weeks. Unknown: how many
  options convert mechanically (guess 60 to 70 percent) and the real effort. Irvan has not chosen
  between the two stages yet. A first graph prototype that only reads the game:
  [prototype page](https://vanipy.com/kaji/bendang/rules-graph/).
- **11. Idea for version 3.x.x (nothing built):** formal methods on the game rules: machine-checked
  properties such as no stuck states and no unreachable endings, built on the written rules model of
  2.x.x. Version 2.x.x already plans the model and a graph and solver of reachable choices; formal
  proofs are not part of it.
- **12. Idea, agent-facing tooling (from the software-factory note, nothing built):** an eval suite
  for the agent-facing rules and prompts, so wording changes are measured against outcomes instead
  of assumed better; a decision on a comment policy (Lauren Tan's team bans nearly all comments and
  moves guidance into lint diagnostics; bendang keeps sparse comments today); and a feature map with
  a small driver CLI, grown from the scripted fixture-replay proofs, listing the game's features
  from the player's point of view so an agent can exercise the running game and capture screenshots
  as evidence. Sources: [Software factory, made concrete](https://vanipy.com/kaji/software-factory/)
  and [Bendang's deterministic checks](https://vanipy.com/kaji/bendang/deterministic-checks/).

## How it is built

A single static page (`site/index.html`, with its script in `site/page.js` and its data in
`site/page-data.js`) and a headless rules core, split by topic into small files (`site/data-*.js`
world data, `site/sim-*.js` simulation, `site/game-*.js` turn loop and realm-era decks,
`site/events-*.js` modern deck, event serving and choices, `site/selftest.js`), loaded in the order
`site/index.html` names them and also run in Node for tests and balance runs (`tools/`). No server,
no accounts. Numbers shown to the player scale by era (treasury units, guilders, ORI, rupiah); the
internal numbers stay small. The rules, the design settings and the sources behind each card are on
the Details page, with their check dates.

## License

Code: AGPL-3.0 (see [LICENSE](LICENSE)). Boundary data: MIT per the
[GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset,
original source Badan Informasi Geospasial. Province statistics: figures as published by BPS, via
Wikipedia's province tables.

---

Built with AI assistance. Not everything by Irvan.
