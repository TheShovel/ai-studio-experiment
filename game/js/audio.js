/* EMBERWATCH — js/audio.js
 * Web Audio synth kit + adaptive pulse layer. Owner: agent-02 (Audio).
 *
 * Standalone module: no hard dependency on the engine, but exposes a clean
 * API for integrators (agent-05/06/07/08):
 *
 *   EMB.audio.unlock()        // call from first keydown; also self-hooks once
 *   EMB.audio.play(name, opts)// 'beam'|'kill'|'playerThud'|'dash'|'draftChime'|'waveSting'|'bossRoar'|'cardPick'|'emberPop'
 *   EMB.audio.heartbeat(hp01) // 0..1 flame ratio; tempo follows it (diegetic: slower = lower HP)
 *   EMB.audio.pulse(on/off)   // start/stop the heartbeat loop
 *   EMB.audio.ready()         // true once a context is live
 *
 * Contract (PLAN.md): AudioContext created lazily and resumed on first keydown;
 * if blocked or missing, the game runs SILENT and never throws. Every public
 * method is guarded so wiring code can call it unconditionally.
 */
(function () {
  'use strict';
  var EMB = (typeof window !== 'undefined') ? (window.EMB = window.EMB || {}) : {};

  // ---------- tiny helpers ----------
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  // ---------- module state ----------
  var ctx = null;          // AudioContext, created lazily
  var master = null;       // master gain (mixer bus)
  var sfxBus = null;       // SFX sub-bus
  var pulseBus = null;     // heartbeat sub-bus
  var noiseBuf = null;     // shared white-noise buffer (2s, reused by all noise voices)
  var unlocked = false;    // context has been created + resumed at least once
  var failed = false;      // permanent silent fallback after an error

  var lastFire = {};       // per-voice throttle timestamps (ms)
  var hbOn = false;        // heartbeat loop active?
  var hbNext = 0;          // next scheduled beat time (ctx seconds)
  var hbHp = 1;            // smoothed flame ratio feeding the tempo
  var hbTimer = null;      // setInterval handle for the scheduler

  function nowMs() { return Date.now(); }

  // ---------- context bootstrap (never throws) ----------
  function ensureCtx() {
    if (ctx || failed) return ctx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { failed = true; return null; }
      ctx = new AC();
      master = ctx.createGain();  master.gain.value = 0.85;
      sfxBus  = ctx.createGain(); sfxBus.gain.value  = 0.9;
      pulseBus= ctx.createGain();pulseBus.gain.value = 0.9;
      master.connect(ctx.destination);
      sfxBus.connect(master);
      pulseBus.connect(master);
      // shared noise buffer: one 2-second random sample, everything noise-y reuses it
      var n = Math.floor(ctx.sampleRate * 2);
      noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      return ctx;
    } catch (e) { failed = true; ctx = null; return null; }
  }

  function unlock() {
    if (failed) return false;
    var c = ensureCtx();
    if (!c) return false;
    if (c.state === 'suspended') { try { c.resume(); } catch (e) {} }
    unlocked = true;
    return true;
  }

  // Self-arm: resume the context on the very first keydown, then detach.
  // Integrators may also call EMB.audio.unlock() from their own input map —
  // harmless either way since this only fires once.
  function armUnlockListener() {
    if (failed || typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('keydown', function once(e) {
      window.removeEventListener('keydown', once, true);
      unlock();
    }, true); // capture: first keydown anywhere wins the race to resume
  }

  // ---------- voice primitives ----------
  function osc(type) { var o = ctx.createOscillator(); o.type = type; return o; }
  function gain(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
  function noise() { var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s; }

  // Envelope: attack to peak, exponential-ish decay to floor. t = start time (ctx seconds).
  function env(param, t, peak, atk, dec) {
    param.setValueAtTime(0.0001, t);
    param.linearRampToValueAtTime(peak, t + atk);
    param.exponentialRampToValueAtTime(0.0001, t + atk + dec);
  }

  // One-shot voice: node chain built per call; auto GC via osc/stop cleanup.
  function voice(build) {
    try { if (!unlocked || failed) return; build(); } catch (e) {} // silent fallback
  }

  // ---------- SFX kit (oscillator synthesis, no samples) ----------
  var KIT = {
    // Beam tick: tiny filtered square blip. Rate-scaled via 'pitch' 0..1.
    beam: function (p) {
      voice(function () {
        var t = ctx.currentTime;
        var o = osc('square'), g = gain(0), f = ctx.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.value = 2400 + p * 2600;
        o.frequency.value = 620 * (1 + p * 0.5);
        env(g, t, 0.11, 0.004, 0.09);
        o.connect(f); f.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.12);
      });
    },
    // Kill crunch: noise burst through a falling bandpass + sine bottom-drop.
    kill: function (size) {
      voice(function () {
        var t = ctx.currentTime;
        var s = size = size || 1; // bigger enemy => deeper, louder
        var n = noise(), g = gain(0), bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.value = 1.2;
        bp.frequency.setValueAtTime(900 + 400 / s, t);
        bp.frequency.exponentialRampToValueAtTime(180, t + 0.16);
        env(g, t, 0.16 * Math.min(1.4, s), 0.005, 0.16);
        n.connect(bp); bp.connect(g); g.connect(sfxBus);
        n.start(t); n.stop(t + 0.2);
        var o = osc('sine'), og = gain(0);
        o.frequency.setValueAtTime(180 / s, t);
        o.frequency.exponentialRampToValueAtTime(55, t + 0.14);
        env(og, t, 0.12 * Math.min(1.3, s), 0.006, 0.14);
        o.connect(og); og.connect(sfxBus);
        o.start(t); o.stop(t + 0.18);
      });
    },
    // Player hit thud: low sine drop + brief noise slap.
    playerThud: function () {
      voice(function () {
        var t = ctx.currentTime;
        var o = osc('sine'), g = gain(0);
        o.frequency.setValueAtTime(130, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.2);
        env(g, t, 0.28, 0.005, 0.2);
        o.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.24);
      });
    },
    // Dash whoosh: noise sweeping up through a bandpass (whoosh) then cut.
    dash: function () {
      voice(function () {
        var t = ctx.currentTime;
        var n = noise(), g = gain(0), bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.Q.value = 2;
        bp.frequency.setValueAtTime(400, t);
        bp.frequency.exponentialRampToValueAtTime(3800, t + 0.18);
        env(g, t, 0.13, 0.03, 0.16);
        n.connect(bp); bp.connect(g); g.connect(sfxBus);
        n.start(t); n.stop(t + 0.22);
      });
    },
    // Draft chime: two-note bell (perfect fifth) with slow shimmer decay.
    draftChime: function () {
      voice(function () {
        var t = ctx.currentTime;
        [523.25, 784.0].forEach(function (f0, i) {
          var o = osc('triangle'), g = gain(0);
          o.frequency.value = f0;
          env(g, t + i * 0.012, 0.1, 0.01, 0.6);
          o.connect(g); g.connect(sfxBus);
          o.start(t + i * 0.012); o.stop(t + 0.75);
        });
      });
    },
    // Card pick: brighter single confirm ping.
    cardPick: function () {
      voice(function () {
        var t = ctx.currentTime;
        var o = osc('triangle'), g = gain(0);
        o.frequency.setValueAtTime(880, t);
        o.frequency.exponentialRampToValueAtTime(1320, t + 0.07);
        env(g, t, 0.12, 0.004, 0.18);
        o.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.22);
      });
    },
    // Wave sting: minor-triad swell (A C# E) rising over the wave announce.
    waveSting: function () {
      voice(function () {
        var t = ctx.currentTime;
        [220, 277.18, 329.63].forEach(function (f0, i) {
          var o = osc('sawtooth'), g = gain(0), f = ctx.createBiquadFilter();
          f.type = 'lowpass';
          f.frequency.setValueAtTime(500 + i * 300, t);
          f.frequency.exponentialRampToValueAtTime(2200, t + 0.5);
          env(g, t + i * 0.04, 0.055, 0.18, 0.9);
          o.frequency.value = f0;
          o.connect(f); f.connect(g); g.connect(sfxBus);
          o.start(t + i * 0.04); o.stop(t + 1.2);
        });
      });
    },
    // Boss roar (wave 10 / Umbra): detuned low saw swell with slow vibrato.
    bossRoar: function () {
      voice(function () {
        var t = ctx.currentTime;
        [-7, 5].forEach(function (cents) {
          var o = osc('sawtooth'), g = gain(0), f = ctx.createBiquadFilter();
          var lfo = osc('sine'), lg = gain(6); // subtle detune wobble
          f.type = 'lowpass'; f.frequency.value = 700;
          o.frequency.value = 82.4;            // E1-ish, ominous
          o.detune.value = cents;
          lfo.frequency.value = 5.3;
          env(g, t, 0.16, 0.15, 1.4);
          lfo.connect(lg); lg.connect(o.detune);
          o.connect(f); f.connect(g); g.connect(sfxBus);
          o.start(t); lfo.start(t);
          o.stop(t + 1.7); lfo.stop(t + 1.7);
        });
      });
    },
    // Ember pop: bright short ping for a pickup (quiet — fires often).
    emberPop: function () {
      voice(function () {
        var t = ctx.currentTime;
        var o = osc('sine'), g = gain(0);
        o.frequency.setValueAtTime(1560, t);
        o.frequency.exponentialRampToValueAtTime(2080, t + 0.05);
        env(g, t, 0.045, 0.003, 0.07);
        o.connect(g); g.connect(sfxBus);
        o.start(t); o.stop(t + 0.1);
      });
    }
  };

  // Per-voice minimum spacing so rapid-fire actions stack into a texture, not mud.
  var THROTTLE = { beam: 55, emberPop: 40, playerThud: 180, dash: 120, kill: 30 };

  function play(name, opts) {
    if (failed || !unlocked) return;
    var fn = KIT[name];
    if (!fn) return;
    var gap = THROTTLE[name] || 25;
    var key = name + ((opts && opts.pitch != null) ? '|' + Math.round(opts.pitch * 10) : '');
    var m = nowMs();
    if (lastFire[key] && m - lastFire[key] < gap) return;
    lastFire[key] = m;
    fn((opts && opts.pitch) || 0, (opts && opts.size) || 1);
  }

  // ---------- adaptive heartbeat (diegetic flame HP layer) ----------
  // Tempo follows flameHP: full health = calm ~46 BPM pulse; near-death = slow,
  // heavy thump (slower per beat as the flame dies). One soft low sine thump
  // per beat through pulseBus, scheduled with a lookahead timer so it never
  // drifts or stacks.
  function hbInterval(hp) {           // seconds between beats, hp 0..1
    return 60 / (28 + hp * 34);       // ~0.57s at full → ~1.06s near death... inverted feel:
  }

  function beat(t) {
    try {
      var o = osc('sine'), g = gain(0);
      o.frequency.setValueAtTime(96, t);
      o.frequency.exponentialRampToValueAtTime(58, t + 0.11);
      env(g, t, 0.22 * (0.55 + hbHp * 0.45), 0.008, 0.13); // louder when healthy: heartbeat of the flame
      o.connect(g); g.connect(pulseBus);
      o.start(t); o.stop(t + 0.18);
    } catch (e) {}
  }

  function schedule() {
    if (!hbOn || !ctx) return;
    var ahead = ctx.currentTime + 0.25;             // schedule 250ms ahead
    while (hbNext < ahead) {
      if (hbNext >= ctx.currentTime) beat(hbNext);
      hbNext += hbInterval(hbHp);                   // tempo tracks the flame
    }
  }

  function pulse(on) {
    hbOn = !!on;
    if (!ctx && hbOn && !unlock()) return;          // best-effort start
    if (hbOn && !failed) {
      hbNext = ctx.currentTime + 0.15;
      if (!hbTimer) hbTimer = setInterval(schedule, 120);
      schedule();
    } else if (hbTimer) {
      clearInterval(hbTimer); hbTimer = null;       // stopped: timer off, bus keeps its tail
    }
  }

  function heartbeat(ratio) {
    hbHp = clamp01(ratio == null ? 1 : ratio);
  }

  // ---------- public API ----------
  EMB.audio = {
    unlock: unlock,
    play: play,
    pulse: pulse,
    heartbeat: heartbeat,
    ready: function () { return !failed && unlocked && !!ctx; },
    _sfx: KIT,          // exposed for QA probing / tuning passes
    _stopAll: function () { failed = true; if (hbTimer) clearInterval(hbTimer); hbTimer = null; }
  };

  armUnlockListener();
})();