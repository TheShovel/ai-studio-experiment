/* EMBERWATCH — js/waves.js
 * Wave director + Umbra boss. Owner: agent-07 (Gameplay Coder — Enemies & Waves).
 * Consumes docs/BALANCE.md tables (§2 schedule, §2a boss phases) verbatim — no
 * magic constants inline; the numbers below ARE the table copies.
 *
 * Director machine per run:
 *   announce (2.2s banner) -> fight (trickle spawns + clear check)
 *     -> draft (waves 1-9; EMB.upgrades contract, auto-close fallback)
 *     -> next wave ... -> wave 10: boss announce -> fight -> WIN on Umbra death.
 *
 * Spawn trickle (BALANCE §2): enemies spread over the wave at
 * count/(trickleSec) per second; from `burst.window` seconds before trickle end,
 * the remaining `burst.frac` of enemies land as a pressure spike. Types are
 * interleaved round-robin so waves never spawn 8 wisps at once.
 *
 * Umbra boss: lives in EMB.enemies.list (so combat.js bullets hit it) but the
 * enemies sim skips steering for it — waves owns movement, summons, bolts and
 * lunge per the §2a pattern table. EMB.BOSS is the contract; phases gate on
 * REMAINING HP (2400 -> 1680 -> 960 -> 0).
 *
 * Exposed:
 *   EMB.WAVES   wave schedule table (§5 code contract)
 *   EMB.BOSS    boss pattern table (§2a contract)
 *   EMB.waves.update(dt) / .draw(ctx,t) / .reset() / .phase / .debug()
 * Draft contract for js/upgrades.js (agent-08): expose `.active` boolean and an
 * optional `open()`; the director calls open() once per draft, waits while
 * .active is true, or auto-closes after DRAFT_FALLBACK_SEC if no module.
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var W = EMB.loop ? EMB.loop.W : 1280;
  var H = EMB.loop ? EMB.loop.H : 720;
  var CX = W / 2, CY = H / 2;
  var FLAME_R = 40;

  /* ---- BALANCE.md §2 — wave schedule, waves 1-9 ---- */
  var WAVES = [
    { mix: [{ type: "shade", count: 12 }],                                              trickleSec: 30 },
    { mix: [{ type: "shade", count: 14 }, { type: "wisp", count: 4 }],                 trickleSec: 32 },
    { mix: [{ type: "shade", count: 12 }, { type: "husk", count: 2 }],                 trickleSec: 34 },
    { mix: [{ type: "shade", count: 14 }, { type: "wisp", count: 5 }, { type: "stalker", count: 2 }], trickleSec: 36 },
    { mix: [{ type: "shade", count: 16 }, { type: "husk", count: 2 }, { type: "stalker", count: 3 }], trickleSec: 38, burst: { frac: 0.3, window: 10 } },
    { mix: [{ type: "wisp", count: 14 }, { type: "husk", count: 3 }, { type: "shade", count: 8 }],   trickleSec: 40, burst: { frac: 0.3, window: 10 } },
    { mix: [{ type: "shade", count: 16 }, { type: "husk", count: 3 }, { type: "stalker", count: 3 }, { type: "wisp", count: 4 }], trickleSec: 42, burst: { frac: 0.3, window: 10 } },
    { mix: [{ type: "shade", count: 18 }, { type: "husk", count: 4 }, { type: "wisp", count: 8 }, { type: "stalker", count: 4 }], trickleSec: 46, burst: { frac: 0.3, window: 10 } },
    { mix: [{ type: "shade", count: 20 }, { type: "husk", count: 5 }, { type: "wisp", count: 7 }, { type: "stalker", count: 5 }], trickleSec: 48, burst: { frac: 0.3, window: 10 } }
  ];

  /* ---- BALANCE.md §2a — Umbra pattern table (agent-03) ---- */
  var BOSS = {
    hp: 2400,
    phases: [
      { gate: 1680, name: "WAKING DARK",
        summon: { type: "shade", count: 2, every: 6 } },
      { gate: 960, name: "ECLIPSE",
        summon: { type: "shade", count: 3, every: 6 },
        bolt: { every: 7, count: 5, dmg: 12, speed: 220, telegraph: 1.0 },
        lunge: { every: 10, range: 400, telegraph: 0.8, duration: 0.5, speed: 420, dmg: 26 } },
      { gate: 0, name: "UMBRA UNBOUND",
        enrageSpd: 55, stillUnder: 600,
        summon: { alternate: [{ type: "shade", count: 2 }, { type: "wisp", count: 1 }], every: 5 },
        bolt: { every: 1.5, count: 1, dmg: 12, speed: 220, spiralDeg: 24 },
        lunge: { every: 6, range: 400, telegraph: 0.8, duration: 0.5, speed: 420, dmg: 26 } }
    ]
  };

  var B = BOSS;             /* shorthand for the boss pattern table */
  var ORBIT_R = 240;        /* P1/P2 orbit radius (BALANCE §2a) */
  var DRAFT_FALLBACK_SEC = 3.0;  /* director-only fallback until js/upgrades.js lands */
  var BOSS_DEATH_SECONDS = 1.8;  /* death flourish before the win screen */

  function audio() {
    return EMB.audio && typeof EMB.audio.play === "function" ? EMB.audio : null;
  }

  /* director state (module-private; exposed via debug()) */
  var dir = { phase: "idle", t: 0, waveIdx: 0, queue: [], qi: 0, draftOpen: false, draftT: 0 };
  var boss = null;          /* live boss controller while wave 10 */

  var Wv = {
    reset: function () {
      dir.phase = "idle"; dir.t = 0; dir.waveIdx = 0;
      dir.queue.length = 0; dir.qi = 0;
      dir.draftOpen = false; dir.draftT = 0;
      bolts.length = 0;
      boss = null;
    },

    /* Build the interleaved spawn schedule for one wave. Returns a sorted list
     * of {t, type} events. Burst: last `burst.window` seconds carry the last
     * `frac` of enemies (BALANCE §2 note). */
    buildSchedule: function (wave) {
      var per = [];
      for (var i = 0; i < wave.mix.length; i++) {
        for (var c = 0; c < wave.mix[i].count; c++) per.push(wave.mix[i].type);
      }
      /* interleave types round-robin so e.g. wisps land between shades */
      var out = [], used = {};
      for (var k in wave.mix) if (wave.mix.hasOwnProperty(k)) used[wave.mix[k].type] = 0;
      while (out.length < per.length) {
        for (var i2 = 0; i2 < wave.mix.length && out.length < per.length; i2++) {
          var m = wave.mix[i2];
          if (used[m.type] < m.count) { out.push(m.type); used[m.type]++; }
        }
      }
      /* order the interleaved list, then split into trickle window + burst tail */
      var total = out.length;
      var tailStart = wave.trickleSec - (wave.burst ? wave.burst.window : 0);
      var burstN = wave.burst ? Math.round(total * wave.burst.frac) : 0;
      var trickleN = total - burstN;
      var evs = [];
      for (var i3 = 0; i3 < total; i3++) {
        var t = i3 < trickleN
          ? (trickleN > 1 ? (i3 / (trickleN - 1)) * tailStart : 0)
          : tailStart + ((i3 - trickleN + 1) / burstN) * wave.burst.window;
        evs.push({ t: t, type: out[i3] });
      }
      return evs.sort(function (a, b) { return a.t - b.t; });
    },

    startWave: function () {
      var st = EMB.state;
      var wave = WAVES[dir.waveIdx];
      if (st) st.wave = dir.waveIdx + 1; /* one source of truth for the wave # */
      dir.queue = (dir.waveIdx === 9) ? [] : this.buildSchedule(wave);
      dir.qi = 0;
      dir.t = 0;
      dir.phase = "announce";
      var a = audio();
      if (a) { try { a.play("waveSting"); } catch (e) {} }
    },

    /* entry: first wave of the run */
    begin: function () { this.startWave(); },

    nextWave: function (n) { /* public seam for upgrades.js / QA probes; n = jump to wave #n (T-013, agent-01) */
      if (typeof n === "number" && n >= 1) dir.waveIdx = Math.max(0, Math.min(9, n - 1));
      this.startWave();
    },

    spawnBoss: function () {
      /* T-020: does NOT touch dir.phase/dir.t — the announce→fight transition
       * already reset them. One banner (the wave-10 announce), then the fight
       * starts immediately; no second announce window = no frozen-boss free
       * damage phase. */
      var e = EMB.enemies.spawn("umbra", { x: CX, y: CY - ORBIT_R });
      boss = {
        e: e,
        phaseIdx: 0,
        ang: -Math.PI / 2,
        tSummon: BOSS.phases[0].summon.every,
        altFlip: false,
        tBolt: null, spiralAng: null,
        tLunge: (BOSS.phases[1].lunge || {}).every || 10,
        lungeState: "idle", lungeT: 0, ldx: 0, ldy: 0,
        contactCd: 0,
        dying: 0
      };
    },

    update: function (dt) {
      var st = EMB.state;
      if (!st || st.phase !== "playing") return;
      dir.t += dt;

      if (dir.phase === "idle") { dir.waveIdx = 0; this.startWave(); }

      /* ---- announce -> fight ---- */
      if (dir.phase === "announce") {
        if (dir.t >= 2.2) {
          dir.phase = "fight"; dir.t = 0;
          if (st.wave === 10 && !boss) this.spawnBoss();
        }
      }

      /* ---- fight: trickle spawns + clear check ---- */
      if (dir.phase === "fight") {
        while (dir.qi < dir.queue.length && dir.queue[dir.qi].t <= dir.t) {
          EMB.enemies.spawn(dir.queue[dir.qi].type);
          dir.qi++;
        }
        var clear = dir.qi >= dir.queue.length;
        if (clear) {
          var en = EMB.enemies;
          for (var i = 0; i < en.list.length; i++) {
            if (!en.list[i].dead && !(en.list[i].type === "umbra" && en.list[i] === (boss && boss.e))) { clear = false; break; }
          }
        }
        if (st.wave === 10) {
          /* boss wave never clears until Umbra dies */
          if (clear && boss) {
            if (boss.e.dead || boss.e.hp <= 0) {
              boss.dying += dt;
              if (boss.dying >= BOSS_DEATH_SECONDS) { st.win(); dir.phase = "idle"; }
            } else {
              this.updateBoss(dt);
            }
          }
        } else if (clear && en.count() === 0 && st.wave < 10) {
          /* wave cleared -> draft window (upgrades.js owns the picks) */
          dir.phase = "draft"; dir.t = 0; dir.draftT = 0;
          var up = EMB.upgrades;
          var canDraft = up && typeof up.open === "function";
          if (canDraft && !dir.draftOpen) {
            dir.draftOpen = true;  /* cleared again on draft close, see above */
            this.prevDraftActive = false;
            try { up.open(); } catch (e) {}
            if (!up.active) { /* open() is async: still give it a beat */ dir.t = -1.0; }
          }
        }
      }

      /* ---- draft wait ---- */
      if (dir.phase === "draft") {
        var u2 = EMB.upgrades;
        var waiting = u2 && typeof u2.active === "boolean" ? u2.active : false;
        if (!waiting) {
          this.dirDraftStart = true;
        }
        /* closes when: upgrades module says inactive (or never opened) and the
         * fallback timer ran out; then the index advances to the next wave.
         * Round-01 fix 1: a draft that was open and is now closed (a real pick)
         * advances IMMEDIATELY instead of idling the 3s fallback, and the
         * draftOpen latch is released here so every cleared wave re-opens. */
        var wasActive = this.prevDraftActive === true;
        this.prevDraftActive = waiting;
        var closedAfterPick = wasActive && !waiting;
        if (this.dirDraftStart && (dir.t >= DRAFT_FALLBACK_SEC || closedAfterPick)) {
          this.dirDraftStart = false;
          this.prevDraftActive = false;
          dir.draftOpen = false;   /* release the latch for the next clear */
          dir.waveIdx++;           /* draft belongs to the wave that just cleared */
          this.startWave();
        }
      }
    },

    updateBoss: function (dt) {
      var st = EMB.state;
      var P = EMB.player;
      var b = boss, e = b.e;
      var ph = B.phases[b.phaseIdx];
      var en = e.def; /* umbra roster row: hp/spd/r/flameDps/pdmg */

      /* phase gate on remaining HP (BALANCE §2a) */
      var want = 0;
      for (var i = 0; i < BOSS.phases.length; i++) {
        if (e.hp > BOSS.phases[i].gate) { want = i; break; }
      }
      if (want !== b.phaseIdx) {
        var wasPhase = b.phaseIdx; b.phaseIdx = want; ph = B.phases[want];
        /* BALANCE §2b: gate-cross flashes the phase name — names live only in BOSS.phases */
        b.nameFlash = { name: B.phases[want].name, t: 1.6 };
        /* audio: deep roar on each gate cross (audio.js throttles per voice; win
         * reuses the same voice via state.win()). Only the phase-2 drop gets it —
         * phase 0→1 is the initial spawn moment and already roars through banner. */
        if (want === 1 || wasPhase !== 0) {
          var a = EMB.audio;
          if (a) { try { a.play("bossRoar"); } catch (err) {} }
        }
      }
      if (b.nameFlash && (b.nameFlash.t -= dt) <= 0) b.nameFlash = null;

      /* ---- movement: orbit, or stand still in the final stretch ---- */
      var spd = (ph.enrageSpd ? ph.enrageSpd : en.spd);
      if (!(ph.stillUnder && e.hp < ph.stillUnder)) {
        b.ang += (spd / ORBIT_R) * dt;
        e.x = CX + Math.cos(b.ang) * ORBIT_R;
        e.y = CY + Math.sin(b.ang) * ORBIT_R;
      }

      /* ---- summons ---- */
      if (ph.summon) {
        b.tSummon -= dt;
        if (b.tSummon <= 0) {
          b.tSummon += ph.summon.every;
          var s = ph.summon;
          if (s.alternate) { s = s.alternate[b.altFlip ? 1 : 0]; b.altFlip = !b.altFlip; }
          for (var c = 0; c < s.count; c++) EMB.enemies.spawn(s.type);
        }
      }

      /* ---- Umbra Bolt ---- */
      if (ph.bolt) {
        if (b.tBolt === null) { b.tBolt = ph.bolt.every - ph.bolt.telegraph; b.boltWindup = 0; }
        else if (b.tBolt > 0) { b.tBolt -= dt; }
        else {
          var n = ph.bolt.count || 1;
          for (var bi = 0; bi < n; bi++) {
            var ang;
            if (ph.bolt.spiralDeg) {
              /* P3 spiral: one bolt per volley, rotating a fixed step each shot */
              if (b.spiralAng === null) b.spiralAng = Math.atan2(CY - e.y, CX - e.x);
              ang = b.spiralAng;
              b.spiralAng += ph.bolt.spiralDeg * Math.PI / 180;
            } else {
              /* P2 fan: 5 bolts spread toward the flame */
              ang = Math.atan2(CY - e.y, CX - e.x) + (bi - (n - 1) / 2) * 0.22;
            }
            bolts.push({ x: e.x, y: e.y, vx: Math.cos(ang) * ph.bolt.speed, vy: Math.sin(ang) * ph.bolt.speed, r: 9, dmg: ph.bolt.dmg, life: 6 });
          }
          b.tBolt = ph.bolt.every;
        }
      }

      /* ---- Grab Lunge at the player (P2/P3) ---- */
      if (ph.lunge && P) {
        if (b.lungeState === "idle") {
          b.tLunge -= dt;
          var pdx = P.x - e.x, pdy = P.y - e.y;
          if (b.tLunge <= 0 && pdx * pdx + pdy * pdy < ph.lunge.range * ph.lunge.range) {
            b.lungeState = "telegraph"; b.lungeT = ph.lunge.telegraph;
            var tl = Math.sqrt(pdx * pdx + pdy * pdy) || 1;
            b.ldx = pdx / tl; b.ldy = pdy / tl; /* locked at telegraph start — no tracking */
          }
        } else if (b.lungeState === "telegraph") {
          b.lungeT -= dt;
          if (b.lungeT <= 0) { b.lungeState = "lunge"; b.lungeT = ph.lunge.duration; }
        } else if (b.lungeState === "lunge") {
          b.lungeT -= dt;
          e.x += b.ldx * ph.lunge.speed * dt;
          e.y += b.ldy * ph.lunge.speed * dt;
          var hdx = e.x - P.x, hdy = e.y - P.y;
          var hr = e.r + (P.r || 12);
          if (hdx * hdx + hdy * hdy < hr * hr) {
            P.hurt(ph.lunge.dmg);
            var kl = Math.sqrt(hdx * hdx + hdy * hdy) || 1;
            P.vx += hdx / kl * 320; P.vy += hdy / kl * 320; /* knockback push, not an attach */
          }
          if (b.lungeT <= 0) { b.lungeState = "idle"; b.tLunge = ph.lunge.every; }
        }
      }

      /* ---- contact: flame drain per second + player touch on 0.6s cd ---- */
      b.contactCd -= dt;
      var fdx = e.x - CX, fdy = e.y - CY;
      if (fdx * fdx + fdy * fdy < (FLAME_R + e.r) * (FLAME_R + e.r)) st.flameHP -= en.flameDps * dt;
      if (P && b.contactCd <= 0) {
        var cdx = e.x - P.x, cdy = e.y - P.y;
        var cr = e.r + (P.r || 12);
        if (cdx * cdx + cdy * cdy < cr * cr) { b.contactCd = 0.6; P.hurt(en.pdmg); }
      }

      /* ---- bolts: travel, hit the player, expire ---- */
      for (var bi2 = bolts.length - 1; bi2 >= 0; bi2--) {
        var bo = bolts[bi2];
        bo.x += bo.vx * dt; bo.y += bo.vy * dt;
        bo.life -= dt;
        if (bo.life <= 0 || bo.x < -30 || bo.x > W + 30 || bo.y < -30 || bo.y > H + 30) { bolts.splice(bi2, 1); continue; }
        if (P) {
          var bd = bo.x - P.x, bd2 = bo.y - P.y;
          var br = bo.r + (P.r || 12);
          if (bd * bd + bd2 * bd2 < br * br) { P.hurt(bo.dmg); bolts.splice(bi2, 1); }
        }
      }
    },

    phase: function () { return dir.phase; },

    debug: function () {
      return {
        phase: dir.phase, wave: (dir.waveIdx + 1), t: Math.round(dir.t * 100) / 100,
        queueLen: dir.queue.length, spawned: dir.qi,
        boss: boss ? { hp: Math.round(boss.e.hp), phaseIdx: boss.phaseIdx, lunge: boss.lungeState } : null
      };
    },

    draw: function (ctx, t) {
      /* T-028: terminal phases belong to the veil. The win/lose screens paint a
       * semi-transparent backdrop over everything, so an in-flight 1.6s phase
       * flash or announce banner would bleed THROUGH it behind the win screen.
       * drawHUD already guards this (T-022); waves' overlays need their own. */
      var ended = EMB.state.phase === "win" || EMB.state.phase === "lose";
      /* wave announce banner during the announce phase */
      if (!ended && dir.phase === "announce") {
        var fade = Math.min(1, dir.t / 0.4, (2.2 - dir.t) / 0.4);
        ctx.save();
        ctx.textAlign = "center";
        ctx.font = "bold 56px 'Segoe UI', Arial, sans-serif";
        ctx.fillStyle = "rgba(232,226,216," + (0.85 * Math.max(0, fade)) + ")";
        var label = EMB.state.wave === 10 ? "THE UMBRA WAKES" : "WAVE " + (dir.waveIdx + 1);
        ctx.fillText(label, CX, CY - 190);
        if (EMB.state.wave === 10) {
          ctx.font = "20px Consolas, monospace";
          ctx.fillStyle = "rgba(154,145,184," + Math.max(0, fade) + ")";
          ctx.fillText("the flame still burns. come take it.", CX, CY - 152); /* §2b: flavor, not a spec list */
        }
        ctx.restore();
      }

      /* §2b: phase-transition flash — under the HP bar, 1.6s in-hold-out fade */
      if (!ended && boss && boss.nameFlash) {
        var nf = boss.nameFlash;
        var na = nf.t < 0.4 ? nf.t / 0.4 : (nf.t > 1.25 ? (1.6 - nf.t) / 0.35 : 1);
        ctx.save();
        ctx.textAlign = "center";
        ctx.font = "bold 28px 'Segoe UI', Arial, sans-serif";
        ctx.fillStyle = "rgba(255,92,168," + (0.9 * Math.max(0, na)).toFixed(3) + ")";
        ctx.fillText("— " + nf.name + " —", CX, 78);
        ctx.restore();
      }

      /* boss body: dark mass, phase-tinted rim, bolt telegraph ring */
      if (boss) {
        var e = boss.e;
        var hue = ["#241a3e", "#3a2050", "#4a1638"][boss.phaseIdx] || "#241a3e";
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r + 3 * Math.sin(t * 5), 0, Math.PI * 2);
        ctx.fillStyle = boss.e.flash > 0 ? "#ffffff" : hue;
        ctx.shadowColor = ["#6c4fa8", "#a06cff", "#ff5ca8"][boss.phaseIdx] || "#6c4fa8";
        ctx.shadowBlur = 30;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(234,252,255,0.5)";
        ctx.lineWidth = 2;
        ctx.stroke();
        /* eye core — dims as HP falls */
        /* hp fraction for the eye-core dimming: maxHp is truth (exactly 2400
         * per spawn), BOSS_HP_REF kept as fallback. No more NaN rgba. */
        var ref = e.maxHp || EMB.BOSS_HP_REF || 2400;
        var frac = Math.max(0, e.hp / ref);
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255," + Math.round(140 + 80 * frac) + "," + Math.round(160 * frac + 40) + "," + (0.55 + 0.4 * frac) + ")";
        ctx.fill();

        /* bolt telegraph: swelling violet ring before every fan */
        if (boss.tBolt !== null && boss.tBolt > 0) {
          var ph = B.phases[boss.phaseIdx];
          var k = 1 - Math.min(1, boss.tBolt / (ph.bolt ? ph.bolt.telegraph : 1));
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r + 26 * (0.3 + 0.7 * k), 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(160,108,255," + (0.25 + 0.5 * k) + ")";
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }

      /* bolts */
      for (var i = 0; i < bolts.length; i++) {
        var bo = bolts[i];
        ctx.beginPath();
        ctx.arc(bo.x, bo.y, bo.r, 0, Math.PI * 2);
        ctx.fillStyle = "#c8b4ff";
        ctx.shadowColor = "#a06cff";
        ctx.shadowBlur = 14;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      /* lunge telegraph line */
      if (boss && boss.lungeState === "telegraph") {
        ctx.beginPath();
        ctx.moveTo(boss.e.x, boss.e.y);
        ctx.lineTo(boss.e.x + boss.ldx * 420, boss.e.y + boss.ldy * 420);
        ctx.strokeStyle = "rgba(160,108,255,0.35)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  };

  var bolts = []; /* Umbra Bolt projectiles (P2/P3) — declared after Wv uses it;
                   function-scope hoisting makes this safe, but keep the reads
                   inside updateBoss/draw only. */

  Wv.reset();
  EMB.WAVES = WAVES;
  EMB.BOSS = BOSS;
  EMB.waves = Wv;
})();