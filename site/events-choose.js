// bendang rules core: events, choices: choice handling and estimate marks. Pure move, no
// behavior change.
function subjectOf(pend) {
  if (pend.subject) return pend.subject;
  const t = pend.text || "";
  const T = [[/spice merchant/i, "The spice merchant"],
   [/Farmers/, "The farmers"], [/Harbor masters/,
   "The harbor masters"], [/Veterans/, "The veterans"],
   [/scholar/i, "The scholar"], [/chartered company/i,
   "The company"], [/treaty/i, "The court's people"],
   [/proclaim the struggle/i, "The islands"],
   [/front/i, "The people at the front"],
   [/expedition/i, "The sailors and settlers"]];
  for (const [re, name] of T) if (re.test(t)) return name;
  return "The people";
}
function memoryCue(pend) {
  let S = subjectOf(pend); S = S.charAt(0).toUpperCase() + S.slice(1);
  const lower = S.charAt(0).toLowerCase() + S.slice(1);
  const forms = [S + " will remember this.",
   "This will not be forgotten by " + lower + ".",
   S + " took note.", S + " will carry this memory."];
  G.cueN = (G.cueN || 0) + 1;
  return forms[G.cueN % forms.length];
}
// Options whose money size is an estimate, not a documented figure (Irvan's picks on the Kaji
// estimates review, 3 Dec 2026). Their outcome line ends with "(estimate)".
const ESTIMATE_OPTS = {"bal2012": [1], "hel2005": [0,
   1], "cap2022": [1], "un1950": [1], "bandung1955": [1],
   "nam1961": [1], "asean1967": [0, 1], "cn235_1983": [1],
   "fil1967": [0, 1], "palapa1976": [1],
   "un1965": [0], "ppu2001": [0, 1], "ppu2022": [0,
   1], "raja2023": [1], "ku_today": [1],
   "tt_today": [1], "konfrontasi": [1], "nya1962": [1],
   "afc1969": [1], "linggadjati": [1], "jg1946": [0,
   1], "jg1948": [0]};
function estMark(s) { const k = " A fictional story, not real history.",
   j = s.indexOf(k); return j >= 0 ? s.slice(0,
   j) + " (estimate)" + s.slice(j) : s + " (estimate)"; }
function choose(i) {
  const pend = G.pending, o = pend && pend.opts[i];
  if (!o || gateReason(o)) return false;
  const sf = softShort(o);
  if (pend && pend.cid) (G.picks = G.picks || {})[pend.cid] = i;
  if (pend && !pend.exp && pend.hist != null &&
  pend.hist >= 0 && !(o[3] && o[3].noFate)) fateNudge(pend.hist === i ?
  FATE_FX.follow : FATE_FX.deviate,
   "A decision off the documented course");
  G.note = o[1]();
  if (pend.cid) fogCardDone(pend.cid);
  if (G.mon && pend.cid !== "intro1950") meterCardBonus();
  if (G.fic && /^term/.test(pend.cid || "")) { const tl = depotsToll(), fk0 = " A fictional story";
    const j0 = G.note.indexOf(fk0); if (tl) G.note = j0 >= 0 ? G.note.slice(0, j0) + tl +
    G.note.slice(j0) : G.note + tl; } if (sf) { G.gold -= sf.c;
  const x = " The extra cost is paid (-" +
  sf.c + " money).",
   fk = " A fictional story, not real history.",
   j = G.note.indexOf(fk); G.note = j >= 0 ? G.note.slice(0,
   j) + x + G.note.slice(j) : G.note +
  x; } if (pend.cid && (ESTIMATE_OPTS[pend.cid] ||
  []).includes(i)) G.note = estMark(G.note);
  G.note += " " + memoryCue(pend);
  G.pending = null;
  // A dated modern-era card whose documented year has already come arrives right after the one
// just answered, without the clock advancing, so clustered years (2022-2023) are not pushed one
// year per card past their documented time (Irvan, 3 Dec 2026).
  if (pend.cid && (G.era === "modern" ||
  G.era === "war") && MODERN_CARDS.some(c => c.id === pend.cid)) {
    const mc = modernCard(KINGDOMS[G.k].joinT || 1928.82);
    if (mc) G.pending = withReturn(mc.choice);
  }
  return true;
}
