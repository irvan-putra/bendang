// #7 Far settlements: who holds a far tile, and the one card that meets them.
// Irvan's decisions: unnamed local peoples hold some far tiles (8 December 2026); on 21 December
// 2026 he said "yes" to letting the source decide where holders come from; on 22 December 2026 he
// widened that to one rule, in his words "why not countries, empires, kingdoms, tribesz etc. if
// available too?", so a far tile is held by whatever historitory.com's atlas records there at the
// year being played, empire, kingdom, tribe, people or country alike, named as the source names it,
// with the years it holds them. The game reads the layers directly for the years they cover and
// inherits the last recorded year, 2026, after that. The ten invented power types and their names
// below stay his, unchanged, as expedition targets; they are not holders. The hold a far settlement
// needs before it can be taken is the claims rule, his of 21 December 2026.
const POWER_TYPES = [
  "sea-trading state",
  "island kingdom",
  "river kingdom",
  "inland kingdom",
  "mountain realm",
  "steppe or desert confederation",
  "merchant league",
  "raiding fleet",
  "forest or jungle realm",
  "polar or ice-edge camp-state",
];
// Invented and regional-sounding, from parts, so a name reads like the region around it. The
// check in tools/unit_tests.js holds every name this makes against the place names the game
// already draws, so no power is named after a real country, city or company.
const POWER_NAME_PARTS = {
  head: ["Kam", "Sra", "Tam", "Nak", "Pal", "Ram", "San", "Tal", "Ban", "Dvar"],
  mid: ["ban", "pah", "tan", "lau", "ri", "sa", "kam", "pu"],
  tail: ["a", "ia", "am", "ar", "asa", "ura", "iya"],
};
// The hold a far settlement needs before it can be taken, by the claims rule (Irvan, 21 Dec
// 2026): 10 plus one point per 120 km, capped at 40. The same numbers the claims rule already
// uses, so a far press costs what an on-map claim costs.
const FAR_HOLD_BASE = 10;
const FAR_HOLD_KM = 120;
const FAR_HOLD_CAP = 40;
const FAR_RULES = {
  // "claim" reads the hold from the tile's distance by the rule below; a number stands in its
  // place for a test that wants one.
  hold: "claim",
};
// The hold a far tile needs, by the claims rule: its distance from the realm's own town, one
// point per 120 km over 10, and never more than 40.
function farHold(tile) {
  const home = G.cities.find((c) => c.hex != null);
  const p = tile == null ? null : nodeXY(tile);
  const o = home ? nodeXY(home.hex) : null;
  if (!p || !o) return FAR_HOLD_CAP;
  const km = Math.hypot(p[0] - o[0], p[1] - o[1]) * 6.25;
  return (
    FAR_HOLD_BASE +
    Math.min(FAR_HOLD_CAP - FAR_HOLD_BASE, Math.round(km / FAR_HOLD_KM))
  );
}
// A stable number for a tile, so the same tile keeps the same power and the same name in a game
// and across a reload, with no dice and no timer.
function farSeed(tile) {
  let h = 2166136261;
  const s = "t" + tile;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}
function powerName(tile) {
  const h = farSeed(tile),
    P = POWER_NAME_PARTS;
  return (
    P.head[h % P.head.length] +
    P.mid[(h >>> 5) % P.mid.length] +
    P.tail[(h >>> 11) % P.tail.length]
  );
}
function powerType(tile) {
  return POWER_TYPES[(farSeed(tile) >>> 17) % POWER_TYPES.length];
}
// What a far settlement is, read from the tile it stands on through WR.surface(): land, a ship on
// water, or an ice camp on the ice. Derived rather than stored, so a save cannot disagree with the
// tile and an older save needs no migration. His words, 8 Dec 2026: "seems like humans can settle
// anywhere, including living on ship for water and icebreaker ships, let's enable that for our
// players".
function farKind(tile) {
  if (tile == null) return "land";
  const surf = typeof WR === "undefined" ? null : WR.surface(tile);
  if (surf === "water") return "ship";
  if (surf === "ice") return "ice camp";
  return "land";
}
// What a far town is: the kind it was founded with, and the tile's own surface when a save from
// before the kind was written is loaded. One answer for every caller, so the town and its tile
// cannot disagree.
function townKind(city) {
  return city.kind || farKind(city.tile);
}
// The last year the polities layer records, 2024: the game reads the layer directly for every year it
// covers, and a later year inherits this one (Irvan, 22 December 2026, in his words "i don't
// understand why we are limited by time, unless it is 2027 of course"). The layer is the borders
// layer the map already draws (#43, #51): Cliopatria v0.2.2, CC BY 4.0, worldwide, 400 to 2024. It is
// read here rather than derived into a second table of its own.
const FAR_LAST_YEAR = 2024;
// The two derived tables are not page scripts: 3 MB of data has no business on every page open, so
// they are read the first time a far town is founded and this is the one way to ask for them, the
// same way the name table is read. Read through globalThis rather than by name, because a table that
// is not one of the page's scripts is a name the type check cannot see.
function farHoldersTable(which) {
  const t = globalThis[which];
  return t && t.tiles ? t : null;
}
function farHoldersReady() {
  return !!(farHoldersTable("FAR_HOLDERS_PEOPLES") && globalThis.BORDERS_WORLD);
}
function farHoldersFailed() {
  return farHoldersError != null;
}
let farHoldersError = null,
  farHoldersLoading = null,
  farHoldersAsked = false;
