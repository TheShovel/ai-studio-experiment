/* EMBERWATCH — js/player.js
 * The wisp. Owner: agent-06 (Gameplay Coder — Player & Combat), T-002.
 * Movement, dash, i-frames, player HP, and the Ember flame at arena center
 * (placeholder glow; artist pass M3 replaces/adjusts via ui.js).
 *
 * Feel spec (BALANCE.md §0):
 *   - accel + friction skater feel, top speed 330 px/s.
 *   - Space: dash on a 1.5 s cooldown, 0.3 s i-frames, along move input
 *     (aim dir if standing still). Dash overrides velocity; friction carries it.
 *   - Arena clamp to the canvas bounds (never clips offscreen — QA edge case).
 *
 * Exposed:
 *   EMB.player.x / .y          live position (read by state.snapshot)
 *   EMB.player.r               collision radius (12)
 *   EMB.player.hurt(dmg)       entry point enemies use; respects i-frames
 *   EMB.player.update(dt)      sim step (called by engine before combat)
 *   EMB.player.draw(ctx, t)
 *   EMB.player.reset()         re-seed on newGame
 *   EMB.player.debug()         { cd, cdMax, iframes } for __gameState()
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var W = EMB.loop ? EMB.loop.W : 1280;
  var H = EMB.loop ? EMB.loop.H : 720;
  var MARGIN = 14;               // clamp margin (>= radius) so the wisp never clips

  var CRUISE = 330;              // px/s top speed (BALANCE §0)
  var ACCEL = 2600;              // px/s^2 toward input dir
  var FRICTION = 4.5;            // exponential damping per second
  var DASH_SPEED = 820;          // dash burst velocity
  var IFRAMES = 0.3;             // s of invulnerability on a dash (BALANCE §0)

  function audio() {
    return EMB.audio && typeof EMB.audio.play === "function" ? EMB.audio : null;
  }

  /* Upgrade hooks are duck-typed: js/upgrades.js (agent-08) may expose
   * EMB.upgrades.stats() -> { dashCd, ... }. Fallbacks are the base table. */
  function stat(name, dflt) {
    var up = EMB.upgrades;
    if (up && typeof up.stats === "function") {
      try {
        var s = up.stats();
        if (s && typeof s[name] === "number") return s[name];
      } catch (e) {}
    }
    return dflt;
  }

  var P = {
    x: W / 2,
    y: H / 2 + 120,
    vx: 0,
    vy: 0,
    r: 12,
    dashCdMax: 1.5,   // refreshed from upgrades each reset (may change with levels)
    dashCd: 0,
    iframes: 0,       // seconds of i-frames remaining
    flash: 0,         // hit-flash timer for draw feedback

    reset: function () {
      this.x = W / 2;
      this.y = H / 2 + 120;
      this.vx = 0; this.vy = 0;
      this.dashCd = 0;
      this.iframes = 0;
      this.flash = 0;
      this.dashCdMax = stat("dashCd", 1.5);
    },

    hurt: function (dmg) {
      if (this.iframes > 0) return false;          // dash phasing wins
      var st = EMB.state;
      st.playerHP -= dmg;
      this.flash = 0.25;
      var a = audio();
      if (a) { try { a.play("playerThud"); } catch (e) {} }
      return true;
    },

    update: function (dt) {
      var input = EMB.input;
      var st = EMB.state;

      /* keep the cd MAX live: a taken cooldown upgrade changes it mid-run, not
       * only at reset/dash (round-01 nice-to-have) */
      var cm = stat("dashCd", 1.5);
      if (cm !== this.dashCdMax) this.dashCdMax = cm;

      /* cooldowns tick in every phase except menus are still anyway */
      if (this.dashCd > 0) this.dashCd -= dt;
      if (this.iframes > 0) this.iframes -= dt;
      if (this.flash > 0) this.flash -= dt;

      var mx = input.moveX(), my = input.moveY();
      if (mx && my) { var inv = 1 / Math.SQRT2; mx *= inv; my *= inv; }

      /* DASH: burst along move dir, or aim dir if standing still */
      if (input.pressed("Space") && this.dashCd <= 0) {
        var dx = mx, dy = my;
        if (!dx && !dy) {
          var aim = input.aim();
          dx = aim.x; dy = aim.y;
          if (!dx && !dy) dx = 1; // no input at all: dash rightward, never NaN
        }
        this.vx = dx * DASH_SPEED;
        this.vy = dy * DASH_SPEED;
        this.iframes = IFRAMES;
        this.dashCdMax = stat("dashCd", 1.5);
        this.dashCd = this.dashCdMax;
        var a = audio();
        if (a) { try { a.play("dash"); } catch (e) {} }
      }

      /* accel + friction skater. T-017: accel applies only WHILE UNDER cruise —
       * the old build added ACCEL*dt every step even over cruise, so the softcap's
       * ~9.5%/step pull balanced at a ~785 px/s equilibrium (2.4x cruise).
       * The gate opens again as soon as overspeed has bled back to cruise. */
      var spd0 = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
      if (spd0 <= CRUISE) {
        this.vx += mx * ACCEL * dt;
        this.vy += my * ACCEL * dt;
      }
      var damp = Math.exp(-FRICTION * dt);
      if (!mx) this.vx *= damp;
      if (!my) this.vy *= damp;

      /* soft cap at cruise speed (dash overspeed decays back down naturally,
       * which also re-opens the accel gate — spring-back from 820, no hard clip) */
      var spd = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
      if (spd > CRUISE) {
        /* ease overspeed toward cruise so dash carry bleeds off springy, not clipped */
        var pull = 1 - Math.exp(-6 * dt);
        var want = CRUISE + (spd - CRUISE) * (1 - pull);
        if (spd > 0.0001) {
          this.vx = this.vx / spd * want;
          this.vy = this.vy / spd * want;
        }
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      /* arena clamp — hard, so offscreen-clamped dash is a QA-safe edge */
      if (this.x < MARGIN) { this.x = MARGIN; if (this.vx < 0) this.vx = 0; }
      if (this.x > W - MARGIN) { this.x = W - MARGIN; if (this.vx > 0) this.vx = 0; }
      if (this.y < MARGIN) { this.y = MARGIN; if (this.vy < 0) this.vy = 0; }
      if (this.y > H - MARGIN) { this.y = H - MARGIN; if (this.vy > 0) this.vy = 0; }

      /* HP is owned by state; keep the module copy honest for draw + debug */
      if (st.playerHP < 0) st.playerHP = 0;
    },

    debug: function () {
      return { cd: Math.max(0, this.dashCd), cdMax: this.dashCdMax, iframes: this.iframes };
    },

    draw: function (ctx, t) {
      var aim = EMB.input.aim();
      var blink = this.iframes > 0 && (Math.floor(t * 20) % 2 === 0);
      var alpha = this.iframes > 0 ? (blink ? 0.55 : 1) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;

      /* aim tick: tiny warm line where the beam would fire — telegraphs the verb */
      if (aim.x || aim.y) {
        var alen = Math.sqrt(aim.x * aim.x + aim.y * aim.y) || 1;
        var ax = aim.x / alen, ay = aim.y / alen;
        ctx.strokeStyle = "rgba(255,196,110,0.75)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(this.x + ax * (this.r + 4), this.y + ay * (this.r + 4));
        ctx.lineTo(this.x + ax * (this.r + 12), this.y + ay * (this.r + 12));
        ctx.stroke();
      }

      /* wisp body: cyan glow, white-hot core */
      var g = ctx.createRadialGradient(this.x, this.y, 2, this.x, this.y, this.r + 8);
      g.addColorStop(0, this.flash > 0 ? "#ffffff" : "#eafcff");
      g.addColorStop(0.45, "#6ee7ff");
      g.addColorStop(1, "rgba(110,231,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r + 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r - 3, 0, Math.PI * 2);
      ctx.fillStyle = this.flash > 0 ? "#ffffff" : "#d9f8ff";
      ctx.fill();
      ctx.strokeStyle = "rgba(10,60,80,0.5)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.restore();
    }
  };

  EMB.player = P;
})();