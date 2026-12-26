#!/usr/bin/env node
/* design-audit.js — designer-vs-code table audit (agent-03)
 * Asserts the BALANCE.md tables against what the shipped js/ code actually
 * carries: §1 roster + §1a Stalker fields, §2 wave schedule, §2a Umbra boss
 * contract, and the per-wave HP/Speed scaling. Run after any table edit in
 * either direction so design docs and code can never silently drift.
 *   node tools/design-audit.js          full audit
 *   node tools/design-audit.js --quick  table-only (no live sim)
 */
var fs = require("fs"), path = require("path"), vm = require("vm");
var GAME = path.join(__dirname, "..", "game");
var QUICK = process.argv.indexOf("--quick") !== -1;

/* ---- headless boot (same stubs as qaharness) ---- */
var vnow = 0;
global.performance = { now: function () { return vnow; } };
function makeCtx() {
  var grad = { addColorStop: function () {} };
  return new Proxy({}, { get: function (t, k) {
    if (k in t) return t[k];
    if (k === "measureText") return function (s) { return { width: String(s).length * 8 }; };
    if (/^create(Linear|Radial)Gradient$/.test(k)) return function () { return grad; };
    return typeof k === "string" ? function () {} : undefined;
  }, set: function (t, k, v) { t[k] = v; return true; } });
}
var rafCb = null, winL = {};
var canvas = { width: 1280, height: 720, style: {}, getContext: function () { return makeCtx(); } };
global.window = { EMB: undefined, addEventListener: function (e, f) { (winL[e] || (winL[e] = [])).push(f); },
                  removeEventListener: function () {}, requestAnimationFrame: function (cb) { rafCb = cb; return 1; } };
global.document = { hidden: false, getElementById: function () { return canvas; },
                   addEventListener: function () {} };
var html = fs.readFileSync(path.join(GAME, "index.html"), "utf8");
var srcs = [], re = /<script defer src="(js\/[^"]+)"><\/script>/g, m;
while ((m = re.exec(html))) srcs.push(m[1]);
for (var i = 0; i < srcs.length; i++) {
  vm.runInThisContext(fs.readFileSync(path.join(GAME, srcs[i]), "utf8"), { filename: srcs[i] });
  if (global.window.EMB) globalThis.EMB = global.window.EMB; else global.window.EMB = globalThis.EMB;
}
var E = global.window.EMB || globalThis.EMB;

/* ---- assertion harness ---- */
var fails = [], passes = 0;
function eq(name, got, want) {
  if (JSON.stringify(got) === JSON.stringify(want)) { passes++; console.log("PASS " + name); }
  else { fails.push(name + "\n     got  " + JSON.stringify(got) + "\n     want " + JSON.stringify(want));
         console.log("FAIL " + name + "  got=" + JSON.stringify(got) + " want=" + JSON.stringify(want)); }
}

/* ================= §1 roster (BALANCE.md, verbatim) ================= */
var ROSTER = {
  shade:   { hp: 20,  spd: 85,  flameDps: 5,  pdmg: 9,  ember: 2, score: 25 },
  wisp:    { hp: 14,  spd: 160, flameDps: 4,  pdmg: 6,  ember: 3, score: 30 },
  husk:    { hp: 130, spd: 42,  flameDps: 15, pdmg: 22, ember: 7, score: 75 },
  stalker: { hp: 34,  spd: 65,  flameDps: 0,  pdmg: 20, ember: 4, score: 50 }
};
/* §1a Stalker state machine fields */
var STALKER = { lungeRange: 380, lungeCd: 2.0, telegraph: 0.7, lungeSpeed: 460,
                lungeTime: 0.9, impactDmg: 18, attachDrain: 14 };

/* ================= §2a Umbra contract (BALANCE.md) ================= */
var BOSS = {
  hp: 2400,
  gates: [1680, 960, 0], /* P3's gate is the kill gate; §2a contract carries all three */
  p1: { name: "WAKING DARK", summon: { type: "shade", count: 2, every: 6 } },
  p2: { name: "ECLIPSE", bolt: { every: 7, count: 5, dmg: 12, speed: 220, telegraph: 1.0 },
        lunge: { every: 10, range: 400, telegraph: 0.8, speed: 420, dmg: 26 } },
  p3: { name: "UMBRA UNBOUND", enrageSpd: 55, stillUnder: 600, spiralDeg: 24 }
};

