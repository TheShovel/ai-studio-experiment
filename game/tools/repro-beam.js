/* EMBERWATCH — tools/repro-beam.js
 * Headless beam-fire regression test. Runs in node (no browser, no deps):
 *   cd game && node tools/repro-beam.js
 * Boots all js/ files in index.html order with window=global, real key
 * listeners on global, and a virtual 60Hz clock driving the REAL rAF queue.
 * Sequence that historically failed (M-000044 / J-000037 / J-000040):
 *   Enter->playing, 4 opts-spawned shades, enemies.list surgery, lone shade,
 *   hold ArrowRight -> zero hits AND a silent sim freeze.
 * Root causes found (2026-12-22): (a) repro GEOMETRY — player resets at
 *   (W/2, H/2+120)=(640,480); arrow aim is axis-only along P.y, so shades
 *   parked on the FLAME row never intersect a beam. This tool spawns ON P.y.
 *   (b) game.js frame() dt guards missed NaN (dt<0 and MAX_FRAME both false)
 * -> acc=NaN -> silent sim death; guarded with !(dt >= 0).
 * Checks: fire rate 5/s, on-axis kills land (hp 20 -> dead in 1.4s), sim keeps
 * integrating between samples (freeze guard), score awarded.
 */
var fs = require("fs"), path = require("path");
var ROOT = path.join(__dirname, "..");

/* ---- DOM/browser stubs ---- */
global.window = global;
var L = {}, rafQ = [];
global.addEventListener = function (t, f) { (L["w:" + t] = L["w:" + t] || []).push(f); };
global.removeEventListener = function () {};
global.requestAnimationFrame = function (f) { rafQ.push(f); };
var ctx2d = new Proxy({}, {
  get: function (t, k) {
    if (k === "canvas") return { width: 1280, height: 720 };
    if (k === "createRadialGradient" || k === "createLinearGradient") return function () { return { addColorStop: function () {} }; };
    if (k === "measureText") return function () { return { width: 50 }; };
    if (typeof k === "string") return function () {};
  }, set: function () { return true; }
});
global.document = {
  addEventListener: function (t, f) { (L["d:" + t] = L["d:" + t] || []).push(f); },
  hidden: false,
  getElementById: function (id) { return { id: id, width: 1280, height: 720, style: {}, getContext: function () { return ctx2d; } }; }
};
var now = 0;
global.performance = { now: function () { return now; } };

/* ---- boot every script in index.html order ---- */
var srcs = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").matchAll(/src="(js\/[^"]+)"/g);
var files = []; Array.from(srcs).forEach(function (m) { files.push(m[1]); });
files.forEach(function (f) { eval(fs.readFileSync(path.join(ROOT, f), "utf8")); });

var EMB = window.EMB;
var fails = 0;
function ok(cond, label) { console.log((cond ? "  PASS " : "  FAIL ") + label); if (!cond) fails++; }
function key(type, code) {
  (L["w:" + type] || []).concat(L["d:" + type] || []).forEach(function (f) {
    f({ code: code, key: code, preventDefault: function () {}, repeat: false });
  });
}
function run(ms) { var end = now + ms; while (now < end) { now += 1000 / 60; rafQ.splice(0).forEach(function (f) { f(now); }); } }

console.log("repro-beam: " + files.length + " files | phase:", EMB.state.phase);
ok(files.length === 11, "loaded all 11 scripts");

/* menu -> playing through the real key path */
key("keydown", "Enter"); key("keyup", "Enter"); run(0.1);
ok(EMB.state.phase === "playing", "Enter starts the run (phase=playing)");

/* force a shade on the PLAYER's aim row (the historical geometry trap).
 * It is re-parked every frame: steering walks it off the aim line into the
 * flame, which historically read as "bullets pass through". */
var P = EMB.player;
var target = EMB.enemies.spawn("shade", { x: P.x + 200, y: P.y });
ok(target.hp === 20 && typeof target.hit === "function", "forced shade hp=20 with e.hit attached");

var fired = 0;
var sb = EMB.combat.spawnBullet;
EMB.combat.spawnBullet = function () { fired++; return sb.apply(this, arguments); };
key("keydown", "ArrowRight");

var held = true, i2 = 0;
while (held && i2 < 90) {
  target.x = P.x + 200; target.y = P.y; /* stay exactly on the aim line */
  now += 1000 / 60;
  rafQ.splice(0).forEach(function (f) { f(now); });
  i2++;
  if (target.dead || i2 > 88) break;
}
run(50);
var s1 = { hp: Math.round(target.hp * 10) / 10, dead: !!target.dead, inflight: EMB.combat.list.length, beams: fired };
console.log("after 1.4s:", JSON.stringify(s1));

/* rate check: 7 volleys expected in a full 1.4s window; a faster kill ends it
 * early, so require at least 3 once the target is already dead */
ok(s1.dead ? s1.beams >= 3 : s1.beams >= 6, "fire rate ~5/s (" + s1.beams + " beams over the fight)");
ok(s1.hp < 20 || s1.dead, "on-axis hits land (hp " + s1.hp + ")");
ok(s1.dead && EMB.state.score > 0, "kill reaps: dead + score=" + EMB.state.score);

/* freeze guard: sim must still be integrating after the fight */
key("keyup", "ArrowRight");
run(200);
var xs = EMB.combat.list.map(function (b) { return b.x; });
run(3);
ok(!(EMB.combat.list.length && xs.join() === EMB.combat.list.map(function (b) { return b.x; }).join()), "bullets keep integrating after the kill");

console.log(fails === 0 ? "RESULT: PASS" : "RESULT: FAIL (" + fails + ")");
process.exitCode = fails === 0 ? 0 : 1;
