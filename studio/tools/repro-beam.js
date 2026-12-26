/* repro-beam.js — agent-06 repro (M-000046), saved per request.
 * Two linked bugs: (1) on-axis beam misses at rr = e.r+4, (2) full update
 * freeze at ~1.0s after list surgery. Drives the REAL rAF queue with a
 * virtual 60Hz clock and real key listeners; window=global bridge per file. */
"use strict";
var fs = require("fs"), vm = require("vm"), path = require("path");
var ROOT = path.join(__dirname, "..", "game");
var html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
var srcs = [];
html.replace(/<script[^>]*src="([^"]+)"/g, function (m, s) { srcs.push(s); return m; });

/* ---- stubs ---- */
function makeCtx() {
  var grad = { addColorStop: function () {} };
  var ctx = { canvas: { width: 1280, height: 720 } };
  ["fillRect","clearRect","beginPath","closePath","moveTo","lineTo","arc","ellipse",
   "rect","quadraticCurveTo","bezierCurveTo","fill","stroke","save","restore",
   "translate","rotate","scale","setTransform","transform","clip","setLineDash",
   "fillText","strokeText","drawImage","putImageData"].forEach(function (k) { ctx[k] = function () {}; });
  ctx.measureText = function (t) { return { width: String(t).length * 7 }; };
  ctx.createRadialGradient = ctx.createLinearGradient = function () { return grad; };
  ctx.createPattern = function () { return null; };
  ["fillStyle","strokeStyle","lineWidth","font","textAlign","textBaseline","globalAlpha",
   "shadowBlur","shadowColor","lineCap","lineJoin","miterLimit"].forEach(function (k) { ctx[k] = null; });
  return new Proxy(ctx, { get: function (t, k) {
      if (k in t) return t[k];
      if (typeof k === "string") return t[k] !== undefined ? t[k] : function () {};
      return undefined; },
    set: function (t, k, v) { t[k] = v; return true; } });
}

function boot() {
  var g = global;
  var rafQ = [];
  var clock = 0;                      /* ms */
  var listeners = {};                 /* window key events */
  global.window = g;                  /* window === global (agent-06 pattern) */
  global.EMB = undefined;
  global.addEventListener = function (n, f) { (listeners[n] = listeners[n] || []).push(f); };
  global.removeEventListener = function () {};
  var canvas = mkCanvas();
  g.__canvasOverride = canvas;
  global.document = {
    getElementById: function (id) { return id === "game" || id === "canvas" ? canvas : null; },
    querySelector: function () { return null; },
    createElement: function (t) { return t === "canvas" ? mkCanvas() : {}; },
    addEventListener: function (n, f) { (listeners[n] = listeners[n] || []).push(f); },
    body: {}, visibilityState: "visible"
  };
  global.performance = { now: function () { return clock; } };
  var nanSpy = { nanFrames: 0, maxDt: 0 };
  /* spy on the sim: wrap performance so we can detect NaN dt inside frame() */
  global.requestAnimationFrame = function (f) { rafQ.push(f); return rafQ.length; };
  function mkCanvas() { return { width: 1280, height: 720, style: {}, getContext: makeCtx, getBoundingClientRect: function () { return { left: 0, top: 0, width: 1280, height: 720 }; } }; }

  srcs.forEach(function (s) {
    var code = fs.readFileSync(path.join(ROOT, s), "utf8");
    vm.runInThisContext(code, { filename: s });
    if (g.window.EMB) g.EMB = g.window.EMB; else g.window.EMB = g.EMB;
  });

  /* dispatch real key events through window listeners */
  function key(type, k) {
    var ev = { key: k, code: "Key" + String(k).toUpperCase(), keyCode: 0, repeat: false,
               preventDefault: function () {}, stopPropagation: function () {} };
    if (k === " ") ev.code = "Space";
    if (/^e(nter)?$/i.test(k)) ev.code = "Enter"; /* also matches full "Enter" — old /^e$/ only matched a bare "e", so k="Enter" shipped code "KeyENTER" and the menu never started (Lead, T-012) */
    if (/^Arrow/.test(k)) { ev.key = k; ev.code = k; }
    (listeners[type] || []).forEach(function (f) { f(ev); });
  }
  g.__key = key;

  function frames(n, spy) {
    for (var i = 0; i < n; i++) {
      clock += 1000 / 60 + 0.35;
      var q = rafQ; rafQ = [];
      for (var j = 0; j < q.length; j++) q[j](clock);
      if (spy) spy(g.EMB, i);
    }
  }
  return { E: g.EMB, frames: frames, key: key, nanSpy: nanSpy };
}

/* ---- the failing sequence (M-000046 verbatim) ---- */
var Q = boot();
var E = Q.E;
Q.key("keydown", "Enter");            /* -> playing (menu is a real key press) */
Q.frames(2);
var s0 = E.state.snapshot();
console.log("after Enter: phase=" + s0.phase);

for (var i = 0; i < 4; i++) E.enemies.spawn("shade");
E.enemies.list.length = 0;            /* THE surgery */
var lone = E.enemies.spawn("shade", { x: 820, y: 360 });
console.log("lone shade: r=" + (lone && lone.r) + " hp=" + (lone && lone.hp) + " at (" + lone.x + "," + lone.y + ")");

Q.key("keydown", "ArrowUp"); // T-012: aim UP the axis at the lone shade (player y=480, shade y=359)       /* hold fire down-axis from the player */
var samples = [];
Q.frames(120, function (gE, i) {
  if (i % 20 !== 0) return;
  var s = gE.state.snapshot();
  samples.push({ t: (i / 60).toFixed(2), phase: s.phase, score: s.score, hp: lone.hp,
                alive: gE.enemies.list.length, flameHP: s.flameHP });
});
samples.forEach(function (s) { console.log(JSON.stringify(s)); });

/* probe the two suspects directly */
var lastHp = E.state.snapshot().score;
var posA = JSON.stringify((g0())) ; // placeholder unused
console.log("--- direct state probes ---");
console.log("player: x=" + Math.round(E.player.x) + " y=" + Math.round(E.player.y));
var anyBullets = E.combat.debug ? E.combat.debug() : "(no debug)";
console.log("combat.debug:", JSON.stringify(anyBullets).slice(0, 200));
function g0(){ return 0; }

/* freeze detector: advance 60 more frames and check the sim actually moved */
var before = JSON.stringify({ score: E.state.snapshot().score, fx: E.enemies.list.length });
Q.frames(60);
var after = JSON.stringify({ score: E.state.snapshot().score, fx: E.enemies.list.length });
console.log("freeze check: " + before + " -> " + after + (before === after ? "  FREEZE (sim dead)" : "  moving"));
console.log("lone shade now at (" + Math.round(lone.x) + "," + Math.round(lone.y) + ") hp=" + lone.hp);
/* ---- T-012 follow-up probe (Lead): bullets in flight? where are they aimed? ---- */
var P2 = Q.E.player;
console.log("player before fire:", P2.x, P2.y);
Q.key("keydown", "ArrowUp"); // T-012: aim UP the axis at the lone shade (player y=480, shade y=359)
for (var f=0; f<60; f++) { Q.frames(1); }
var live = Q.E.combat.list || [];
console.log("bullets in flight:", live.length);
if (live.length) console.log("sample bullet:", JSON.stringify(live[0]));
var snap2 = E.state.snapshot ? E.state.snapshot() : {};
console.log("60f after ArrowUp: enemyHp now =", (E.enemies.list[0] || {hp:"DEAD/gone"}).hp, "alive=", E.enemies.list.length, "score=", snap2.score);
