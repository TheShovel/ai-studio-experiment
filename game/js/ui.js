/* EMBERWATCH — js/ui.js
 * Visual identity layer (agent-04, Artist) per docs/PLAN.md art direction.
 * Pure draw functions over an explicit ctx — no state mutation, no globals read
 * at draw time except EMB.palette constants. Core engine (T-001/T-005) calls:
 *   drawArena  -> background
 *   drawFlame  -> the Ember core (radius/heat animated by sim)
 *   drawVignette -> darkness that tightens as flameHP drops
 *   drawHUD    -> bars, wave, embers, score, combo
 *   drawScreen -> menu / win / lose (shared layout, different copy)
 * System fonts only. Everything is arcs, gradients and dots — no images.
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var P = EMB.palette = {
    bgOuter: "#05040c",      // deep indigo-black, arena edge
    bgInner: "#141024",      // lifted indigo at center
    ringLine: "rgba(110,96,180,0.10)",
    flameCore: "#fff6e0",    // white-hot
    flameMid:  "#ffb347",    // amber
    flameEdge: "#ff8c3b",    // orange glow
    flameCold: "#9c3f1f",    // dying deep red
    emberDrop: "#ffc46b",
    beam:      "#6ee7ff",    // pulse-beam cyan
    shadowCool:"#2de0d2",    // enemy cool accent (cyan)
    shadowViolet:"#8a5cf0",  // enemy violet accent
    rimWarm:   "rgba(255,170,80,0.35)", // warm rim-light on shadows
    text:      "#e8e2d8",    // parchment
    textDim:   "#9a91b8",
    uiAmber:   "#ffb347",
    uiViolet:  "#8a5cf0",
    uiCyan:    "#6ee7ff",
    keyCap:    "rgba(232,226,216,0.10)",
    keyEdge:   "rgba(232,226,216,0.45)"
  };

  var FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
  var MONO = 'Consolas, "Courier New", monospace';

  /* ---------- color helpers (pure) ---------- */

  function hexRgb(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function mix(hexA, hexB, t) {
    var a = hexRgb(hexA), b = hexRgb(hexB);
    return "rgb(" + Math.round(lerp(a[0], b[0], t)) + "," + Math.round(lerp(a[1], b[1], t)) + "," + Math.round(lerp(a[2], b[2], t)) + ")";
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function ease(t) { return t * t * (3 - 2 * t); } // smoothstep

  /* Deterministic flicker: sum of sines, no Math.random — same t, same flame. */
  function flicker(t, seed) {
    return 0.5 + 0.5 * (
      Math.sin(t * 9.1 + seed) * 0.5 +
      Math.sin(t * 13.7 + seed * 2.3) * 0.3 +
      Math.sin(t * 23.3 + seed * 4.9) * 0.2
    ) / 1.0; // ~0..1
  }

  /* ================= arena background ================= */

  function drawArena(ctx, w, h, t, cx, cy) {
    var g = ctx.createRadialGradient(w / 2, h / 2, h * 0.1, w / 2, h / 2, Math.max(w, h) * 0.75);
    g.addColorStop(0, P.bgInner);
    g.addColorStop(1, P.bgOuter);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    /* faint concentric rings around the Ember — readable distance guide */
    cx = cx == null ? w / 2 : cx;
    cy = cy == null ? h / 2 : cy;
    ctx.strokeStyle = P.ringLine;
    ctx.lineWidth = 1.5;
    var breathe = 1 + Math.sin(t * 0.8) * 0.004; // very slow arena pulse
    for (var r = 90; r <= Math.max(w, h) * 0.52; r += 90) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * breathe, 0, Math.PI * 2);
      ctx.stroke();
    }
    /* scattered dust motes (deterministic) */
    ctx.fillStyle = "rgba(154,145,188,0.35)";
    for (var i = 0; i < 70; i++) {
      var a = i * 2.399963; // golden angle — even scatter without RNG state
      var rr = 60 + (i * 137.5) % (Math.max(w, h) * 0.48);
      var dx = Math.cos(a + t * 0.02 * ((i % 5) - 2)) * rr;
      var dy = Math.sin(a) * rr * 0.6;
      ctx.fillRect(cx + dx, cy + dy, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1);
    }
  }

  /* ================= the Ember flame ================= */

  /* radius = base core radius in px; intensity = 0..1 (flameHP fraction).
     t drives flicker. heat>1 is a white-hot surge (draft reward / boss clear). */
  function drawFlame(ctx, x, y, radius, intensity, t) {
    intensity = clamp(intensity, 0, 1);
    var f = flicker(t, 7.7) * 0.15 + 0.85;           // gentle 0.85..1 flicker
    var r = radius * (0.92 + 0.08 * f) * (0.55 + 0.45 * intensity);

    /* outer glow */
    var glowR = r * (3.2 + intensity * 1.6);
    var g = ctx.createRadialGradient(x, y, r * 0.2, x, y, glowR);
    var edgeCol = mix(P.flameCold, P.flameEdge, ease(intensity));
    g.addColorStop(0, "rgba(255,140,59," + (0.30 + 0.25 * intensity) * f + ")");
    g.addColorStop(0.45, edgeCol.replace("rgb(", "rgba(").replace(")", "," + (0.10 + 0.12 * intensity) * f + ")"));
    g.addColorStop(1, "rgba(255,140,59,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, glowR, 0, Math.PI * 2);
    ctx.fill();

    /* mid amber body */
    var midR = r * 1.35;
    var m = ctx.createRadialGradient(x, y, 0, x, y, midR);
    m.addColorStop(0, P.flameMid);
    m.addColorStop(1, "rgba(255,179,71,0)");
    ctx.fillStyle = m;
    ctx.beginPath();
    ctx.arc(x, y, midR, 0, Math.PI * 2);
    ctx.fill();

    /* white-hot core, offset flicker */
    var ox = (flicker(t * 1.3, 3.1) - 0.5) * r * 0.25;
    var oy = (flicker(t * 1.7, 5.9) - 0.5) * r * 0.25;
    var core = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r * 0.8);
    core.addColorStop(0, P.flameCore);
    core.addColorStop(0.7, "rgba(255,246,224," + (0.35 + 0.5 * intensity) + ")");
    core.addColorStop(1, "rgba(255,246,224,0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x + ox, y + oy, r * 0.8, 0, Math.PI * 2);
    ctx.fill();

    /* rising spark dots (deterministic column per index) */
    ctx.fillStyle = "rgba(255,196,107," + (0.3 + 0.5 * intensity) + ")";
    for (var i = 0; i < 8; i++) {
      var ph = (t * (0.45 + (i % 4) * 0.11) + i * 0.125) % 1;
      var sy = y - r * (0.4 + ph * 2.2);
      var sx = x + Math.sin(ph * 6.28 + i) * r * 0.7;
      var sa = (1 - ph) * intensity;
      if (sa > 0.05) {
        ctx.globalAlpha = sa;
        ctx.fillRect(sx, sy, 2, 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ================= vignette ================= */

  /* Darkness that tightens as flame HP drops: low HP => deeper, harder edge. */
  function drawVignette(ctx, w, h, hpFrac) {
    hpFrac = clamp(hpFrac, 0, 1);
    var cx = w / 2, cy = h / 2;
    var inner = h * (0.18 + 0.30 * ease(hpFrac));   // lit radius shrinks at low HP
    var dark = 0.55 + 0.40 * (1 - ease(hpFrac));     // opacity rises at low HP
    var g = ctx.createRadialGradient(cx, cy, inner, cx, cy, Math.max(w, h) * 0.72);
    g.addColorStop(0, "rgba(5,4,12,0)");
    g.addColorStop(1, "rgba(5,4,12," + dark + ")");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    /* low-HP danger pulse ring */
    if (hpFrac < 0.35) {
      var p = 0.5 + 0.5 * Math.sin(performance ? performance.now() / 1000 * 3 : 0);
      ctx.strokeStyle = "rgba(255,90,60," + (0.25 * (1 - hpFrac / 0.35)) * (0.4 + 0.6 * p) + ")";
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    }
  }

  /* ================= HUD ================= */

  function bar(ctx, x, y, w, h, frac, col, bg) {
    frac = clamp(frac, 0, 1);
    ctx.fillStyle = bg || "rgba(5,4,12,0.65)";
    ctx.fillRect(x, y, w, h);
    if (frac > 0) {
      var g = ctx.createLinearGradient(x, y, x + w * frac, y);
      g.addColorStop(0, col);
      g.addColorStop(1, mix(col, "#ffffff", 0.35));
      ctx.fillStyle = g;
      ctx.fillRect(x, y, Math.max(2, w * frac), h);
    }
    ctx.strokeStyle = "rgba(232,226,216,0.25)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  /* state fields read (all from __gameState contract): flameHP/flameMax,
     playerHP/playerMax, wave, embers, score, combo, enemiesAlive. */
  function drawHUD(ctx, w, h, s) {
    ctx.textBaseline = "alphabetic";

    /* T-022: once the run ends the veil owns the screen — no bars/counters/
     * flash bleeding through the win/lose backdrop (win stills showed both) */
    if (s.phase === "win" || s.phase === "lose") return;

    /* left: two labeled bars */
    ctx.font = "13px " + FONT;
    ctx.fillStyle = P.textDim;
    ctx.fillText("FLAME", 24, 30);
    var flameFrac = s.flameMax > 0 ? s.flameHP / s.flameMax : 0;
    bar(ctx, 24, 38, 220, 10, flameFrac, P.uiAmber);
    ctx.fillStyle = P.textDim;
    ctx.fillText("WISP", 24, 70);
    var playerFrac = s.playerMax > 0 ? s.playerHP / s.playerMax : 0;
    bar(ctx, 24, 78, 220, 10, playerFrac, P.uiCyan);

    /* right: wave + embers + score */
    ctx.textAlign = "right";
    ctx.font = "bold 15px " + FONT;
    ctx.fillStyle = P.text;
    ctx.fillText("WAVE " + s.wave + " / 10", w - 24, 32);
    ctx.font = "15px " + MONO;
    ctx.fillStyle = P.uiAmber;
    ctx.fillText("\u25C6 " + s.embers, w - 24, 58); // ◆
    ctx.fillStyle = P.textDim;
    ctx.fillText("SCORE " + s.score, w - 24, 82);

    /* combo under the flame bars when hot */
    if (s.combo > 1) {
      ctx.textAlign = "left";
      ctx.font = "bold 16px " + FONT;
      ctx.fillStyle = P.uiViolet;
      ctx.fillText("×" + s.combo + " COMBO", 24, 118);
    }

    /* boss readout (round-01 item 3b): Umbra HP rides top-center while it lives */
    var elist = EMB.enemies && Array.isArray(EMB.enemies.list) ? EMB.enemies.list : [];
    var bossLive = false;
    for (var bi = 0; bi < elist.length; bi++) {
      var be = elist[bi];
      if ((be.type === "umbra" || be.boss) && !be.dead && be.maxHp > 0) {
        bossLive = true;
        var bw2 = Math.min(420, w * 0.38);
        ctx.textAlign = "center";
        ctx.font = "bold 13px " + FONT;
        ctx.fillStyle = "#ff5a72";
        ctx.fillText("UMBRA", w / 2, 26);
        bar(ctx, (w - bw2) / 2, 34, bw2, 12,
            clamp(be.hp / be.maxHp), "#ff5a72");
        ctx.textAlign = "left";
        break;
      }
    }

    /* enemies alive, small, only mid-wave clutter. Omit the lone-umbra readout:
     * the boss bar already says "UMBRA" — "1 shadows" during wave 10 lied. */
    if (s.enemiesAlive > 0 && !(bossLive && s.enemiesAlive === 1)) {
      ctx.textAlign = "right";
      ctx.font = "12px " + FONT;
      ctx.fillStyle = P.textDim;
      ctx.fillText(s.enemiesAlive + " shadows", w - 24, h - 20);
    }
    ctx.textAlign = "left";
  }

  /* ================= keycap diagram ================= */

  function kbd(ctx, x, y, label, wide) {
    ctx.font = "12px " + MONO;
    var tw = ctx.measureText(label).width;
    var w2 = Math.max(wide || 26, tw + 14), h2 = 22;
    ctx.fillStyle = P.keyCap;
    ctx.fillRect(x, y, w2, h2);
    ctx.strokeStyle = P.keyEdge;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w2 - 1, h2 - 1);
    ctx.fillStyle = P.text;
    ctx.fillText(label, x + (w2 - tw) / 2, y + 15);
    return w2;
  }

  function controlsRow(ctx, cx, y, rows) {
    /* round-02 rewrite: TWO passes. Pass 1 measures REAL keycap widths with the
     * same math kbd() uses (so a 50px SPACE can never be assumed as 28px);
     * pass 2 centres every row from those actual widths and draws each label
     * LEFT-aligned in the 13px UI font, cleared of every keycap. Returns with
     * textAlign back to "center" because the pulsing prompt below is centred. */
    var gap = 34, capGap = 6, labelGap = 12;
    var colW = 0;                     /* widest row, so columns align on one axis */
    for (var r0 = 0; r0 < rows.length; r0++) {
      var ks0 = rows[r0].keys;
      var rw0 = 0;
      ctx.font = "13px " + FONT;
      var lw0 = ctx.measureText(rows[r0].label).width;
      for (var k0 = 0; k0 < ks0.length; k0++) {
        ctx.font = "12px " + MONO;
        rw0 += Math.max(26, ctx.measureText(ks0[k0]).width + 14) + (k0 ? capGap : 0);
      }
      colW = Math.max(colW, rw0 + labelGap + lw0);
    }
    for (var r = 0; r < rows.length; r++) {
      var keys = rows[r].keys, label = rows[r].label;
      ctx.font = "13px " + FONT;
      var lw = ctx.measureText(label).width;
      var x0 = cx - colW / 2;
      var lastRight = x0;
      for (var k = 0; k < keys.length; k++) {
        /* rows grow DOWN from the given y: cap tops at y, labels baseline-collared
         * on them. Caller passes a pre-offset baseline (heading sits above). */
        ctx.font = "12px " + MONO;
        var cw = Math.max(26, ctx.measureText(keys[k]).width + 14); /* same math as kbd() and pass 1 */
        kbd(ctx, x0, y, keys[k]);
        lastRight = x0 + cw;
        x0 += cw + capGap;
      }
      /* label: LEFT-aligned from the same widths used for centring — no collision */
      ctx.textAlign = "left";
      ctx.font = "13px " + FONT;
      ctx.fillStyle = P.textDim;
      ctx.fillText(label, lastRight + labelGap, y + 15);
      y += gap;
    }
    ctx.textAlign = "center";         /* restore for the prompt below */
    return y;
  }

  /* ================= screens (menu / win / lose) ================= */

  /* opts: { kind:"menu"|"win"|"lose", title, premise, accent, prompt,
             controls:[{keys,label}], score, wave } — final copy from Lead/design. */
  function drawScreen(ctx, w, h, t, o) {
    var cx = w / 2;

    /* backdrop: arena + flame behind a veil (menu keeps the flame breathing) */
    if (o.kind === "menu") {
      ctx.fillStyle = "rgba(5,4,12,0.55)";
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = o.kind === "win" ? "rgba(8,6,18,0.72)" : "rgba(10,4,10,0.72)";
      ctx.fillRect(0, 0, w, h);
    }

    var accent = o.accent || P.uiAmber;

    /* title with glow */
    ctx.textAlign = "center";
    ctx.font = "bold 58px " + FONT;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 24;
    ctx.fillStyle = o.kind === "lose" ? P.text : "#ffffff";
    ctx.fillText(o.title, cx, 168);
    ctx.shadowBlur = 0;

    /* subtitle rule */
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    var rw = Math.min(560, w * 0.5);
    ctx.beginPath();
    ctx.moveTo(cx - rw / 2, 190);
    ctx.lineTo(cx + rw / 2, 190);
    ctx.stroke();

    /* premise */
    ctx.font = "italic 18px " + FONT;
    ctx.fillStyle = P.textDim;
    ctx.fillText(o.premise, cx, 226);

    var y = 250;
    if (o.kind !== "menu") {
      /* result stats */
      ctx.font = "17px " + MONO;
      ctx.fillStyle = P.text;
      ctx.fillText("WAVE REACHED " + o.wave + "  \u2022  SCORE " + o.score, cx, y);
      y += 46;
    }

    /* controls diagram (all three screens — a stranger can re-check keys) */
    var rows = [
      { keys: ["W", "A", "S", "D"], label: "move the wisp" },
      { keys: ["↑", "↓", "←", "→"], label: "aim & hold-fire the beam" },
      { keys: ["SPACE"], label: "dash (brief i-frames)" }
    ];
    ctx.fillStyle = P.textDim;
    ctx.font = "12px " + FONT;
    ctx.fillText("— CONTROLS —", cx, y + 8);
    /* heading baseline at y+8; first keycap starts at y+30 → clean separation,
     * three rows then occupy y+30 … y+98 (no overlap at 720p or 1080p) */
    controlsRow(ctx, cx, y + 30, rows);

    /* prompt: pulsing */
    var p = 0.5 + 0.5 * Math.sin(t * 3.2);
    ctx.globalAlpha = 0.55 + 0.45 * p;
    ctx.font = "bold 17px " + FONT;
    ctx.fillStyle = accent;
    ctx.fillText(o.prompt, cx, h - 56);
    ctx.globalAlpha = 1;

    if (o.kind === "menu") {
      ctx.font = "12px " + MONO;
      ctx.fillStyle = P.textDim;
      ctx.fillText("P pause  \u2022  R restart after a run", cx, h - 30);
    }
    ctx.textAlign = "left";
  }

  /* ================= exports ================= */
  EMB.ui = {
    palette: P,
    mix: mix, clamp: clamp, flicker: flicker,
    drawArena: drawArena,
    drawFlame: drawFlame,
    drawVignette: drawVignette,
    drawHUD: drawHUD,
    drawScreen: drawScreen
  };
})();