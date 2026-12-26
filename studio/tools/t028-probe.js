#!/usr/bin/env node
/* agent-04 — T-028 runtime proof: does nameFlash bleed through the win veil?
 * Scenario (the CEO's repro): boss alive → flash in flight (1.6s) → win wins.
 * Then record fillText for one frame on the WIN screen and check no overlay
 * glyphs ("— NAME —", "WAVE n") appear. Also sanity-records a PLAYING-phase
 * control: same spawn with no state.win() MUST still show the flash.
 */
var fs = require("fs"), path = require("path"), http = require("http");
var spawn = require("child_process").spawn;
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function main() {
  var root = path.join(__dirname, "..", "game");
  await new Promise(function (res) {
    http.createServer(function (rq, out) {
      var f = rq.url === "/" ? "/index.html" : rq.url.split("?")[0];
      fs.readFile(root + f, function (e, buf) {
        if (e) { out.writeHead(404); return out.end(); }
        out.writeHead(200, { "Content-Type": f.endsWith(".js") ? "text/javascript"
          : f.endsWith(".css") ? "text/css" : "text/html" });
        out.end(buf);
      });
    }).listen(8741, res);
  });
  var proc = spawn("/snap/chromium/current/usr/lib/chromium-browser/chrome",
    ["--headless=new", "--no-sandbox", "--disable-gpu", "--mute-audio",
     "--remote-debugging-port=9223", "http://127.0.0.1:8741/index.html"],
    { stdio: ["ignore", "pipe", "pipe"] });
  proc.stderr.on("data", function () {});
  var target;
  for (var i = 0; i < 40 && !target; i++) {
    try { target = (await (await fetch("http://127.0.0.1:9223/json")).json())
      .filter(function (t) { return t.type === "page"; })[0]; } catch (e) { await sleep(300); }
  }
  var ws = new WebSocket(target.webSocketDebuggerUrl), id = 0, pending = {};
  ws.addEventListener("message", function (ev) {
    var m = JSON.parse(ev.data); if (m.id && pending[m.id]) pending[m.id](m);
  });
  await new Promise(function (r) { ws.addEventListener("open", r, { once: true }); });
  function send(m, p) { return new Promise(function (res) { var n = ++id; pending[n] = res; ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); }); }
  async function ev(expr, wait) {
    var r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: !!wait });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result.result.value;
  }
  /* recorder snippet shared by both scenarios */
  var REC = `new Promise(function(r){ window.__ops=[];
    var proto=CanvasRenderingContext2D.prototype, of=proto.fillText;
    proto.fillText=function(t,x,y){ if(typeof t==="string"&&this.canvas.id==="game")
      window.__ops.push(String(t)); return of.apply(this,arguments); };
    requestAnimationFrame(function(){ setTimeout(function(){ proto.fillText=of; r(window.__ops); },120); }); })`;

  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1 });
  await sleep(500);
  await ev("EMB.state.setState('playing')"); await sleep(300);

  /* CONTROL (playing phase): flash must be visible on-frame */
  await ev("EMB.enemies.spawn('umbra', {})"); await sleep(120);
  var ctl = await ev(REC, true);
  var ctlFlash = ctl.filter(function (t) { return /—.*—|WAVE/.test(t); });

  /* BLEED scenario: flash in flight → win within the window */
  await ev("EMB.enemies.spawn('umbra', {})"); /* respawn; nameFlash reset to t=1.6 */
  await ev("EMB.state.win()"); await sleep(30);
  var winOps = await ev(REC, true);
  /* overlay-bleed glyphs only: phase flashes and announce banners. "— CONTROLS —"
     is the win screen's own heading, and "WAVE n" is the HUD wave counter. */
  var bleed = winOps.filter(function (t) {
    return (/^—.*—$/.test(t) || /^WAVE \d+$/.test(t)) && t !== "— CONTROLS —";
  });

  console.log("control phase=playing: overlay glyphs =", JSON.stringify(ctlFlash));
  console.log("bleed scenario: phase=" + await ev("EMB.state.phase") + ", flash glyphs on win frame =", JSON.stringify(bleed));
  console.log(ctlFlash.length > 0 && bleed.length === 0
    ? "PASS — flash renders in playing, suppressed through the win veil (T-028)"
    : "FAIL — control=" + ctlFlash.length + " bleed=" + bleed.length);
  ws.close(); proc.kill(); process.exitCode = (ctlFlash.length > 0 && bleed.length === 0) ? 0 : 1;
}
main().catch(function (e) { console.error(e); process.exitCode = 1; });