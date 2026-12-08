# bendang

Indonesia as a Civilization-style strategy game, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, translated into game language (gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/kaji/bendang/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**Play: https://vanipy.com/bendang/** · Details: https://vanipy.com/bendang/details/ · [Roadmap](#roadmap)

![The realm picker: realm lines at their historical sites](docs/realm-picker.png)

## What it is

You start a realm on the map of Indonesia at a documented time and place, such as Srivijaya, Medang, Pasai or Gowa. You do not command it. You are the unknown factor: you nudge, you do not command. The game moves on its own and stops at a card when something happens, with a few options to choose from. Each option has a stated cost or gain, and every decline changes something too.

The realm's story follows the documented timeline through the early kingdoms, the colonial age, the independence struggle and the modern state. Real history stops at the end of 2023. From 2024 to 2100 the game is a fictional story, and every card says so ("A fictional story, not real history"). Where a card offers a path history did not take, it says the same. Money sizes that have no documented figure are marked "(estimate)".

During a game the map can be shown flat (2D), tilted (2.5D) or as an orbitable board (3D). In the fictional era the whole world is on the map, in every view.

Play it on a phone. Every screen is built for a 411 px wide view first.

## Roadmap

Only planned or in-review items are listed; finished items are removed. Progress is on the [Status page](https://vanipy.com/bendang/status/). Details and sources are on [Details](https://vanipy.com/bendang/details/) and [Kaji](https://vanipy.com/kaji/bendang/).

- **Planned, realm first view:** after a realm is picked, a flash forward of what the player should be able to see themselves: the real game map in a late state, loaded read-only from a stored playthrough (the choices are stored and replayed by the real rules, no separate drawing), so the player can compare it with their own result later, with a card, and a "Start from the beginning" button, shown every time. Irvan picked this. Needs sourced research for each of the 9 realms first, and a look prototype for him to judge. Not built. Planned with it: the game must gain the features that make the documented peak of each realm reachable, and a reachability check, so the previewed state is always something the player can actually reach in play and compare with. Design note: for each realm, write the previewed state as a list of conditions (tiles owned, places held, ports open), then add a test that searches for a legal play path from the start to that state in the headless rules core and fails if none exists, and that re-runs whenever rules or data change. Sample play-throughs would not be enough on their own, because a path can be lost without anyone noticing. Not built. [Review page](https://vanipy.com/kaji/bendang/realm-first-view-review/).
- **Planned, stage C, what remains:** settling outside Indonesia on the world map. Decided to have it on the plan, with these picks: any land tile, open from the start, new journeys with distance steps, the stored world-tile yield. Not built. Far settlements: the no-land yield is a new number later, ships are the player's choice, local peoples and unnamed foreign powers can hold far tiles, one card offers trading, cooperation and conquest, and merged settlements both keep their yield. No tile is closed: ice and water tiles can be settled too (ships, icebreakers, camps), and far tiles stay open in real-history eras as alternate timelines. Names: a documented place uses its real name (GeoNames first, then Wikidata, then OpenStreetMap); any other tile gets an invented, regional-sounding name picked by its surroundings, the same every game, and checked against real places, people and companies. Foreign powers in the fictional era get invented names with a type label (rule approved, type list not picked yet). Not built; no date. Decisions: [settling review](https://vanipy.com/kaji/bendang/settling-outside-indonesia-review/), [names review](https://vanipy.com/kaji/bendang/far-settlement-names-review/). Antarctica stays the one holding on a world tile for now. Distance steps for world journeys arrive with it. Later: the world epilogue (conquering other powers in the fictional era). Tests: [test pages](https://vanipy.com/kaji/bendang/test-pages/).
- **Planned, after all features and fixes are done:** remeasure the money shortage behind the grey golden-border choices (about 80 card options, mostly late-game money), then decide. Review: [golden-border money shortage](https://vanipy.com/kaji/bendang/golden-border-money-review/). No economy numbers change without Irvan's approval.
- **Planned for 2027, version 2.x.x (after the References rewrite, not started):** one written model of the game rules (cards, options, gates, costs, effects) so the game and a checking tool read the same thing. Stage 1: a model extractor plus a test that runs the real code and the model on the same states and compares them. Stage 2, if stage 1 is worth it: the game itself reads the model, one source of truth. Then a graph and solver of reachable choices built on the trusted model (for questions such as the best tech reachable by a year, stuck states). Size, counted not tried: about 25 rule files and 5,000 lines, plus rules inside index.html; 57 modern, 25 diplomatic and 6 regional cards, about 150 to 200 card options and about 200 direct stat changes. Estimated effort: stage 1 about a third of the total, all of it roughly 1.5 to 3 weeks. Unknown: how many options convert mechanically (guess 60 to 70 percent) and the real effort. Irvan has not chosen between the two stages yet. A first graph prototype that only reads the game: [prototype page](https://vanipy.com/kaji/bendang/rules-graph-prototype/).
- **In progress, code checks:** a separate CI workflow now runs the script-order check, lint (clean at 0 findings) and a coverage report on the rules core, none blocking the deploy. Formatting is done (Prettier, width 100). The type check runs too and is at 0 errors, though the page-shared names are typed loosely. Planned next, in this order: tighten those types, and 100% test coverage on the rules core with real tests (unreachable code is listed for a decision, never hidden). Dev tooling stays out of the shipped site folder, and the deploy stays gated on the unit tests only. Making the golden-path walk block a deploy waits until the roadmap priorities have turned it green once.
- **Idea for version 3.x.x (nothing built):** formal methods on the game rules: machine-checked properties such as no stuck states and no unreachable endings, built on the written rules model of 2.x.x. Version 2.x.x already plans the model and a graph and solver of reachable choices; formal proofs are not part of it.

## How it is built

A single static page (`site/index.html`) and a headless rules core, split by topic into small files (`site/data-*.js` world data, `site/sim-*.js` simulation, `site/game-*.js` turn loop and realm-era decks, `site/events-*.js` modern deck, event serving and choices, `site/selftest.js`), loaded in the order `site/index.html` names them and also run in Node for tests and balance runs (`tools/`). No server, no accounts. Numbers shown to the player scale by era (treasury units, guilders, ORI, rupiah); the internal numbers stay small. The rules, the design settings and the sources behind each card are on the Details page, with their check dates.

## License

Code: MIT (see [LICENSE](LICENSE)). Boundary data: MIT per the [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, original source Badan Informasi Geospasial. Province statistics: figures as published by BPS, via Wikipedia's province tables.

---

Built with AI assistance. Not everything by Irvan.
