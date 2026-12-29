// bendang rules core: game flow, start: start settings, start, save, end, unit placement,
// founding. Pure move, no behavior change.
let UPKEEP_EARLY = 0.15;
// Start terrain (design setting, Details): the starting towns take the class of their
// documented setting instead of the modern land-cover map.
const START_CLASS = {
  perlak: "k",
  kutai: "i",
  srivijaya: "k",
  pajajaran: "b",
  medang: "f",
  bali: "f",
  gowa: "k",
  "ternate-tidore": "c",
  "raja-ampat": "k",
};
function cityCls(c) {
  return (c.cls ? c.cls : TERRAIN[c.hex]).charCodeAt(0) - 97;
}
// A place in the data is written two ways: a hex index, or a latitude and longitude (a town
// founded late carries only its coordinates). This is the one resolver for both, used wherever a
// place becomes a square - a realm's capital at the start and a town founded later - so the two
// paths cannot disagree. A hex that is free is kept as it is; anything else takes the nearest free
// hex to where it resolves, and the lower hex number wins a tie, so the same save always lands in
// the same square. Only land inside a region counts, never water.
function placeHex(st) {
  const KI = KINGDOMS[G.k];
  if (typeof st === "number" && !G.cities.some((c) => c.hex === st)) return st;
  const at = Array.isArray(st)
    ? ll2xy(st[0], st[1])
    : HEXES[typeof st === "number" ? st : KI.hex];
  let best = -1,
    bd = Infinity;
  for (let h = 0; h < HEXES.length; h++) {
    if (WR.rid(h) < 0) continue;
    if (G.cities.some((c) => c.hex === h)) continue;
    const d = Math.hypot(HEXES[h][0] - at[0], HEXES[h][1] - at[1]);
    if (d < bd) {
      bd = d;
      best = h;
    }
  }
  return best;
}
function startGame(i) {
  G.on = true;
  G.pv = false;
  G.arr = null;
  G.k = i;
  G.turn = 1;
  const KI = KINGDOMS[i],
    caps = KI.caps || [KI.cap];
  // A capital goes through the same resolver as a town founded later, so a place written as
  // coordinates starts on its own square instead of nowhere.
  G.cities = [];
  for (const nm of caps) {
    const hx = placeHex(KI.sites[nm]);
    G.cities.push({
      hex: hx,
      name: nm,
      pop: startPop(hx),
      cls: START_CLASS[KI.id],
    });
  }
  G.units = [];
  G.seatN = null;
  // A realm may set its own starting food in store (KI.startFood), and every realm that does not
  // starts with none. Kutai is the one realm with a record of food at scale; the field is the same
  // shape as the starting treasury below (Irvan, 24 Dec 2026).
  G.food = KI.startFood != null ? KI.startFood : 0;
  // Production in store at the start, the same shape as the treasury and the food above: the
  // founding expedition row costs 12 production and the realm's first card offers it.
  G.prod = START_PROD;
  // A realm may set its own starting treasury (KI.startGold) where the stock rule leaves it too
  // thin to reach the height its first view shows. Kutai is the one realm that does; every other
  // realm keeps START_STOCK_PER_TOWN per town (Irvan, 23 Dec 2026).
  G.gold =
    KI.startGold != null
      ? KI.startGold
      : START_STOCK_PER_TOWN * G.cities.length;
  G.builds = { granary: 0, market: 0, fort: 0 };
  G.lastEv = 0;
  G.docDone = [];
  G.dipDone = [];
  G.realmEnded = false;
  G.endDone = false;
  G.pending = null;
  G.note = "";
  G.era = "early";
  // A realm may set its own starting happiness (KI.startHappy); every realm that does not starts at
  // the shared 60. Kutai is the first to set it, on Irvan's call of 27 December 2026, so the field
  // is optional and the other eight are untouched by construction.
  G.happy = KI.startHappy != null ? KI.startHappy : 60;
  G.str = 0;
  G.tech = 0;
  G.inh = {};
  G.inhNow = "";
  G.alt = false;
  G.side = false;
  G.sideDone = false;
  G.fic = false;
  G.succN = null;
  G.fertMark = null;
  G.t = KINGDOMS[i].year;
  G.drift = 0;
  G.dpeak = 0;
  G.dlog = [];
  G.hid = { grievance: 10, attn: 0 };
  G.zoom = false;
  G.seen = [];
  G.seenCards = [];
  G.indT = null;
  G.picks = {};
  // What the player has already answered, and how they answered it (#108): a game started from the
  // first view loads that realm's recorded peak state into this same G first, and these four
  // survived the start. A player who began that way was never served the status card the record
  // owes them - Srivijaya's 680s row, and the ground it names - because the peak state had already
  // answered it.
  G.statusDone = [];
  // The event the peak walk rolled, and left null: it rides in the recorded first view, so a new
  // game would carry a key the game's own state does not have (#108).
  delete G.__ev;
  G.followed = {};
  G.pickLabel = {};
  G.cueN = 0;
  G.budget = { pros: 25, mil: 25, sci: 25, keep: 25 };
  G.boons = [];
  G.sailed = [];
  G.wonders = [];
  G.dd = {};
  G.lastWonder = undefined;
  G.ant = null;
  G.exp = null;
  G.lastCall = null;
  G.expCd = 0;
  G.slotTurn = null;
  G.evSeen = [];
  G.famPlan = false;
  G.famPlanOffered = false;
  G.policyCard = null;
  G.mH = 0;
  G.mO = 0;
  G.mD = 0;
  G.fear = 0;
  G.greed = 0;
  G.mon = false;
  G.marks = 0;
  G.ended = null;
  G.floorT = 0;
  G.tl = null;
  G.endStage = null;
  G.biak = 0;
  G.biakT = 0;
  G.pressure = 0;
  G.outT = -99;
  G.unrest = 0;
  G.war = null;
  G.warTurns = 0;
  G.cap = null;
  G.capHost = false;
  G.split = null;
  G.fed = null;
  G.trans = null;
  G.support = 40;
  G.fog = null;
  G.fogEnd = false;
  G.fogTier = 0;
  G.fogCoast = false;
  // The fog's own progress, cleared with the fog: a new game that inherited the last one's reach
  // and lane count would start half explored, and two runs of the same choices would differ.
  G.fogReach = 0;
  G.fogLanes = -1;
  fogEnsure();
  for (const c of G.cities) if (c.hex != null) fogTown(c.hex);
  UI.started();
}
// Save format (the playable world's saves, 8 Dec 2026): the game reads the world tiles, so a save made by an
// older version is not kept. Raise the number whenever a save can no longer be read.
// 3 (8 Dec 2026): saves are indented JSON with long strings in pieces (site/save-text.js); saves
// from format 2 are not read and are dropped.
// 4 (8 Dec 2026): table text in a save is stored as ids and rebuilt from the tables on load
// (site/sim-time.js); format 3 saves are not read and are dropped.
// 5: a save can carry a card and the card is rebuilt from its id on load (bendang #5). Saves
// written before this carry a card with no id, so they are dropped rather than refused.
const SAVE_FORMAT = 5;
let oldSaveDropped = false;
function dropOldSaves() {
  try {
    const old = (k) => {
      const s = JSON.parse(localStorage.getItem(k) || "null");
      return !!s && (s.state || s).sv !== SAVE_FORMAT;
    };
    for (const k of [
      "bendang-save",
      "bendang-slot-1",
      "bendang-slot-2",
      "bendang-slot-3",
    ])
      if (old(k)) {
        localStorage.removeItem(k);
        oldSaveDropped = true;
      }
  } catch (err) {
    if (typeof G !== "undefined" && G)
      G.note = "The old saves could not be cleared: " + err.message;
  }
}
function saveGame() {
  // The first view replays a recorded state; it must not become the player's save.
  if (G.pv) return;
  G.sv = SAVE_FORMAT;
  try {
    if (G.on) localStorage.setItem("bendang-save", saveText(saveStateFor(G)));
  } catch (err) {
    G.note = "The game could not be saved: " + err.message;
  }
}
function endGame() {
  G.on = false;
  G.pending = null;
  try {
    localStorage.removeItem("bendang-save");
  } catch (err) {
    G.note = "The save could not be cleared: " + err.message;
  }
  UI.ended();
}
function unitPlace(u) {
  const el = Math.min(u.total, Math.max(0, (G.t - u.t0) * 365.25));
  let k = 0;
  while (k < u.cum.length - 1 && u.cum[k] <= el) k++;
  const t1 = u.cum[k],
    t0 = k ? u.cum[k - 1] : 0,
    f = t1 > t0 ? Math.min(1, (el - t0) / (t1 - t0)) : 0;
  const A = HEXES[u.path[k]],
    B = HEXES[u.path[k + 1]];
  u.x = A[0] + (B[0] - A[0]) * f;
  u.y = A[1] + (B[1] - A[1]) * f;
  u.hex = f < 0.5 ? u.path[k] : u.path[k + 1];
  const legVeh = legVehs(u);
  u.veh = legVeh[Math.min(k, legVeh.length - 1)];
}
// A settlement founded on a world tile (#7). Its tiles have no HEXES entry, so this runs before
// anything that reads one: the town is stored with the tile it stands on and the name the name
// table gives that tile, and the arrival is drawn from the tile positions rather than the hex ones.
function foundFarTown(u) {
  if (u.path && u.path.length > 1 && u.cum)
    ANIMS.push({
      pts: u.path.map((h) => nodeXY(h)),
      vehs: legVehs(u),
      cum: u.cum.slice(0, u.path.length - 1),
      total: u.total,
    });
  // A tile the table cannot name yet is founded as a far place rather than given a name nobody
  // checked; the table marks the tiles it could not verify, so this is a count, not a guess.
  const nm = worldTileName(u.hex);
  const town = {
    hex: null,
    tile: u.hex,
    name: nm ? nm.name : "a far place",
    pop: 1,
    kind: farKind(u.hex),
  };
  // A shore another power holds keeps its holder on the town, so the two meet once (#7). The tables
  // are read here, on the founding path: the town is founded either way, and the card that meets its
  // holder is raised once the record has arrived, which is the next turn that asks for one.
  const year = Math.floor(G.t);
  const held = farHolder(u.hex, year);
  if (held) town.holder = held;
  else {
    town.holdPending = year;
    farHoldersLoad(() => {
      if (farHoldersFailed()) town.holdUnknown = true;
    });
  }
  G.cities.push(town);
  G.units.splice(G.units.indexOf(u), 1);
  G.arr = {
    hex: u.hex,
    veh: u.vehs && u.vehs.length ? u.vehs[u.vehs.length - 1] : "ship",
    pts: u.path && u.path.length > 1 ? u.path.map((h) => nodeXY(h)) : null,
    ttl: 2,
    until: G.t + 1.5,
  };
}
function foundCity(u) {
  if (u.hex != null && u.hex >= HEXES.length) return foundFarTown(u);
  if (u.path && u.path.length > 1 && u.cum)
    ANIMS.push({
      pts: u.path.map((h) => [HEXES[h][0], HEXES[h][1]]),
      vehs: legVehs(u),
      cum: u.cum.slice(0, u.path.length - 1),
      total: u.total,
    });
  // the arrival founding is exempt: it is the game's given, not a player choice
  if (G.cities.length > 0) {
    const y0 = SITE_DOC[u.target];
    if (y0 && G.t < y0 - FOUND_MARGIN)
      fateNudge(
        FATE_FX.foundOffPeriod,
        u.target +
          " founded in " +
          Math.floor(G.t) +
          ", long before its first written mention (" +
          y0 +
          ")",
      );
    // lateness (Irvan, 3 Dec): founding long after the realm's documented end costs the
    // same +4; a founding near the site's own documented year is always in period
    if (y0) {
      const endY = KINGDOMS[G.k].end && KINGDOMS[G.k].end.y;
      if (endY && G.t > endY + FOUND_MARGIN)
        fateNudge(
          FATE_FX.foundOffPeriod,
          u.target +
            " founded in " +
            Math.floor(G.t) +
            ", long after the realm's documented end (" +
            endY +
            ")",
        );
    }
  }
  // A site the realm is returning to after a cession starts from fewer people (bendang #54): the
  // company held it for a period, and the people who left do not all come back, so a realm that
  // recovers a post is poorer for it. Any other founding starts as it always did.
  const back = ((G.loss && G.loss.ceded) || []).some(
    (x) => x.name === u.target,
  );
  G.cities.push({
    hex: u.hex,
    name: u.target,
    pop: startPop(u.hex) * (back ? CESSION_POP : 1),
  });
  if (u.hex != null) fogTown(u.hex);
  G.units.splice(G.units.indexOf(u), 1);
  G.arr = {
    hex: u.hex,
    veh: u.vehs && u.vehs.length ? u.vehs[u.vehs.length - 1] : "horse",
    pts:
      u.path && u.path.length > 1
        ? u.path.map((h) => [HEXES[h][0], HEXES[h][1]])
        : null,
    ttl: 2,
    until: G.t + 1.5,
  };
  // The founding is recorded either way; a controls failure is added to the note rather than
  // written and then overwritten by the sentence below, so the player hears about it.
  let note =
    u.target +
    " founded at its historical site. Its terrain feeds the " +
    "stockpile every turn.";
  try {
    UI.ensure();
  } catch (err) {
    note += " The controls could not be built: " + err.message;
  }
  G.note = note;
}
// Consistency with chosen options (Details): later notes and cards adapt to the option the
// player picked, keyed by G.picks (card id to option number).
function noteVariant(t) {
  const P = G.picks || {};
  if (
    t ===
      "27 Dec 1949: sovereignty is transferred, and Yogyakarta's " +
        "years as the Republic's capital end." &&
    P.jg1946 === 1
  )
    return (
      "In documented history Yogyakarta is the capital until 27 " +
      "Dec 1949. Here the government stayed in Jakarta."
    );
  if (
    t === "2024: the new capital's zone opens to the government." &&
    P.cap2022 === 1
  )
    return (
      "In documented history the new capital's zone opens to the " +
      "government in 2024. Here the new capital is not built; the " +
      "zone stays forest."
    );
  return t;
}
function noteSkip(t) {
  const P = G.picks || {};
  if (
    t === "2024: the new capital's zone opens to the government." &&
    P.cap2022 === undefined
  )
    return true;
  return false;
}
