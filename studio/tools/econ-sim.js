/* EMBERWATCH — tools/econ-sim.js (owner: agent-01, Design)
 * Designer tuning sim: full-run telemetry through the real game (same boot as
 * tools/qaharness.js), then per-wave report: alive count, flameHP, embers,
 * draft policy picks. Usage: node tools/econ-sim.js [wave]  (optional max wave)
 */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm");
var GAME = path.join(__dirname, "..", "game");

var vnow = 0;
global.performance = { now: function () { return vnow; } };

function makeCtx() {
  var grad = { addColorStop: function () {} };
  return new Proxy({}, { get: function (t, k) {
    if (k in t) return t[k];
    if (k === "measureText") return function (s) { return { width: String(s).length * 8 }; };
    if (/^create(Linear|Radial)Gradient$/.test(k)) return function () { return grad; };
    if (typeof k === "string") return function () {};
    return undefined;
  }, set: function (t, k, v) { t[k] = v; return true; } });
}

function boot() {
  var winL = {}, docL = {}, rafCb = null;
  var canvas = { width: 1280, height: 720, style: {}, getContext: function () { return makeCtx(); } };
  global.window = { EMB: undefined,
    addEventListener: function (ev, fn) { (winL[ev] || (winL[ev] = [])).push(fn); },
    removeEventListener: function () {},
    requestAnimationFrame: function (cb) { rafCb = cb; return 1; } };
  global.document = { hidden: false, getElementById: function () { return canvas; },
    addEventListener: function (ev, fn) { (docL[ev] || (docL[ev] = [])).push(fn); } };
  var html = fs.readFileSync(path.join(GAME, "index.html"), "utf8");
  var re = /<script defer src="(js\/[^"]+)"><\/script>/g, m, srcs = [];
  while ((m = re.exec(html))) srcs.push(m[1]);
  for (var i = 0; i < srcs.length; i++) {
    vm.runInThisContext(fs.readFileSync(path.join(GAME, srcs[i]), "utf8"), { filename: srcs[i] });
    if (global.window.EMB) globalThis.EMB = global.window.EMB;   /* per-file bridge */
    else global.window.EMB = globalThis.EMB;
  }
  var E = global.window.EMB || globalThis.EMB;
  return { E: E, frames: function (n) { for (var f = 0; f < n; f++) { vnow += 1000 / 60 + 0.35; rafCb(); } },
    snap: function () { return E.state.snapshot(); }, winL: winL };
}

function fire(Q, code, type) { (Q.winL[type || "keydown"] || []).forEach(function (fn) { fn({ code: code, preventDefault: function () {} }); }); }

var CX = 640, CY = 360;
/* Draft policy: prioritize survivable offense. Order of preference by id. */
var PREF = ["lance", "quicken", "satellite", "split", "ghoststep", "call", "hearth", "nova"];

/* Real policy: scan PREF in order; free draft (levels count 0) or the first
 * affordable-in-PREF offer wins, else take the last offer (scavenge fallback).
 * Nav via ArrowDown from sel=0, then Enter — same input path a human uses. */
function pickDraft(Q) {
  var d = (Q.E.upgrades.debug && Q.E.upgrades.debug()) || {};
  var ids = d.offers || [];
  if (!ids.length) { fire(Q, "Enter"); return; }
  var banked = Q.snap().embers, idx = -1, i2;
  for (var p = 0; p < PREF.length && idx < 0; p++) {
    for (i2 = 0; i2 < ids.length; i2++) if (ids[i2] === PREF[p]) { idx = i2; break; }
  }
  /* The draft is FREE while the pool has no copies yet? No — free only when n===1;
     everything else costs. We keep it policy-simple: prefer in-PREF, accept first. */
  if (idx < 0) idx = ids.length - 1; /* scavenge fallback slot */
  var before = Q.E.upgrades.owned.length;
  for (var k = 0; k < Math.min(idx, 3); k++) { fire(Q, "ArrowDown"); Q.frames(2); }
  fire(Q, "Enter"); Q.frames(2); fire(Q, "Enter", "keyup");
  var after = Q.E.upgrades.owned.length;
  if (after === before) console.log("DRAFT MISS: idx=" + idx + " offers=" + JSON.stringify(ids) + " embers=" + banked);
}

