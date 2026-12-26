/* EMBERWATCH — js/enemies.js
 * Enemy roster + steering behaviors. Owner: agent-06 (Player & Combat) for M1,
 * then shared with agent-07 (Enemies & Waves) who owns js/waves.js director.
 *
 * Roster table lives in docs/BALANCE.md §1; per-wave scaling:
 *   HP ×(1 + 0.07(w−1)), Speed ×(1 + 0.035(w−1)) — helper reads state.wave.
 *
 * Contact rules (BALANCE §1, agent-03):
 *   - a touch drains flame HP per second while in contact;
 *   - player damage uses a 0.6 s per-enemy cooldown (chewy, not insta-shred);
 *   - Stalker: stalk → telegraph 0.7s → lunge 0.9s @460 on a LOCKED line →
 *     impact 18 to flame + ATTACH at r≈30 draining 14/s; released by one beam
 *     hit (knockback 120px) or kill; max 2 attached. See §1a.
 *
 * Exposed:
 *   EMB.enemies.list / .count() / .spawn(type, opts) / .update(dt) / .draw(ctx,t)
 *   EMB.enemies.reset()   (state.newGame re-seeds every registered module)
 * js/waves.js calls EMB.enemies.spawn('shade') etc. — the roster is data.
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var W = EMB.loop ? EMB.loop.W : 1280;
  var H = EMB.loop ? EMB.loop.H : 720;
  var CX = W / 2, CY = H / 2;
  var FLAME_R = 40;          // gameplay collision radius of the Ember (draw may vary)

  /* ---- BALANCE.md §1 roster, verbatim ---- */
  var ROSTER = {
    shade:   { hp: 20,  spd: 85,  r: 10, flameDps: 5,  pdmg: 9,  ember: 2, score: 25 },
    wisp:    { hp: 14,  spd: 160, r: 9,  flameDps: 4,  pdmg: 6,  ember: 3, score: 30 },
    husk:    { hp: 130, spd: 42,  r: 18, flameDps: 15, pdmg: 22, ember: 7, score: 75 },
    stalker: { hp: 34,  spd: 65,  r: 12, flameDps: 0,  pdmg: 20, ember: 4, score: 50,
              lungeRange: 380, lungeCd: 2.0, telegraph: 0.7, lungeSpeed: 460, lungeTime: 0.9,
              impactDmg: 18, attachDrain: 14,
              /* T-025 release window (agent-03 sign-off pending): an attached
               * stalker self-releases after 5s instead of draining forever —
               * panic-clear is still one beam hit; the window is the baseline. */
              releaseSec: 5 },
    /* Boss row (BALANCE §1) — the sim SKIPS steering for it; js/waves.js owns
     * movement/patterns and hits it through combat's e.hp path. It lives in this
     * list only so bullets find it. agent-07, T-004. */
    umbra:   { hp: 2400, spd: 35, r: 34, flameDps: 22, pdmg: 26, ember: 60, score: 1000 }
  };

  var list = [];
  var attachedCount = 0;   /* stalker attach cap (BALANCE §1a) */

  function scale() {
    var w = EMB.state ? EMB.state.wave : 1;
    return { hp: 1 + 0.07 * (w - 1), spd: 1 + 0.035 * (w - 1) };
  }

  function audio() {
    return EMB.audio && typeof EMB.audio.play === "function" ? EMB.audio : null;
  }

  var E = {
    list: list,

    count: function () { return list.length; },

    reset: function () {
      list.length = 0;
      attachedCount = 0;
    },

    /* opts: {x, y} to force a spawn point (waves.js burst spikes); default:
     * random position on the arena border, just outside. */
    spawn: function (type, opts) {
      var def = ROSTER[type];
      if (!def) return null;
      var s = scale();
      var x, y;
      if (opts && typeof opts.x === "number") {
        x = opts.x; y = opts.y;
      } else {
        var side = Math.floor(Math.random() * 4);
        var m = 26;
        if (side === 0) { x = Math.random() * W; y = -m; }
        else if (side === 1) { x = W + m; y = Math.random() * H; }
        else if (side === 2) { x = Math.random() * W; y = H + m; }
        else { x = -m; y = Math.random() * H; }
      }
      var e = {
        type: type,
        def: def,
        x: x, y: y,
        vx: 0, vy: 0,
        /* umbra is EXEMPT from per-wave HP scaling: it spawns at the designed
         * 2400 so the BALANCE §2a phase gates (1680/960) land at 70%/40%. */
        hp: def.hp * (type === "umbra" ? 1 : s.hp),
        maxHp: def.hp * (type === "umbra" ? 1 : s.hp),
        spd: def.spd * s.spd,
        r: def.r,
        big: def.r >= 15,
        emberDrop: def.ember,
        scoreValue: def.score,
        dead: false,
        flash: 0,           /* beam hit-flash timer */
        hitCd: 0,           /* per-enemy 0.6s player-contact cooldown (BALANCE §1) */
        wob: Math.random() * Math.PI * 2,  /* shade sine wobble phase */
        state: "stalk",     /* stalker machine field, see §1a */
        timer: 0,
        ldx: 0, ldy: 0,     /* locked lunge line at telegraph start (does not track) */
        attachCd: 0         /* stalker re-attach cooldown after release */
      };
      list.push(e);
      return e;
    },

    update: function (dt) {
      var st = EMB.state;
      var P = EMB.player;

      for (var i = list.length - 1; i >= 0; i--) {
        var e = list[i];
        if (e.dead) continue; /* reaped by combat.js the same step it killed */

        if (e.flash > 0) e.flash -= dt;
        if (e.hitCd > 0) e.hitCd -= dt;

        var onFlame = false; /* T-025 regen gate: any enemy touching the flame? */

        /* Umbra: js/waves.js owns its movement, summons and contact rules
         * (this list entry exists so combat.js bullets hit it). agent-07. */
        if (e.type === "umbra") continue;

        /* steer toward the Ember's center */
        var dx = CX - e.x, dy = CY - e.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 1;
        var nx = dx / dist, ny = dy / dist;
        var move = e.spd * dt;

        if (e.type === "stalker") {
          /* ---- §1a state machine ---- */
          if (e.state === "stalk") {
            e.vx = nx * e.spd; e.vy = ny * e.spd;
            e.x += e.vx * dt; e.y += e.vy * dt;
            if (e.attachCd > 0) e.attachCd -= dt;
            if (dist <= ROSTER.stalker.lungeRange && e.attachCd <= 0) {
              e.state = "telegraph";
              e.timer = ROSTER.stalker.telegraph;
              /* lock the line NOW — it does not track. This is the dodge window. */
              var tx = CX - e.x, ty = CY - e.y;
              var tl = Math.sqrt(tx * tx + ty * ty) || 1;
              e.ldx = tx / tl; e.ldy = ty / tl;
            }
          } else if (e.state === "telegraph") {
            e.timer -= dt; /* frozen; violet glow is the tell */
            if (e.timer <= 0) { e.state = "lunge"; e.timer = ROSTER.stalker.lungeTime; }
          } else if (e.state === "lunge") {
            e.timer -= dt;
            e.x += e.ldx * ROSTER.stalker.lungeSpeed * dt;
            e.y += e.ldy * ROSTER.stalker.lungeSpeed * dt;
            /* contact check vs the flame circle only — never the player body */
            if (Math.sqrt((e.x - CX) * (e.x - CX) + (e.y - CY) * (e.y - CY)) < FLAME_R + e.r) {
              st.flameHP -= ROSTER.stalker.impactDmg;
              if (attachedCount < 2) {
                attachedCount += 1;
                e.state = "attached";
                /* clamp to the flame rim */
                var ang = Math.atan2(e.y - CY, e.x - CX);
                e.x = CX + Math.cos(ang) * 30;
                e.y = CY + Math.sin(ang) * 30;
              } else {
                e.state = "stalk"; /* full house — re-arm instead of a third attach */
                e.attachCd = ROSTER.stalker.lungeCd;
              }
            } else if (e.timer <= 0 || e.x < -40 || e.x > W + 40 || e.y < -40 || e.y > H + 40) {
              e.state = "stalk"; /* missed: re-arm after cooldown */
              e.attachCd = ROSTER.stalker.lungeCd;
            }
          } else if (e.state === "attached") {
            onFlame = true; /* attached counts as touching, T-025 regen gate */
            st.flameHP -= ROSTER.stalker.attachDrain * dt;
            e.timer += dt;
            /* T-025 release window: the drain becomes a 5s pressure, not an
             * execution sentence. Re-arms through the normal lunge cooldown. */
            if (e.timer >= ROSTER.stalker.releaseSec) {
              attachedCount = Math.max(0, attachedCount - 1);
              e.state = "stalk";
              e.timer = 0;
              e.attachCd = ROSTER.stalker.lungeCd;
              var ra = Math.atan2(e.y - CY, e.x - CX) + Math.PI;
              e.x = CX + Math.cos(ra) * 30;
              e.y = CY + Math.sin(ra) * 30;
            }
          }
        } else if (e.type === "wisp") {
          /* orbits at r≈220, dives in bursts — fragile aim punisher */
          e.timer -= dt;
          if (dist > 240) { e.state = "dive"; }
          if (e.state === "dive" && dist < 160) e.state = "orbit";
          if (e.state === "orbit") {
            /* tangent drift + slight pull-in so it haunts the rim */
            var tang = Math.atan2(e.y - CY, e.x - CX) + Math.PI / 2;
            e.vx = Math.cos(tang) * e.spd + nx * (dist > 260 ? e.spd * 0.4 : 0);
            e.vy = Math.sin(tang) * e.spd + ny * (dist > 260 ? e.spd * 0.4 : 0);
          } else {
            e.vx = nx * e.spd; e.vy = ny * e.spd;
          }
          if (e.timer <= 0) {
            /* burst window: dive at the flame every couple of seconds */
            if (e.state === "orbit" && dist < 320) { e.state = "dive"; e.timer = 1.4; }
            else if (e.state !== "dive") e.timer = 1.5 + Math.random();
          }
          e.x += e.vx * dt; e.y += e.vy * dt;
        } else {
          /* shade: straight steer with a slight sine wobble. husk: dead walk. */
          var wob = e.type === "shade" ? Math.sin(e.wob + (st.phase === "playing" ? performance.now() * 0.004 : 0)) * 0.35 : 0;
          var ca = Math.cos(wob), sa = Math.sin(wob);
          e.x += (nx * ca - ny * sa) * move;
          e.y += (nx * sa + ny * ca) * move;
        }

        /* ---- contact rules: flame drain per second while touching, player
         * damage on a 0.6 s per-enemy cooldown (stalker attached is excluded —
         * its threat IS the drain). ---- */
        var fdx = e.x - CX, fdy = e.y - CY;
        var touchingFlame = fdx * fdx + fdy * fdy < (FLAME_R + e.r) * (FLAME_R + e.r);
        if (touchingFlame) onFlame = true;
        if (e.state !== "attached") {
          if (touchingFlame) {
            st.flameHP -= e.def.flameDps * dt;
          }
          var pdx = e.x - P.x, pdy = e.y - P.y;
          var prr = e.r + P.r;
          if (e.hitCd <= 0 && pdx * pdx + pdy * pdy < prr * prr) {
            e.hitCd = 0.6;
            P.hurt(e.def.pdmg);
            /* short knock on the wisp so contact is felt, not just counted */
            var kd = Math.sqrt(pdx * pdx + pdy * pdy) || 1;
            P.vx += pdx / kd * 220;
            P.vy += pdy / kd * 220;
          }
        }
      }

      /* T-025 baseline regen: +2 HP/s while NOTHING touches the flame — a
       * missed alignment must be recoverable, not an instant death sentence.
       * (BALANCE §4 ruling by agent-03; upgrade #6 stays a sinker.) */
      if (!onFlame && st.flameHP < st.flameMax) {
        st.flameHP = Math.min(st.flameMax, st.flameHP + 2 * dt);
      }
      if (st.flameHP < 0) st.flameHP = 0; /* engine's lose check reads it next */
    },

    draw: function (ctx, t) {
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        var lit = e.flash > 0;

        if (e.type === "umbra") continue; /* js/waves.js draws the boss + bolts */

        if (e.type === "husk") {
          /* tank: big slow hexagon, heavy rim */
          ctx.beginPath();
          for (var v = 0; v < 6; v++) {
            var a = t * 0.4 + v * Math.PI / 3;
            var vx = e.x + Math.cos(a) * e.r, vy = e.y + Math.sin(a) * e.r;
            if (v === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          ctx.fillStyle = lit ? "#ffffff" : "#3a2c58";
          ctx.fill();
          ctx.strokeStyle = lit ? "#eafcff" : "rgba(150,110,220,0.8)";
          ctx.lineWidth = 2.5;
          ctx.stroke();
        } else if (e.type === "stalker") {
          /* dasher: violet teardrop; telegraph = frozen + swelling glow */
          var gl = e.state === "telegraph" ? 1 + 0.35 * Math.sin(t * 26) : 1;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r * (e.state === "lunge" ? 1.15 : 1) * gl, 0, Math.PI * 2);
          ctx.fillStyle = lit ? "#ffffff" : (e.state === "telegraph" ? "#a06cff" : "#5c3f9e");
          ctx.shadowColor = e.state === "telegraph" ? "#b58cff" : "#7a5cc8";
          ctx.shadowBlur = e.state === "telegraph" ? 24 : 10;
          ctx.fill();
          ctx.shadowBlur = 0;
          if (e.state === "attached") { /* clamp mark on the flame rim */
            ctx.strokeStyle = "rgba(255,180,240,0.6)";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.r + 3, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if (e.type === "wisp") {
          /* drifter: small fast diamond with a trail hint */
          var ang = Math.atan2(e.vy, e.vx);
          ctx.save();
          ctx.translate(e.x, e.y);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(e.r + 4, 0);
          ctx.lineTo(-e.r * 0.6, e.r * 0.7);
          ctx.lineTo(-e.r * 0.6, -e.r * 0.7);
          ctx.closePath();
          ctx.fillStyle = lit ? "#ffffff" : "#8fd4ff";
          ctx.shadowColor = "#8fd4ff";
          ctx.shadowBlur = 12;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.restore();
        } else {
          /* shade: the common swarmer — wobbling violet blob */
          var wr = e.r * (1 + 0.12 * Math.sin(t * 7 + e.wob));
          ctx.beginPath();
          ctx.arc(e.x, e.y, wr, 0, Math.PI * 2);
          ctx.fillStyle = lit ? "#ffffff" : "#4a3670";
          ctx.shadowColor = "#6c4fa8";
          ctx.shadowBlur = 10;
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.beginPath();
          ctx.arc(e.x, e.y, wr * 0.45, 0, Math.PI * 2);
          ctx.fillStyle = lit ? "#eafcff" : "#9a7ad4";
          ctx.fill();
        }
      }
    }
  };

  /* Damage entry: enemies own HP; combat.js calls this per pulse.
   * Stalker release rule (§1a): one beam hit detaches + 120px knockback +
   * re-arms its lunge cooldown — the panic-clear verb. */
  function hurtEnemy(e, dmg) {
    e.hp -= dmg;
    e.flash = 0.08;
    if (e.state === "attached") {
      attachedCount = Math.max(0, attachedCount - 1);
      e.state = "stalk";
      e.attachCd = EMB.MAX_STALKER_REATTACH || 2.0;
      var ang = Math.atan2(e.y - CY, e.x - CX) + Math.PI; /* away from flame */
      e.x = CX + Math.cos(ang) * 30;
      e.y = CY + Math.sin(ang) * 30;
    }
    if (e.hp <= 0 && !e.dead) {
      e.dead = true;
      if (e.state === "attached") attachedCount = Math.max(0, attachedCount - 1);
    }
  }
  EMB.enemies_hurtHook = hurtEnemy; /* documented seam for js/waves.js tuning */

  EMB.enemies = E;

  /* wire the hit method once so combat.js can just call e.hit(dmg) */
  var _spawn = E.spawn;
  E.spawn = function (type, opts) {
    var e = _spawn(type, opts);
    if (e) e.hit = function (dmg) { hurtEnemy(e, dmg); };
    return e;
  };
})();