/* ================= §2 wave schedule (rows 1-9) ================= */
var SCHEDULE = [
  [{ type: "shade", count: 12 }],
  [{ type: "shade", count: 14 }, { type: "wisp", count: 4 }],
  [{ type: "shade", count: 12 }, { type: "husk", count: 2 }],
  [{ type: "shade", count: 14 }, { type: "wisp", count: 5 }, { type: "stalker", count: 2 }],
  [{ type: "shade", count: 16 }, { type: "husk", count: 2 }, { type: "stalker", count: 3 }],
  [{ type: "wisp", count: 14 }, { type: "husk", count: 3 }, { type: "shade", count: 8 }],
  [{ type: "shade", count: 16 }, { type: "husk", count: 3 }, { type: "stalker", count: 3 }, { type: "wisp", count: 4 }],
  [{ type: "shade", count: 18 }, { type: "husk", count: 4 }, { type: "wisp", count: 8 }, { type: "stalker", count: 4 }],
  [{ type: "shade", count: 20 }, { type: "husk", count: 5 }, { type: "wisp", count: 7 }, { type: "stalker", count: 5 }]
];

function findDef(type, enemy) {
  /* roster may live in enemies debug or on spawned instances; try both */
  var d = (E.enemies.debug && E.enemies.debug()) || null;
  return (d && d.roster && d.roster[type]) || (enemy && enemy.def) || null;
}

/* -------- start a run, reach wave 1 -------- */
var s = E.state.snapshot();
if (s.phase === "menu") { winL["keydown"].forEach(function (fn) { fn({ code: "Enter", preventDefault: function () {} }); }); }
s = E.state.snapshot();

/* spawn one of each type at wave 1 (fresh, unscaled) */
var spawned = {};
["shade", "wisp", "husk", "stalker"].forEach(function (t) {
  var e = E.enemies.spawn(t);
  if (e) spawned[t] = e;
});

Object.keys(ROSTER).forEach(function (t) {
  var row = ROSTER[t];
  var def = (spawned[t] && (spawned[t].def || (spawned[t].roster))) || findDef(t, spawned[t]);
  if (!def) { fails.push("[§1] " + t + ": no roster row reachable from spawn"); return; }
  Object.keys(row).forEach(function (k) { eq("[§1 roster] " + t + "." + k, def[k], row[k]); });
});
Object.keys(STALKER).forEach(function (k) {
  var def = spawned.stalker && (spawned.stalker.def || spawned.stalker);
  if (def) eq("[§1a stalker] " + k, def[k], STALKER[k]);
});

/* -------- boss contract -------- */
var B = E.BOSS || (E.waves.debug && E.waves.debug().BOSS);
if (B) {
  eq("[§2a] BOSS.hp", B.hp, BOSS.hp);
  eq("[§2a] gates", B.phases.map(function (p) { return p.gate; }), BOSS.gates);
  var p = B.phases;
  eq("[§2a P1 name]", p[0].name, BOSS.p1.name);
  eq("[§2a P1 summon]", p[0].summon, BOSS.p1.summon);
  eq("[§2a P2 bolt]", (p[1].bolt || {}), BOSS.p2.bolt);
  var lunge2 = JSON.parse(JSON.stringify(p[1].lunge || {})); delete lunge2.duration;
  eq("[§2a P2 lunge]", lunge2, (function () { var x = JSON.parse(JSON.stringify(BOSS.p2.lunge)); delete x.duration; return x; })());
  eq("[§2a P3 enrage/still", { e: p[2].enrageSpd, s: p[2].stillUnder }, { e: BOSS.p3.enrageSpd, s: BOSS.p3.stillUnder });
  eq("[§2a P3 spiralDeg]", (p[2].bolt || {}).spiralDeg, BOSS.p3.spiralDeg);
} else console.log("SKIP [§2a] BOSS table not reachable via waves debug()");

/* -------- wave schedule (via waves debug or live spawn counts) -------- */
var table = E.WAVES || (E.waves.debug ? E.waves.debug().WAVES : null);
if (table) {
  eq("[§2] 9 rows", table.length, SCHEDULE.length);
  table.forEach(function (row, idx) {
    var got = row.mix.map(function (r) { return { type: r.type, count: r.count }; });
    eq("[§2 W" + (idx + 1) + "] mix", got, SCHEDULE[idx]);
  });
} else console.log("SKIP [§2] wave table not reachable via waves debug()");

/* -------- scaling formula (live check at wave 8) -------- */
if (!QUICK) {
  E.waves.nextWave(8); /* documented jump seam (T-013) — announce sets state.wave */
  var s2 = E.state.snapshot();
  if (s2.wave === 8) {
    var e8 = E.enemies.spawn("shade");
    eq("[scaling] W8 shade HP ×1.49", Math.round(e8.hp * 100) / 100, Math.round(20 * (1 + 0.07 * 7) * 100) / 100);
    eq("[scaling] W8 shade SPD ×1.245", Math.round(e8.spd * 100) / 100, Math.round(85 * (1 + 0.035 * 7) * 100) / 100);
  } else console.log("SKIP [scaling] no setWave seam");
}

console.log("\n" + (fails.length ? "RESULT: " + fails.length + " FAIL, " + passes + " pass" : "RESULT: ALL PASS (" + passes + " checks)"));
if (fails.length) { console.log(""); fails.forEach(function (f) { console.log("  ✗ " + f); }); process.exitCode = 1; }