function botStep(Q) {
  var s = Q.snap();
  if (s.phase !== "playing") return;
  if (s.draftActive) { pickDraft(Q); return; }
  /* T-012 fix: target the enemy NEAREST THE FLAME, not nearest the bot.
     The old policy ping-ponged between spawn streams and leaked shades that
     chewed the flame at 7dps (W1 loss was a sim artifact; this is the human
     camping heuristic). Ties broken toward whichever is closer to the player. */
  var list = Q.E.enemies.list, best = null, bd = 1e9;
  for (var i = 0; i < list.length; i++) {
    var e = list[i];
    if (e.hp > 0 && !e.dead) {
      var fdx = e.x - CX, fdy = e.y - CY;
      var flameD = fdx * fdx + fdy * fdy;
      var px2 = (e.x - Q.E.player.x), py2 = (e.y - Q.E.player.y);
      var tie = flameD; /* pure flame-nearest (Lead scan: policy variant) */
      if (tie < bd) { bd = tie; best = e; }
    }
  }
  ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].forEach(function (c) { fire(Q, c, "keyup"); });
  if (best) {
    var dx = best.x - Q.E.player.x, dy = best.y - Q.E.player.y;
    if (dx > 6) fire(Q, "ArrowRight"); else if (dx < -6) fire(Q, "ArrowLeft");
    if (dy > 6) fire(Q, "ArrowDown"); else if (dy < -6) fire(Q, "ArrowUp");
  }
  /* T-013: kite-approach policy — walk toward the best target until ~160px,
     then hold; fall back to the slow center orbit only when nothing is alive.
     The old fixed r=200 orbit shot from a moving platform at 8 directions and
     landed ~40% of W1; a human closes distance. */
  var px3 = Q.E.player.x, py3 = Q.E.player.y;
  var tx, ty;
  if (best) {
    var mdx = best.x - px3, mdy = best.y - py3;
    var mdist = Math.sqrt(mdx * mdx + mdy * mdy);
    if (mdist > 160) { tx = best.x - mdx / mdist * 140; ty = best.y - mdy / mdist * 140; }
    else { var a = (vnow / 1000) * 0.45; tx = CX + Math.cos(a) * 200; ty = CY + Math.sin(a) * 200; }
  } else {
    var a = (vnow / 1000) * 0.45;
    tx = CX + Math.cos(a) * 200; ty = CY + Math.sin(a) * 200;
  }
  /* Re-collection: drops outside the 60px magnet are human gold. When no live
   * enemy sits within 240px of the flame (lull), walk to the nearest drop —
   * this is what banks embers late, and it's the policy gap that made every
   * ledger read 0 re-collected. A human weaves for drops; we just walk. */
  var live2 = Q.E.enemies.list, near2 = false, i3;
  for (i3 = 0; i3 < live2.length; i3++) {
    if (live2[i3].hp > 0 && !live2[i3].dead) {
      var fdx2 = live2[i3].x - CX, fdy2 = live2[i3].y - CY;
      if (fdx2 * fdx2 + fdy2 * fdy2 < 240 * 240) { near2 = true; break; }
    }
  }
  if (!near2) {
    var pk = Q.E.combat.pickups || [], bp = null, bpd = 1e9;
    for (var i4 = 0; i4 < pk.length; i4++) {
      var pdx = pk[i4].x - px3, pdy = pk[i4].y - py3;
      var pd2 = pdx * pdx + pdy * pdy;
      if (pd2 < bpd) { bpd = pd2; bp = pk[i4]; }
    }
    if (bp) { tx = bp.x; ty = bp.y; }
  }
  ["KeyW", "KeyA", "KeyS", "KeyD"].forEach(function (c) { fire(Q, c, "keyup"); });
  if (tx - px3 > 14) fire(Q, "KeyD"); else if (tx - px3 < -14) fire(Q, "KeyA");
  if (ty - py3 > 14) fire(Q, "KeyS"); else if (ty - py3 < -14) fire(Q, "KeyW");
}

var Q = boot();
console.log("booted. EMB keys:", Object.keys(Q.E).join(","));
if (Q.E.upgrades && Q.E.upgrades.debug) console.log("upgrades.debug():", JSON.stringify(Q.E.upgrades.debug()).slice(0, 300));
fire(Q, "Enter"); Q.frames(2); fire(Q, "Enter", "keyup");