// Read both tables, then run the callbacks that were waiting on them. A fetch that fails sets
// farHoldersError and still runs them, so a caller can say plainly that the record could not be
// read rather than founding on an empty table.
function farHoldersLoad(after) {
  if (farHoldersReady()) {
    if (after) after();
    return;
  }
  if (typeof document === "undefined") return;
  if (after) {
    if (farHoldersLoading) farHoldersLoading.push(after);
    else farHoldersLoading = [after];
  }
  // The polities come from the borders layer the map already draws, fetched the way the map fetches
  // it, so there is one copy of it and one fetch.
  if (!globalThis.BORDERS_WORLD && typeof bordersEnsure === "function")
    bordersEnsure("BORDERS_WORLD", "data-borders-world.js");
  if (!farHoldersTable("FAR_HOLDERS_PEOPLES") && !farHoldersAsked) {
    farHoldersAsked = true;
    const s = document.createElement("script");
    s.src = "data-far-holders.js";
    s.onerror = () => {
      farHoldersError = "the record of who holds this shore could not be read";
      const q = farHoldersLoading;
      farHoldersLoading = null;
      for (const f of q || []) f();
    };
    s.onload = () => {
      const q = farHoldersLoading;
      farHoldersLoading = null;
      for (const f of q || []) f();
    };
    document.body.appendChild(s);
  }
}
// The people or country that holds a far tile, or null when the source records nobody there. This is
// the one place a held tile is decided, and the source is the only thing that decides it (Irvan, 21
// and 22 December 2026): a tile is held by whatever the layer records there at the year being
// played, empire, kingdom, tribe, people or country alike, named as the source names it, with the
// years it holds them. The polities layer is asked first because it carries the modern years; the
// peoples layer covers the rest. Both records are holders on their name alone. A caller that needs
// to tell "nobody holds this" from "the tables are not loaded yet" asks farHoldersReady() first.
function farHolder(tile, year) {
  if (tile == null || tile < 0) return null;
  const y = year != null ? year : Math.floor(G.t);
  const ask = y > FAR_LAST_YEAR ? FAR_LAST_YEAR : y;
  const pol = farPolityAt(tile, ask);
  if (pol) return pol;
  const table = farHoldersTable("FAR_HOLDERS_PEOPLES");
  if (!table) return null;
  const rows = table.tiles[tile];
  if (!rows) return null;
  for (const row of rows)
    for (let i = 1; i + 1 < row.length; i += 2)
      if (ask >= row[i] && ask <= row[i + 1])
        return {
          name: table.names[row[0]],
          from: row[i],
          to: row[i + 1],
          terms: null,
        };
  return null;
}
// The polity the borders layer records on a tile in a year, or null. The layer is the one the map
// already draws (#43, #51), so a far shore and the drawn borders can never disagree about who is
// there. The test is in the layer's own coordinates: the tile's latitude and longitude come from the
// world tile lattice, and the rings are longitude and latitude, so no projection is involved. The
// inside test itself is site/geo-ring.js, so this and the builder cannot disagree.
// The polity rows that cover one year, in the table's own order, worked out once per year and kept
// beside the layer they came from. farPolityAt is asked about every tile of a year, and the borders
// test alone asks about 50,000 tiles five times over: scanning all 8,564 rows for each of those was
// what made that test thirty times slower under instrumentation than outside it (measured 28
// December 2026, when the weekly mutation run's initial test run timed out at 90 s on it). The
// layer is read-only once loaded, and the map is keyed on the layer object itself, so a test that
// replaces globalThis.BORDERS_WORLD starts from an empty one rather than a stale one.
const politiesByYear = new WeakMap();
function politiesInYear(B, year) {
  let years = politiesByYear.get(B);
  if (!years) {
    years = new Map();
    politiesByYear.set(B, years);
  }
  let rows = years.get(year);
  if (!rows) {
    rows = [];
    for (const pol of B.polities)
      if (pol[1] <= year && year <= pol[2]) rows.push(pol);
    years.set(year, rows);
  }
  return rows;
}
// Each ring's bounding box, worked out once per polity and kept beside it. A point outside a ring's
// box cannot be inside the ring, so the box answers most tiles without calling inRing at all. That
// matters because inRing is site/geo-ring.js, one of the files the weekly mutation run mutates, and
// under instrumentation its per-vertex loop cost about 130 times what it costs plain (measured 28
// December 2026: 44.9 s for one pass of the borders test with the five curated files instrumented,
// against 0.35 s plain). The box is in the ring's own coordinates and only ever skips a ring that
// could not have contained the point, so the answer cannot change.
const ringBoxesByPolity = new WeakMap();
function ringBoxes(pol) {
  const known = ringBoxesByPolity.get(pol);
  if (known) return known;
  const boxes = pol[3].map((ring) => {
    let w = Infinity,
      s = Infinity,
      e = -Infinity,
      n = -Infinity;
    for (const pt of ring) {
      if (pt[0] < w) w = pt[0];
      if (pt[0] > e) e = pt[0];
      if (pt[1] < s) s = pt[1];
      if (pt[1] > n) n = pt[1];
    }
    return [w, s, e, n];
  });
  ringBoxesByPolity.set(pol, boxes);
  return boxes;
}
function farPolityAt(tile, year) {
  const B = globalThis.BORDERS_WORLD;
  if (!B || !Array.isArray(B.polities)) return null;
  if (typeof WR === "undefined" || !WR.pos) return null;
  const p = WR.pos(tile);
  if (!p) return null;
  const lon = p[1],
    lat = p[0];
  // The year check that used to sit here is gone: politiesInYear has already kept only the rows
  // that cover this year, so asking again said the same thing twice.
  for (const pol of politiesInYear(B, year)) {
    const boxes = ringBoxes(pol);
    for (let r = 0; r < pol[3].length; r++) {
      const ring = pol[3][r];
      if (ring.length < 3) continue;
      const box = boxes[r];
      if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3])
        continue;
      if (inRing(lon, lat, ring))
        return { name: pol[0], from: pol[1], to: pol[2], terms: null };
    }
  }
  return null;
}
// The one card that meets a holder: trading, cooperation and conquest, none labelled. Trading
// names the exchange and moves no number. Cooperation merges, and both settlements keep their
// yield (his yes, 8 December). Conquest reuses the claims rule: strength against a hold, and a
// press that falls short costs what the claims rule already says it costs.
function farConflictChoice(city, holder, rules) {
  const R = rules || FAR_RULES;
  const who = holder.name;
  const opts = [
    [
      "Trade with them",
      () => {
        holder.terms = "trade";
        city.met = true;
        return (
          "The town trades its catch and its cloth for " +
          who +
          "'s iron and salt. " +
          who +
          " keeps the shore, the town keeps the tile's yield, and the two keep a market between them."
        );
      },
    ],
    [
      "Share the tile with them",
      () => {
        holder.terms = "merge";
        city.met = true;
        G.cities.push({
          hex: null,
          tile: city.tile,
          name: who,
          pop: 1,
          linked: city.name,
        });
        city.linked = who;
        return (
          who +
          "'s people stay where they are and the town stays where it is: two settlements on one shore, each keeping its own yield, joined by the road between them."
        );
      },
    ],
  ];
  const hold = R.hold === "claim" ? farHold(city.tile) : R.hold;
  if (hold != null) {
    const spend = Math.max(CLAIM_SPEND_MIN, Math.round(hold / CLAIM_SPEND_DIV));
    opts.push([
      "Take the tile",
      () => {
        G.gold = Math.max(0, G.gold - spend);
        if (G.str >= hold) {
          city.met = true;
          city.holder = null;
          return (
            "The realm's strength is enough for " +
            who +
            "'s hold: their people leave the shore and the tile is the realm's (-" +
            spend +
            " money)."
          );
        }
        G.support = Math.max(0, G.support - CLAIM_STALL_SUP);
        G.unrest = Math.min(100, G.unrest + CLAIM_STALL_UNREST);
        return (
          "The realm's strength falls short of " +
          who +
          "'s hold: support falls (-" +
          CLAIM_STALL_SUP +
          "), unrest rises (+" +
          CLAIM_STALL_UNREST +
          "), and the shore stays theirs (-" +
          spend +
          " money)."
        );
      },
    ]);
  }
  return {
    cid: "farhold_" + city.tile,
    kind: "diplomacy",
    hist: 1,
    text:
      who +
      " holds this shore" +
      (holder.type ? ", a " + holder.type : "") +
      ". " +
      (townKind(city) === "ship"
        ? "The town rides at anchor on their water, and the two have to settle how they will live on it."
        : townKind(city) === "ice camp"
          ? "The town stands on their ice, and the two have to settle how they will live on it."
          : "The town stands on their ground, and the two have to settle how they will live on it.") +
      (hold == null ? "" : " Taking the tile needs strength " + hold + "."),
    opts: opts,
  };
}
// A ship is anchored where it was founded, or it voyages on. His answer of 8 Dec 2026: "you
// choose when founding: anchored (stays) or voyaging (moves)", and the design page's own note that
// it needs a card for each. The card asks once when the ship is founded and again each time it
// reaches a shore; a ship that has chosen and is staying is not asked again.
function shipChoice(city) {
  if (townKind(city) !== "ship" || city.sail != null) return null;
  const next = nextNoLandTile(city.tile);
  return {
    cid: "ship_" + city.tile,
    kind: "diplomacy",
    hist: 1,
    text:
      city.name +
      " is a ship, not a town on ground. It can stay where it is, a floating base on this water, or sail on to the next shore.",
    opts: [
      [
        "Keep the ship anchored here",
        () => {
          city.sail = "anchored";
          return city.name + " stays at anchor on this water.";
        },
      ],
      [
        "Sail on to the next shore",
        () => {
          if (!next)
            return (
              "No other shore with no land is left to sail to. " +
              city.name +
              " stays at anchor here."
            );
          const u = { hex: city.tile, tile: next, vehs: ["ship"] };
          planUnit(u);
          if (!u.path || u.path.length < 2) {
            city.sail = "anchored";
            return (
              "No route could be laid from " +
              city.name +
              " to that shore, so the ship stays at anchor here."
            );
          }
          city.sail = {
            path: u.path.slice(),
            cum: (u.cum || []).slice(),
            step: 0,
            due: G.t + legTime(u.cum, 0),
          };
          return city.name + " weighs anchor and sails for the next shore.";
        },
      ],
    ],
  };
}
// How long one leg of a voyage takes: the journey rule's own cumulative times, so a ship moves on
// the same steps an expedition does and no new number is invented.
function legTime(cum, i) {
  const a = cum && cum.length > i ? cum[i] : 0,
    b = cum && cum.length > i + 1 ? cum[i + 1] : a + 1;
  return Math.max(0.01, b - a);
}
// One turn of every voyage: a ship that is sailing moves on to the next point of its route when
// its leg is up, and asks again once it arrives. The tile it stands on is the tile it earns, so the
// yield follows it without a second rule.
function shipStep() {
  for (const c of G.cities) {
    if (!c.sail || c.sail === "anchored") continue;
    if (G.t < c.sail.due) continue;
    c.sail.step++;
    if (c.sail.step >= c.sail.path.length - 1) {
      c.tile = c.sail.path[c.sail.path.length - 1];
      c.sail = undefined;
      continue;
    }
    c.tile = c.sail.path[c.sail.step];
    c.sail.due = G.t + legTime(c.sail.cum, c.sail.step);
  }
}
// The nearest shore with no land other than the one a ship is already on.
function nextNoLandTile(from) {
  const o = nodeXY(from);
  let best = null;
  for (let i = HEXES.length; i < WR.count; i++) {
    if (i === from || WR.surface(i) === "land") continue;
    if (G.cities.some((c) => c.tile === i && c.sail !== undefined)) continue;
    const p = nodeXY(i),
      d = Math.hypot(p[0] - o[0], p[1] - o[1]);
    if (!best || d < best.d) best = { tile: i, d: d };
  }
  return best ? best.tile : null;
}
// A ship that has not chosen yet is asked once, the first one in the list.
function shipCard() {
  const city = G.cities.find((c) => townKind(c) === "ship" && c.sail == null);
  return city ? shipChoice(city) : null;
}
// A far town that stands on a held tile meets its holder once. No card is raised for a town
// whose holder is already settled with, or for a realm that draws no world map.
function farConflictCard() {
  if (!(G.era === "early" || G.era === "colonial" || G.fic)) return null;
  // A town founded before the layers were in gets its holder the moment they arrive, and is dropped
  // from the pending list then: the card waits for the record rather than founding as if nobody is
  // there.
  if (farHoldersReady())
    for (const c of G.cities)
      if (c.holdPending != null) {
        const h = farHolder(c.tile, c.holdPending);
        if (h) c.holder = h;
        delete c.holdPending;
      }
  const town = G.cities.find(
    (c) => c.hex == null && c.tile != null && c.holdUnknown,
  );
  if (town)
    return {
      cid: "farhold_unknown_" + town.tile,
      kind: "diplomacy",
      hist: 1,
      text:
        "Who holds the shore under " +
        town.name +
        " could not be read just now, so the town stands on ground the realm has no record of.",
      opts: [
        [
          "Note it and go on",
          () => {
            town.holdUnknown = false;
            return (
              town.name + " goes on without a record of who holds its shore."
            );
          },
        ],
      ],
    };
  const city = G.cities.find(
    (c) => c.hex == null && c.tile != null && c.holder && !c.met,
  );
  return city ? farConflictChoice(city, city.holder, FAR_RULES) : null;
}
