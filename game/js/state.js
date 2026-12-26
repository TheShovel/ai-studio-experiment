/* EMBERWATCH — js/state.js
 * Phase machine + run state. Owner: agent-05 (Core Engine), T-001.
 * Phases: menu | playing | paused | win | lose.
 * Owns the shared run numbers (score, wave, embers, combo, HP) that every
 * module reads and the Lead's QA probes through window.__gameState().
 * Exposes:
 *   EMB.state.phase / .score / .wave / ... — plain fields, live truth
 *   EMB.state.newGame()        -> reset all run state, phase = "playing"
 *   EMB.state.setState(p)      -> explicit phase change (audio side-effects)
 *   EMB.state.togglePause()
 *   EMB.state.win() / .lose()
 *   EMB.state.addScore(n) / .addEmbers(n) / .bumpCombo() / .resetCombo()
 *   EMB.state.snapshot()       -> JSON-serializable object (the __gameState body)
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var PHASES = ["menu", "playing", "paused", "win", "lose"];
  var MAX_WAVE = 10;

  function audio() {
    return EMB.audio && typeof EMB.audio.play === "function" ? EMB.audio : null;
  }

  var S = {
    phase: "menu",
    score: 0,
    wave: 1,
    flameHP: 100,
    flameMax: 100,
    playerHP: 60,
    playerMax: 60,
    embers: 0,
    combo: 0,
    comboTimer: 0, // seconds until combo decays (combat.js/fx.js may use)

    setState: function (p) {
      var a = audio();
      if (a) {
        try {
          if (p === "playing" || p === "paused") {
            /* the heartbeat is on while the Ember burns */
            a.pulse(true);
          } else if (p === "win" || p === "lose") {
            a.pulse(false);
          }
        } catch (e) {}
      }
      this.phase = p;
    },

    newGame: function () {
      this.score = 0;
      this.wave = 1;
      this.flameMax = 100;
      this.flameHP = 100;
      this.playerMax = 60;
      this.playerHP = 60;
      this.embers = 0;
      this.combo = 0;
      this.comboTimer = 0;
      /* let registered modules re-seed themselves (waves, enemies, upgrades…) */
      for (var m in EMB) {
        var mod = EMB[m];
        if (m !== "state" && m !== "input" && m !== "audio" && mod && typeof mod.reset === "function") {
          try { mod.reset(); } catch (e) {}
        }
      }
      this.setState("playing");
      var a = audio();
      if (a) { try { a.play("waveSting"); } catch (e) {} }
    },

    togglePause: function () {
      if (this.phase === "playing") this.setState("paused");
      else if (this.phase === "paused") this.setState("playing");
    },

    win: function () {
      var a = audio();
      if (a) { try { a.play("bossRoar"); } catch (e) {} }
      this.setState("win");
    },

    lose: function () {
      var a = audio();
      if (a) { try { a.play("playerThud"); } catch (e) {} }
      this.setState("lose");
    },

    addScore: function (n) { this.score += n; },
    addEmbers: function (n) { this.embers += n; },
    bumpCombo: function () { this.combo += 1; this.comboTimer = 2.5; },
    resetCombo: function () { this.combo = 0; this.comboTimer = 0; },

    /* The one truth object. Built live from module-owned fields when present —
     * never faked, always JSON-serializable. */
    snapshot: function () {
      var snap = {
        phase: this.phase,
        score: this.score,
        wave: this.wave,
        flameHP: this.flameHP,
        flameMax: this.flameMax,
        playerHP: this.playerHP,
        playerMax: this.playerMax,
        playerX: 0,
        playerY: 0,
        embers: this.embers,
        enemiesAlive: 0,
        draftActive: false,
        draftPicks: [],
        upgradesOwned: [],
        combo: this.combo
      };
      /* player position + dash window from the registered player module */
      var pl = EMB.player;
      if (pl && pl.x != null) { snap.playerX = Math.round(pl.x); snap.playerY = Math.round(pl.y); }
      if (pl && typeof pl.debug === "function") {
        var d = pl.debug();
        /* clamp the countdowns at zero — a negative iframes readout is noise, not truth */
        snap.dashCd = Math.max(0, Math.round(d.cd * 100) / 100);
        snap.dashCdMax = d.cdMax;
        snap.iframes = Math.max(0, Math.round(d.iframes * 100) / 100);
      }
      /* enemies count from the wave/enemies modules if registered */
      var en = EMB.enemies;
      if (en && typeof en.count === "function") snap.enemiesAlive = en.count();
      else if (Array.isArray(EMB.spawned)) snap.enemiesAlive = EMB.spawned.length;
      /* draft state from the upgrades module if registered */
      var up = EMB.upgrades;
      if (up) {
        snap.draftActive = !!up.active;
        snap.draftPicks = Array.isArray(up.picks) ? up.picks.slice() : [];
        snap.upgradesOwned = Array.isArray(up.owned) ? up.owned.slice() : [];
      }
      return snap;
    }
  };

  EMB.state = S;
  EMB.MAX_WAVE = MAX_WAVE;

  /* The debug/test hook required by the brief — truthful, always. */
  window.__gameState = function () { return S.snapshot(); };
})();