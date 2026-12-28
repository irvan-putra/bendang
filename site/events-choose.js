// bendang rules core: events, choices: choice handling and estimate marks. Pure move, no
// behavior change.
function subjectOf(pend) {
  if (pend.subject) return pend.subject;
  const t = pend.text || "";
  /** @type {any[]} */
  const T = [
    [/spice merchant/i, "The spice merchant"],
    [/Farmers/, "The farmers"],
    [/Harbor masters/, "The harbor masters"],
    [/Veterans/, "The veterans"],
    [/scholar/i, "The scholar"],
    [/chartered company/i, "The company"],
    [/treaty/i, "The court's people"],
    [/proclaim the struggle/i, "The islands"],
    [/front/i, "The people at the front"],
    [/expedition/i, "The sailors and settlers"],
  ];
  for (const [re, name] of T) if (re.test(t)) return name;
  return "The people";
}
function memoryCue(pend) {
  let S = subjectOf(pend);
  S = S.charAt(0).toUpperCase() + S.slice(1);
  const lower = S.charAt(0).toLowerCase() + S.slice(1);
  const forms = [
    S + " will remember this.",
    "This will not be forgotten by " + lower + ".",
    S + " took note.",
    S + " will carry this memory.",
  ];
  G.cueN = (G.cueN || 0) + 1;
  return forms[G.cueN % forms.length];
}
// Options whose money size is an estimate, not a documented figure (Irvan's picks on the
// estimates review, 3 Dec 2026). Their outcome line ends with "(estimate)".
const ESTIMATE_OPTS = {
  bal2012: [1],
  hel2005: [0, 1],
  cap2022: [1],
  un1950: [1],
  bandung1955: [1],
  nam1961: [1],
  asean1967: [0, 1],
  cn235_1983: [1],
  fil1967: [0, 1],
  palapa1976: [1],
  un1965: [0],
  ppu2001: [0, 1],
  ppu2022: [0, 1],
  raja2023: [1],
  ku_today: [1],
  tt_today: [1],
  konfrontasi: [1],
  nya1962: [1],
  afc1969: [1],
  linggadjati: [1],
  jg1946: [0, 1],
  jg1948: [0],
};
function estMark(s) {
  const k = " A fictional story, not real history.",
    j = s.indexOf(k);
  return j >= 0
    ? s.slice(0, j) + " (estimate)" + s.slice(j)
    : s + " (estimate)";
}
// bendang detective tools (Irvan's picks, 4 Dec 2026). Deterministic, no dice. The numbers are
// design settings, labeled estimates on Details: lens after a 5-choice documented streak,
// lantern after 3 costly choices, compass after 3 different fronts; lantern gives +5 to the
// thinnest front once per 10 years in the struggle; regroup gives the same +5, at most once per
// 10 years after a lost round; a 10-year backstop after 1949 ends the struggle with talks.
const TOOL_NEED = { lens: 5, lantern: 3, compass: 3 },
  TOOL_GAIN = 5,
  TOOL_REST = 10;
