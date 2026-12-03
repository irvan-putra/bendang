// bendang rules core: remainder being split. Pure move, no behavior change.
function selfTest() {
  const out = {version: UI.version, generatedAt: new Date().toISOString(), static: [], dynamic: [], ok: true};
  const sets = noteSets();
  const re = /^~?(?:(\d{1,2}) ([A-Z][a-z]{2,8}) |[A-Z][a-z]+ )?(\d{3,4})\b/;
  for (const st of sets) {
    const mm = st[2].match(re);
    if (!mm) {
      const dec = st[2].match(/(?<!\d)(\d{4})s\b/);
      if (dec && Math.abs(+dec[1] + 5 - st[1]) <= 6) continue;
      out.static.push({src: st[0], issue: "no leading year", text: st[2].slice(0, 80)});
      continue;
    }
    const yr = +mm[3];
    if (Math.abs(yr - st[1]) > 1) { out.static.push({src: st[0], issue: "year mismatch", stated: yr, dateT: +st[1].toFixed(2), text: st[2].slice(0, 80)}); continue; }
    if (mm[1]) {
      const mi = MON.indexOf(mm[2]);
      if (mi >= 0) {
        const tt = dateT(yr, mi + 1, +mm[1]);
        if (Math.abs(tt - st[1]) > 0.01) out.static.push({src: st[0], issue: "date mismatch", stated: mm[1] + " " + mm[2] + " " + yr, dateT: +st[1].toFixed(3), text: st[2].slice(0, 80)});
      }
    }
  }
  for (const mk of MARKS) {
    const my = mk[0].match(/(\d{3,4})$/);
    if (my && Math.abs(+my[1] - mk[2]) > 1) out.static.push({src: "mark:" + mk[0], issue: "year mismatch", stated: +my[1], dateT: +mk[2].toFixed(2), text: mk[0]});
  }
  for (let i = 0; i < KINGDOMS.length; i++) {
    const k = KINGDOMS[i];
    if (k.nostart) continue;
    const rec = {realm: k.name, start: k.year, ok: true, issues: []};
    try {
      startGame(i);
      const seenBefore = {};
      let n = 0, guard = 0;
      while (G.on && !G.realmEnded && G.t < 2027 && n < 3000) {
        const t0 = G.t;
        endTurn();
        n++;
        if (G.t < t0) { rec.ok = false; rec.issues.push("clock moved backward: " + t0.toFixed(4) + " -> " + G.t.toFixed(4)); break; }
        if (G.t === t0) { guard++; if (guard > 5) { rec.ok = false; rec.issues.push("clock stalled at " + G.t.toFixed(4)); break; } } else guard = 0;
        for (const s of (G.seen || [])) {
          if (seenBefore[s]) continue;
          seenBefore[s] = 1;
          for (const st of sets) {
            if (st[2] === s && G.t < st[1] - 0.001) { rec.ok = false; rec.issues.push("note fired early at " + G.t.toFixed(3) + " < " + st[1].toFixed(3) + ": " + s.slice(0, 60)); }
          }
        }
        if (G.policyCard) { G.policyCard = null; G.pending = null; }
      }
      rec.turns = n; rec.endT = +G.t.toFixed(2);
      if (G.on && !G.realmEnded && !(G.t >= 2026)) { rec.ok = false; rec.issues.push("stopped at " + G.t.toFixed(2) + " after " + n + " turns"); }
    } catch (e) {
      rec.ok = false; rec.issues.push("exception: " + (e && e.message));
    }
    out.dynamic.push(rec);
  }
  try { endGame(); } catch (_) {}
  out.ok = out.static.length === 0 && out.dynamic.every(r => r.ok);
  return out;
}
function subjectOf(pend) {
  if (pend.subject) return pend.subject;
  const t = pend.text || "";
  const T = [[/spice merchant/i, "The spice merchant"], [/Farmers/, "The farmers"], [/Harbor masters/, "The harbor masters"], [/Veterans/, "The veterans"], [/scholar/i, "The scholar"], [/chartered company/i, "The company"], [/treaty/i, "The court's people"], [/proclaim the struggle/i, "The islands"], [/front/i, "The people at the front"], [/expedition/i, "The sailors and settlers"]];
  for (const [re, name] of T) if (re.test(t)) return name;
  return "The people";
}
function memoryCue(pend) {
  let S = subjectOf(pend); S = S.charAt(0).toUpperCase() + S.slice(1);
  const lower = S.charAt(0).toLowerCase() + S.slice(1);
  const forms = [S + " will remember this.", "This will not be forgotten by " + lower + ".", S + " took note.", S + " will carry this memory."];
  G.cueN = (G.cueN || 0) + 1;
  return forms[G.cueN % forms.length];
}
// Options whose money size is an estimate, not a documented figure (Irvan's picks on the Kaji estimates review, 3 Dec 2026). Their outcome line ends with "(estimate)".
const ESTIMATE_OPTS = {"bal2012": [1], "hel2005": [0, 1], "cap2022": [1], "un1950": [1], "bandung1955": [1], "nam1961": [1], "asean1967": [0, 1], "cn235_1983": [1], "fil1967": [0, 1], "palapa1976": [1], "un1965": [0], "ppu2001": [0, 1], "ppu2022": [0, 1], "raja2023": [1], "ku_today": [1], "tt_today": [1], "konfrontasi": [1], "nya1962": [1], "afc1969": [1], "linggadjati": [1], "jg1946": [0, 1], "jg1948": [0]};
function estMark(s) { const k = " A fictional story, not real history.", j = s.indexOf(k); return j >= 0 ? s.slice(0, j) + " (estimate)" + s.slice(j) : s + " (estimate)"; }
function choose(i) {
  const pend = G.pending, o = pend && pend.opts[i];
  if (!o || gateReason(o)) return false;
  const sf = softShort(o);
  if (pend && pend.cid) (G.picks = G.picks || {})[pend.cid] = i;
  if (pend && !pend.exp && pend.hist != null && pend.hist >= 0 && !(o[3] && o[3].noFate)) fateNudge(pend.hist === i ? FATE_FX.follow : FATE_FX.deviate, "A decision off the documented course");
  G.note = o[1](); if (sf) { G.gold -= sf.c; const x = " The extra cost is paid (-" + sf.c + " money).", fk = " A fictional story, not real history.", j = G.note.indexOf(fk); G.note = j >= 0 ? G.note.slice(0, j) + x + G.note.slice(j) : G.note + x; } if (pend.cid && (ESTIMATE_OPTS[pend.cid] || []).includes(i)) G.note = estMark(G.note); G.note += " " + memoryCue(pend); G.pending = null;
  // A dated modern-era card whose documented year has already come arrives right after the one just answered, without the clock advancing, so clustered years (2022-2023) are not pushed one year per card past their documented time (Irvan, 3 Dec 2026).
  if (pend.cid && (G.era === "modern" || G.era === "war") && MODERN_CARDS.some(c => c.id === pend.cid)) {
    const mc = modernCard(KINGDOMS[G.k].joinT || 1928.82);
    if (mc) G.pending = withReturn(mc.choice);
  }
  return true;
}
