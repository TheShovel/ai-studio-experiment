/* tools/audio_probe.js — browser audio pass for T-009 (agent-02).
 * Real headless Chromium over CDP:
 *   1. spy EMB.audio.play, enable Log+Runtime console capture
 *   2. Enter -> playing; hold ArrowRight fire at a spawned swarm (beam/kill SFX)
 *   3. Space dash (dash whoosh)
 *   4. shade parked on the player + 1.5s of contact (playerThud, the last
 *      unverified acceptance item)
 *   5. report: AudioContext state, console messages (autoplay warnings or
 *      errors show up here), SFX name counts.
 * Usage: node tools/audio_probe.js [--keep-server]
 * No npm deps — same stack as tools/shots.js. */
"use strict";
var PORT_HTTP = 8742, PORT_CDP = 9224; // offset from shots.js so both can coexist
var URL = "http://127.0.0.1:" + PORT_HTTP + "/index.html";

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* --- static server over game/ --- */
var http = require("http"), fs = require("fs"), path = require("path");
var MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
var srv = http.createServer(function (req, res) {
  var f = path.join(path.resolve(__dirname, "../game"), req.url === "/" ? "index.html" : req.url.split("?")[0]);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end("nope"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});

/* --- CDP client over native WebSocket --- */
var ws, msgId = 0, pending = {}, consoleLog = [];
function cdp(method, params) {
  return new Promise(function (resolve, reject) {
    var id = ++msgId;
    pending[id] = { resolve: resolve, reject: reject };
    ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    setTimeout(function () { if (pending[id]) { delete pending[id]; reject(new Error("cdp timeout: " + method)); } }, 8000);
  });
}
async function ev(expression) {
  var r = await cdp("Runtime.evaluate", { expression: expression, returnByValue: true, awaitPromise: true });
  return r.result && r.result.value;
}
async function keyDown(code, k, vk) { await cdp("Input.dispatchKeyEvent", { type: "keyDown", code: code, key: k, windowsVirtualKeyCode: vk }); }
async function keyUp(code, k, vk) { await cdp("Input.dispatchKeyEvent", { type: "keyUp", code: code, key: k, windowsVirtualKeyCode: vk }); }

srv.listen(PORT_HTTP, async function () {
  var BIN = "/snap/chromium/current/usr/lib/chromium-browser/chrome";
  var proc = require("child_process").spawn(BIN, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--autoplay-policy=user-gesture-required",
    "--window-size=1280,720", "--remote-debugging-port=" + PORT_CDP, "about:blank"
  ], { stdio: "ignore" });

  var targets = null;
  for (var i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try {
      var list = await (await fetch("http://127.0.0.1:" + PORT_CDP + "/json/list")).json();
      targets = list.find(function (t) { return t.type === "page"; });
    } catch (e) {}
  }
  ws = new WebSocket(targets.webSocketDebuggerUrl);
  await new Promise(function (r) { ws.onopen = r; });
  ws.onmessage = function (ev2) {
    var m = JSON.parse(ev2.data);
    if (m.id && pending[m.id]) { pending[m.id].resolve(m.result || {}); delete pending[m.id]; return; }
    if (m.method === "Log.entryAdded" || m.method === "Runtime.consoleAPICalled") consoleLog.push(m);
  };

  await cdp("Page.enable"); await cdp("Runtime.enable"); await cdp("Log.enable");
  await cdp("Page.navigate", { url: URL });
  await sleep(1500); // scripts are defer + no fetch; 1.5s is generous for headless

  /* inject the SFX spy BEFORE first keydown, so nothing is missed */
  await ev("(function(){ window.__sfx = []; window.__roars = 0; var p = EMB.audio.play;" +
    " EMB.audio.play = function(n,o){ __sfx.push(n); if (n==='bossRoar') window.__roars++; return p.call(EMB.audio,n,o); }; return 'spy+roar-counter armed'; })()");

  /* 1) first keydown: unlock the context + start the run */
  await keyDown("Enter", "Enter", 13); await sleep(80); await keyUp("Enter", "Enter", 13);
  await sleep(300);
  var phase = await ev("EMB.state.phase");

  /* 2) hold-fire at a swarm to the right: beam + kill SFX over ~4s real time */
  for (var w = 0; w < 4; w++) await ev("EMB.enemies.spawn('shade',{x:" + (700 + w * 60) + ",y:360})");
  await keyDown("ArrowRight", "ArrowRight", 39);
  await sleep(4000);
  console.log("bullets in flight:", await ev("(EMB.combat.list||[]).length"));
  /* controlled single-enemy hit test: one shade dead ahead on the aim axis */
  await keyDown("ArrowRight", "ArrowRight", 39);
  await ev("(function(){ EMB.enemies.list.length=0; var p=EMB.player;"
    + "var e=EMB.enemies.spawn('shade',{x:p.x+60,y:p.y}); e.spd=0; /* parked ON the aim row — steering can't drag it to the flame */ return 'parked shade'; })()");
  await sleep(1200); /* 1.2s at ~5-7 shots/s × dmg 8 vs 20hp → reaper must fire; we want the kill SFX observed */
  console.log("after 1.2s aimed fire:", await ev(
    "(function(){var e=EMB.enemies.list[0];return JSON.stringify(e?{hp:Math.round(e.hp),x:Math.round(e.x)}:'reaped')})()"));
  await keyUp("ArrowRight", "ArrowRight", 39);
  console.log("mid-run diag:", await ev(
    "(function(){var es=EMB.enemies.list.map(function(x){return x.type+':'+Math.round(x.hp)+'@'+Math.round(x.x)+','+Math.round(x.y)});" +
    "return JSON.stringify({phase:EMB.state.phase,flame:EMB.state.flameHP,list:es.slice(0,8),bul:'('+ (EMB.combat.bullets||[]).length +')'})})()") );
  await keyUp("ArrowRight", "ArrowRight", 39);

  /* 3) dash */
  await keyDown("Space", " ", 32); await sleep(80); await keyUp("Space", " ", 32);
  await sleep(400);

  /* 4) playerThud: park a shade on the player, wait out the 0.6s chew window + margin */
  await ev("(function(){ var p=EMB.player; EMB.enemies.spawn('shade',{x:p.x,y:p.y}); return 'parked'; })()");
  await sleep(1800);

  /* 4b) boss gate-cross roars (round-01 audio wiring): jump to wave 10, wait out the
   *     single announce banner, then knock hp past both gates (1680, 960) and expect
   *     one bossRoar per cross. T-020's no-re-announce fix gets a free bonus check. */
  await ev("EMB.waves.nextWave(10)");
  await sleep(2700); /* announce (2.2s) -> fight + spawnBoss, single banner now */
  var bossInfo = await ev(
    "(function(){var u=EMB.enemies.list.filter(function(e){return e.type==='umbra'})[0];" +
    "return JSON.stringify(u?{hp:Math.round(u.hp),maxHp:u.maxHp}:'no-umbra')})()");
  console.log("boss spawn:            ", bossInfo);
  console.log("dir debug:             ", await ev(
    "(function(){var w=EMB.waves; var d=w.debug?w.debug():{};" +
    "return JSON.stringify({phase:d.phase||'?',wave:d.waveIdx!==undefined?d.waveIdx:'?',hp:Math.round((d.boss&&(d.boss.hp||(d.boss.e&&d.boss.e.hp)))||-1),ph:typeof d.boss==='object'&&d.boss?d.boss.phaseIdx:'?'})})()"));
  await ev("(function(){var us=EMB.enemies.list.filter(function(e){return e.type==='umbra'});" +
    "EMB.enemies.list.filter(function(e){return e.type!=='umbra'}).forEach(function(e){e.dead=true});" +
    "us.forEach(function(x){x.hp=1600}); return 'cleared+roster punched '+us.length+' rows';})()");
  await sleep(400); /* updateBoss reads hp next frame: want=1, wasPhase=0 -> roar */
  var ph1 = await ev(
    "(function(){var d=EMB.waves.debug(); var u=EMB.enemies.list.filter(function(e){return e.type==='umbra'})[0];" +
    "return JSON.stringify({listHp:u?Math.round(u.hp):'-',ph:d.boss?d.boss.phaseIdx:'?',roars:window.__roars})})()");
  console.log("after gate-1 punch:    ", ph1);
  await ev("(function(){var us=EMB.enemies.list.filter(function(e){return e.type==='umbra'});" +
    "EMB.enemies.list.filter(function(e){return e.type!=='umbra'}).forEach(function(e){e.dead=true});" +
    "us.forEach(function(x){x.hp=900}); return 'cleared+roster punched '+us.length+' rows';})()");
  console.log("boss-side:           ", await ev(
    "(function(){var d=EMB.waves.debug(); return 'umbraRows='+EMB.enemies.list.filter(function(e){return e.type==='umbra'}).length+' bossHp='+(d.boss?Math.round(d.boss.hp):'-')})()"));
  await sleep(400); /* want=2, wasPhase=1 -> roar */
  var ph2 = await ev(
    "(function(){var d=EMB.waves.debug();" +
    "return JSON.stringify({ph:d.boss?d.boss.phaseIdx:'?',roars:window.__roars})})()");
  console.log("after gate-2 punch:    ", ph2);

  /* 5) report */
  var counts = await ev("(function(){var c={};__sfx.forEach(function(n){c[n]=(c[n]||0)+1});return JSON.stringify(c)})()");
  var actxState = await ev("EMB.audio.ready() ? 'live' : (EMB.audio._sfx ? 'silent-fallback' : 'missing')");
  var hbHp = await ev("(typeof EMB.state.flameHP==='number'? EMB.state.flameHP + '/' + EMB.state.flameMax : '?')");

  console.log("phase after Enter:      ", phase);
  console.log("audio context:          ", actxState, "| flameHP:", hbHp);
  console.log("SFX counts:              ", counts);
  console.log("console messages (" + consoleLog.length + "):");
  consoleLog.slice(0, 25).forEach(function (m) {
    var text = m.params && (m.params.entry ? m.params.entry.source + ": " + m.params.entry.text : JSON.stringify(m.params.args || []).slice(0, 120));
    console.log("  -", (m.method.split(".")[1] === "entryAdded" ? m.params.entry.level : "log"), text);
  });

  var fail = false;
  ["beam", "kill", "dash"].forEach(function (n) {
    if (!counts.includes('"' + n + '"')) { console.log("MISSING SFX: " + n); fail = true; }
  });
  if (actxState !== "live") { console.log("context not live after first keydown"); fail = true; }
  var autoplayWarn = consoleLog.some(function (m) { return /autoplay/i.test(JSON.stringify(m)); });
  /* favicon 404 is tracked in T-012 (data:-link) — benign for the audio gate, keep reporting it */
  var errors = consoleLog.filter(function (m) {
    var t = m.method === "Log.entryAdded" ? m.params.entry : null;
    if (t && t.source === "network" && /failed to load resource.*404/i.test(t.text)) { return false; }
    return (t && t.level === "error") || (m.method === "Runtime.consoleAPICalled" && m.params.type === "error");
  });
  if (errors.length) { console.log("CONSOLE ERRORS: " + errors.length); fail = true; }
  /* stage 4b gates: every non-initial phase cross must roar */
  var cObj = JSON.parse(counts);
  var roars = cObj.bossRoar || 0;
  console.log("boss-roar gate:       ", roars + " (want >= 2 from two gate-crosses)");
  if (roars < 2) { console.log("MISSING BOSS ROAR: expected 2, got " + roars); fail = true; }
  console.log(fail ? "\nRESULT: FAIL" : "\nRESULT: PASS" + (autoplayWarn ? " (autoplay warning present)" : ""));

  proc.kill("SIGTERM"); srv.close(); process.exit(fail ? 1 : 0);
});