const FRONT_NAME = { str: "military", tech: "diplomatic", happy: "home" };
function kindOf(pend, label) {
  if (/^(Let it (pass|wait)|Pass)\b/.test(label)) return "rest";
  if (pend.kind) return pend.kind;
  if (/talks|petition|^Sign|^Refuse|envoy/i.test(label)) return "diplomacy";
  if (/Muster|Tear it up|guard|army/i.test(label)) return "military";
  if (/Patronize|scholar/i.test(label)) return "learning";
  if (/Buy|Back them|dues|Allow it|spice|trade/i.test(label)) return "economy";
  return "people";
}
// Button colour by what the choice does (Irvan, S1/L1/G1, 8 Dec 2026). Display only: the kind is
// read from the button's own words, it changes no number. Anything unclear reads as Swap.
const FX_COLOR = {
  gain: "#1b6b3a",
  invest: "#0f6a73",
  swap: "#8a5a00",
  cost: "#a3281f",
  wait: "#3d5a80",
};
const FX_NAME = {
  gain: "Gain",
  invest: "Invest",
  swap: "Swap",
  cost: "Cost",
  wait: "Wait",
};
const FX_MEAN = {
  gain: "you receive",
  invest: "spend now, gain later",
  swap: "one thing for another",
  cost: "you give up",
  wait: "postpone",
};
const FX_ICON = {
  gain: "M8 3v10M3 8h10",
  invest: "M8 13V4M4.5 7.5L8 4l3.5 3.5M3 13h10",
  swap: "M3 5h9l-2-2M13 11H4l2 2",
  cost: "M3 8h10",
  wait: "M5 3v10M11 3v10",
};
function fxOf(pend, label) {
  if (
    /^(Let it (pass|wait)|Pass|Not now|Wait|Postpone)\b|^Leave .* for now/.test(
      label,
    )
  )
    return "wait";
  if (/^(Refuse|Tear it up|Sell|Give|Pay|Cede|Surrender|Abandon)\b/.test(label))
    return "cost";
  if (
    /^(Build|Raise|Enact|Back them|Patronize|Fund|Buy|Outfit)\b/.test(label) ||
    /\(-/.test(label)
  )
    return "invest";
  if (/^(Accept|Take|Claim|Allow it|Collect|Welcome|Read)\b/.test(label))
    return "gain";
  return "swap";
}
function toolSt() {
  return (
    G.tl ||
    (G.tl = {
      doc: 0,
      best: 0,
      hard: 0,
      fr: {},
      used: {},
      lantT: -1e9,
      msg: null,
      lensOn: false,
    })
  );
}
function weakFront() {
  let k = "str";
  ["tech", "happy"].forEach((m) => {
    if (G[m] < G[k]) k = m;
  });
  return k;
}
function trackTools(pend, i, o) {
  const T = toolSt();
  T.msg = null;
  T.lensOn = false;
  if (pend.hist != null && pend.hist >= 0) {
    T.doc = pend.hist === i ? T.doc + 1 : 0;
    T.best = Math.max(T.best, T.doc);
  }
  if (o[2] && Object.keys(o[2]).some((k) => o[2][k] > 0)) T.hard++;
  const kd = kindOf(pend, o[0]);
  if (kd && kd !== "rest") T.fr[kd] = 1;
}
function toolHeld(n) {
  const T = toolSt();
  return n === "lens"
    ? T.best >= TOOL_NEED.lens
    : n === "lantern"
      ? T.hard >= TOOL_NEED.lantern
      : Object.keys(T.fr).length >= TOOL_NEED.compass;
}
function toolWhy(n) {
  const T = toolSt();
  if (n === "lens")
    return !G.pending || G.pending.hist == null || G.pending.hist < 0
      ? "this card has no documented option"
      : T.used.lens === G.era
        ? "used this era"
        : "";
  if (n === "compass") return T.used.compass === G.era ? "used this era" : "";
  if (G.era !== "war" || !G.war) return "only in the struggle";
  return G.t < T.lantT + TOOL_REST
    ? "rests until " + Math.ceil(T.lantT + TOOL_REST)
    : "";
}
function toolUse(n) {
  const why = toolHeld(n) && toolWhy(n);
  if (!toolHeld(n) || why) return false;
  const T = toolSt();
  let m;
  if (n === "lens") {
    T.used.lens = G.era;
    T.lensOn = true;
    m = "The lens marks the documented option.";
  } else if (n === "compass") {
    T.used.compass = G.era;
    m =
      G.era === "war" && G.war
        ? "The compass: the next round is on the " +
          FRONT_NAME[["str", "tech", "happy"][(G.war.step + 1) % 3]] +
          " front."
        : "The compass: the realm is thinnest on the " +
          FRONT_NAME[weakFront()] +
          " front.";
  } else {
    const w = weakFront();
    G[w] = Math.min(100, G[w] + TOOL_GAIN);
    T.lantT = G.t;
    m =
      "The lantern lights the " + FRONT_NAME[w] + " front: +" + TOOL_GAIN + ".";
  }
  T.msg = m;
  return true;
}
function choose(i) {
  const pend = G.pending,
    o = pend && pend.opts[i];
  if (!o || gateReason(o)) return false;
  // A card can reach here from a save with an option that has no answer: JSON cannot carry a
  // function, and a rebuild that answers nothing used to leave the card looking answerable until
  // the first press threw an uncaught TypeError where nothing could name the card (bombadil found
  // it by clicking Save, Load, Load file; the trace named events-choose.js:346). A card the page
  // cannot answer says which one it is and changes nothing.
  if (typeof o[1] !== "function") {
    G.note =
      "That choice cannot be answered: " +
      ((pend && pend.cid) || "a card with no id") +
      " came back without an answer for option " +
      (i + 1) +
      ". Nothing has changed.";
    if (!G.unanswerable) G.unanswerable = {};
    G.unanswerable[(pend && pend.cid) || ""] = i;
    return false;
  }
  const sf = softShort(o);
  trackTools(pend, i, o);
  if (pend && pend.cid) {
    // What was picked, and whether it was the documented option. The index alone cannot answer
    // that later: a card's options are drawn in a shuffled order, so option 0 of one serving is not
    // option 0 of the next. The label is kept for a dependency that names a specific option, and
    // `followed` for the common one that only needs the documented course.
    (G.picks = G.picks || {})[pend.cid] = i;
    (G.pickLabel = G.pickLabel || {})[pend.cid] = o[0];
    // Only a card that has a documented option can be left or followed; one that has none says
    // nothing about the timeline either way.
    // hist is the documented option's index, and -1 is the sentinel for a card that has none: only
    // a card that names one can be followed or left.
    if (pend.hist != null && pend.hist >= 0) {
      (G.followed = G.followed || {})[pend.cid] = pend.hist === i;
      if (pend.hist !== i) G.deviated = true;
    }
  }
  if (
    pend &&
    !pend.exp &&
    pend.hist != null &&
    pend.hist >= 0 &&
    !(o[3] && o[3].noFate)
  )
    fateNudge(
      pend.hist === i ? FATE_FX.follow : FATE_FX.deviate,
      "A decision off the documented course",
    );
  G.note = o[1]();
  // Only a soft option runs short: it says what it is short of, and the extra cost is added below
  // (Irvan, 22 Dec 2026: "i agree the short of it is unclear, make it clear"). Every other row
  // that is short of something is greyed with its shortfall on the button, so it cannot be
  // pressed at all.
  if (sf) G.note += " The realm is short: " + sf.why + ".";
  if (pend.cid) fogCardDone(pend.cid);
  if (G.mon && pend.cid !== "intro1950") meterCardBonus();
  if (G.fic && /^term/.test(pend.cid || "")) {
    const tl = depotsToll(),
      fk0 = " A fictional story";
    const j0 = G.note.indexOf(fk0);
    if (tl)
      G.note =
        j0 >= 0 ? G.note.slice(0, j0) + tl + G.note.slice(j0) : G.note + tl;
  }
  if (sf) {
    G.gold -= sf.c;
    const x = " The extra cost is paid (-" + sf.c + " money).",
      fk = " A fictional story, not real history.",
      j = G.note.indexOf(fk);
    G.note = j >= 0 ? G.note.slice(0, j) + x + G.note.slice(j) : G.note + x;
  }
  if (pend.cid && (ESTIMATE_OPTS[pend.cid] || []).includes(i))
    G.note = estMark(G.note);
  G.note += " " + memoryCue(pend);
  G.pending = null;
  // A dated modern-era card whose documented year has already come arrives right after the one
  // just answered, without the clock advancing, so clustered years (2022-2023) are not pushed one
  // year per card past their documented time (Irvan, 3 Dec 2026).
  if (
    pend.cid &&
    (G.era === "modern" || G.era === "war") &&
    MODERN_CARDS.some((c) => c.id === pend.cid)
  ) {
    const mc = modernCard(KINGDOMS[G.k].joinT || 1928.82);
    if (mc) G.pending = withReturn(mc.choice);
  }
  // A fate stir is its own card in the same turn, with no advance; the note is marked seen there
  // and the cooldown is recorded at the offer, so a decline carries the same one (Irvan, 10 Dec).
  if (!G.pending && fateDue()) {
    const nd = (KINGDOMS[G.k].notes || []).find(
      (x) => x[0] <= G.t && !(G.seen || []).includes(x[1]),
    );
    if (nd) G.pending = fateStirs(nd);
  }
  return true;
}
