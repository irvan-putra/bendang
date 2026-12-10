# bendang

Indonesia as a Civilization-style strategy game, built from public data.

Inspired by Andrej Karpathy's [usaciv](https://karpathy.ai/usaciv/): he asked Claude Code to populate a Civilization-style game map with real United States data, translated into game language (gold yield is GDP). Write-ups: [kaji note](https://vanipy.com/bendang/notes/usaciv/) · [The New Stack](https://thenewstack.io/karpathy-claude-code-map/) (28 Nov 2026).

**[Play](https://vanipy.com/bendang/)** · [Details](https://vanipy.com/bendang/details/) · [Roadmap](#roadmap)

![The realm picker: realm lines at their historical sites](docs/realm-picker.png)

## What it is

You start a realm on the map of Indonesia at a documented time and place, such as Srivijaya, Medang, Pasai or Gowa. You do not command it. You are the unknown factor: you nudge, you do not command. The game moves on its own and stops at a card when something happens, with a few options to choose from. Each option has a stated cost or gain, and every decline changes something too.

The realm's story follows the documented timeline through the early kingdoms, the colonial age, the independence struggle and the modern state. Real history stops at the end of 2023. From 2024 to 2100 the game is a fictional story, and every card says so ("A fictional story, not real history"). Where a card offers a path history did not take, it says the same. Money sizes that have no documented figure are marked "(estimate)".

During a game the map can be shown flat (2D), tilted (2.5D) or as an orbitable board (3D). In the fictional era the whole world is on the map, in every view.

Play it on a phone. Every screen is built for a 411 px wide view first.

## Roadmap

Order: known gaps, then work in progress, then planned work in the order it has to happen (features before the checks that test them, the realm-end work last), then the reviews that wait for all features, then dated work earliest first, then undated ideas. A booked date outranks a version label: the item reviewed on 5 January 2027 comes before the version planned for 2027 with no month in it, and 2.x.x comes before 3.x.x. An item's marker carries every date the item has, so a booked review or a deadline goes in the marker and not only in the body. Finished items are removed. Progress is on the [Status page](https://vanipy.com/bendang/status/). Details and sources are on [Details](https://vanipy.com/bendang/details/), and the research behind each line is on [Notes](https://vanipy.com/bendang/notes/).

How the roadmap is worked: this page is the overview, so it can be read without opening anything else. Every open item has its own GitHub issue, linked at the end of the item, and the detail, the discussion and the status live there. Anything that needs Irvan's review first, such as a game change, a page move or a rule change, goes in a pull request. Bookkeeping, typo fixes and Status entries go straight in.
What the labels mean, so an item can be read cold:

- Stage C: the world map made playable, in five parts on the [World hex map](https://vanipy.com/bendang/notes/world-map-plan/) page: tiles and neighbours, movement, yields, rules and tests, saves. Item 4 is Part 1; item 7 carries the rest.
- War-shape stages: the five stages of the [war shape review](https://vanipy.com/bendang/notes/war-shape-review/) page, which sets how the independence struggle reaches each realm. Stages 1 and 2, the nine-realm entry table and the struggle card with mobilisation, are built. Stage 3 is the per-realm sovereignty date, the name rule and the modern-era gate. Stage 4 is Kutai's political-route card. Stage 5 is the pressure outlet for the waiting years.
- The walk, also called the golden path: the scripted playthrough that takes the documented option on every card, from a realm's start to 2023, run by `tools/golden_gate_check.js`. Its record builds the [walkthrough page](https://vanipy.com/bendang/walkthrough/).
- The golden-border option: the option a card documents as the historical one, drawn with a gold border. The walk requires it never to be a disabled button.
- 2.x.x and 3.x.x: version markers, not item numbers. 2.x.x is the 2027 version that writes the game rules down as one model that the game and a checking tool both read. 3.x.x is formal methods, machine-checked properties of those same rules.

- **1. Known gaps, from the [design audit](https://vanipy.com/bendang/notes/design-audit/).**
  Gaps found by checking the design pages against the code at v1.3.286, not plans. Irvan asked for
  them here on 10 December so they are not forgotten, and first because a gap comes before a
  plan. Every line is a gap.
  - Gap: the "One archipelago" ending cannot be reached. It needs every documented claim held, and
    50 to 55 claims at 10 to 40 strength each is more strength than a realm has. No run of 243
    reached it, and the best claim-pressing bot held 30 of 50.
  - Gap: no defeat condition. No page specifies one, and no run can be lost, only ended.
  - Gap: the ending hints on the map and the word-level caption (Irvan, 4 December) are not built,
    so the endings stay gates the player cannot see coming.
  - Gap: the ending gates and the claim numbers are not on the Details page, though the rules files
    say they are labeled there.
  - Gap: war-shape stages 3 to 5 are not built: stage 3, the per-realm sovereignty date with the
    name rule and the modern-era gate; stage 4, Kutai's political-route card; stage 5, the pressure
    outlet for the waiting years. What each stage is: [war shape review](https://vanipy.com/bendang/notes/war-shape-review/).
  - Gap: Kutai's 1950 handover card has no one-time flag, so it can fire twice.
  - Gap: Raja Ampat enters the modern era at 1965.20 while its handover is 1963.33.
  - Gap: three pages disagree with the code. They say six endings where the game has seven; they
    set a no-numbers rule that the ending screen breaks by printing "Not available: Orbit below 8";
    and they say these numbers are on Details, where none of them are.
  - Issue: [issue 1](https://github.com/irvan-putra/bendang/issues/1).

- **2. In progress, code checks.** A separate CI workflow runs the checks and a coverage report,
  none blocking the deploy. Goal: 100% test coverage on all JavaScript with real tests, no ignore comments.
  - Already in: lint, type check and formatting cover every JavaScript file, plus HTML, JSON, CSS,
    YAML and docs; HTML, CSS, Markdown, workflow and Python checks; a link check (internal and external, with #fragments); Python tool tests at 100% coverage.
  - Coverage order: rules and game files, tools, then the drawing and page code through a headless
    browser (measured in Chrome and merged into the same report).
  - Code that cannot be reached is listed for a decision, never hidden.
  - Dev tooling stays out of the shipped site folder; the deploy stays gated on the unit tests only.
    Making the golden-path walk block a deploy waits until the roadmap priorities have turned it green once.
  - Issue: [issue 2](https://github.com/irvan-putra/bendang/issues/2).

- **3. Planned, broader checks.** Only free tools with pinned versions; nothing that bills by usage.
  Each is added with its existing findings fixed or listed.
  - Mutation testing.
  - Property-based interface tests.
  - Security: dependency audit, secret and personal-data scan, code scanning.
  - Spell check of docs and UI text.
  - Accessibility and speed of the pages with a size budget.
  - Dead-code and duplication detection.
  - Dependency licence check.
  - Visual regression screenshots in headless Chrome.
  - Issue: [issue 3](https://github.com/irvan-putra/bendang/issues/3).

- **4. Planned, world tiles as real hexes.** Irvan picked "b) Playable: world tiles become real
  hexes the rules use" on 6 December, and the layer is drawn but not playable yet. The same answer
  kept today's per-level tile counts (4,505 / 5,078 / 21,212), made touching tiles neighbours with a
  step cost equal to the distance between their centres, and let old saves stop working rather than
  migrate. This is stage C Part 1, the base layer; the settling rules are the far settlements below.
  - Issue: [issue 4](https://github.com/irvan-putra/bendang/issues/4).

- **5. Planned, realm first view, preview mode.** Irvan picked this. Display only first.
  [Review page](https://vanipy.com/bendang/notes/first-view-review/).
  - Sourced research for each of the 9 realms.
  - A look prototype for him to judge.
  - After a realm is picked: a flash forward of what the player should be able to see themselves,
    the real game map in a late state loaded read-only into the real game page, with a card and a "Start from the beginning" button, shown every time.
  - Issue: [issue 5](https://github.com/irvan-putra/bendang/issues/5).

- **6. Planned, stored playthrough and replay test.**
  - Each realm's previewed state comes from a stored playthrough: the choices are stored and
    replayed by the real rules, no separate drawing.
  - A test replays it in the headless rules core, fails if the state cannot be reached, and re-runs
    whenever rules or data change. Sample play-throughs alone would not catch a lost path.
  - The game must also gain the features that make the documented peak of each realm reachable.
  - Issue: [issue 6](https://github.com/irvan-putra/bendang/issues/6).

- **7. Planned, far settlements (the rest of stage C, the world map made playable).** Settling
  outside Indonesia on the world map: any land tile can be settled, on the map that stage C makes
  playable. Not built; no date. Decisions: [settling review](https://vanipy.com/bendang/notes/settling-outside/), [names review](https://vanipy.com/bendang/notes/far-settlement-names/). Tests: [test pages](https://vanipy.com/bendang/notes/test-pages/).
  - Approved shape: any land tile, open from the start, new journeys with distance steps, the stored
    world-tile yield. Distance steps for world journeys arrive with it.
  - Far settlements: the no-land yield is a new number later, ships are the player's choice, local
    peoples and unnamed foreign powers can hold far tiles, one card offers trading, cooperation and conquest, and merged settlements both keep their yield.
  - No tile is closed: ice and water tiles can be settled too (ships, icebreakers, camps), and far
    tiles stay open in real-history eras as alternate timelines.
  - Names: a documented place uses its real name (GeoNames first, then Wikidata, then
    OpenStreetMap); any other tile gets an invented, regional-sounding name picked by its surroundings, the same every game, and checked against real places, people and companies.
  - Foreign powers in the fictional era get invented names with a type label (rule approved, type
    list not picked yet).
  - Antarctica stays the one holding on a world tile for now.
  - Later: the world epilogue (conquering other powers in the fictional era).
  - Issue: [issue 7](https://github.com/irvan-putra/bendang/issues/7).

- **8. Planned, documented places per realm.**
  - Found the realm's documented places that the map does not hold yet (for example Tambralinga for
    Srivijaya), using their real names from the sources.
  - Off-map towns on world tiles go through the far-settlement rules above.
  - Issue: [issue 8](https://github.com/irvan-putra/bendang/issues/8).

- **9. Planned, owned-area display.**
  - A realm-wide owned area shown in play.
  - Display only: no yield effect until its numbers are designed and approved.
  - Issue: [issue 9](https://github.com/irvan-putra/bendang/issues/9).

- **10. Planned, per-realm event checks.**
  - A check for each realm that its documented peak events can be reached and still fire in play.
  - Runs with the other tests.
  - Issue: [issue 10](https://github.com/irvan-putra/bendang/issues/10).

- **11. Planned, fix the golden path.** The walk is red: on 47 cards the option the card
  documents as the historical one (the golden-border option) can come out as a disabled button
  when that card fires, and the walk requires it never to be disabled (tools/golden_known.json,
  tools/golden_gate_check.js). The collision sits
  between the strict modern gates (DIPLO_GATES in site/game-cards.js, design settings on
  Details) and that invariant. For each of the 47, decide one of:
  - relax the gate,
  - change the cost,
  - or change which option the card documents.
    When the walk is green it can gate the deploy (item 2).
  - The walkthrough page is built (v1.3.285): 221 clicks and 72 steps for Srivijaya, 243 and 87
    for Gowa. Irvan, 10 December, on the step list: "make it as detailed as possible", so the full
    literal list stays and nothing is shortened, and every card is shown with its full text.
  - Walk gap, the Antarctic station. The Antarctic expedition, its report cards and its winter
    check are built and reachable in play, but the walk never reaches them, so the record says
    nothing about that part of the game (Irvan, 10 December: a line on the roadmap so the gap is
    visible, without building a walk leg for it yet).
  - Issue: [issue 11](https://github.com/irvan-putra/bendang/issues/11).

- **12. Planned, no date: view parity.** Compare the 2D, 2.5D and 3D views and bring over what one
  view has and the others lack, such as the animated expedition journey in 2D (Irvan, 7 December:
  "Put into Bendang Roadmap"). It went on the roadmap that day and is not on it now, and the Status
  page has no entry saying it was finished or dropped.
  - Issue: [issue 12](https://github.com/irvan-putra/bendang/issues/12).

- **13. Planned, the References rewrite. Irvan asked for it on 7 December: the References pages
  rewritten for first-time readers, so a newcomer can follow what each source is for without
  already knowing the game (Status entry v1.3.100, "Nothing is built yet"). It is not a small edit:
  every page's description and order is being reconsidered. It sits here because the rules model
  waits for it.
  - Issue: [issue 13](https://github.com/irvan-putra/bendang/issues/13).

- **14. Planned, entry shapes at card level.** Irvan approved all five on 10 December, with the
  numbers as proposed: armed (already built for Pasai, Pajajaran, Bali, Gowa and Srivijaya), capital
  (Medang), split (Ternate and Tidore), federal (Kutai) and transfer (Raja Ampat). Sketches, numbers
  and costs: [five entry shapes](https://vanipy.com/bendang/notes/entry-shapes-deep/).
  - Each shape keeps its own "numbers to overrule first" list on that page, so a later change knows
    what to change.
  - The realm-end finding from the design audit rides with it: a realm's own end card can fire
    twice, and Kutai's 1950 handover card needs its own one-time flag.
  - Issue: [issue 14](https://github.com/irvan-putra/bendang/issues/14).

- **15. Planned, after all features and fixes are done.** Review:
  [golden-border money shortage](https://vanipy.com/bendang/notes/golden-border-money/).
  - Remeasure the money shortage that greys out the golden-border option on about 80 card options,
    mostly late-game money, then decide.
  - No economy numbers change without Irvan's approval.
  - Issue: [issue 15](https://github.com/irvan-putra/bendang/issues/15).

- **16. Idea, review booked for 5 January 2027: a real tiled 3D sphere.** Irvan, 6 December, on
  where the world map goes next: "I want C, but B is okay for now". The horizon world-tile labs are
  the prototype, and the review that decides the 3D look, this idea included, is booked for 5
  January 2027.
  - Issue: [issue 16](https://github.com/irvan-putra/bendang/issues/16).

- **17. Planned for 2027, version 2.x.x (after the References rewrite at item 13, not started).** One written
  model of the game rules (cards, options, gates, costs, effects) so the game and a checking tool read the same thing. A first graph prototype that only reads the game: [prototype page](https://vanipy.com/bendang/notes/rules-graph/).
  - Model stage 1: a model extractor plus a test that runs the real code and the model on the same
    states and compares them.
  - Model stage 2, if the first is worth it: the game itself reads the model, one source of truth.
    Irvan has not chosen between the two yet.
  - Then a graph and solver of reachable choices built on the trusted model (for questions such as
    the best tech reachable by a year, stuck states).
  - Size, counted not tried: about 25 rule files and 5,000 lines, plus rules inside index.html; 57
    modern, 25 diplomatic and 6 regional cards, about 150 to 200 card options and about 200 direct stat changes.
  - Estimated effort: stage 1 about a third of the total, all of it roughly 1.5 to 3 weeks. Unknown:
    how many options convert mechanically (guess 60 to 70 percent) and the real effort.
  - Issue: [issue 17](https://github.com/irvan-putra/bendang/issues/17).

- **18. Idea for version 3.x.x (nothing built).** Formal methods on the game rules, built on the
  written rules model of 2.x.x.
  - Machine-checked properties such as no stuck states and no unreachable endings.
  - Formal proofs are not part of 2.x.x; it plans the model and the graph and solver only.
  - Issue: [issue 18](https://github.com/irvan-putra/bendang/issues/18).

- **19. Idea, agent-facing tooling (from the software-factory note, nothing built).** Sources:
  [Software factory, made concrete](https://vanipy.com/kaji/software-factory/) and [Bendang's deterministic checks](https://vanipy.com/bendang/notes/deterministic-checks/).
  - An eval suite for the agent-facing rules and prompts, so wording changes are measured against
    outcomes instead of assumed better.
  - A decision on a comment policy (Lauren Tan's team bans nearly all comments and moves guidance
    into lint diagnostics; bendang keeps sparse comments today).
  - A feature map with a small driver CLI, grown from the scripted proofs that already run the game headless
    (tools/page_harness.js, tools/playthrough_check.js), listing
    the game's features from the player's point of view so an agent can exercise the running game and capture screenshots as evidence.
  - Issue: [issue 19](https://github.com/irvan-putra/bendang/issues/19).

## How it is built

A single static page (`site/index.html`, with its script in `site/page.js` and its data in `site/page-data.js`) and a headless rules core, split by topic into small files (`site/data-*.js` world data, `site/sim-*.js` simulation, `site/game-*.js` turn loop and realm-era decks, `site/events-*.js` modern deck, event serving and choices, `site/selftest.js`), loaded in the order `site/index.html` names them and also run in Node for tests and balance runs (`tools/`). No server, no accounts. Numbers shown to the player scale by era (treasury units, guilders, ORI, rupiah); the internal numbers stay small. The rules, the design settings and the sources behind each card are on the Details page, with their check dates.

## License

Code: AGPL-3.0 (see [LICENSE](LICENSE)). Boundary data: MIT per the [GeoJson-Indonesia-38-Provinsi](https://github.com/ardian28/GeoJson-Indonesia-38-Provinsi) dataset, original source Badan Informasi Geospasial. Province statistics: figures as published by BPS, via Wikipedia's province tables.

---

Built with AI assistance. Not everything by Irvan.
