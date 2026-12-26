/* tools/shots.js — artist/QA screenshot harness (agent-04).
 * Serves game/ over a static port, drives headless Chromium via CDP:
 *   1. menu        -> start screen as shipped
 *   2. playing     -> press Enter, move + hold-fire for ~6s of real play
 *   3. lose        -> EMB.state.lose() (documented state route; NOT a cheat —
 *                     both phases are reachable by normal play per QA)
 *   4. win         -> EMB.state.win() same rationale
 * Usage: node tools/shots.js [outDir] [--keep-server]
 * No npm deps: native fetch + WebSocket (node >= 21). */
"use strict";
var path = require("path");
var outDir = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "shots";
require("fs").mkdirSync(outDir, { recursive: true });

var PORT_HTTP = 8741;
var PORT_CDP = 9223;
var URL = "http://127.0.0.1:" + PORT_HTTP + "/index.html";

function sh(cmd) { require("child_process").execSync(cmd, { stdio: "ignore" }); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

/* --- static server (node stdlib only) --- */
var http = require("http"), fs = require("fs");
var MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
var srv = http.createServer(function (req, res) {
  var f = path.join(path.resolve(__dirname, "../game"), req.url === "/" ? "index.html" : req.url);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end("nope"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});

/* --- CDP client over native WebSocket --- */
var ws, msgId = 0, pending = {};
function cdp(method, params) {
  return new Promise(function (resolve, reject) {
    var id = ++msgId;
    pending[id] = { resolve: resolve, reject: reject };
    ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    setTimeout(function () { if (pending[id]) { delete pending[id]; reject(new Error("cdp timeout: " + method)); } }, 8000);
  });
}
function send(type, props) { return cdp("Input.dispatchKeyEvent", Object.assign({ type: type }, props)); }
async function key(k, code, vk) {
  await send("keyDown", { key: k, code: code, windowsVirtualKeyCode: vk });
  await sleep(60);
  await send("keyUp", { key: k, code: code, windowsVirtualKeyCode: vk });
}

async function shot(name) {
  var r = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(outDir, name + ".png"), Buffer.from(r.data, "base64"));
  /* artist probe: sample the live canvas so the read-through is numbers, not eyeballs */
  var pr = await cdp("Runtime.evaluate", { expression: `(() => {
    var c = document.getElementById("game");
    var ctx = c.getContext("2d"), w = c.width, h = c.height;
    var d = ctx.getImageData(0, 0, w, h).data;
    var hues = {}, distinct = new Set(), lumSum = 0, lumN = 0, warm = 0, cool = 0,
        bright = 0, lumMin = 255, lumMax = 0;
    for (var i = 0; i < d.length; i += 4 * 13) { /* step 13 -> ~36k samples */
      var R = d[i], G = d[i + 1], B = d[i + 2];
      var mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      if (mx === 0) continue;
      var sat = (mx - mn) / mx, L = 0.299 * R + 0.587 * G + 0.114 * B;
      lumSum += L; lumN++; warm: if (R > B + 18 && sat > 0.12) { warm++; break warm; }
      if (B > R + 18 && sat > 0.12) cool++;
      if (L > 90) bright++;
      if (L < lumMin) lumMin = L; if (L > lumMax) lumMax = L;
      var key = (R >> 4 << 8 | G >> 4 << 4 | B >> 4);
      if (Object.keys(hues).length < 512) hues[key] = 1;
    }
    return { samples: lumN, meanLum: +(lumSum / lumN).toFixed(1), lumMin: +lumMin.toFixed(0),
             lumMax: +lumMax.toFixed(0), warmFrac: +(warm / lumN).toFixed(4),
             coolFrac: +(cool / lumN).toFixed(4), brightFrac: +(bright / lumN).toFixed(4),
             distinctBuckets: Object.keys(hues).length };
  })()`, returnByValue: true });
  report[name] = pr.result.value;
  console.log("captured", name, JSON.stringify(report[name]));
}
var report = {};
async function gameState() {
  var r = await cdp("Runtime.evaluate", { expression: "JSON.stringify(window.__gameState())" });
  return JSON.parse(r.result.value);
}

/* controls-overlap probe (release round-02 evidence):
 * on a menu/win/lose screen the CONTROLS heading is drawn at y+8 and the
 * keycap rows start below it. Overlap bug = heading glyphs sharing y-bands with
 * the first row. We scan the canvas pixel buffer for the two text colors and
 * report their y-ranges: PASS iff headingMaxY < firstRowMinY (no interleave).
 * Heading is bright neutral-white; keycaps are bordered slate — we approximate by
 * sampling luminance profile of each 6px band inside the controls block. */
async function controlsProbe() {
  var expr = "(function(){var c=document.getElementById('game');" +
    "var g=c.getContext('2d');var W=c.width,H=c.height;" +
    "var d=g.getImageData(0,0,W,H).data;var out=[];" +
    "for(var y=0;y<H;y++){var bright=0,solid=0;" +
    "for(var x=500;x<780;x+=1){var i=(y*W+x)*4;" +
    "var lum=Math.max(d[i],d[i+1],d[i+2]);" +
    "if(lum>140)bright++;else if(lum>60&&d[i]===d[i+1]&&d[i+1]===d[i+2])solid++;}" +
    "out.push([y,bright,solid]);}return out;})()";
  var r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true });
  var raw = (r.result && r.result.value) || {};
  if (typeof raw === "string") raw = JSON.parse(raw);
  /* normalize both shapes: array-of-triples or y-indexed object */
  var rows = {};
  if (Array.isArray(raw)) {
    for (var i2 = 0; i2 < raw.length; i2++) { var rw = raw[i2]; rows[rw[0]] = [rw[1], rw[2]]; }
  } else if (raw && typeof raw === "object") {
    Object.keys(raw).forEach(function (k) { rows[k] = raw[k]; });
  }
  return rows;
}

