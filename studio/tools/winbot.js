/* tools/winbot.js — natural full-run win bot (round-03 must-fix 1 release evidence).
 * Rules: reads ONLY state (window.__gameState() + EMB.enemies.list read-only);
 * ALL input is real CDP key events (keydown/keyup). No HP/enemy/wave writes.
 * Usage: node tools/winbot.js [timeoutSec]   (default 900)
 */
var http = require("http"), fs = require("fs"), path = require("path");
var PORT_HTTP = 8745, PORT_CDP = 9237;
var MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
function sleep(ms) { return new Promise(function (r) { return setTimeout(r, ms); }); }
var srv = http.createServer(function (req, res) {
  var f = path.join(path.resolve(__dirname, "../game"), req.url === "/" ? "index.html" : req.url.split("?")[0]);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end("nope"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
var ws, msgId = 0, pending = {};
function cdp(method, params) {
  return new Promise(function (resolve, reject) {
    var id = ++msgId;
    pending[id] = { resolve: resolve };
    ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    setTimeout(function () { if (pending[id]) { delete pending[id]; reject(new Error("cdp timeout")); } }, 8000);
  });
}
async function ev(expression) {
  var r = await cdp("Runtime.evaluate", { expression: expression, returnByValue: true, awaitPromise: true });
  return r.result && r.result.value;
}
async function shot(file) { /* win screenshot — release evidence for T-027 */
  var r = await cdp("Page.captureScreenshot", { format: "png" });
  if (r.data) fs.writeFileSync(path.resolve(__dirname, "../") + "/" + file, Buffer.from(r.data, "base64"));
}
var K = { KeyW: ["KeyW", "w", 87], KeyA: ["KeyA", "a", 65], KeyS: ["KeyS", "s", 83], KeyD: ["KeyD", "d", 68],
            ArrowUp: ["ArrowUp", "ArrowUp", 38], ArrowLeft: ["ArrowLeft", "ArrowLeft", 37],
            ArrowRight: ["ArrowRight", "ArrowRight", 39], ArrowDown: ["ArrowDown", "ArrowDown", 40], Enter: ["Enter", "Enter", 13] };
async function kd(k) { var m = K[k]; await cdp("Input.dispatchKeyEvent", { type: "keyDown", code: m[0], key: m[1], windowsVirtualKeyCode: m[2] }); }
async function ku(k) { var m = K[k]; await cdp("Input.dispatchKeyEvent", { type: "keyUp", code: m[0], key: m[1], windowsVirtualKeyCode: m[2] }); }
var held = {};
async function hold(map) {
  for (var k in held) if (!(k in map)) { await ku(k); delete held[k]; }
  for (var k2 in map) if (!held[k2]) { held[k2] = 1; await kd(k2); }
}
async function tap(k) { await kd(k); await sleep(70); await ku(k); }
function rayKey(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "ArrowRight" : "ArrowLeft";
  return dy > 0 ? "ArrowDown" : "ArrowUp";
}
/* T-029 draft policy: the proven in-harness order (econ-sim PREF). Navigate with
 * ArrowDown from sel=0 — the same input path a human uses. CDP read-only check:
 * EMB.upgrades.debug() is READ via ev(); zero writes, real keys only. */
var PREF = ["lance", "quicken", "satellite", "split", "ghoststep", "call", "hearth", "nova"];
async function pickDraftCdp() {
  var d = (await ev("(function(){return EMB.upgrades.debug?EMB.upgrades.debug():null;})()")) || {};
  var ids = Array.isArray(d.offers) ? d.offers : [];
  if (!ids.length) { await tap("Enter"); return; }
  var idx = -1;
  for (var p = 0; p < PREF.length && idx < 0; p++) {
    for (var i2 = 0; i2 < ids.length; i2++) if (ids[i2] === PREF[p]) { idx = i2; break; }
  }
  if (idx < 0) idx = ids.length - 1; /* scavenge fallback slot */
  for (var k = 0; k < Math.min(idx, 3); k++) { await tap("ArrowDown"); await sleep(90); }
  await tap("Enter"); await sleep(250);
}

srv.listen(PORT_HTTP, async function () {
  var BIN = "/snap/chromium/current/usr/lib/chromium-browser/chrome";
  require("child_process").spawn(BIN, ["--headless=new", "--disable-gpu", "--no-sandbox",
    "--autoplay-policy=user-gesture-required", "--window-size=1280,720",
    "--remote-debugging-port=" + PORT_CDP, "about:blank"], { stdio: "ignore" });
  var targets = null;
  for (var i = 0; i < 40 && !targets; i++) {
    await sleep(250);
    try { var list = await (await fetch("http://127.0.0.1:" + PORT_CDP + "/json/list")).json();
          targets = list.find(function (t) { return t.type === "page"; }); } catch (e) {}
  }
  ws = new WebSocket(targets.webSocketDebuggerUrl);
  await new Promise(function (r) { ws.onopen = r; });
  ws.onmessage = function (ev2) { var m = JSON.parse(ev2.data); if (m.id && pending[m.id]) { pending[m.id].resolve(m.result || {}); delete pending[m.id]; } };
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Page.navigate", { url: "http://127.0.0.1:" + PORT_HTTP + "/" });
  await sleep(1500);

  var t0 = Date.now(), lastWave = -1, hbT = 0, deadline = Date.now() + 1000 * (parseInt(process.argv[2]) || 900);
  await tap("Enter"); /* start the run */
  await sleep(400);
  console.log("[t=0.0s] started; keyboard-only policy: flee flame threats, snap-aim nearest, hold-fire");

  while (Date.now() < deadline) {
    var s = await ev("(function(){return window.__gameState();})()");
    if (!s) break;
    if (s.phase === "win" || s.phase === "lose") {
      console.log("== PHASE:", s.phase, "| wave", s.wave, "| score", s.score, "| flame", s.flameHP + "/" + s.flameMax,
                  "| php", s.playerHP + "/" + s.playerMax, "| t=" + ((Date.now() - t0) / 1000).toFixed(1) + "s");
      if (s.phase === "win") { try { await shot("reviews/round-04/win-record.png"); console.log("== screenshot: reviews/round-04/win-record.png"); } catch (e) { console.log("shot fail", e.message); } }
      break;
    }
    if (s.draftActive) { await pickDraftCdp(); lastWave = -1; continue; }
    if (s.wave !== lastWave) {
      console.log("[t=" + ((Date.now() - t0) / 1000).toFixed(1) + "s] WAVE " + s.wave,
        "| flame " + s.flameHP + "|" + s.flameMax, "| score", s.score, "| embers", s.embers, "| upgrades:", (s.upgradesOwned || []).join(",") || "-");
      lastWave = s.wave;
    }
    /* T-027 telemetry: 1s heartbeat with flame AND player HP (wave logs only had flame) */
    if (Date.now() - hbT > 1000) { hbT = Date.now();
      console.log("[t=" + ((Date.now() - t0) / 1000).toFixed(1) + "s] W" + s.wave,
        "flame " + Math.round(s.flameHP), "| php " + Math.round(s.playerHP) + "/" + s.playerMax,
        "| alive", s.enemiesAlive, "| embers", s.embers); }
    /* read-only snapshot: enemies, player pos, drop pickups — same data as the
     * winning in-harness policy (T-029 port of econ-sim botStep). */
    var snap = await ev("(function(){var l=EMB.enemies&&Array.isArray(EMB.enemies.list)?EMB.enemies.list:[];" +
      "var pk=(EMB.combat&&EMB.combat.pickups)||(EMB.combat&&EMB.combat.debug&&EMB.combat.debug().pickups)||[];" +
      "return {e:l.filter(function(e){return !e.dead;}).map(function(e){return{x:e.x,y:e.y};})," +
      "p:{x:EMB.player.x,y:EMB.player.y},pk:Array.isArray(pk)?pk.map(function(q){return{x:q.x,y:q.y};}):[]};})()");
    snap = snap || { e: [], p: { x: 640, y: 360 }, pk: [] };
    var es = snap.e, P2 = snap.p;
    /* T-012 targeting: enemy NEAREST THE FLAME — the human camping heuristic. */
    var best = null, bd = 1e9;
    for (var j = 0; j < es.length; j++) {
      var fdx = es[j].x - 640, fdy = es[j].y - 360;
      var flameD = fdx * fdx + fdy * fdy;
      if (flameD < bd) { bd = flameD; best = es[j]; }
    }
    /* T-013 kite policy: walk toward the best target until ~160px, then hold.
     * When nothing lives within 240px of the flame, bank the nearest drop. */
    var keys = {}, tx = 640 + 200, ty = 360;
    if (best) {
      var mdx = best.x - P2.x, mdy = best.y - P2.y;
      var mdist = Math.sqrt(mdx * mdx + mdy * mdy) || 1;
      if (mdist > 160) { tx = best.x - mdx / mdist * 140; ty = best.y - mdy / mdist * 140; }
    } else {
      var near = false, k2;
      for (k2 = 0; k2 < es.length; k2++) { var gdx = es[k2].x - 640, gdy = es[k2].y - 360; if (gdx * gdx + gdy * gdy < 240 * 240) { near = true; break; } }
      if (!near && snap.pk.length) {
        var bp = null, bpd = 1e9, q;
        for (q = 0; q < snap.pk.length; q++) {
          var pdx = snap.pk[q].x - P2.x, pdy = snap.pk[q].y - P2.y, pdd = pdx * pdx + pdy * pdy;
          if (pdd < bpd) { bpd = pdd; bp = snap.pk[q]; }
        }
        if (bp) { tx = bp.x; ty = bp.y; }
      }
    }
    /* T-027 ONE policy addition: keep-distance from campers. The attrition source is
     * contact damage (enemies.js L234 P.hurt(pdmg)); husks 15 / stalkers 8 chew through
     * a standing player. When HP < 40 OR any enemy is within 120px, walk to ~240px from
     * the nearest camper — the flame regen then out-heals between chews. Aiming still
     * targets the flame-nearest threat; shots fly through the campers (beam band r+12). */
    var camp = null, cpd = 1e9, k3;
    for (k3 = 0; k3 < es.length; k3++) {
      var cdx = es[k3].x - P2.x, cdy = es[k3].y - P2.y;
      if (cdx * cdx + cdy * cdy < cpd) { cpd = cdx * cdx + cdy * cdy; camp = es[k3]; }
    }
    if (camp && (s.playerHP < 40 || Math.sqrt(cpd) < 120)) {
      var cdw = Math.sqrt(cpd) || 1, udx2 = -((camp.x - P2.x) / cdw), udy2 = -((camp.y - P2.y) / cdw);
      tx = camp.x + (P2.x - camp.x) / cdw * 240; ty = camp.y + (P2.y - camp.y) / cdw * 240;
    }
    var vdx = tx - P2.x, vdy = ty - P2.y;
    if (Math.abs(vdx) > 14) keys[vdx > 0 ? "KeyD" : "KeyA"] = 1;
    if (Math.abs(vdy) > 14) keys[vdy > 0 ? "KeyS" : "KeyW"] = 1;
    /* aim: continuous 8-way quantization at the flame-nearest target while
     * kiting — arrows held = fire. Beam band (r+12) forgives alignment. */
    if (best) keys[rayKey(best.x - P2.x, best.y - P2.y)] = 1;
    await hold(keys);
    await sleep(40);
  }
  process.exit(0);
});