/* T-013: EMB_STARTWAVE=N jumps the director to wave N (repeated nextWave()
 * is a clean seam — it rebuilds the spawn queue each call, nothing spawns in
 * between). Seeds mid-run resources so W5+ drafts are representative. */
var START = parseInt(process.env.EMB_STARTWAVE || "1", 10);
if (START > 1) {
  Q.E.waves.nextWave(START);          /* director seam: sets idx and starts that wave */
  Q.E.state.embers = 40 + 20 * (START - 1);
  Q.E.state.flameHP = 100;
}
/* M-000065 targeted probe (agent-03, curve): does Quicken×3 ever get exercised?
 * The natural pool almost never deals it (3-of-8 + PREF order). EMB_PROBE=quicken3
 * boots the wave-START with a 200-ember bank and takes QUICKEN through three REAL
 * draft opens (same open→choose path, real payments from bank; draft #1 free).
 * Reports per-draft offers so we also learn whether the pool ever *deals* it. */
if (process.env.EMB_PROBE === "quicken3" && START > 1) {
  var u2 = Q.E.upgrades;
  Q.E.state.embers = 200;
  for (var t3 = 0; t3 < 3; t3++) {
    if (!u2.active) u2.open();
    var ids3 = (u2.debug().offers) || [];
    var jq = -1, p3;
    for (p3 = 0; p3 < ids3.length; p3++) { if (ids3[p3] === "quicken") { jq = p3; break; } }
    console.log("probe draft " + (t3 + 1) + ": offers=" + JSON.stringify(ids3) +
      (jq >= 0 ? " -> take quicken@" + jq : " !! no quicken in pool (draft starved)"));
    u2.choose(jq >= 0 ? jq : 0);
    console.log("  owned=" + JSON.stringify(u2.owned.slice()) + " banked=" + Q.E.state.embers);
  }
  var dbg3 = (u2.debug && u2.debug()) || {};
  console.log("probe result: rateMul=" + JSON.stringify(dbg3.rateMul != null ? dbg3.rateMul : (dbg3.effects || "see debug()")));
} else if (START > 1) {
  /* Representative mid-run build: take TWO REAL DRAFTS through open→choose
   * (draft #1 is free per BALANCE §3, draft #2 paid from the seed bank), each
   * preferring a PREF-ordered offer. No re-roll dependence — whatever the pool
   * deals, we take. A human's W5 build looks like this. */
  var u2b = Q.E.upgrades;
  for (var t = 0; t < 2; t++) {
    if (!u2b.active) u2b.open();
    var ids = (u2b.debug().offers) || [];
    var jj = -1, p2;
    for (p2 = 0; p2 < ids.length; p2++) { if (PREF.indexOf(ids[p2]) >= 0) { jj = p2; break; } }
    if (jj < 0) jj = 0;
    u2b.choose(jj);
  }
  console.log("loadout: " + JSON.stringify(u2b.owned.slice()) + " embers=" + Q.E.state.embers);
}
if (START > 1) console.log("EMB_STARTWAVE=" + START + " -> at wave " + Q.snap().wave);

var MAXW = parseInt(process.argv[2] || "10", 10) || 10;
var guard = 0, lastWave = 0, waveStart = vnow, rows = [];
while (Q.snap().phase === "playing" && guard < 30 * 60 * 60) {
  botStep(Q);
  Q.frames(1); guard++;
  var s = Q.snap();
  if (s.wave !== lastWave) {
    rows.push({ wave: lastWave, t: Math.round((waveStart - (lastWave ? waveStart : vnow)) / 1000), flame: Math.round(s.flameHP), ph: s.phase });
    lastWave = s.wave; waveStart = vnow;
    if (lastWave === MAXW && Q.snap().phase !== "playing") break;
  }
  if (guard % 120 === 1) { /* heartbeat every 10 s */ 
    var ss = Q.snap();
    console.log("t=" + Math.round(guard / 60) + "s wave=" + ss.wave + " flame=" + Math.round(ss.flameHP) +
      " pH" + Math.round(ss.playerHP) + " alive=" + ss.enemiesAlive + " embers=" + ss.embers + " score=" + ss.score + " phase=" + ss.phase);
  }
}
var f = Q.snap();
console.log("\nFINAL: phase=" + f.phase + " wave=" + f.wave + " flameHP=" + Math.round(f.flameHP) +
  " score=" + f.score + " embers=" + f.embers + " owned=[" + (f.upgradesOwned || []).join(",") + "]");