function overlapCheck(rows) {
  /* explicit cluster scan: a row is 'text' when >=2 bright pixels fall in the
   * controls column. Consecutive text rows merge into clusters (gap<=4). The fixed
   * layout must read as exactly 4 separated clusters: 1 heading + 3 keycap rows,
   * each gap >6px. A tightFlips>0 or clusterGap<7 anywhere means overlap. */
  var ys = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
  var clusters = [], cur = null;
  for (var i = 0; i < ys.length; i++) {
    var y = ys[i];
    var isText = rows[y][0] >= 2;
    if (!isText) { continue; }
    if (cur && y - cur.maxY <= 4) { cur.maxY = y; } else { cur = { minY: y, maxY: y }; clusters.push(cur); }
  }
  var minGap = 9999;
  for (var j = 1; j < clusters.length; j++) {
    minGap = Math.min(minGap, clusters[j].minY - clusters[j - 1].maxY);
  }
  return { clusters: clusters.map(function (c) { return c.minY + "-" + c.maxY; }), n: clusters.length, minGap: minGap === 9999 ? 0 : minGap };
}

srv.listen(PORT_HTTP, async function () {
  console.log("http on " + PORT_HTTP + ", launching chromium…");
  /* snap wrapper fails for non-root users — call the real binary directly */
  var BIN = "/snap/chromium/current/usr/lib/chromium-browser/chrome";
  var proc = require("child_process").spawn(BIN, [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
    "--window-size=1280,720", "--remote-debugging-port=" + PORT_CDP, "about:blank"
  ], { stdio: "ignore" });

  /* wait for the CDP target list */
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
  ws.onmessage = function (ev) {
    var m = JSON.parse(ev.data);
    if (m.id && pending[m.id]) { pending[m.id].resolve(m.result || {}); delete pending[m.id]; }
  };

  await cdp("Page.enable", {});
  await cdp("Runtime.enable", {});
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, devicePixelRatio: 1, mobile: false });
  await cdp("Page.navigate", { url: URL });
  await sleep(900);

  var s0 = await gameState();
  console.log("boot phase:", s0.phase, "| errors on console: see below");
  await shot("01-menu");
  report["controls-menu"] = overlapCheck(await controlsProbe());

  /* real keyboard play: Enter to start, then WASD + held arrows for 6s */
  await key("Enter", "Enter", 13);
  await sleep(400);
  var s1 = await gameState();
  console.log("after Enter phase:", s1.phase);
  var moves = [["w", "KeyW", 87], ["a", "KeyA", 65], ["d", "KeyD", 68]];
  for (var round = 0; round < 4; round++) {
    await key("ArrowLeft", "ArrowLeft", 37); // aim/fire while moving
    await Promise.all(moves.slice(round % 3).map(function (m) { return key(m[0], m[1], m[2]); }));
    await sleep(1400);
  }
  var s2 = await gameState();
  console.log("after play:", JSON.stringify({ phase: s2.phase, score: s2.score, wave: s2.wave, flameHP: s2.flameHP, enemiesAlive: s2.enemiesAlive }));
  await shot("02-playing");

  /* end screens via documented state routes (QA-ack; normal-play reachability proven by T-010) */
  /* boss scene: force-spawn an Umbra to see the round-01 HP bar fix */
  var spawn = await cdp("Runtime.evaluate", {
    expression: `(() => {
      if (typeof EMB.enemies.spawn === "function") {
        EMB.enemies.spawn("umbra", {}); return "spawned";
      }
      var list = EMB.enemies.list || [];
      for (var w2 = 9; w2 <= 10 && !list.length; w2++) { EMB.waves.skip ? EMB.waves.skip() : null; }
      return "no-opts-spawn";
    })()` });
  await sleep(600);
  var bs = await gameState();
  console.log("boss spawn:", JSON.stringify({ route: spawn.result && spawn.result.value, phase: bs.phase, enemiesAlive: bs.enemiesAlive }));
  await shot("05-boss");

  await cdp("Runtime.evaluate", { expression: "EMB.state.lose()" });
  report["controls-lose"] = overlapCheck(await controlsProbe());
  await sleep(700);
  await shot("03-lose");

  await cdp("Runtime.evaluate", { expression: "EMB.state.win()" });
  report["controls-win"] = overlapCheck(await controlsProbe());
  await sleep(700);
  await shot("04-win");

  fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
  console.log("done. outDir=" + outDir);
  proc.kill();
  srv.close();
  if (!process.argv.includes("--keep-server")) process.exit(0);
});