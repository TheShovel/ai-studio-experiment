/* EMBERWATCH — js/combat.js
 * Pulse-beam combat, bullet-vs-enemy collision, ember drops + magnet pickup.
 * Owner: agent-06 (Gameplay Coder — Player & Combat), T-003.
 *
 * Base table (BALANCE.md §0): 5 pulses/s × 8 dmg × 1 projectile = 40 DPS.
 * Arrow keys aim and hold-fire. Piercing, rate, volley come from js/upgrades.js
 * via EMB.upgrades.stats() (duck-typed; base fallbacks here).
 *
 * Kill flow: hp<=0 -> enemies module marks e.dead; combat counts the kill for
 * score/combo/drops. Score = type value × combo multiplier, capped ×4, decayed
 * by state.comboTimer (engine drains it).
 *
 * Exposed:
 *   EMB.combat.list        live bullets
 *   EMB.combat.pickups    ember drops
 *   EMB.combat.update(dt)  sim step (engine calls after player)
 *   EMB.combat.draw(ctx,t)
 *   EMB.combat.reset()
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var W = EMB.loop ? EMB.loop.W : 1280;
  var H = EMB.loop ? EMB.loop.H : 720;
  var MAX_BULLETS = 160, MAX_PICKUPS = 240; // hard caps: pooled growth, no leak

  var BULLET_SPEED = 540;
  var BASE_RATE = 5;          // pulses per second
  var BASE_DMG = 8;
  var MAGNET_BASE = 60;       // ember pull radius px (BALANCE upgrade #5)
  var COMBO_CAP = 4;

  function audio() {
    return EMB.audio && typeof EMB.audio.play === "function" ? EMB.audio : null;
  }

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

  var bullets = [];
  var pickups = [];
  var fireTimer = 0;
  var lastAim = { x: 1, y: 0 }; // keep firing direction while a tap blips to zero

  var C = {
    list: bullets,
    pickups: pickups,

    reset: function () {
      bullets.length = 0;
      pickups.length = 0;
      fireTimer = 0;
      lastAim.x = 1; lastAim.y = 0;
    },

    spawnBullet: function (x, y, dx, dy, dmg) {
      if (bullets.length >= MAX_BULLETS) return;
      var alen = Math.sqrt(dx * dx + dy * dy) || 1;
      bullets.push({ x: x, y: y, vx: dx / alen * BULLET_SPEED, vy: dy / alen * BULLET_SPEED, dmg: dmg, pierce: 0 });
    },

    dropEmbers: function (x, y, total) {
      /* split a type's ember value into chunks of at most 3 per pickup */
      var n = Math.max(1, Math.ceil(total / 3));
      for (var i = 0; i < n; i++) {
        if (pickups.length >= MAX_PICKUPS) return;
        var ang = Math.random() * Math.PI * 2;
        var sp = 40 + Math.random() * 90;
        pickups.push({
          x: x, y: y,
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          v: total / n, t: 0
        });
      }
    },

    update: function (dt) {
      var input = EMB.input;
      var st = EMB.state;
      var P = EMB.player;

      /* ---- fire the pulse beam while arrows are held ---- */
      var aim = input.aim();
      if (aim.x || aim.y) { lastAim.x = aim.x; lastAim.y = aim.y; }

      var rate = BASE_RATE * stat("rateMul", 1);
      var dmg = BASE_DMG * stat("dmgMul", 1);
      var shots = Math.max(1, Math.round(stat("shots", 1)));
      var pierce = Math.max(0, Math.round(stat("pierce", 0)));

      if (input.aiming() && st.phase === "playing") {
        fireTimer -= dt;
        if (fireTimer <= 0) {
          fireTimer += 1 / rate;
          if (fireTimer < 0) fireTimer = 0; // don't bank extra shots on long pause
          var alen = Math.sqrt(lastAim.x * lastAim.x + lastAim.y * lastAim.y) || 1;
          var ax = lastAim.x / alen, ay = lastAim.y / alen;
          /* round-03 must-fix 1: forgiving alignment. 8-way quantised arrows leave a
           * ±22.5° blind sector per ray; soft-lock the nearest enemy inside a 35° cone
           * (CEO-sanctioned aim-forgiveness lever). Arrows still pick the coarse sector;
           * the pulse bends onto what the player meant to hit. */
          var alist = EMB.enemies && Array.isArray(EMB.enemies.list) ? EMB.enemies.list : [];
          var assist = null, ba = 1e9, bdx = 0, bdy = 0, bpz = 1;
          for (var ai = 0; ai < alist.length; ai++) {
            var ae = alist[ai];
            if (!ae.dead && ae.hp > 0) {
              var adx = ae.x - P.x, ady = ae.y - P.y;
              var apz = Math.sqrt(adx * adx + ady * ady);
              if (apz > 0 && apz < 460) {
                var cosc = (ax * adx + ay * ady) / apz;         /* cone half-angle 35° → cos 0.819 */
                if (cosc > 0.819 && (apz < ba || !assist)) { assist = ae; ba = apz; bdx = adx; bdy = ady; }
              }
            }
          }
          if (assist) { var asl = Math.sqrt(bdx * bdx + bdy * bdy) || 1; ax = bdx / asl; ay = bdy / asl; }
          /* volley: fan shots around the aim line (±8°), base stays straight */
          for (var s = 0; s < shots; s++) {
            var off = shots === 1 ? 0 : (s - (shots - 1) / 2) * 0.14;
            var ca = Math.cos(off), sa = Math.sin(off);
            C.spawnBullet(P.x + ax * (P.r + 6), P.y + ay * (P.r + 6), ax * ca - ay * sa, ax * sa + ay * ca, dmg * (shots > 1 ? 0.7 : 1));
          }
          var a = audio();
          if (a) { try { a.play("beam"); } catch (e) {} }
        }
      } else {
        fireTimer = Math.min(fireTimer, 1 / rate); // small recharge buffer only
      }

      /* ---- bullets: move, collide, pierce or die ---- */
      var list = EMB.enemies && Array.isArray(EMB.enemies.list) ? EMB.enemies.list : [];
      for (var i = bullets.length - 1; i >= 0; i--) {
        var b = bullets[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < -20 || b.x > W + 20 || b.y < -20 || b.y > H + 20) {
          bullets.splice(i, 1);
          continue;
        }
        for (var j = 0; j < list.length; j++) {
          var e = list[j];
          if (e.dead) continue;
          var dx = e.x - b.x, dy = e.y - b.y;
          /* round-03 must-fix 1: forgiving beam band (r+4 → r+12). The 8-way arrow
           * aim needs to graze clips at imperfect alignment; CEO-sanctioned lever. */
          var rr = e.r + 12;
          if (dx * dx + dy * dy < rr * rr) {
            e.hit(b.dmg); /* enemies.js owns hp/dead/knockback/stalker-release */
            var fsp = EMB.fx; /* beam-contact spark (agent-08 wiring, T-008) */
            if (fsp && typeof fsp.spark === "function") { try { fsp.spark(b.x, b.y); } catch (eSp) {} }
            b.pierce += 1;
            if (b.pierce > pierce) {
              bullets.splice(i, 1);
              break;
            }
          }
        }
      }

      /* ---- reaper: anything the beam dropped dies through one path ---- */
      for (var k = list.length - 1; k >= 0; k--) {
        var en = list[k];
        if (en.dead) {
          var fk = EMB.fx; /* juice: kill burst (agent-08 wiring, T-008) */
          if (fk && typeof fk.killBurst === "function") { try { fk.killBurst(en); } catch (eFx) {} }
          var uk = EMB.upgrades; /* nova card (agent-08 wiring, T-005) */
          if (uk && typeof uk.onKill === "function") { try { uk.onKill(en); } catch (eNv) {} }
          list.splice(k, 1);
          C.dropEmbers(en.x, en.y, en.emberDrop);
          st.bumpCombo();
          var mult = Math.min(COMBO_CAP, 1 + (st.combo - 1) * 0.25);
          st.addScore(Math.round(en.scoreValue * mult));
          var ak = audio();
          if (ak) { try { ak.play("kill", en.big ? "big" : "small"); } catch (e) {} }
        }
      }

      /* ---- ember pickups: scatter, magnet pull, collect at the wisp ---- */
      var magR = MAGNET_BASE * stat("magnetMul", 1);
      for (var p = pickups.length - 1; p >= 0; p--) {
        var pk = pickups[p];
        pk.t += dt;
        pk.vx *= Math.exp(-3 * dt);
        pk.vy *= Math.exp(-3 * dt);

        var px = P.x - pk.x, py = P.y - pk.y;
        var d2 = px * px + py * py;
        var dist = Math.sqrt(d2) || 1;
        if (dist < magR) {
          /* stronger pull the closer you are — feels magnetic, not teleporty */
          var pull = stat("magnetPull", 900);
          pk.vx += px / dist * pull * dt;
          pk.vy += py / dist * pull * dt;
        }
        if (dist < P.r + 12) {
          st.addEmbers(Math.max(1, Math.round(pk.v)));
          pickups.splice(p, 1);
          var ae = audio();
          if (ae) { try { ae.play("emberPop"); } catch (e2) {} }
          continue;
        }
        pk.x += pk.vx * dt;
        pk.y += pk.vy * dt;
      }
    },

    draw: function (ctx, t) {
      /* ember pickups first (below beams) — amber pulse */
      for (var p = 0; p < pickups.length; p++) {
        var pk = pickups[p];
        var pl = 0.6 + 0.4 * Math.sin(t * 6 + pk.x * 0.1);
        ctx.beginPath();
        ctx.arc(pk.x, pk.y, 3.5 + pl, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,180,80," + (0.75 + 0.25 * pl) + ")";
        ctx.shadowColor = "#ffb450";
        ctx.shadowBlur = 10;
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      /* pulses: white-hot head, cyan wake — beam radius from upgrade stats */
      var bw = 3.5;
      try {
        var s3 = EMB.upgrades && EMB.upgrades.stats ? EMB.upgrades.stats() : null;
        if (s3 && typeof s3.beamW === "number") bw = Math.min(9, s3.beamW);
      } catch (eBw) {}
      for (var i = 0; i < bullets.length; i++) {
        var b = bullets[i];
        var spd = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
        var nx = b.vx / spd, ny = b.vy / spd;
        ctx.strokeStyle = "rgba(110,231,255,0.55)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(b.x - nx * 14, b.y - ny * 14);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(b.x, b.y, bw, 0, Math.PI * 2);
        ctx.fillStyle = "#eafcff";
        ctx.shadowColor = "#6ee7ff";
        ctx.shadowBlur = 8;
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    }
  };

  EMB.combat = C;
})();