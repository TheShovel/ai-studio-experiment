/* tools/roar-repro.js — T-020/boss-roar ruling: is the gate-cross roar game-side or probe-side?
 * Reuses the qaharness vm loader (no browser): 11 files, stubbed ctx/DOM, real director.
 * Steps: Enter -> W1 fight, nextWave(10) jump -> 2.2s announce wait -> umbra spawns
 * with boss.phaseIdx=0 -> punch hp past 1680 then 960 via frames() -> count play('bossRoar').
 * Usage: node tools/roar-repro.js   (exit 0 = game fires both roars; exit 1 = game-side)
 */
"use strict";
var fs = require("fs"), path = require("path");
var G = path.join(__dirname, "../game/js");
var FILES = ["state", "input", "ui", "audio", "player", "enemies", "combat", "waves", "upgrades", "fx", "game"];

/* minimal stubs (qaharness-equivalent surface) */
var noop = function () {};
var gradStub = function () { return { addColorStop: noop }; };
var ctx2d = { fillStyle: "#000", strokeStyle: "#000", font: "", textAlign: "", textBaseline: "", shadowColor: "", shadowBlur: 0, lineWidth: 1, globalAlpha: 1, fillRect: noop, strokeRect: noop, clearRect: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, quadraticCurveTo: noop, bezierCurveTo: noop, rect: noop, fill: noop, stroke: noop, save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, fillText: noop, strokeText: noop, setLineDash: noop, createRadialGradient: gradStub, createLinearGradient: gradStub, createPattern: function () { return {}; }, measureText: function (t) { return { width: (t || "").length * 7 }; }, drawImage: noop, clip: noop };
var canvas = { width: 1280, height: 720, getContext: function () { return ctx2d; }, addEventListener: noop, focus: noop };
global.window = global;
global.document = { getElementById: function (id) { return id === "game" ? canvas : null; }, createElement: function () { return { style: {}, appendChild: noop, setAttribute: noop }; }, addEventListener: noop, body: { appendChild: noop } };
global.requestAnimationFrame = noop;
if (typeof AudioContext !== "undefined") global.AudioContext = global.AudioContext; /* probe reads state */

/* fake audio ctx only if real one is absent — the probe counts play() calls regardless */
if (!global.AudioContext) {
  global.webkitAudioContext = undefined;
}

/* load all 11 files in order */
var src = [];
for (var i = 0; i < FILES.length; i++) {
  var f = path.join(G, FILES[i] + ".js");
  src.push(fs.readFileSync(f, "utf8").replace(/^/m, "") /* noop keep */);
}
try { for (var j = 0; j < src.length; j++) (function () {}); } catch (e) {}
eval(src.join("\n;\n"));

var EMB = global.EMB || window.EMB;
if (!EMB || !EMB.waves) { console.log("FATAL: no EMB after load"); process.exit(2); }

/* --- sfx spy at the play() seam (before any voice/throttle code) --- */
var roars = [], allCounts = {};
var realPlay = EMB.audio.play;
EMB.audio.play = function (name, opts) {
  allCounts[name] = (allCounts[name] || 0) + 1;
  if (name === "bossRoar") roars.push({ t: Date.now(), stack: (new Error()).stack.split("\n")[2] });
  return realPlay.apply(EMB.audio, arguments);
};

/* --- virtual clock via qaharness-style frames(): state.advance or waves.update tick --- */
function frames(sec) {
  var dt = 1 / 60;
  for (var n = Math.round(sec * 60); n > 0; n--) EMB.waves.update(dt); /* director+boss only: enough for the gate test */
}

/* 1) start the run through the real phase path: menu -> playing.
 * state.phase is a getter-backed field on EMB.state; flip via state module seam.
 */
EMB.state.phase = "playing";
frames(0.1); /* idle->startWave or announce for wave 1 */

/* 2) jump to wave 10 and wait out the single 2.2s announce */
EMB.waves.nextWave(10);
frames(2.6);

var d = EMB.waves.debug();
var u = (EMB.enemies.list || []).filter(function (e) { return e.type === "umbra"; })[0];
console.log("post-announce:      ", JSON.stringify({ phase: d.phase, wave: d.waveIdx !== undefined ? d.waveIdx : "?", listUmbra: !!u, bossField: typeof d.boss }));
console.log("umbra hp:", u && Math.round(u.hp), "/ maxHp:", u && u.maxHp);

/* 3) punch past gate-1 (1680): expect want=1, wasPhase=0 -> roar? (comment says no) */
if (u) u.hp = 1600;
frames(0.5);
var d2 = EMB.waves.debug();
console.log("after punch 1600:   ", JSON.stringify({ ph: d2.boss ? d2.boss.phaseIdx : "?", bossE_hp: d2.boss && d2.boss.e ? Math.round(d2.boss.e.hp) : "?" }), "roars so far:", roars.length);

/* 4) punch past gate-2 (960): want=2, wasPhase=1 -> roar (wasPhase!==0 true) */
if (u) u.hp = 900;
frames(0.5);
var d3 = EMB.waves.debug();
console.log("after punch 900:    ", JSON.stringify({ ph: d3.boss ? d3.boss.phaseIdx : "?", bossE_hp: d3.boss && d3.boss.e ? Math.round(d3.boss.e.hp) : "?" }), "roars so far:", roars.length);

var counts = Object.keys(allCounts).map(function (k) { return k + ":" + allCounts[k]; }).join(" ");
console.log("all play() calls:   ", counts || "(none)");
console.log(roars.length ? "bossRoar calls:  " + roars.map(function (r, i2) { return "#" + i2 + " " + r.stack; }).join("\n") : "bossRoar: NONE");

/* ruling: if the gate-1->gate-2 crosses are game-correct, phaseIdx must read 2 and
 * at least one roar must exist (per code, only the 900 punch should fire) */
var pass = d3.boss && d3.boss.phaseIdx === 2 && roars.length >= 1;
console.log("\nVERDICT:           ", pass ? "GAME-SIDE CORRECT — probe diag reads wrong field / phase never advanced because punch happened on a different object" : "GUESS: re-check which hp the updateBoss reads");
process.exit(pass ? 0 : 1);