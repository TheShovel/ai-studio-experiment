/* EMBERWATCH — js/game.js
 * Engine: canvas bootstrap + fixed-timestep rAF loop + phase dispatch. Owner:
 * agent-05 (Core Engine), T-001. Loaded last (defer order in index.html).
 * Draw order per PLAN.md: arena -> flame -> vignette -> entities -> HUD -> screen.
 * Duck-types module calls (player/combat/enemies/waves/upgrades) so the skeleton
 * boots before those modules exist, and a provisional wisp dot proves M0
 * ("phases flip via real keys; the dot moves") until js/player.js lands.
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var W = 1280, H = 720;
  var STEP = 1 / 60;          // fixed simulation step
  var MAX_FRAME = 0.25;       // clamp long frames (tab blur) so we don't spiral
  var CX = W / 2, CY = H / 2; // the Ember sits dead center

  var canvas = document.getElementById("game");
  canvas.width = W;
  canvas.height = H;
  var ctx = canvas.getContext("2d");
  ctx.textBaseline = "alphabetic";

  /* provisional wisp: used only while EMB.player is absent (M0 proof) */
  var dot = { x: CX, y: CY + 120, vx: 0, vy: 0 };

  var ui = EMB.ui;
  var state = EMB.state;
  var input = EMB.input;

  function audio() {
    return EMB.audio && typeof EMB.audio.play === "function" ? EMB.audio : null;
  }

  /* ---------------- per-phase input (menus + pause) ---------------- */

  function handleInput(dt) {
    var ph = state.phase;

    if (ph === "menu") {
      if (input.pressed("Enter") || input.pressed("NumpadEnter")) state.newGame();
      return;
    }
    if (ph === "win" || ph === "lose") {
      if (input.pressed("Enter") || input.pressed("NumpadEnter") || input.pressed("KeyR")) {
        state.newGame();
      }
      return;
    }
    /* playing or paused: P/Esc toggles pause in both */
    if (input.pressed("KeyP") || input.pressed("Escape")) {
      state.togglePause();
      var a = audio();
      if (a) { try { a.play("draftChime"); } catch (e) {} }
    }
  }

  /* ---------------- simulation ---------------- */

  function update(dt) {
    handleInput(dt);
    if (state.phase === "paused" || state.phase === "menu") return; // menus/pause are still frames

    var a = audio();
    if (a && a.heartbeat) {
      try { a.heartbeat(state.flameMax > 0 ? state.flameHP / state.flameMax : 1); } catch (e) {}
    }

    /* combo decay lives here so every module can bump it and one place drains it */
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0 && state.combo > 0) state.resetCombo();
    }

    /* Module updates, in the order the sim consumes them. Each is duck-typed:
     * register EMB.player / .combat / .enemies / .waves / .upgrades and they run. */
    var mods = [
      ["player", dt],
      ["combat", dt],
      ["enemies", dt],
      ["waves", dt],
      ["upgrades", dt],
      ["fx", dt]
    ];
    for (var i = 0; i < mods.length; i++) {
      var m = EMB[mods[i][0]];
      if (m && typeof m.update === "function") {
        try { m.update(mods[i][1], dt); } catch (e) {}
      }
    }

    /* provisional wisp — only until js/player.js ships (M0 acceptance: the dot moves) */
    if (!EMB.player) {
      var mx = input.moveX(), my = input.moveY();
      var inv = mx && my ? 1 / Math.SQRT2 : 1;
      dot.vx += (mx * inv - dot.vx) * 0.15;
      dot.vy += (my * inv - dot.vy) * 0.15;
      dot.x = Math.max(20, Math.min(W - 20, dot.x + dot.vx * 380 * dt));
      dot.y = Math.max(20, Math.min(H - 20, dot.y + dot.vy * 380 * dt));
      state.playerHP = state.playerMax; // nothing damages the dot yet
    }

    /* flame death / player death close the run (modules may also call lose()) */
    if (state.phase === "playing") {
      if (state.flameHP <= 0) state.lose();
      else if (state.playerHP <= 0) state.lose();
    }
  }

  /* ---------------- rendering ---------------- */

  function drawWispProvisional(t) {
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, 11, 0, Math.PI * 2);
    ctx.fillStyle = "#6ee7ff";
    ctx.shadowColor = "#6ee7ff";
    ctx.shadowBlur = 18;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(232,226,216,0.7)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function render(t) {
    var ph = state.phase;
    var hpFrac = state.flameMax > 0 ? Math.max(0, state.flameHP / state.flameMax) : 1;

    /* arena -> flame -> vignette always (menu keeps the flame breathing) */
    ui.drawArena(ctx, W, H, t);
    ui.drawFlame(ctx, CX, CY, 46 + hpFrac * 26, 0.35 + 0.65 * hpFrac, t);
    ui.drawVignette(ctx, W, H, ph === "menu" ? 0.85 : hpFrac);

    if (ph !== "menu") {
      /* entities (rim-lit against the glow behind), shaken as a group */
      var shx = EMB.fx && typeof EMB.fx.offset === "function" ? EMB.fx.offset() : { x: 0, y: 0 };
      ctx.save();
      ctx.translate(shx.x, shx.y);
      var drew = false;
      if (EMB.player && typeof EMB.player.draw === "function") {
        try { EMB.player.draw(ctx, t); drew = true; } catch (e) {}
      }
      if (!drew) drawWispProvisional(t);

      /* waves last: draws the Umbra boss + bolts over the swarm (agent-07) */
      var entMods = ["combat", "enemies", "waves"];
      for (var i = 0; i < entMods.length; i++) {
        var m = EMB[entMods[i]];
        if (m && typeof m.draw === "function") { try { m.draw(ctx, t); } catch (e) {} }
      }

      ctx.restore();
      ui.drawHUD(ctx, W, H, state.snapshot());

      /* draft overlay (upgrades.js) paints above the HUD while a draft is open */
      if (EMB.upgrades && typeof EMB.upgrades.draw === "function") {
        try { EMB.upgrades.draw(ctx, W, H, t); } catch (eDraft) {}
      }
    }

    if (ph === "menu") {
      ui.drawScreen(ctx, W, H, t, {
        kind: "menu",
        title: "EMBERWATCH",
        premise: "The last Ember burns at the arena\u2019s heart. Survive ten waves, wisp.",
        prompt: "PRESS ENTER TO LIGHT THE EMBER"
      });
    } else if (ph === "win") {
      ui.drawScreen(ctx, W, H, t, {
        kind: "win",
        accent: ui.palette.uiAmber,
        title: "THE DARK RECEDES",
        premise: "Ten waves broken. The Umbra fell and the Ember still burns.",
        prompt: "PRESS ENTER TO RUN IT BACK",
        wave: state.wave, score: state.score
      });
    } else if (ph === "lose") {
      ui.drawScreen(ctx, W, H, t, {
        kind: "lose",
        accent: ui.palette.uiViolet,
        title: "THE EMBER GOES OUT",
        premise: "The shadows swallowed the light. The wisp will try again.",
        prompt: "PRESS ENTER OR R TO REKINDLE",
        wave: state.wave, score: state.score
      });
    }

    if (ph === "paused") {
      ctx.fillStyle = "rgba(5,4,12,0.6)";
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center";
      ctx.font = "bold 44px 'Segoe UI', Arial, sans-serif";
      ctx.fillStyle = "#e8e2d8";
      ctx.fillText("PAUSED", CX, CY - 10);
      ctx.font = "16px Consolas, monospace";
      ctx.fillStyle = "#9a91b8";
      ctx.fillText("P or Esc to resume", CX, CY + 28);
      ctx.textAlign = "left";
    }
  }

  /* ---------------- main loop ---------------- */

  var last = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
  var acc = 0;

  function frame() {
    var now = ((typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000);
    var dt = now - last;
    if (!(dt >= 0)) dt = 0;          // also catches NaN: both old guards miss it -> acc=NaN sim death
    if (dt > MAX_FRAME) dt = MAX_FRAME;
    last = now;
    acc += dt;

    while (acc >= STEP) {
      update(STEP);
      acc -= STEP;
      input.flush(); // edge-triggered presses last one sim step
    }
    render(now);
  }

  EMB.loop = { W: W, H: H, CX: CX, CY: CY };
  if (typeof window.requestAnimationFrame === "function") {
    (function tick() { frame(); window.requestAnimationFrame(tick); })();
  }
})();