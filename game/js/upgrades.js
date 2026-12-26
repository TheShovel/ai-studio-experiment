/* EMBERWATCH — js/upgrades.js
 * Ember economy + 1-of-3 upgrade draft. Owner: agent-08 (Gameplay Coder —
 * Upgrades, HUD & Juice), T-005 + the passive effects of cards 6/7/8.
 *
 * Draft contract (js/waves.js director): on every cleared wave 1-9 it calls
 * EMB.upgrades.open() once and waits while `.active` is true; when a pick closes
 * the draft, the director's fallback timer advances to the next wave.
 *
 * Stat contract: combat.js reads stats().rateMul/dmgMul/shots/pierce/magnetMul/
 * beamW; player.js reads stats().dashCd. Base table in BALANCE §0 (40 DPS).
 * Levels are re-derived every call — no mutable stat state, only `levels`.
 *
 * Cards 6-8 own their effects here: flame regen ticks in update(), the satellite
 * ember orbit-collides against EMB.enemies.list, and the nova triggers from the
 * combat.js kill reaper via onKill(). Numbers are provisional until agent-01's
 * T-006 upgrade math lands in BALANCE §3 — re-tune against that table.
 *
 * Exposed:
 *   EMB.upgrades.active / .picks / .owned  (snapshot reads these for QA)
 *   EMB.upgrades.open() / .choose(idx) / .update(dt) / .draw(ctx,w,h,t)
 *   EMB.upgrades.stats() / .reset() / .onKill(en) / .debug()
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  /* ---- the 8-card pool (PLAN.md upgrades list) ---- */
  var POOL = [
    /* prices[rated BALANCE §3, v2]: L1/L2/L3 — one pick per wave is the sink */
    { id: "lance", name: "SIEGE LANCE", lines: ["+1 pierce, heavier beam", "Wide lance punches through the swarm."],
      max: 2, prices: [20, 35] },
    { id: "quicken", name: "QUICKENING", lines: ["+25% fire rate per level"], max: 3, prices: [18, 30, 45] },
    { id: "split", name: "SPLIT VOLLEY", lines: ["+1 projectile per level"], max: 2, prices: [25, 45] },
    { id: "ghoststep", name: "GHOST STEP", lines: ["-28% dash cooldown per level"], max: 2, prices: [18, 30] },
    { id: "call", name: "EMBER CALL", lines: ["+80% ember magnet radius"], max: 2, prices: [15, 25] },
    { id: "hearth", name: "HEARTH MEND", lines: ["The Ember regains 1.5 HP/s per level"], max: 3, prices: [15, 25, 40] },
    { id: "satellite", name: "SATELLITE EMBER", lines: ["An ember beam orbits the Ember,", "burning anything that hugs it"], max: 2, prices: [30, 45] },
    { id: "nova", name: "DEATHBLOOM", lines: ["Kills detonate: 10 dmg burst near you per level"], max: 2, prices: [25, 40] }
  ];

  var D = {
    active: false, sel: 0, offers: [], t: 0,
    n: 0, free: true,              /* draft counter; draft #1 is free (BALANCE §3) */
    novaCd: 0, orbitCds: null
  };
  var LVL = {}; /* id -> levels taken */

  function lvl(id) { return LVL[id] || 0; }

  function audio() {
    return EMB.audio && typeof EMB.audio.play === "function" ? EMB.audio : null;
  }
  function fx() { return EMB.fx && typeof EMB.fx.burst === "function" ? EMB.fx : null; }
  function input() { return EMB.input || null; }
  function st() { return EMB.state || null; }

  /* ---- derived stats (consumed by combat.js / player.js) ---- */
  function stats() {
    var lance = lvl("lance"), quicken = lvl("quicken"), split = lvl("split"),
        ghost = lvl("ghoststep"), call = lvl("call");
    return {
      pierce: lance,                                    /* beam pierce +1/level   */
      beamW: 3.5 + lance * 1.6,                        /* draw radius, px         */
      rateMul: Math.pow(1.25, quicken),                /* 5 -> 6.25 -> 7.81 ...   */
      shots: 1 + split,
      magnetMul: 1 + call * 0.8,
      dashCd: Math.round(1.5 * Math.pow(0.72, ghost) * 100) / 100 /* 1.5 -> 1.08 -> 0.78 */
    };
  }

  /* ---- draft flow ---- */

  function offerThree() {
    var avail = [], i;
    for (i = 0; i < POOL.length; i++) if (lvl(POOL[i].id) < POOL[i].max) avail.push(POOL[i]);
    /* shuffle the eligible pool, take 3 distinct; pad with leftovers if the
     * late game maxed everything out so the draft never dead-ends */
    for (i = avail.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = avail[i]; avail[i] = avail[j]; avail[j] = tmp;
    }
    if (avail.length < 3) {
      for (i = 0; i < POOL.length && avail.length < 3; i++) {
        if (avail.indexOf(POOL[i]) === -1) avail.push(POOL[i]);
      }
    }
    return avail.slice(0, 3);
  }

  var U = {
    active: false, picks: [], owned: [],

    stats: stats,

    reset: function () {
      LVL = {};
      D.active = false; D.sel = 0; D.offers = []; D.t = 0;
      D.n = 0; D.free = true; D.deny = 0;
      D.novaCd = 0; D.orbitCds = null;
      this.picks = []; this.owned = [];
    },

    open: function () {
      if (D.active) return;
      D.n++;
      D.free = D.n === 1; /* the draft after wave 1 is free, then everything costs */
      var list = offerThree();
      if (!D.free) {
        var s0 = st(), banked = s0 ? (s0.embers || 0) : 0, any = false;
        for (var i2 = 0; i2 < list.length; i2++) {
          var c2 = list[i2];
          if ((c2.prices[lvl(c2.id)] || 0) <= banked) { any = true; break; }
        }
        /* affordability rule (BALANCE §3): nothing payable -> free Scavenge instead */
        if (!any) {
          list = [{ id: "scavenge", name: "SCAVENGE SUPPLIES",
                   lines: ["Nothing to buy — rake the ash:", "+20 embers, no sigil taken."] }];
        }
      }
      this.picks = list;
      D.offers = this.picks.slice();
      D.sel = 0; D.t = 0; D.active = true; this.active = true;
      var a = audio();
      if (a) { try { a.play("draftChime"); } catch (e) {} }
    },

    choose: function (idx) {
      if (!D.active || !this.picks.length) return;
      idx = Math.max(0, Math.min(this.picks.length - 1, idx));
      var card = D.offers[idx];
      if (!card) return;
      var s2 = st();
      if (card.id === "scavenge") {
        if (s2) s2.addEmbers(20);
      } else {
        /* BALANCE §3 price rule: cost(level); free on the first draft; gate-checked
         * here too so a keyboard-mash pick can never overdraw the bank */
        var price = D.free ? 0 : (card.prices[lvl(card.id)] || 0);
        if (s2 && s2.embers < price) {
          /* T-021: a locked pick must SAY so — deny flash + low thud, not silence */
          D.deny = 0.9;
          var ad = audio();
          if (ad) { try { ad.play("playerThud"); } catch (e4) {} }
          return;
        }
        if (s2) s2.addEmbers(-price);
      }
      if (card.id !== "scavenge") {
        LVL[card.id] = lvl(card.id) + 1;
        this.owned.push(card.id);
      }
      this.active = false; D.active = false;
      var a2 = audio();
      if (a2) { try { a2.play("cardPick"); } catch (e) {} }
      var f = fx(), s = st();
      if (f && s) { try { f.burst(s.playerX, s.playerY, "#ffb450", 12, 1.2); } catch (e3) {} }
    },

    update: function (dt) {
      var s = st();
      if (!s || s.phase !== "playing") return;
      D.t += dt;
      D.novaCd = Math.max(0, D.novaCd - dt);
      D.deny = Math.max(0, (D.deny || 0) - dt);

      /* ---- draft keyboard nav ---- */
      if (D.active) {
        var I = input();
        if (I) {
          var left = I.pressed("ArrowLeft") || I.pressed("KeyA");
          var right = I.pressed("ArrowRight") || I.pressed("KeyD");
          var pick = I.pressed("Enter") || I.pressed("NumpadEnter") || I.pressed("Space");
          if (left) { D.sel = (D.sel + this.picks.length - 1) % this.picks.length; }
          else if (right) { D.sel = (D.sel + 1) % this.picks.length; }
          else if (pick) this.choose(D.sel);
        }
        return; /* draft overlay owns the frame — passives idle while picking */
      }

      /* ---- flame regen (card 6: HEARTH MEND) ---- */
      var mend = lvl("hearth");
      if (mend > 0 && s.flameHP < s.flameMax) {
        s.flameHP = Math.min(s.flameMax, s.flameHP + mend * 1.5 * dt);
      }

      /* ---- satellite ember (card 7): orbiting damage beam ---- */
      var sat = lvl("satellite");
      if (sat > 0) {
        var list = EMB.enemies && Array.isArray(EMB.enemies.list) ? EMB.enemies.list : [];
        if (!D.orbitCds || D.orbitCds.length !== sat) {
          D.orbitCds = [];
          for (var i = 0; i < sat; i++) D.orbitCds.push(0);
        }
        var ang = D.t * 2.1;
        for (var k = 0; k < sat; k++) {
          D.orbitCds[k] = Math.max(0, D.orbitCds[k] - dt);
          if (D.orbitCds[k] > 0) continue;
          var a2 = ang + (k * Math.PI * 2) / sat;
          var ox = EMB.loop.CX + Math.cos(a2) * 150, oy = EMB.loop.CY + Math.sin(a2) * 150;
          for (var j = 0; j < list.length; j++) {
            var e = list[j];
            if (e.dead) continue;
            var dx = e.x - ox, dy = e.y - oy, rr = e.r + 16;
            if (dx * dx + dy * dy < rr * rr) {
              e.hit(8 + sat * 3);
              D.orbitCds[k] = 0.35; /* per-orbiter rehit cooldown */
              break;
            }
          }
        }
      }
    },

    /* ---- nova (card 8): combat.js kill reaper calls this per kill ---- */
    onKill: function (en) {
      var lv = lvl("nova");
      if (lv <= 0 || D.novaCd > 0) return;
      D.novaCd = 0.25;
      var list = EMB.enemies && Array.isArray(EMB.enemies.list) ? EMB.enemies.list : [];
      var R = 100 + lv * 25, dmg = 10 * lv;
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (e.dead || e === en) continue;
        var dx = e.x - en.x, dy = e.y - en.y;
        if (dx * dx + dy * dy < R * R) e.hit(dmg);
      }
      var f = fx();
      if (f) { try { f.burst(en.x, en.y, "#ff8c4a", 10 + lv * 5, 1.6); } catch (e2) {} }
    },

    debug: function () {
      return { n: D.n, free: D.free, active: D.active, sel: D.sel, t: Math.round(D.t * 100) / 100,
               offers: D.offers.map(function (c) { return c.id; }), levels: LVL };
    },

    /* ---- draft overlay draw (game.js calls after the HUD) ---- */
    draw: function (ctx, w, h, t) {
      if (!D.active || !this.picks.length) return;
      var P = (EMB.ui && EMB.ui.palette) || {};
      var amber = P.uiAmber || "#ffb450", dim = P.textDim || "#9a91b8";
      var text = P.text || "#e8e2d8", violet = P.uiViolet || "#9a6cff";

      ctx.fillStyle = "rgba(5,4,12,0.78)";
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center";
      ctx.font = "bold 30px 'Segoe UI', Arial, sans-serif";
      ctx.fillStyle = amber;
      ctx.fillText("WAVE CLEARED — CHOOSE A SIGIL", w / 2, 128);
      ctx.font = "14px 'Segoe UI', Arial, sans-serif";
      ctx.fillStyle = dim;
      ctx.fillText("\u25C6 " + st().embers + " embers banked \u2014 one sigil per wave", w / 2, 158);

      var cw = 330, chh = 190, gap = 34;
      /* T-021: centre by the ACTUAL offer count — a lone Scavenge used to sit at
       * the first of three slots instead of dead centre */
      var n = D.offers.length;
      var x0 = (w - (cw * n + gap * (n - 1))) / 2, y0 = 210;
      for (var i = 0; i < D.offers.length; i++) {
        var c = D.offers[i], x = x0 + i * (cw + gap);
        var sel = i === D.sel;
        ctx.fillStyle = sel ? "rgba(14,10,26,0.95)" : "rgba(9,7,20,0.85)";
        ctx.fillRect(x, y0, cw, chh);
        ctx.strokeStyle = sel ? amber : "rgba(154,145,184,0.35)";
        ctx.lineWidth = sel ? 3 : 1;
        if (sel) { ctx.shadowColor = amber; ctx.shadowBlur = 18; }
        ctx.strokeRect(x + 0.5, y0 + 0.5, cw - 1, chh - 1);
        ctx.shadowBlur = 0;

        /* card title */
        ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
        ctx.fillStyle = sel ? text : dim;
        ctx.fillText(c.name, x + cw / 2, y0 + 44);

        /* level pips: taken / max (scavenge has no levels) */
        var lv = lvl(c.id);
        if (c.max) {
          var pips = "LEVEL " + (lv + 1) + " OF " + c.max;
          ctx.font = "13px Consolas, monospace";
          ctx.fillStyle = sel ? violet : dim;
          ctx.fillText(pips, x + cw / 2, y0 + 72);
        }

        /* price line (BALANCE §3): free draft, cost, or can't-afford marker */
        var isS = c.id === "scavenge";
        var price = D.free ? 0 : (c.prices && c.prices[lv] != null ? c.prices[lv] : 0);
        ctx.font = "bold 15px Consolas, monospace";
        if (isS) {
          ctx.fillStyle = violet;
          ctx.fillText("+20 EMBERS", x + cw / 2, y0 + 72);
        } else if (D.free) {
          ctx.fillStyle = amber;
          ctx.fillText("FREE — FIRST DRAFT", x + cw / 2, y0 + 94);
        } else {
          var banked2 = st() ? (st().embers || 0) : 0;
          ctx.fillStyle = price <= banked2 ? amber : "#ff5a5a";
          ctx.fillText((price <= banked2 ? "" : "✕ ") + "COST " + price, x + cw / 2, y0 + 94);
        }

        /* description lines */
        ctx.font = "15px 'Segoe UI', Arial, sans-serif";
        ctx.fillStyle = sel ? text : dim;
        for (var li = 0; li < c.lines.length; li++) {
          ctx.fillText(c.lines[li], x + cw / 2, y0 + 116 + li * 24);
        }

        /* selection chevron bob */
        if (sel) {
          var bob = Math.sin(t * 5) * 4;
          ctx.fillStyle = amber;
          ctx.font = "bold 22px 'Segoe UI', Arial, sans-serif";
          ctx.fillText("\u25BC", x + cw / 2, y0 - 12 + bob);
        }
      }

      /* T-021 deny flash: a locked pick says "not enough embers" instead of dying silent */
      if (D.deny > 0) {
        var dA = Math.min(1, D.deny / 0.9);
        ctx.font = "bold 16px Consolas, monospace";
        ctx.fillStyle = "rgba(255,90,90," + (0.35 + 0.65 * dA).toFixed(2) + ")";
        ctx.fillText("\u2715 NOT ENOUGH EMBERS", w / 2, y0 - 40);
      }

      /* footer hint */
      ctx.font = "14px Consolas, monospace";
      ctx.fillStyle = dim;
      ctx.fillText("\u2190 \u2192 move   \u2022   ENTER or SPACE to pick", w / 2, y0 + chh + 56);
      ctx.textAlign = "left";
    }
  };

  /* keep .active/.picks mirrored for the director and the QA snapshot */
  var _open = U.open, _choose = U.choose;
  U.open = function () { _open.call(this); };
  U.choose = function (i) { _choose.call(this, i); };

  EMB.upgrades = U;
})();