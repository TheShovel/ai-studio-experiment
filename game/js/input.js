/* EMBERWATCH — js/input.js
 * Keyboard map. Owner: agent-05 (Core Engine), T-001.
 * WASD move, arrows aim/fire, Space dash, P/Esc pause, Enter/R confirm.
 * Exposes edge-triggered presses (consumed per frame) plus held-state, and
 * unlocks the AudioContext on first keydown (also self-hooked by audio.js).
 * API:
 *   EMB.input.held(code)      -> bool
 *   EMB.input.pressed(code)   -> bool (true only the frame the key went down)
 *   EMB.input.flush()          -> clear edge-triggered state (engine, end of update)
 *   EMB.input.moveX/moveY     -> -1..1 normalized WASD axes
 *   EMB.input.aim             -> {x,y} from arrows, zero vector if idle
 */
var EMB = (typeof window !== "undefined" && window.EMB) || (typeof globalThis !== "undefined" ? (globalThis.EMB = globalThis.EMB || {}) : null);
if (!EMB) EMB = {}; // node smoke-test path

(function () {
  "use strict";

  var down = Object.create(null);   // code -> true while held
  var pressed = Object.create(null); // edge-triggered, cleared by flush()

  /* Keys we own. preventDefault only these so devtools/browser keys still work. */
  var OWNED = {
    KeyW: true, KeyA: true, KeyS: true, KeyD: true,
    ArrowUp: true, ArrowDown: true, ArrowLeft: true, ArrowRight: true,
    Space: true, Enter: true, NumpadEnter: true,
    KeyP: true, Escape: true, KeyR: true
  };

  var unlocked = false;

  function onKeyDown(e) {
    var code = e.code;
    if (OWNED[code] && e.preventDefault) e.preventDefault();
    if (!down[code]) pressed[code] = true; // edge only on fresh press
    down[code] = true;
    /* Audio: resume context on first keydown. Never throws, never blocks. */
    if (!unlocked) {
      unlocked = true;
      try { if (EMB.audio && EMB.audio.unlock) EMB.audio.unlock(); } catch (e2) {}
    }
  }

  function onKeyUp(e) {
    down[e.code] = false;
  }

  /* Tab-blur safety: a key stuck held while the tab is hidden must release. */
  function onBlur() {
    for (var k in down) down[k] = false;
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) onBlur();
  });

  EMB.input = {
    held: function (code) { return !!down[code]; },
    pressed: function (code) { return !!pressed[code]; },
    flush: function () { pressed = Object.create(null); },

    moveX: function () {
      return (down.KeyD ? 1 : 0) - (down.KeyA ? 1 : 0);
    },
    moveY: function () {
      return (down.KeyS ? 1 : 0) - (down.KeyW ? 1 : 0);
    },

    /* Aim vector from the arrow keys. Zero-length when no arrows are held. */
    aim: function () {
      var x = (down.ArrowRight ? 1 : 0) - (down.ArrowLeft ? 1 : 0);
      var y = (down.ArrowDown ? 1 : 0) - (down.ArrowUp ? 1 : 0);
      if (x && y) { /* normalize diagonals so aim speed matches single keys */
        var inv = 1 / Math.SQRT2;
        x *= inv; y *= inv;
      }
      return { x: x, y: y };
    },

    aiming: function () {
      return !!(down.ArrowUp || down.ArrowDown || down.ArrowLeft || down.ArrowRight);
    }
  };
})();