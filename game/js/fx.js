/* EMBERWATCH — js/fx.js
 * Juice layer: particle bursts, beam sparks, screen shake. Owner: agent-08
 * (Gameplay Coder — Upgrades, HUD & Juice), T-008.
 *
 * Bounded by contract: MAX_PARTICLES is a hard cap (ring-buffer style — oldest
 * evicted on overflow) and MAX_PICKUP-less state; nothing allocates per frame
 * outside the pool, so wave-9 density cannot leak memory or stall 60fps.
 *
 * Wiring (this module does NOT edit its neighbours at runtime):
 *   combat.js kill reaper  -> EMB.fx.killBurst(en) + EMB.upgrades.onKill(en)
 *   combat.js bullet hit   -> EMB.fx.spark(x, y)          [beam contact spark]
 *   game.js render         -> fx.draw after entities; shake offset from fx.offset()
 *   state.js combo         -> drawn by ui.js HUD already (combo >= 2); fx adds a
 *                             one-shot ring burst via killBurst on big kills.
 * Enemy hit-flash itself is enemies.js-owned (e.flash, set on beam contact) —
 * fx only adds the spark so the two read together.
 *
 * Exposed:
 *   EMB.fx.burst(x,y,color,count,power) / .spark(x,y) / .killBurst(en)
 *   EMB.fx.shake(amount)  / .offset() -> {x,y}
 *   EMB.fx.update(dt) / .draw(ctx,t) / .reset()
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var W = EMB.loop ? EMB.loop.W : 1280;
  var H = EMB.loop ? EMB.loop.H : 720;
  var CX = W / 2, CY = H / 2;
  var MAX_PARTICLES = 640;   /* hard pool cap — bounded by contract */
  var SHAKE_MAX = 13;        /* px offset cap — never nauseating */

  var parts = [];
  var shakeAmp = 0, sx = 0, sy = 0;
  var flameFracPrev = 1;

  function push(x, y, vx, vy, life, r, color) {
    if (parts.length >= MAX_PARTICLES) parts.shift(); /* evict oldest: bounded */
    parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, r: r, c: color });
  }

  var F = {
    reset: function () {
      parts.length = 0;
      shakeAmp = 0; sx = 0; sy = 0;
      flameFracPrev = 1;
    },

    burst: function (x, y, color, count, power) {
      count = Math.max(1, count | 0);
      power = power || 1;
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var sp = (40 + Math.random() * 160) * power;
        push(x, y, Math.cos(a) * sp, Math.sin(a) * sp,
             0.3 + Math.random() * 0.45, 1.2 + Math.random() * 2.4, color);
      }
    },

    /* tiny beam-contact spark: white-hot core, cyan skirt */
    spark: function (x, y) {
      push(x, y, (Math.random() - 0.5) * 90, (Math.random() - 0.5) * 90,
           0.14 + Math.random() * 0.12, 1 + Math.random() * 1.6, "#eafcff");
      push(x, y, (Math.random() - 0.5) * 140, (Math.random() - 0.5) * 140,
           0.18 + Math.random() * 0.12, 1.4 + Math.random() * 1.8, "#6ee7ff");
    },

    /* one kill burst: size by the enemy, warm amber burn */
    killBurst: function (en) {
      var big = !!(en && en.big);
      this.burst(en.x, en.y, big ? "#ff8c4a" : "#ffb450", big ? 16 : 9, big ? 1.7 : 1.1);
      if (big) {
        /* one-shot combo ring: eight evenly spaced sparks */
        for (var i = 0; i < 8; i++) {
          var a = (i / 8) * Math.PI * 2;
          push(en.x, en.y, Math.cos(a) * 260, Math.sin(a) * 260, 0.35, 2, "#ffcf7a");
        }
      }
    },

    /* ---- screen shake: additive, capped, exponentially decayed ---- */
    shake: function (amount) {
      shakeAmp = Math.min(SHAKE_MAX, shakeAmp + amount);
    },

    offset: function () { return { x: sx, y: sy }; },

    update: function (dt) {
      var st = EMB.state;
      if (!st || st.phase !== "playing") return;

      /* particles: damped glide, life cull */
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.life -= dt;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        var damp = Math.exp(-2.6 * dt);
        p.vx *= damp; p.vy *= damp;
        p.x += p.vx * dt; p.y += p.vy * dt;
      }

      /* shake decay + new random offset per sim step (deterministic-ish, cheap) */
      if (shakeAmp > 0.2) {
        shakeAmp *= Math.exp(-5.5 * dt);
        sx = (Math.random() * 2 - 1) * shakeAmp;
        sy = (Math.random() * 2 - 1) * shakeAmp;
      } else {
        shakeAmp = 0; sx = 0; sy = 0;
      }

      /* ---- flame-damage watch: no neighbour edits needed ----
       * The Ember drains under pressure (contact, boss bolts). A visible drop
       * between sim steps means the flame just took a hit -> red ring + a short
       * shake so damage reads even when the attacker is off-screen. */
      var frac = st.flameMax > 0 ? st.flameHP / st.flameMax : 1;
      if (frac < flameFracPrev - 0.004) {
        this.shake(Math.min(4, 1.5 + (flameFracPrev - frac) * 60));
        for (var k = 0; k < 6; k++) {
          var a = Math.random() * Math.PI * 2;
          push(CX + Math.cos(a) * 46, CY + Math.sin(a) * 46,
               Math.cos(a) * 130, Math.sin(a) * 130, 0.3, 2, "#ff5a3c");
        }
      }
      flameFracPrev = frac;

      /* player-hit shake: wisp HP dropped this step */
      var pf = st.playerMax > 0 ? st.playerHP / st.playerMax : 1;
      if (pf < F._prevPF - 0.02) this.shake(3);
      F._prevPF = pf;
    },

    _prevPF: 1,

    draw: function (ctx, t) {
      if (!parts.length) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        var k = p.life / p.max;             /* 1 -> 0 over the particle's life */
        ctx.globalAlpha = Math.min(1, k * 1.4);
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * k) + 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  };

  EMB.fx = F;
})();