// Sound and haptics: subtle, short, and one button turns them off (Irvan's backlog, 4 Dec).
// UI only; the game rules never read it. Default OFF (6 Dec 2026); saved choice wins.
const feel = (() => {
  const KEY = "bendang-feel";
  let ctx = null,
    on = false,
    lastCard = null,
    lastEnd = false;
  try {
    const v = localStorage.getItem(KEY);
    on = v === "on";
  } catch (err) {
    if (typeof G !== "undefined" && G)
      G.note = "The sound setting could not be read: " + err.message;
  }
  function audio() {
    if (!on) return null;
    try {
      if (!ctx) {
        const A = window.AudioContext || window.webkitAudioContext;
        if (!A) return null;
        ctx = new A();
      }
      if (ctx.state === "suspended") ctx.resume();
    } catch (_) {
      return null;
    }
    return ctx;
  }
  function note(freq, at, len, vol) {
    const c = audio();
    if (!c) return;
    const o = c.createOscillator(),
      g = c.createGain(),
      t = c.currentTime + at;
    o.type = "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g);
    g.connect(c.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  }
  function buzz(p) {
    if (on && navigator.vibrate) {
      try {
        navigator.vibrate(p);
      } catch (err) {
        if (typeof G !== "undefined" && G)
          G.note = "The phone would not buzz: " + err.message;
      }
    }
  }
  return {
    isOn: () => on,
    set(v) {
      on = !!v;
      try {
        localStorage.setItem(KEY, on ? "on" : "off");
      } catch (err) {
        if (typeof G !== "undefined" && G)
          G.note = "The sound setting could not be saved: " + err.message;
      }
      if (on) {
        note(660, 0, 0.08, 0.03);
        buzz(8);
      }
    },
    tick() {
      note(880, 0, 0.05, 0.025);
      buzz(6);
    },
    pick() {
      note(520, 0, 0.09, 0.035);
      buzz(12);
    },
    watch(G) {
      if (G.pending && G.pending !== lastCard) {
        note(392, 0, 0.14, 0.03);
        note(523, 0.1, 0.18, 0.03);
        buzz([14, 40, 14]);
      }
      lastCard = G.pending || null;
      if (G.ended && !lastEnd) {
        note(262, 0, 0.5, 0.03);
        note(330, 0.2, 0.5, 0.03);
        note(392, 0.4, 0.8, 0.03);
        buzz([40, 60, 40]);
      }
      lastEnd = !!G.ended;
    },
  };
})();
