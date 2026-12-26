/* tools/beam_diag.js — CDP one-shot dissection of the zero-damage bug. */
"use strict";
var PORT_HTTP = 8743, PORT_CDP = 9225;
var URL = "http://127.0.0.1:" + PORT_HTTP + "/index.html";
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
var http = require("http"), fs = require("fs"), path = require("path");
var MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
var srv = http.createServer(function (req, res) {
  var f = path.join(path.resolve(__dirname, "../game"), req.url === "/" ? "index.html" : req.url.split("?")[0]);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end("nope"); }
  res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
});
var ws, msgId = 0, pending = {};
function cdp(method, params) {
  return new Promise(function (resolve) { var id = ++msgId; pending[id] = resolve; ws.send(JSON.stringify({ id: id, method: method, params: params || {} })); setTimeout(function () { if (pending[id]) { delete pending[id]; resolve({}); } }, 8000); });
}
async function ev(x) { var r = await cdp("Runtime.evaluate", { expression: x, returnByValue: true }); return r.result && r.result.value; }
srv.listen(PORT_HTTP, async function () {
  var BIN = "/snap/chromium/current/usr/lib/chromium-browser/chrome";
  var proc = require("child_process").spawn(BIN, ["--headless=new", "--disable-gpu", "--no-sandbox", "--window-size=1280,720", "--remote-debugging-port=" + PORT_CDP, "about:blank"], { stdio: "ignore" });
  var targets = null;
  for (var i = 0; i < 40 && !targets; i++) { await sleep(250); try { var l = await (await fetch("http://127.0.0.1:" + PORT_CDP + "/json/list")).json(); targets = l.find(function (t) { return t.type === "page"; }); } catch (e) {} }
  ws = new WebSocket(targets.webSocketDebuggerUrl);
  await new Promise(function (r) { ws.onopen = r; });
  ws.onmessage = function (ev2) { var m = JSON.parse(ev2.data); if (m.id && pending[m.id]) { pending[m.id](m.result || {}); delete pending[m.id]; } };
  await cdp("Page.enable"); await cdp("Runtime.enable");
  await cdp("Page.navigate", { url: URL });
  await sleep(1200);

  console.log("boot:", await ev("JSON.stringify({ph:EMB.state.phase, mods: typeof EMB.combat.update + '/' + typeof EMB.enemies.spawn})"));
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", code: "Enter", key: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(120);
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", code: "Enter", key: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(400);

  /* lone shade on the aim axis, one aimed burst, no clearing */
  await ev("(function(){ EMB.enemies.list.length = 0; EMB.enemies.spawn('shade',{x:820,y:360}); return 1; })()");
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", code: "ArrowRight", key: "ArrowRight", windowsVirtualKeyCode: 39 });
  await sleep(700);

  console.log("mid:", await ev("(function(){var e=EMB.enemies.list[0],b=EMB.combat.list[0];return JSON.stringify({phase:EMB.state.phase,hp:e&&Math.round(e.hp*100)/100,ex:e&&Math.round(e.x),ey:e&&e.y,ehit:typeof (e&&e.hit),dead:e&&e.dead,bul:(EMB.combat.list||[]).map(function(x){return Math.round(x.x)+','+Math.round(x.y)+'|'+x.vx+'|dmg'+Math.round(x.dmg*10)/10}),aim:JSON.stringify(EMB.input.aiming?EMB.input.aim():null),player:{x:Math.round(EMB.player.x),y:Math.round(EMB.player.y)}})})()"));
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", code: "ArrowRight", key: "ArrowRight", windowsVirtualKeyCode: 39 });

  /* manual damage: does e.hit work at all? */
  console.log("manual hit(8):", await ev("(function(){var e=EMB.enemies.list[0];e.hit(8);return JSON.stringify({hp:e.hp,dead:e.dead})})()"));
  console.log("spawn returns:", await ev("(function(){var w=EMB.enemies.spawn('wisp',{x:900,y:360});return w===null?'NULL':'ok, hit='+typeof (w&&w.hit)})()"));
  console.log("reap path:", await ev("(function(){var e=EMB.enemies.list[0];e.hp=0.5;return new Promise(function(res){setTimeout(function(){res(JSON.stringify({hp:e.hp,dead:e.dead,score:EMB.state.score}))},500)})})()"));
  proc.kill("SIGTERM"); srv.close(); process.exit(0);
});