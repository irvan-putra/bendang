// bendang rules core: events, serving: fate stirs, the event roll, skip-ahead. Pure move, no
// behavior change.
// The home front's shared stockpiles cost food (Irvan, 3 Dec; a design setting on Details). It was
// 8, and the documented row is the row that shares them: a realm at war held 5 to 7 food when the
// home front came round in the documented walk, so the row was greyed and the walk could not take
// it. Five is what the path holds (Irvan, 24 December 2026: the documented option has to be one
// the realm can take).
const HOME_FOOD = 5;
// What the treasury pays to cover the stores when the documented sharing course runs short.
const HOME_SHORT = 2;
// The struggle's two levers from Irvan's ruling of 10 Dec 2026. Mobilisation: the military front
// gains 2 a year after the war starts, so the early rounds stay hard and the late rounds open up.
// Front tilt: the three front meters record the whole struggle (each clamped to -5..5), and they
// move a round by at most one point either way. Both are design settings, unverified.
const MOB_PER_YEAR = 2,
  WAR_START = 1942,
  FRONT_TILT = 6;
// The war's own toll (Irvan, 10 Dec 2026): the colonial pressure meter is spent when the struggle
// begins, the struggle itself moves it (a round lost adds, a round won eases), and the home front
// reads happiness minus pressure. Design settings, unverified.
// The realm's own row from the nine-realm table (site/data-war-entry.js): when the struggle
// reaches it and what kind of entry its record shows. A realm whose record shows a political
// handover or a transfer has no war card at all; it runs to its joining date instead, until its
// own shape lands (Irvan, 10 Dec 2026, stage 2 of the per-realm war shape).
function warEntryFor(id) {
  return WAR_ENTRY.find((e) => e.realmId === id) || null;
}
// Mobilisation counts from the realm's own entry year, not from one shared 1942.
function warMobBase() {
  const e = warEntryFor(KINGDOMS[G.k].id);
  return e ? e.y : WAR_START;
}
const WAR_TOLL = 25,
  WAR_EASE = 10;
// A round settles its shape's result against the same pressure meter. Each shape supplies
// its own win rule and what happens to its own counters.
function settleEntryRound(won) {
  G.pressure = won
    ? Math.max(0, G.pressure - WAR_EASE)
    : Math.min(100, G.pressure + WAR_TOLL);
  return won;
}
function fateDue() {
  return (
    !G.fic &&
    G.drift >= 25 &&
    G.drift < 60 &&
    G.turn - (G.lastFate === undefined ? -99 : G.lastFate) >= 4
  );
}
function fateStirs(kn) {
  (G.seen = G.seen || []).push(kn[1]);
  G.lastFate = G.turn;
  const tx = noteVariant(kn[1]);
  return {
    kind: "people",
    hist: -1,
    text: tx,
    opts: [
      [
        "Let it happen",
        () => {
          G.drift = Math.max(0, G.drift - 8);
          return "It comes to pass as the chronicles say.";
        },
        undefined,
        { noFate: true },
      ],
      [
        "Resist it (+3 strength, -3 happy)",
        () => {
          G.str = Math.min(100, G.str + 3);
          G.happy = Math.max(0, G.happy - 3);
          return (
            "The realm turns it aside and stands alone: +3 strength, -3 " +
            "happy. A fictional story, not real history."
          );
        },
        undefined,
        { noFate: true },
      ],
    ],
  };
}
// "Outfit an expedition": a standing action, always present in the early and colonial ages
// (Irvan's pick, 3 Dec). No random offer timer: the player opens these choices from the panel
// button. Documented voyages above still sail as stated facts.
// Trading calls on neighbors outside the realm (Irvan's picks of 3 Dec, the
// neighbor-trade note):
// other realms' sites and dated map marks count as neighbors. A call founds nothing. It pays
// money by distance (design setting, 20 to 60), and the crews rest as after any voyage.
const CALL_PAY = [20, 60],
  CALL_KM_FULL = 2500,
  CALL_PROD = 12,
  CALL_PROD_DUES = 8;
function callNeed() {
  return G.boons.includes("Harbor dues") ? CALL_PROD_DUES : CALL_PROD;
}
function nearestHex(xy) {
  let best = -1,
    bd = Infinity;
  for (let i = 0; i < HEXES.length; i++) {
    const d = Math.hypot(HEXES[i][0] - xy[0], HEXES[i][1] - xy[1]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return bd < 3 ? best : -1;
}
let callKey = "",
  callList = [];
function callPool() {
  const key = G.k + ":" + G.turn + ":" + G.cities.length + ":" + G.lastCall;
  if (key === callKey) return callList;
  hexGrid();
  const own = new Set(Object.keys(KINGDOMS[G.k].sites || {}));
  const mine = G.cities.filter((c) => c.hex != null).map((c) => HEXES[c.hex]);
  callKey = key;
  callList = [];
  if (!mine.length) return callList;
  const o = mine[0],
    seen = new Set();
  const add = (name, h, k2) => {
    if (h < 0 || !HEXES[h] || seen.has(name) || name === G.lastCall) return;
    if (fogActive() && !fogKnown(h)) return;
    if (
      mine.some((m) => Math.hypot(HEXES[h][0] - m[0], HEXES[h][1] - m[1]) < 8)
    )
      return;
    seen.add(name);
    callList.push({
      name: name,
      hex: h,
      rf: rivalFactor(k2),
      km: Math.hypot(HEXES[h][0] - o[0], HEXES[h][1] - o[1]) * 5 * 1.25,
    });
  };
  KINGDOMS.forEach((K2, i) => {
    if (i === G.k || K2.year > G.t || (K2.end && K2.end.y < G.t)) return;
    for (const [n, s] of Object.entries(K2.sites || {}))
      if (typeof s === "number" && !own.has(n)) add(n, s, K2);
  });
  for (const m of MARKS)
    if (m[2] <= G.t)
      add(m[0].replace(/ \d{4}$/, ""), nearestHex(ll2xy(m[1][0], m[1][1])));
  callList.sort((a, b) => a.km - b.km);
  return callList;
}
function callPlan(c) {
  const K = KINGDOMS[G.k],
    u = { hex: G.cities[0].hex, target: "__call" };
  K.sites.__call = c.hex;
  planUnit(u);
  delete K.sites.__call;
  const pay = Math.round(
    (CALL_PAY[0] +
      (CALL_PAY[1] - CALL_PAY[0]) * Math.min(1, c.km / CALL_KM_FULL)) *
      (c.rf || 1),
  );
  return { days: 2 * u.total, pay: pay, path: u.path };
}
function callOpts() {
  if (G.cities[0].hex == null) return [];
  return callPool()
    .slice(0, 2)
    .map((c) => {
      const pl = callPlan(c),
        need = callNeed();
      return [
        "Send a trading party to " +
          c.name +
          " (-" +
          need +
          " production, back " +
          whenText(pl.days / 365.25) +
          ", +" +
          pl.pay +
          " money)",
        () => {
          if (G.prod < need) {
            G.expCd = 2;
            return (
              "Not enough production stockpiled for the " +
              "party (needs " +
              need +
              "). It can wait."
            );
          }
          G.prod -= need;
          G.lastCall = c.name;
          fogRoute(pl.path);
          fogTown(c.hex);
          G.exp = {
            type: "trade",
            name: "a trading party to " + c.name,
            t0: G.t,
            dueT: G.t + pl.days / 365.25,
            pay: pl.pay,
            hypo: false,
            route: [[null, null]].concat(pl.path.slice(1).map((h) => hexLL(h))),
          };
          return (
            "A trading party sails for " +
            c.name +
            ". Expected back " +
            whenText(pl.days / 365.25) +
            ", +" +
            pl.pay +
            " money."
          );
        },
        { prod: need },
      ];
    });
}
// Whether a voyage is still there to be sailed: a speculative one that has not been sailed yet.
// Documented voyages are the realm's own history and are never taken away.
function sailedYet(v) {
  return !(G.sailed || []).includes(v.name);
}
function expeditionState() {
  // The fictional era (#7) is a story era and keeps its voyages: it is the only era where the world
  // map is drawn, so it is the only era where a shore beyond the realm can be sailed to. The war and
  // the documented modern age still have none.
  if (G.era === "war" || (G.era === "modern" && !G.fic))
    return "expeditions belong to the earlier ages";
  if (G.exp != null)
    return (
      "an expedition is at sea, expected back " +
      whenText(Math.max(0, (G.exp.dueT == null ? G.t : G.exp.dueT) - G.t))
    );
  if (G.units.length) return "an expedition is already on its way";
  if (G.expCd > 0) return "the crews are resting (" + G.expCd + " turns)";
  if (
    !nextTarget() &&
    !nextOffmap() &&
    !farShoreTiles(1).length &&
    !(VOYAGES[KINGDOMS[G.k].id] || []).some((v) => !v.doc && !sailedYet(v)) &&
    !callPool().length
  )
    return fogActive() && fogHidesTargets()
      ? "No known place in reach"
      : "no site left to settle, no trade voyage on record and no " +
          "neighbor to call on";
  return "";
}
// The option that settles a shore with no land: the open water or the ice, at the distance it
// actually is, with the same 12 production and the same route planning a far shore has.
function farNoLandOption(nl, needProd) {
  const what = nl.kind === "ice camp" ? "the ice" : "the open water";
  return [
    "Encourage settlers onto " + what + ", " + nl.km + " km away",
    () => {
      if (!needProd())
        return (
          "Not enough production stockpiled for the expedition (needs " +
          "12). It can wait."
        );
      const org = KINGDOMS[G.k].caps ? nextSeat() : G.cities[0];
      const u = { hex: org.hex, target: "a far place", tile: nl.tile };
      G.units.push(u);
      planUnit(u);
      if (!u.path || !u.path.length) {
        G.units.pop();
        return (
          "No route could be laid from " +
          org.name +
          " to that shore; the settlers stay home."
        );
      }
      fogRoute(u.path);
      return (
        "An expedition set out from " +
        org.name +
        " for " +
        what +
        ", " +
        nl.km +
        " km away."
      );
    },
    { prod: 12 },
  ];
}
/**
 * What settling a named site would do to the record, for the chip line under the card (bendang
 * #53). The fate check runs when a settlement is founded, not when a voyage is sent, and only for
 * a site the table can date (SITE_DOC): a trade voyage founds nothing, so it gets no chip at all.
 * The words name the direction the drift moves, never the number (Irvan, 22 Dec 2026: "so this
 * fate direction confuse me and the players").
 */
function recordEffect(site) {
  const doc = SITE_DOC[site];
  if (!doc) return null;
  const endY = KINGDOMS[G.k].end && KINGDOMS[G.k].end.y;
  if (Math.abs(G.t - doc) <= FOUND_MARGIN)
    return { word: "would keep to the record", colour: "#5b8c5a" };
  if (endY && G.t > endY + FOUND_MARGIN)
    return { word: "would drift off the record", colour: "#b4553f" };
  if (endY && G.t > endY)
    return { word: "would bend the record", colour: "#a8862f" };
  return { word: "would keep to the record", colour: "#5b8c5a" };
}

function expeditionCard() {
  if (expeditionState()) return null;
  const K = KINGDOMS[G.k];

  const settleT = nextTarget(),
    offT = settleT == null ? nextOffmap() : null;
  const voy = VOYAGES[K.id] || [];
  // The shores beyond the realm, asked for once so the options and the card text agree (#7).
  const far = farShoreTiles(2);
  // One scale for the card's order (Irvan, 22 Dec 2026: "Put the crews should be the top"): the
  // distance in map tiles from the realm's own town, the same tiles a voyage's days are derived
  // from. The printed days stay exactly as they are on the rows that print them; the order reads
  // the distance itself, so a row that prints no days still has a place on the scale.
  const homePt = () => {
    const o = G.cities.filter((c) => c.hex != null)[0];
    return o ? HEXES[o.hex] : null;
  };
  const tilesTo = (pt) => {
    const a = homePt();
    return a && pt ? Math.hypot(pt[0] - a[0], pt[1] - a[1]) : null;
  };
  const sitePt = (name) => {
    const s = K.sites[name];
    if (typeof s === "number") return HEXES[s];
    if (Array.isArray(s)) return ll2xy(s[0], s[1]);
    return null;
  };
  const distOf = new Map();
  let harborIdx = null;
  const opts = [];
  const needProd = () => {
    if (G.prod >= 12) {
      G.prod -= 12;
      return true;
    }
    G.expCd = 2;
    return false;
  };
  if (settleT) {
    distOf.set(opts.length, tilesTo(sitePt(settleT)));
    opts.push([
      "Encourage settlers toward " + settleT,
      () => {
        if (!needProd())
          return (
            "Not enough production stockpiled for the expedition (needs " +
            "12). It can wait."
          );
        const org = KINGDOMS[G.k].caps ? nextSeat() : G.cities[0];
        G.units.push({ hex: org.hex, target: settleT });
        {
          const un = G.units[G.units.length - 1];
          planUnit(un);
          fogRoute(un.path);
          const sh = KINGDOMS[G.k].sites[settleT];
          if (typeof sh === "number") fogTown(sh);
        }
        return (
          "An expedition set out from " +
          org.name +
          " for " +
          settleT +
          ", a documented historical site."
        );
      },
      // No regency cap on this row: the record's own site gets its tile (Irvan, 24 December
      // 2026). Ternate and Tidore share one regency, and all four of Raja Ampat's sites do, so the
      // cap greyed the documented settlement there for good. The production stake stays.
      { fn: () => gateReason([0, 0, { prod: 12 }]) },
    ]);
  } else if (offT) {
    distOf.set(opts.length, tilesTo(sitePt(offT)));
    opts.push([
      "Encourage settlers toward " + offT + " overseas",
      () => {
        if (!needProd())
          return (
            "Not enough production stockpiled for the expedition (needs " +
            "12). It can wait."
          );
        G.cities.push({ hex: null, name: offT, pop: 1 });
        {
          const st = KINGDOMS[G.k].sites[offT],
            o0 = HEXES[G.cities[0].hex];
          if (Array.isArray(st) && o0) {
            const tg = ll2xy(st[0], st[1]),
              km = Math.hypot(tg[0] - o0[0], tg[1] - o0[1]) * 5 * 1.25,
              tot = km / SPEED.ship;
            ANIMS.push({
              pts: [[o0[0], o0[1]], tg],
              vehs: ["ship"],
              cum: [tot],
              total: tot,
            });
            G.arr = {
              xy: tg,
              pts: [[o0[0], o0[1]], tg],
              veh: "ship",
              ttl: 3,
              until: G.t + 1.5,
            };
          }
        }
        try {
          UI.fit();
        } catch (err) {
          G.note =
            "The controls could not be fitted to the screen: " + err.message;
        }
        if (!Array.isArray(KINGDOMS[G.k].sites[offT]))
          fateNudge(
            FATE_FX.holdingNoTie,
            "A holding with no documented tie: " + offT,
          );
        return (
          "An expedition sailed beyond the map: " +
          offT +
          " is now a holding abroad."
        );
      },
      { prod: 12 },
    ]);
  }
  // #7: the shores beyond the realm, on the world map. Each is offered by the name the table gives
  // its tile, so the player chooses a place rather than a coordinate, and the town that is founded
  // keeps that name and that tile's yield.
  for (const fs of far) {
    distOf.set(opts.length, fs.km / 6.25);
    opts.push([
      "Encourage settlers across the sea to " + fs.name + nameMark(fs.src),
      () => {
        if (!needProd())
          return (
            "Not enough production stockpiled for the expedition (needs " +
            "12). It can wait."
          );
        const org = KINGDOMS[G.k].caps ? nextSeat() : G.cities[0];
        const u = { hex: org.hex, target: fs.name, tile: fs.tile };
        G.units.push(u);
        planUnit(u);
        if (!u.path || !u.path.length) {
          G.units.pop();
          return (
            "No route could be laid from " +
            org.name +
            " to " +
            fs.name +
            "; the settlers stay home."
          );
        }
        fogRoute(u.path);
        return (
          "An expedition set out from " +
          org.name +
          " for " +
          fs.name +
          ", " +
          fs.km +
          " km across the sea."
        );
      },
      { prod: 12 },
    ]);
  }
  // #7: a shore with no land at all. Ice and water are open to settlers too (his words, 8 Dec
  // 2026), with no cap on the distance (his "yes, no cap", 21 Dec 2026), and the town that lands
  // there keeps the tile's floor yield.
  const nl = farNoLandTile();
  if (nl) {
    distOf.set(opts.length, nl.km != null ? nl.km / 6.25 : null);
    opts.push(farNoLandOption(nl, needProd));
  }
  // Each voyage row carries its own distance, in years, the same number its own sentence says
  // ("Expected back ..."), so the order a card draws is that distance and not a second measure
  // invented for sorting (bendang #53, Irvan 22 Dec 2026).
  const voyYears = new Map();
  for (const v of voy.filter((v) => !v.doc && sailedYet(v))) {
    const wnd = voyageWind(v);
    voyYears.set(opts.length, (v.days * wnd.f) / 365.25);
    {
      // The straight-line distance to where the voyage ends, so every row is measured the same
      // way: a founding row has no path to walk, and a path length beside a straight line would
      // be two scales rather than one.
      const pts = v.routes && v.routes[0] ? v.routes[0].pts : null;
      distOf.set(
        opts.length,
        pts && pts.length ? tilesTo(pts[pts.length - 1]) : null,
      );
    }
    // A voyage off the record carries the same stake and the same line as one the record names
    // (Irvan, 24 Dec 2026): going off the record is not free, and the card says what it takes
    // aboard before the player picks it.
    const st = voyageStake(v),
      aboard = [
        st.food ? st.food + " food" : "",
        st.prod ? st.prod + " production" : "",
      ]
        .filter(Boolean)
        .join(" and ");
    opts.push([
      "Encourage " +
        v.name +
        " (" +
        wnd.note +
        (aboard ? "; " + aboard + " aboard" : "") +
        ")",
      () => {
        if (!voyageStakeOk(v))
          return (
            "Not enough stores aboard for the voyage (needs " +
            aboard +
            "). It can wait."
          );
        const pay = v.pay;
        fogRouteLL(v.routes && v.routes[0] ? v.routes[0].pts : null);
        sailVoyage(v, wnd, pay, v.hypo);
        // A voyage that has been sailed is recorded, so it is not offered again and a realm that
        // has sailed everything can say so.
        if (!G.sailed.includes(v.name)) G.sailed.push(v.name);
        if (v.hypo) {
          G.drift = Math.min(100, G.drift + 60);
          G.dlog.push("A hypothesized voyage: " + v.name);
        }
        return (
          "The expedition sails: " +
          v.name +
          ". " +
          wnd.note.charAt(0).toUpperCase() +
          wnd.note.slice(1) +
          ". " +
          stakeText(v) +
          "Expected back " +
          whenText((v.days * wnd.f) / 365.25) +
          ", +" +
          pay +
          " money." +
          lineText(v)
        );
      },
      // The row greys out and says what is missing, rather than staying pressable and refusing at
      // press time (Irvan, 24 December 2026: "why we are still not disabling the options for
      // expeditions not possible yet"). The same shortfall the press path decides, so the two
      // cannot disagree.
      {
        fn: () =>
          voyageStakeOk(v)
            ? null
            : "Not available: needs " + aboard + " aboard",
      },
    ]);
  }
  const nonDoc = voy.filter((v) => !v.doc).length;
  const calls = callOpts();
  const poolCalls = calls.length ? callPool().slice(0, 2) : [];
  calls.forEach((o, i) => {
    // Every call row is measured on the same scale as the rest: the party's own distance, the
    // same number its sentence prints. The row's place in the pool is the row's place in the
    // card - callOpts() is this same callPool().slice(0, 2) - and every entry the pool returns
    // carries a numeric km (line 136, a hypot), so there is no entry here without a distance.
    distOf.set(opts.length, poolCalls[i].km / 6.25);
    opts.push(o);
  });
  if (opts.length) {
    harborIdx = opts.length;
    opts.push([
      "Put the crews to work on the harbor",
      () => {
        G.expCd = 10;
        G.happy = Math.min(100, G.happy + 1);
        return (
          "The crews repair the harbor instead of sailing: no voyage " +
          "and no trade for a while, but the town is pleased (+1 " +
          "happy)."
        );
      },
    ]);
    const hypoNote = "";
    let hist = settleT || offT ? 0 : nonDoc ? voy.findIndex((v) => v.doc) : -1;
    // The record's destination is marked only while the realm can take it. Under the rule of
    // 24 December 2026 no row is carried past its gate, so a destination the stores cannot cover
    // is greyed with its own reason; the card then marks no documented course rather than putting
    // the golden border on a row the realm cannot press. The row stays on the card, saying what it
    // is short of.
    if (hist >= 0 && opts[hist] && gateReason(opts[hist])) hist = -1;
    // The order the rows are drawn in (Irvan, 22 Dec 2026: "Put the crews should be the top").
    // The row that sends nobody anywhere comes first, on its own; everything with a destination
    // follows it, nearest first, on one scale of map tiles: the founding row and the voyages and
    // the trading parties all measured the same way, so a row that prints no days still has a
    // place on the scale. Nothing is pinned or grouped: the documented row sorts like any other
    // and keeps its star, and the walk finds it by identity rather than by position.
    const order = [];
    if (harborIdx != null) order.push(harborIdx);
    const withDest = [];
    for (let i = 0; i < opts.length; i++) if (i !== harborIdx) withDest.push(i);
    // Every row that carries a destination set its distance when it was pushed, and the one row
    // that sets none is the harbor, which is kept out of this list above. So there is nothing to
    // fall back to here: a row with no distance is a row that cannot reach this sort at all.
    withDest.sort((a, b) => {
      const da = distOf.get(a);
      const db = distOf.get(b);
      if (da !== null && db !== null) return da - db || a - b;
      if (da !== null) return -1;
      if (db !== null) return 1;
      return a - b;
    });
    order.push(...withDest);
    return {
      choice: {
        exp: true,
        order: order,
        record: settleT ? recordEffect(settleT) : null,
        recordSite: settleT || null,
        hist: hist,
        expLand: !!settleT,
        world: worldInfo(
          K,
          settleT,
          offT,
          voy,
          calls.length ? callPool().slice(0, 2) : null,
        ),
        text:
          "An expedition could set out. " +
          (settleT || offT
            ? "History records a real destination to settle. "
            : "") +
          (voy.length
            ? "Trade and tribute voyages sail out and come back with money " +
              "after some years." +
              hypoNote
            : "") +
          (calls.length
            ? " A trading party could also call on a neighbor."
            : "") +
          (far.length
            ? " Settlers could also cross to " +
              far.map((f) => f.name).join(" or ") +
              ", on the world map."
            : ""),
        opts: opts,
      },
    };
  }
  return null;
}

/**
 * Open the expedition card, when there is one to open (bendang #5, the core moves).
 *
 * The page's button and every runner that plays the game used to open this card themselves: the
 * button built it inline, and each runner carried the same sequence as a string it evaluated in the
 * game's context. One function, called by the button and by every runner, so a change to what
 * opening an expedition does cannot reach one caller and miss the others.
 * @returns {boolean} Whether a card was opened.
 */
function openExpedition() {
  if (expeditionState()) return false;
  const ec = expeditionCard();
  if (!ec) return false;
  // The card carries its id so a save taken while it is open comes back as the same card: the
  // options answer with functions, which a file cannot hold, and the id is what rebuilds them
  // (the load path refuses a card it cannot make answerable, 28 December 2026).
  G.pending = withReturn(Object.assign({ cid: "expedition" }, ec.choice));
  return true;
}

// The struggle's beginning: the state the proclamation sets, in one place so the serving path and a
// save's rebuild set exactly the same thing (bendang #5, the sixteen card ids).
function warStart(note) {
  meterAdd("fear", 1);
  G.era = "war";
  G.war = { score: 0, step: 0 };
  G.warTurns = 0;
  G.pressure = 0;
  return note;
}

function warProclaim() {
  return warStart(
    "The proclamation rings out. The independence struggle " +
      "begins. Three struggle fronts decide it: military (the " +
      "army), diplomatic (envoys and recognition) and home (food " +
      "and morale).",
  );
}

// The proclamation card, carrying its id so a save can name it.
function warProclaimChoiceFrom() {
  return {
    cid: "war:proclamation",
    text:
      "Colonial pressure is at breaking point. Across the islands " +
      "the will to resist is alive. Unify and proclaim the " +
      "struggle?",
    hist: 0,
    // An outside event: no way back to the record on it (10 Dec 2026).
    noReturn: true,
    opts: [
      ["Back the proclamation of the struggle", warProclaim],
      [
        "Let it wait",
        () => {
          G.warDefer = 1;
          G.pressure = Math.max(0, G.pressure - 10);
          G.unrest = Math.min(100, G.unrest + 8);
          return (
            "The court waits. The pressure outside eases for now, but " +
            "the people grow restless. The islands will not wait long."
          );
        },
      ],
    ],
  };
}

// The card for a struggle that began without the court's word, carrying its own id.
function warNoWaitChoiceFrom() {
  return {
    cid: "war:nowait",
    text:
      "The islands will not wait for the court. The struggle begins " +
      "whether the realm is ready or not.",
    hist: 0,
    noReturn: true,
    opts: [
      ["Proclaim it and lead", warProclaim],
      [
        "Let it begin without the court's word",
        () => {
          G.str = Math.min(100, G.str + 4);
          G.happy = Math.max(0, G.happy - 3);
          return warStart(
            "The struggle begins without the court's word: +4 " +
              "strength, -3 happy. Three fronts decide it: military, " +
              "diplomatic and home.",
          );
        },
      ],
    ],
  };
}

function warStartCard() {
  // The struggle arrives on the realm's own documented date: an outside event, asked before the
  // realm's own cards, and a deferral only postpones the court's answer (Irvan, 10 Dec 2026).
  const e = warEntryFor(KINGDOMS[G.k].id);
  if (G.era !== "colonial" || G.war || !e || e.kind !== "armed" || G.t < e.y)
    return null;
  G.lastEv = G.turn;
  return {
    choice: G.warDefer ? warNoWaitChoiceFrom() : warProclaimChoiceFrom(),
  };
}
// Kutai's handover chapter: an outside event on the documented date, asked before the backlog.
function outsideNow() {
  if (G.fic) return null;
  const K = KINGDOMS[G.k];
  const entry = warEntryFor(K.id);
  switch (entry?.kind) {
    case "capital":
      return capitalCard(entry);
    case "split":
      return splitCard(entry);
    case "federal":
      return federalCard(entry);
    case "transfer":
      return transferCard(entry);
    default:
      return null;
  }
}
function realmEndCard() {
  // The realm's documented end is asked once and never comes back (Irvan, 10 Dec 2026): either
  // the chapter closes as the record has it, or the court refuses the record and the realm runs
  // on off it. The refusal is the alternate-timeline door, so it marks the game and costs the
  // court dear; a realm that has already diverged never sees this card again.
  const K = KINGDOMS[G.k];
  if (G.endDone || G.alt || G.realmEnded) return null;
  if (!K.end || G.era === "modern" || G.t < K.end.y) return null;
  // A realm whose record puts it under another power is asked that, not its end: the end card's
  // premise ("the record ends the realm here") is false there, and two cards in one year would
  // ask the player the same event twice (Irvan, 24 Dec 2026).
  if (K.vassal) return vassalCard(K);
  // The successor this card takes, worked out before its text is written. A handover the record
  // dates on or before the realm's own end is this card's own event, so the card names the realm
  // the line carries on as instead of leaving it to the sentence the answer returns: the change is
  // shown rather than found in a line of text (bendang #99, 28 December 2026). Srivijaya's 1377 to
  // Majapahit and Pajajaran's 1579 to Banten are the two this names today.
  const ni = G.succN == null ? 0 : G.succN + 1;
  const nxt = K.succ && K.succ[ni];
  // A successor the record dates after the realm's end is a later handover: the year loop gives it
  // at its own date, and the end card must not say it early (Bali hands over to Gelgel in 1343 and
  // to the state founded at Denpasar in 1946, and its end is the puputan of 1908).
  const handsOn = !!(nxt && !(K.end && nxt.y > K.end.y));
  return {
    choice: {
      cid: "realm-end",
      text:
        K.end.text +
        " The record ends the realm here" +
        (handsOn ? ", and its line of rulers carries on as " + nxt.name : "") +
        ". What does the court do?",
      kind: "people",
      hist: 0,
      opts: [
        [
          "Let the chapter close, as the record has it",
          () => {
            G.endDone = true;
            G.realmEnded = true;
            // The successor the card took is the one its text named.
            if (handsOn) {
              G.succN = ni;
              return nxt.text;
            }
            if (!(G.succN != null && G.succN >= 0)) G.succN = -2;
            return "The realm's chapter closes; the people's line carries on.";
          },
        ],
        [
          "Refuse the record and take the realm off it (+10 strength, " +
            "-8 happy, +10 pressure)",
          () => {
            G.endDone = true;
            G.alt = true;
            G.drift = Math.max(G.drift, 60);
            G.str = Math.min(100, G.str + 10);
            G.happy = Math.max(0, G.happy - 8);
            G.pressure = Math.min(100, G.pressure + 10);
            G.dlog.push(
              "The realm refused its documented end and left the record: " +
                K.name,
            );
            return (
              "The court refuses the record. The realm now follows its own " +
              "course: its own name and its own court, past the year the " +
              "record gives it. A fictional story, not real history."
            );
          },
          { str: 10, happy: -8, pressure: 10 },
        ],
      ],
    },
  };
}
// What refusing an offer costs when the card names no cost of its own: two money kept and one
// happy lost. A card that names its own numbers, zero included, gets those instead.
function noFxOf(dip) {
  return (
    dip.noFx || {
      gold: dip.noGold === undefined ? 2 : dip.noGold,
      happy: dip.noHappy === undefined ? -2 : dip.noHappy,
    }
  );
}
// The diplomatic card a row in DIPLO_CARDS builds, from the state the game is in. The serving
// path and a save's rebuild both come through here, so the card a file comes back with is the
// card the game served (bendang #5, the sixteen card ids).
function diploChoiceFrom(dip) {
  const applyFx = (fx) => {
    for (const k in fx) {
      if (k === "mH" || k === "mO" || k === "mD") {
        meterAdd(k, fx[k]);
        continue;
      }
      G[k] = Math.max(
        0,
        k === "happy" || k === "tech" || k === "str"
          ? Math.min(100, (G[k] || 0) + fx[k])
          : (G[k] || 0) + fx[k],
      );
    }
  };
  const dg = DIPLO_GATES[dip.id] || {},
    sf = dg.soft,
    short = !!(sf && Math.round(G[sf.k] || 0) < sf.n);
  return diploCost(dip, {
    choice: {
      cid: dip.id,
      text: typeof dip.text === "function" ? dip.text() : dip.text,
      kind: "diplomacy",
      hist: 0,
      opts: [
        [
          dip.yes +
            (short
              ? " (costs " +
                sf.c +
                " money more: " +
                STAT_NAME[sf.k] +
                " below " +
                statLim(sf.k, sf.n) +
                ")"
              : ""),
          () => {
            G.happy = Math.max(0, Math.min(100, G.happy + (dip.happy || 0)));
            G.tech = Math.max(
              0,
              Math.min(techCeil(), G.tech + (dip.tech || 0)),
            );
            G.gold = Math.max(0, G.gold + (dip.gold || 0));
            if (dip.seed) seedApply(dip.seed);
            if (dip.seedAny) seedApply(dip.seedAny);
            if (dip.yesFx) applyFx(dip.yesFx);
            if (short) {
              G.gold -= sf.c;
              return (
                dip.result + " The extra cost is paid (-" + sf.c + " money)."
              );
            }
            return dip.result;
          },
          dg.strict,
        ],
        dip.no
          ? [
              dip.no,
              () => {
                const fx = noFxOf(dip);
                applyFx(fx);
                if (dip.seedAny) seedApply(dip.seedAny);
                return dip.noResult;
              },
            ]
          : [
              "Send no envoys",
              () => {
                G.gold += 2;
                G.happy = Math.max(0, G.happy - 1);
                return (
                  "The envoys' purse stays in the treasury (+2 money); some " +
                  "feel the chance was lost (-1 happy)."
                );
              },
            ],
      ],
    },
  });
}

// The regional card a row in REGIONAL_CARDS builds. The serving path and a save's rebuild both
// come through here, so the card a file comes back with is the card the game served (bendang
// #5, the sixteen card ids).
function regionalChoiceFrom(rg) {
  return {
    choice: {
      cid: rg.id,
      text: typeof rg.text === "function" ? rg.text() : rg.text,
      kind: "diplomacy",
      hist: 0,
      opts: [
        INLINE_COST[rg.id]
          ? costOpt(
              rg.yes,
              () => {
                G.happy = Math.min(100, Math.max(0, G.happy + (rg.happy || 0)));
                return typeof rg.result === "function"
                  ? rg.result()
                  : rg.result;
              },
              INLINE_COST[rg.id],
            )
          : [
              rg.yes,
              () => {
                G.happy = Math.min(100, Math.max(0, G.happy + (rg.happy || 0)));
                return typeof rg.result === "function"
                  ? rg.result()
                  : rg.result;
              },
            ],
        rg.no
          ? [
              rg.no,
              () => {
                const fx = rg.noFx || { gold: 2, happy: -1 };
                for (const k in fx) {
                  G[k] = Math.max(
                    0,
                    k === "happy" || k === "tech" || k === "str"
                      ? Math.min(100, (G[k] || 0) + fx[k])
                      : (G[k] || 0) + fx[k],
                  );
                }
                return rg.noResult;
              },
            ]
          : [
              "Send no envoys",
              () => {
                G.gold += 2;
                G.happy = Math.max(0, G.happy - 1);
                return (
                  "The envoys' purse stays in the treasury (+2 money); some " +
                  "feel the chance was lost (-1 happy)."
                );
              },
            ],
      ],
    },
  };
}

// The card the envoys bring after ten years of rounds: one card, so its id is the card itself. A
// settlement at the table ends the struggle and the realm carries on into the modern era, where its
// own end card closes it: the war is a chapter, not an ending (Irvan, 25 December 2026: every realm
// closes through a card that fires in both timelines, and what changes on a divergent run is what
// that card says, not whether the realm can close).
function warTalksChoiceFrom() {
  return {
    cid: "war:talks",
    text:
      "Ten years after 1949 the rounds have not carried the realm. The envoys offer talks " +
      "that set the realm's place at the table. A fictional story, not real history.",
    kind: "diplomacy",
    hist: -1,
    opts: [
      [
        "Settle the struggle at the table",
        () => {
          const note = resolveWar(true);
          return (
            "The settlement is signed: the realm takes its place at the table, and the " +
            "struggle ends with the country recognized. The modern era begins." +
            (typeof note === "string" ? note : "")
          );
        },
      ],
    ],
  };
}

// The struggle's round card, for the front the id names. The serving path and a save's rebuild
// both come through here, so the card a file comes back with is the card the game served
// (bendang #5, the sixteen card ids).
function warChoiceFrom(st) {
  const finish = () => {
    if (G.war.step < 3) return "";
    // The front meters are a record of the whole struggle, not of one round: they keep their
    // value across rounds (each clamped to -5..5). They tilt the round by at most one point,
    // so a realm that has won its fronts can carry a level round and a realm at the floor can
    // still win one.
    const F = G.war.f,
      fsum = (F.military || 0) + (F.diplomatic || 0) + (F.home || 0),
      tilt = Math.max(-1, Math.min(1, fsum / FRONT_TILT)),
      roundWon = settleEntryRound(G.war.score + tilt >= 1);
    if (roundWon) {
      G.war.won = (G.war.won || 0) + 1;
    } else {
      G.war.lost = (G.war.lost || 0) + 1;
      if (G.t >= (G.war.regT || -1e9) + TOOL_REST) G.war.regroup = true;
    }
    if (roundWon && G.war.sov) {
      resolveWar(true);
      return (
        " The round is won: independence at last. The nation stands " +
        "recognized as Indonesia, and the modern era begins. " +
        (G.inhNow || "")
      );
    }
    G.war.step = 0;
    G.war.score = 0;
    return " The round closes; the struggle goes on.";
  };
  return {
    choice: {
      cid: "war:" + st.front,
      text: "Independence struggle, " + st.front + " front: " + st.text,
      kind:
        st.front === "military"
          ? "military"
          : st.front === "diplomatic"
            ? "diplomacy"
            : "people",
      hist: 0,
      opts: [
        [
          st.yes,
          () => {
            // The documented course always works: when the stores cannot cover it, the treasury
            // covers the shortfall for HOME_SHORT money, the soft gate the diplomatic cards use
            // (Irvan, 25 December 2026: a documented option greyed for want of five food is a
            // balance fix, not a UI exception).
            const short = !!st.food && Math.round(G.food || 0) < st.food;
            const win = 50 + st.odds * 0.4 >= 60;
            // The documented course never loses a round: a round it would have lost is a draw. The
            // golden path has to stay on the documented timeline, so a documented option that
            // loses the round it is supposed to win is a balance fix, not a rule (Irvan, 25
            // December 2026).
            G.war.score += win ? 1 : 0;
            frontMove(st.front, win ? 1 : 0);
            G.war.step++;
            if (st.food) G.food = Math.max(0, G.food - st.food);
            if (short) G.gold = Math.max(0, G.gold - HOME_SHORT);
            return (
              (win
                ? "It goes well."
                : st.food
                  ? "The stockpiles are shared and the front holds: the round is a draw."
                  : "The front holds: the round is a draw.") +
              (short
                ? " The stores were short: the treasury covered them (-" +
                  HOME_SHORT +
                  " money)."
                : "") +
              finish()
            );
          },
          st.food ? { food: st.food, soft: HOME_SHORT } : undefined,
        ],
        [
          st.no,
          () => {
            G.war.score -= 0.5;
            frontMove(st.front, -0.5);
            G.war.step++;
            return "The front holds back." + finish();
          },
        ],
      ],
    },
  };
}

// The three struggle fronts, each with its own odds and wording, read from the state the game
// is in: the serving path and a save's rebuild ask the same table.
function warSteps() {
  return [
    {
      front: "military",
      text: "Campaign season: commit the army to a decisive battle?",
      // Mobilisation: the struggle builds its own army, +2 a year after the realm's own
      // entry year, so the early rounds stay hard and the late rounds open up. Design
      // setting (Irvan, 10 Dec 2026).
      odds: G.str + MOB_PER_YEAR * Math.max(0, G.t - warMobBase()),
      yes: "Back a decisive campaign",
      no: "Counsel patience",
    },
    {
      front: "diplomatic",
      text: "Envoys seek foreign recognition and supplies.",
      odds: G.tech + 20,
      yes: "Back the envoys",
      no: "Counsel self-reliance",
    },
    {
      front: "home",
      text:
        "The people strain: keep them fed and believing? The stockpiles are " +
        "shared, but the people's happiness has to be enough too (25 or more).",
      odds: Math.max(0, G.happy - G.pressure),
      food: HOME_FOOD,
      yes: "Encourage sharing the stockpiles (-" + HOME_FOOD + " food)",
      no: "Encourage keeping stocks for the army",
    },
  ];
}

// The card a lost round brings: one card, so its id is the card itself.
function warRegroupChoiceFrom() {
  return {
    cid: "war-regroup",
    text: "The last round was lost. Regroup, or press on?",
    kind: "people",
    hist: -1,
    opts: [
      [
        "Regroup: rest and rebuild the thinnest front (+" + TOOL_GAIN + ")",
        () => {
          const w = weakFront();
          G[w] = Math.min(100, G[w] + TOOL_GAIN);
          G.war.regroup = false;
          G.war.regT = G.t;
          return (
            "The realm regroups: the " +
            FRONT_NAME[w] +
            " front gains " +
            TOOL_GAIN +
            "."
          );
        },
      ],
      [
        "Press on: no rest (+0.5 to the next round)",
        () => {
          G.war.regroup = false;
          G.war.regT = G.t;
          G.war.score += 0.5;
          return "The realm presses on: +0.5 to the next round.";
        },
      ],
    ],
  };
}

// The chartered company's dissolution card, carrying its id so a save can name it (bendang #5,
// the sixteen card ids). The serving path and a save's rebuild both come through here.
function dissolvedChoiceFrom() {
  return {
    choice: {
      cid: "outside:dissolved",
      text:
        "The chartered company is dissolved at the end of 1799 and its holdings pass to the " +
        "Dutch state (documented). The documented timeline calls the realm back.",
      kind: "diplomacy",
      hist: -1,
      opts: [
        [
          "Return to the documented timeline (-15 money, -15 production)",
          () => {
            G.gold -= 15;
            G.prod = Math.max(0, G.prod - 15);
            G.drift = 40;
            G.alt = false;
            G.side = false;
            G.convDone = true;
            return (
              "The alliance ends and the realm returns to the documented timeline: -15 money, " +
              "-15 production. What was written comes back into reach."
            );
          },
          { gold: 15, prod: 15, soft: 5 },
        ],
        [
          "Keep the realm's own course",
          () => {
            G.str = Math.min(100, G.str + 4);
            G.happy = Math.max(0, G.happy - 2);
            G.side = false;
            G.convDone = true;
            return (
              "The realm keeps its own course: +4 strength, -2 happy. A fictional " +
              "story, not real " +
              "history."
            );
          },
        ],
      ],
    },
  };
}

// Pajajaran's Bubat card, carrying its id so a save can name it. The documented course is the
// court's own: it cancelled the wedding and turned for home, and Majapahit's army fell on the party
// as it left (site/notes/realm-history/#pajajaran-bubat). Handing the princess over is the
// counterfactual a player may take, and it costs Fate the way every divergence does
// (site/events-choose.js reads `hist` and nudges Fate for the other option).
function pajBubatChoiceFrom() {
  return {
    choice: {
      cid: "outside:paj-bubat",
      text:
        "1357. Hayam Wuruk, the king of Majapahit, has asked for Dyah Pitaloka, the " +
        "daughter of the king of Sunda, and the Sundanese court has come to Trowulan " +
        "for the wedding, camping on the Bubat square to wait for the ceremony. " +
        "Majapahit's prime minister tells the party that the princess is to be handed " +
        "over as a token of submission, not married as a queen.",
      kind: "war",
      hist: 1,
      opts: [
        [
          "Hand her over as a token of submission",
          () => {
            G.happy = Math.max(0, G.happy - 3);
            G.str = Math.max(0, G.str - 4);
            G.gold = Math.max(0, G.gold - 20);
            return (
              "Sunda stands as a subject of Majapahit. The wedding goes ahead on " +
              "Majapahit's terms, the court pays 20 gold as the token of submission, " +
              "and it goes home alive, its standing lowered."
            );
          },
        ],
        [
          "Cancel the wedding and go home",
          () => {
            G.str = Math.max(0, G.str - 6);
            G.happy = Math.max(0, G.happy - 2);
            return (
              "The court packs the camp and turns for home. Majapahit's army falls " +
              "on the party as it leaves. The king and his household die at Bubat, " +
              "the princess among them."
            );
          },
        ],
      ],
    },
  };
}

// Pajajaran's dam and lake card, carrying its id so a save can name it.
function pajLakeChoiceFrom() {
  return {
    choice: {
      cid: "outside:paj-lake",
      text:
        "The king orders a dam and a lake dug beside Pakuan. The " +
        "Batutulis stone, set up in 1533, lists them among his works.",
      kind: "economy",
      hist: 0,
      opts: [
        [
          "Dig the lake (-" + PAJ_LAKE.prod + " production)",
          () => {
            G.prod -= PAJ_LAKE.prod;
            G.food += PAJ_LAKE.food;
            G.builds.granary += PAJ_LAKE.granary;
            return (
              "The dam holds and the lake fills: +" +
              PAJ_LAKE.food +
              " food now, and the stores swell for good (+" +
              2 * PAJ_LAKE.granary +
              " food every turn)."
            );
          },
          { prod: PAJ_LAKE.prod },
        ],
        [
          "Raise the wall and moat first (-" + PAJ_WALL.prod + " production)",
          () => {
            G.prod = Math.max(0, G.prod - PAJ_WALL.prod);
            G.str = Math.min(100, G.str + PAJ_WALL.str);
            return (
              "The wall and moat go up around Pakuan (+" +
              PAJ_WALL.str +
              " strength). The harvest stays as thin as before."
            );
          },
        ],
      ],
    },
  };
}

// The chartered company's alliance offer, carrying its id so a save can name it. The card is
// gated on the state its own answer changes, so the rebuild builds the card without asking the
// gate again (bendang #5, the sixteen card ids).
function allianceChoiceFrom() {
  return {
    choice: {
      cid: "outside:alliance",
      text:
        "The chartered company offers the court an alliance: supplies and a seat at its " +
        "table, in return for trade on its terms. Several courts signed contracts like it.",
      kind: "diplomacy",
      hist: -1,
      opts: [
        [
          "Sign the alliance (+12 money, pressure +4)",
          () => {
            G.gold += 12;
            G.pressure = Math.min(100, G.pressure + 4);
            G.side = true;
            G.sideDone = true;
            G.alt = true;
            G.drift = Math.max(G.drift, 60);
            return (
              "The alliance is signed: +12 money now. Until the company is " +
              "dissolved, it presses " +
              "the court with no more posts or one-sided treaties. The realm " +
              "now follows its own " +
              "course. A fictional story, not real history."
            );
          },
        ],
        [
          "Keep the court's own contracts (+3 happy, -2 money)",
          () => {
            G.happy = Math.min(100, G.happy + 3);
            G.gold = Math.max(0, G.gold - 2);
            G.sideDone = true;
            return (
              "The court keeps its own contracts: +3 happy, and the supplies cost the treasury " +
              "(-2 money)."
            );
          },
        ],
      ],
    },
  };
}

// The early-era pool: the small events the court meets before the colonial era, and the handful
// of cards that join them. Building the pool has no side effects (only an answer does), so a
// save's rebuild can ask for the card its id names (bendang #5, the sixteen card ids).
function earlyPool() {
  // An entry is an answer the court can meet, or a card waiting to be served. The type says so
  // because the two shapes share this array: the inferred type from the first entry refuses every
  // card pushed to it.
  /** @type {Array<(() => string) | {choice: {cid: string, [k: string]: unknown}}>} */
  const pool = [
    () => {
      G.gold += 12;
      return "A merchant ship docks: +12 money.";
    },
    () => {
      G.food += 12;
      G.happy = Math.min(100, G.happy + 2);
      return "A kind monsoon: +12 food, and spirits lift.";
    },
    () => {
      if (G.str >= 15)
        return "Raiders probe the coast; your soldiers see them off. Nothing lost.";
      const loss = Math.min(Math.round(G.gold), 12);
      G.gold -= loss;
      G.happy = Math.max(0, G.happy - 4);
      return loss
        ? "Raiders strike: -" +
            loss +
            " money, and the people are shaken. A larger military share " +
            "would keep them off."
        : "Raiders find the coffers empty and leave, but the people are shaken.";
    },
    () => {
      const loss = Math.min(G.food, 10);
      G.food -= loss;
      G.happy = Math.max(0, G.happy - 3);
      return loss
        ? "Floods spoil the harvest: -" + loss + " food."
        : "Floods pass; the stores were already empty.";
    },
  ];
  pool.push({
    choice: {
      cid: "early:a-spice-merchant-offers-his",
      text: "A spice merchant offers his cargo: 10 money for 20 food.",
      opts: [
        [
          "Buy the spices (-10 money)",
          () => {
            G.gold = Math.max(0, G.gold - 10);
            G.food += 20;
            return "Bought the spices: -10 money, +20 food.";
          },
          { gold: 10 },
        ],
        [
          "Turn the merchant away",
          () => {
            G.gold = Math.max(0, G.gold - 2);
            G.happy = Math.min(100, G.happy + 1);
            return (
              "The merchant sails on to another port; his trade and its " +
              "duties go with him (-2 money), and the town keeps its quiet " +
              "(+1 happy)."
            );
          },
        ],
      ],
    },
  });
  if (!G.boons.includes("Terraced fields"))
    pool.push({
      choice: {
        cid: "early:farmers-ask-to-terrace-the",
        text: "Farmers ask to terrace the high fields - work now, food forever.",
        opts: [
          [
            "Back them (-8 production)",
            () => {
              G.prod = Math.max(0, G.prod - 8);
              G.boons.push("Terraced fields");
              return (
                "Terraced fields cut into the slopes: +2 food every turn, a " +
                "lasting boon."
              );
            },
            { prod: 8 },
          ],
          [
            "Keep the labor for the court",
            () => {
              G.happy = Math.max(0, G.happy - 1);
              G.prod += 4;
              return (
                "The work crews stay on court projects (+4 production); the " +
                "farmers grumble (-1 happy)."
              );
            },
          ],
        ],
      },
    });
  if (!G.boons.includes("Harbor dues"))
    pool.push({
      choice: {
        cid: "early:harbor-masters-propose-formal-dues",
        text: "Harbor masters propose formal dues on every cargo.",
        opts: [
          [
            "Enact the dues",
            () => {
              G.boons.push("Harbor dues");
              G.happy = Math.max(0, G.happy - 3);
              return "Harbor dues enacted: +2 money every turn; some grumble (-3 happy).";
            },
          ],
          [
            "Keep the harbor free",
            () => {
              G.happy = Math.min(100, G.happy + 1);
              G.gold = Math.max(0, G.gold - 2);
              return (
                "The harbor stays free; more ships call (+1 happy) but the " +
                "harbor masters take less (-2 money)."
              );
            },
          ],
        ],
      },
    });
  pool.push({
    choice: {
      cid: "early:veterans-offer-to-train-village",
      text: "Veterans offer to train village guards.",
      opts: [
        [
          "Muster them (-8 money)",
          () => {
            G.gold = Math.max(0, G.gold - 8);
            G.str = Math.min(100, G.str + 12);
            return "Village guards mustered: -8 money, +12 strength.";
          },
          { gold: 8, soft: 3 },
        ],
        [
          "Send the veterans home",
          () => {
            G.str = Math.max(0, G.str - 1);
            G.gold += 2;
            return (
              "The veterans go home and the pay stays in the treasury (+2 " +
              "money); some drift to other courts (-1 strength)."
            );
          },
        ],
      ],
    },
  });
  pool.push({
    choice: {
      cid: "early:a-wandering-scholar-offers-to",
      text: "A wandering scholar offers to teach at the court.",
      opts: [
        [
          "Patronize (-10 money)",
          () => {
            G.gold = Math.max(0, G.gold - 10);
            G.tech += 10;
            G.happy = Math.min(100, G.happy + 2);
            return "The scholar stays: +10 tech, +2 happy.";
          },
          { gold: 10 },
        ],
        [
          "Send the scholar on",
          () => {
            G.tech = Math.max(0, G.tech - 1);
            G.gold += 3;
            return (
              "The scholar moves on and the fee stays in the treasury (+3 " +
              "money); the court's name for learning dims (-1 tech)."
            );
          },
        ],
      ],
    },
  });
  if (G.era === "colonial" && !G.sideDone && !G.alt) {
    pool.push(allianceChoiceFrom());
  }
  if (G.era === "colonial" && !G.side) {
    pool.push({
      choice: {
        cid: "early:a-chartered-company-asks-for",
        text: "A chartered company asks for a trading post on the coast.",
        hist: 0,
        opts: [
          [
            "Allow it",
            () => {
              G.gold += 15;
              G.pressure = Math.min(100, G.pressure + 8);
              return (
                "The post opens: +15 money now. The company's hold on the " +
                "coast grows."
              );
            },
          ],
          [
            "Refuse",
            () => {
              G.pressure = Math.min(100, G.pressure + 3);
              return "Refused.";
            },
            { str: 10, soft: 1 },
          ],
        ],
      },
    });
    pool.push({
      choice: {
        cid: "early:a-one-sided-treaty-is",
        text: (G.signed || []).includes("early:a-one-sided-treaty-is")
          ? "Another one-sided treaty is pressed on the court. The last one is still on the record."
          : "A one-sided treaty is pressed on the court.",
        hist: 0,
        opts: [
          [
            "Sign it",
            () => {
              const paid = Math.min(10, Math.max(0, G.gold));
              G.gold = Math.max(0, G.gold - 10);
              G.pressure = Math.min(100, G.pressure + 4);
              // A treaty signed is a treaty signed, even with an empty treasury and the pressure
              // already at its ceiling, where both costs clamp to nothing and the press would move
              // nothing at all (bendang #5: Ternate & Tidore at 1842.5). The record is the change,
              // and tools/dead_press_check.js reads it.
              (G.signed = G.signed || []).push("early:a-one-sided-treaty-is");
              // The line says what the court actually paid: with an empty treasury the ten money
              // clamps to nothing, and "-10 money" would be a lie about what just happened.
              return (
                "Signed under pressure" +
                (paid > 0
                  ? ": -" + paid + " money."
                  : ": the treasury was empty.") +
                " The treaty is on the record."
              );
            },
          ],
          [
            "Tear it up",
            () => {
              G.pressure = Math.min(100, G.pressure + 10);
              G.unrest = Math.min(100, G.unrest + 6);
              G.happy = Math.min(100, G.happy + 3);
              return (
                "The treaty is torn up: the people cheer (+3 happy) and " +
                "unrest rises (+6). The company will remember."
              );
            },
            { str: 15, soft: 2 },
          ],
        ],
      },
    });
  }
  return pool;
}

// The opening arc (bendang #54): ten cards, one a turn, each with the documented option the golden
// path takes. Irvan's rule is the design note's: teach by the first ten turns, not by text - turn 1
// founds the capital, a first build finishes by turn 3, a second seat is possible by turn 8.
// A returning player skips it, and the skip is not a different game: it answers each remaining step
// with its documented option on that step's own turn, so the turn count and the state match a run
// that answered every card by hand.
const OPENING_STEPS = [
  {
    text: (g) =>
      "You hold " +
      (g.cities[0] && g.cities[0].name ? g.cities[0].name : "the capital") +
      ". This is what it yields, and this is what it owes.",
    documented: "Keep the seat where the record puts it",
    run: () => {
      // The card says the capital's fields, harbour and workshops are yours to spend, so the first
      // turn of the game pays something for them (bendang #103: a press that moves nothing teaches
      // the player that pressing does nothing).
      G.food += 2;
      G.prod += 2;
      G.gold += 2;
      return "The seat stands: the capital's fields, harbour and workshops are yours to spend (+2 food, +2 production, +2 money).";
    },
  },
  {
    text: () =>
      "The first build: a granary feeds growth, a market pays later, a palisade answers raiders.",
    documented: "Build the granary",
    run: () => {
      G.builds.granary += 1;
      return "Granary built: +2 food a turn from now on.";
    },
  },
  {
    text: () => "The granary is finished.",
    documented: "Take the harvest",
    run: () => {
      G.food += 4;
      return "The granary holds: +2 food a turn, every turn, and this first harvest is in the stores (+4 food).";
    },
  },
  {
    text: () =>
      "What finishes next: the build in " +
      Math.max(1, 3 - G.turn) +
      " turns, growth in a few more.",
    documented: "Let it run",
    run: () => {
      G.prod += 2;
      return "The clock runs; the next thing to finish is already in sight (+2 production this turn).";
    },
  },
  {
    text: () =>
      "A trader calls at the harbour and asks for a share of the cargo.",
    documented: "Trade with them",
    run: () => {
      G.gold += 6;
      return "The trader sails with a full hold (+6 money).";
    },
  },
  {
    text: () =>
      "A second seat costs production, and the treasury pays for the rest.",
    documented: "Save for the second seat",
    run: () => {
      G.gold += 4;
      return "The stores are kept back for a second seat (+4 money saved).";
    },
  },
  {
    text: () => "A shore nearby knows your name and would take settlers.",
    documented: "Send word ahead",
    run: () => {
      G.tech += 1;
      return "Word goes ahead; the shore expects you (+1 knowledge of the coast).";
    },
  },
  {
    text: () => "The second seat can be paid for now.",
    documented: "Encourage settlers toward the near shore",
    run: () => {
      G.prod += 3;
      return "Settlers are encouraged; the second seat is in reach (+3 production set aside for the move).";
    },
  },
  {
    text: (g) =>
      (g.cities.length > 1 && g.cities[1] && g.cities[1].name
        ? g.cities[1].name
        : "The second seat") + " is founded.",
    documented: "Take the new seat",
    run: () => {
      G.gold += 5;
      return "The second seat stands: it pays back over the next ten turns (+5 money this turn).";
    },
  },
  {
    text: () =>
      "Three clocks: a build finishes in a few turns, a new seat pays back in ten, the next era in forty.",
    documented: "Carry on",
    run: () => {
      G.prod += 2;
      return "The opening is done; the loop is yours (+2 production as the realm settles into it).";
    },
  },
];

/** The opening arc's card for this turn, or null when the arc is over or this turn has no step. */
function openingCard() {
  if (!G.arc) G.arc = { step: 0, auto: false };
  const a = G.arc;
  if (a.step >= OPENING_STEPS.length) return null;
  // One step a turn. The clock counts the founding turn as turn 1 and serves no card on it, so the
  // arc's first card lands on turn 2 and the tenth on turn 11: ten cards, ten turns, no gap.
  if (G.turn !== a.step + 2) return null;
  const st = OPENING_STEPS[a.step];
  const advance = () => {
    const line = st.run();
    a.step += 1;
    return line;
  };
  if (a.auto) {
    // A skipped step still holds the clock for its turn, the way its card would: the line is served
    // as a note, which ends this turn's advance exactly as an answered card does. Without this the
    // skipped run races ahead of the answered one and the skip becomes a different game.
    return { note: advance() };
  }
  const opts = [
    [
      st.documented,
      () => {
        const line = advance();
        G.lastEv = G.turn;
        return line;
      },
    ],
  ];
  // The skip answers every remaining step with its documented option, on its own turn, so the
  // state and the turn count are the ones a player who answered every card would have.
  opts.push([
    "Skip the opening",
    () => {
      a.auto = true;
      const line = advance();
      G.lastEv = G.turn;
      return line + " The rest of the opening answers itself.";
    },
  ]);
  return {
    choice: {
      cid: "opening:" + a.step,
      text: typeof st.text === "function" ? st.text(G) : st.text,
      opts: opts,
    },
  };
}

function rollEventUngated() {
  // The opening arc is asked before anything else: its ten steps are the first ten turns.
  const oc0 = openingCard();
  if (oc0) return oc0;
  // The struggle is asked first in a real-history game: it is an outside event on the realm's own
  // date, so neither a joining card nor a realm's own backlog may hold it back (Irvan, 10 Dec
  // 2026). A fictional game has no struggle.
  if (!G.fic) {
    const wc0 = warStartCard() || outsideNow();
    if (wc0) return wc0;
  }
  if (G.turn >= 6 && G.turn - G.lastEv >= 1) {
    const mc = modernCard(KINGDOMS[G.k].joinT || 1928.82);
    if (mc) return mc;
  }
  // In the struggle and modern eras the diplomatic queue is crowded (13 cards in the 1960s
  // alone), so its cards may follow one another the next turn; every other event keeps the 3-turn
  // gap.
  if (G.fic) {
    if (G.turn - G.lastEv >= 3) {
      const dc = districtCard();
      if (dc) {
        G.lastEv = G.turn;
        return dc;
      }
    }
    return null;
  } // the fictional era has its own cards, no generic pool
  const diploEra = G.era === "war" || G.era === "modern";
  if (G.turn < 6 || G.turn - G.lastEv < (diploEra ? 1 : 3)) return null;
  const calm = G.turn - G.lastEv >= 3;
  const jt0 = KINGDOMS[G.k].joinT || 1928.82;
  const dip = (DIPLO_CARDS[G.era] || [])
    .slice()
    .sort((p, q) => p.y - q.y)
    .find(
      (d) =>
        G.t >= d.y && G.t < d.y + 6 && !G.dipDone.includes(d.id) && G.t >= jt0,
    );
  for (const d of DIPLO_CARDS[G.era] || [])
    if (
      G.t >= d.y &&
      (G.t >= d.y + 6 || G.t < jt0) &&
      !G.dipDone.includes(d.id)
    )
      G.dipDone = G.dipDone.concat(d.id);
  // A diplomatic card in the last year of its window is the more urgent last chance (one year
  // left, against two for a regional card), so it goes first.
  const dipLast = dip && G.t >= dip.y + 5;
  const rgU =
    !dipLast &&
    REGIONAL_CARDS.find(
      (c) =>
        G.t >= c.y + (c.w || 8) - 2 &&
        G.t < c.y + (c.w || 8) &&
        !G.dipDone.includes(c.id) &&
        (!c.lateJoiners || jt0 > 1945.6),
    );
  if (!dip || rgU) {
    const rg =
      rgU ||
      REGIONAL_CARDS.find(
        (c) =>
          G.t >= c.y &&
          G.t < c.y + (c.w || 8) &&
          !G.dipDone.includes(c.id) &&
          (!c.lateJoiners || jt0 > 1945.6),
      );
    if (rg) {
      G.dipDone = G.dipDone.concat(rg.id);
      const rel = rg.lateJoiners ? "own" : reachOf(rg);
      if (rel !== "skip") {
        G.lastEv = G.turn;
        const nt = typeof rg.note === "function" ? rg.note() : rg.note;
        if (nt || rel === "news") {
          fogCardDone(rg.id);
          return {
            note:
              (rel === "news" ? "News arrives from afar - " : "") +
              (nt || (typeof rg.text === "function" ? rg.text() : rg.text)),
          };
        }
        return regionalChoiceFrom(rg);
      }
    }
  }
  if (dip) {
    G.dipDone = G.dipDone.concat(dip.id);
    G.lastEv = G.turn;
    return diploChoiceFrom(dip);
  }
  // Every other event keeps the three-turn gap: the diplomatic queue is the only one that may
  // follow itself the next turn, and this line was dropped once when the diplomatic card moved
  // into its own builder (25 December 2026), which let every card fire early.
  if (!calm) return null;
  {
    const dc = districtCard();
    if (dc) {
      G.lastEv = G.turn;
      return dc;
    }
  }
  const rc = resistCard();
  if (rc) {
    G.lastEv = G.turn;
    return rc;
  }
  const K = KINGDOMS[G.k];
  {
    // A status change the record states inside the realm's run is asked before anything that
    // closes the realm, so a player never meets an end before the change that led to it.
    const sc = statusCard(K);
    if (sc) {
      G.lastEv = G.turn;
      return sc;
    }
  }
  const ec = realmEndCard();
  if (ec) {
    G.lastEv = G.turn;
    return ec;
  }
  if (G.era === "colonial" && G.side && G.alt && !G.convDone && G.t >= 1800) {
    G.lastEv = G.turn;
    return dissolvedChoiceFrom();
  }
  if (G.era === "war" && G.war) {
    if (G.t - (G.lastEvT || 0) < (G.zoom ? 0.06 : 0.75)) return null;
    G.lastEvT = G.t;
    G.lastEv = G.turn;
    if (G.war.sov && G.t >= SOVEREIGNTY + TOOL_REST)
      return { choice: warTalksChoiceFrom() };
    if (G.war.regroup && G.war.step === 0)
      return { choice: warRegroupChoiceFrom() };
    const steps = warSteps();
    const st = steps[G.war.step % steps.length];

    return warChoiceFrom(st);
  }
  {
    const rc = realmCard(K);
    if (rc) return rc;
  }
  if (
    K.id === "pajajaran" &&
    G.era === "early" &&
    G.t >= 1357 &&
    !G.dipDone.includes("paj1357")
  ) {
    G.dipDone = G.dipDone.concat("paj1357");
    G.lastEv = G.turn;
    return pajBubatChoiceFrom();
  }
  if (
    K.id === "pajajaran" &&
    G.era === "early" &&
    G.t >= 1485 &&
    !G.dipDone.includes("paj1485")
  ) {
    G.dipDone = G.dipDone.concat("paj1485");
    G.lastEv = G.turn;
    return pajLakeChoiceFrom();
  }
  if (
    G.era !== "war" &&
    G.era !== "modern" &&
    G.exp == null &&
    !G.units.length
  ) {
    // A voyage with a stake sails only when the realm can put it aboard: the stores and gear go
    // before the ships do, so a realm short of them keeps the voyage on the record and sends it
    // when it can (Irvan, 23 Dec 2026).
    // A fresh documented voyage comes first; a voyage that repeats (the Marege' industry) waits
    // until the realm has sailed everything else on its record, so a repeat never crowds out a
    // voyage the realm has not sent yet.
    const pool = (VOYAGES[K.id] || []).filter(
      (v) =>
        v.doc &&
        (v.from == null || G.t >= v.from) &&
        voyageStakeOk(v) &&
        (!v.repeat || G.t - lastRepeat(v.name) >= (v.cooldown || 0)),
    );
    const dv =
      pool.find((v) => !(G.docDone || []).includes(v.name)) ||
      pool.find((v) => v.repeat);
    if (dv) {
      // A voyage that repeats stays on the record, so the realm can send it again once the fleet
      // is home and its cooldown is out; every other documented voyage is sailed once. Whether
      // this is a repeat is read before the date is stamped, so a first run is a first run.
      if (!dv.repeat) G.docDone = (G.docDone || []).concat(dv.name);
      else {
        G.repAt = G.repAt || {};
        G.repAt[dv.name] = G.t;
      }
      // A voyage that repeats pays what the voyage pays. There is no separate repeat price: the
      // field this used to read was set by nothing in site/, tools/ or docs/.
      const pay = dv.pay,
        wnd = voyageWind(dv);
      sailVoyage(dv, wnd, pay, false);
      G.lastEv = G.turn;
      const sail = G.t < 1891;
      return {
        note:
          "History records " +
          dv.name +
          ". " +
          (sail ? "The ship sails; " + wnd.note : "It leaves on schedule") +
          ". " +
          stakeText(dv) +
          "Expected back " +
          whenText((dv.days * wnd.f) / 365.25) +
          ", +" +
          pay +
          " money." +
          lineText(dv),
      };
    }
  }
  // Early and colonial flavor events come on fixed slots, one per windu (8 years, the Javanese
  // cycle) with a floor of one per 6 turns; see the event-rotation note.
  // War and modern eras use the same fixed order, one card every 12 turns, each card once
  // (Irvan's randomness review, 7 Dec 2026: R3 and P2). No random draw is left in this file.
  const slotted = true;
  let slot0 = null;
  if (slotted) {
    if (G.slotTurn == null) G.slotTurn = 6;
    if (G.turn < G.slotTurn) return null;
    slot0 = G.slotTurn;
    G.slotTurn =
      G.turn +
      (G.era === "early" || G.era === "colonial"
        ? Math.max(6, Math.round(8 / baseStep()))
        : 12);
  }
  const lastEv0 = G.lastEv;
  G.lastEv = G.turn;
  /** @type {any[]} */
  const pool = earlyPool();
  let pick;
  if (slotted) {
    // Rotation order, most noticeable first, each with the year it can first appear (the
    // event-rotation note, accepted by Irvan 3 Dec 2026). A slot shows the first unseen
    // event whose year has come; if none, the slot waits.
    const key = (x) =>
      typeof x === "function"
        ? { 2: "raiders", 3: "floods", 0: "merchant", 1: "monsoon" }[
            pool.indexOf(x)
          ]
        : ((t) =>
            /^Harbor/.test(t)
              ? "dues"
              : /^A spice/.test(t)
                ? "spice"
                : /^Veterans/.test(t)
                  ? "veterans"
                  : /^Farmers/.test(t)
                    ? "terraces"
                    : /^A wandering/.test(t)
                      ? "scholar"
                      : /^A chartered/.test(t)
                        ? "company"
                        : /^The chartered/.test(t)
                          ? "alliance"
                          : "treaty")(x.choice.text);
    const ORDER = [
      "raiders",
      "dues",
      "spice",
      "veterans",
      "terraces",
      "scholar",
      "floods",
      "merchant",
      "monsoon",
      "company",
      "alliance",
      "treaty",
    ];
    const FROM = {
      dues: 700,
      terraces: 800,
      scholar: 650,
      company: 1602,
      alliance: 1620,
      treaty: 1602,
    };
    const seen = (G.evSeen = G.evSeen || []);
    const ord = pool
      .slice()
      .sort((p, q) => ORDER.indexOf(key(p)) - ORDER.indexOf(key(q)));
    pick = ord.find(
      (x) => !seen.includes(key(x)) && G.t >= (FROM[key(x)] || 0),
    );
    // Each event comes once; slots left over stay unused, and a slot with nothing yet in
    // window waits for the next turn.
    if (!pick) {
      G.lastEv = lastEv0;
      G.slotTurn = slot0;
      return null;
    }
    seen.push(key(pick));
  }
  return typeof pick === "function" ? { note: pick() } : pick;
}
/**
 * The cards, with the one rule every served card passes through: a card whose declared premise
 * no longer holds does not fire. It sits here rather than in each card builder so a new card
 * cannot forget it, and so the check and the game read the same declaration.
 */
function rollEvent() {
  const card = rollEventUngated();
  const c = card && card.choice;
  if (c && c.needs != null && !historyHolds(c.needs)) return null;
  return card;
}

function skipAhead() {
  // A first view is a picture of a peak, not a game: nothing advances while it is on screen.
  if (G.pv) return;
  if (G.ended) return;
  // A card the player has not answered holds the clock where it is. The button is not drawn while
  // a card is open, so a real player cannot press it; this refuses the press that reaches it
  // anyway, which is the difference between a card a player has to answer and a card the clock
  // walks past (Irvan, 23 Dec 2026: the clock audit found Gowa at 1500 reaching 1514.5 with the
  // card still open). The budget bar is not a card: it is set on the bar and approved by this
  // same press, so bOpen is not refused here.
  if (G.pending) return;
  if (G.bOpen) G.budgetSet = true;
  G.bOpen = false;
  const grew = new Map();
  let notes = [];
  let n = 0;
  while (n < 200) {
    G.exNote = "";
    const tBefore = G.t;
    const c = endTurn();
    n++;
    if (G.exNote) notes.push(G.exNote);
    const oc = outsideNow();
    if (oc) {
      G.pending = oc.choice;
      break;
    }
    if (G.policyCard) {
      const pc = G.policyCard;
      G.policyCard = null;
      G.pending = cardLive(pc);
      break;
    }
    if (G.shockCard) {
      const sc = G.shockCard;
      G.shockCard = null;
      G.pending = cardLive(sc);
      break;
    }
    if (G.lossCard) {
      const lc = G.lossCard;
      G.lossCard = null;
      G.pending = cardLive(lc);
      break;
    }
    if (c)
      for (const g2 of Array.isArray(c) ? c : [c]) grew.set(g2.name, g2.pop);
    if (G.arr && G.arr.ttl === 2) {
      notes.push(G.note);
      break;
    }
    // #7: a ship moves on when its leg is up, and a ship that has not chosen anchored or voyaging
    // is asked before anything else that turn.
    shipStep();
    {
      const sc = shipCard();
      if (sc) {
        G.pending = sc;
        break;
      }
    }
    {
      const fc = farConflictCard();
      if (fc) {
        G.pending = fc;
        break;
      }
    }
    {
      const ac = antarcticStep();
      if (ac) {
        G.pending = ac.choice;
        break;
      }
    }
    // fictional era: a pause every five years, where the term cards come
    if (G.fic && Math.floor((G.t - 4) / 5) !== Math.floor((tBefore - 4) / 5))
      break;
    const ev = rollEvent();
    if (ev) {
      if (ev.note) notes.push(ev.note);
      else G.pending = withReturn(ev.choice);
      break;
    }
    if (G.zoom) break;
  }
  const stripT = (p) => fmtPop(p).replace(/^~/, "");
  const lines = [];
  if (grew.size === 1) {
    const [nm, pp] = [...grew.entries()][0];
    lines.push(nm + " grew to about " + stripT(pp) + " people.");
  } else if (grew.size > 1) {
    const ents = [...grew.entries()];
    const names = ents.map((e) => e[0]);
    const nums = ents.map((e) => +stripT(e[1]).replace(/[^0-9]/g, ""));
    const lo = Math.min(...nums).toLocaleString("en-US"),
      hi = Math.max(...nums).toLocaleString("en-US");
    lines.push(
      names.slice(0, -1).join(", ") +
        " and " +
        names[names.length - 1] +
        " grew to about " +
        (lo === hi ? lo : lo + " to " + hi) +
        " people.",
    );
  }
  if (notes.length > 6) notes = notes.slice(notes.length - 6);
  for (const t of notes) lines.push(t);
  G.note = lines.join(" ") || "Time passes quietly.";
  UI.afterSkip();
}

function noteSets() {
  const sets = [];
  for (const n of EXT_NOTES) sets.push(["ext", n[0], n[1]]);
  for (const s of SHOCKS) sets.push(["shock", s[0], s[1]]);
  for (const w of FOCUS)
    for (const n of w.notes) sets.push(["focus:" + w.title, n[0], n[1]]);
  for (const k of KINGDOMS)
    for (const n of k.notes || []) sets.push(["realm:" + k.name, n[0], n[1]]);
  return sets;
}
