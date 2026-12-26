#!/usr/bin/env node
/* agent-04 — controls collision probe (round-02 must-fix regression guard).
 * The y-band scans and even the judge's recording ctx missed this class:
 * labels at the RIGHT y, colliding HORIZONTALLY with keycaps.
 * Method: install a fillText recorder in-page, capture real draw ops for
 * menu/win/lose at 1280x720 AND 1920x1080, measure glyph widths with the
 * game's own fonts, then assert every label's left edge sits right of the
 * furthest cap edge (kbd math: cw = max(26, measure+14), centered at its x).
 * Usage: node tools/controlsprobe.js   (serves game/ on 8741, CDP 9223)
 */
var fs = require("fs"), path = require("path"), http = require("http");
var spawn = require("child_process").spawn;
var CHROME = "/snap/chromium/current/usr/lib/chromium-browser/chrome";
var PORT_HTTP = 8741, PORT_CDP = 9223;
var LABELS = ["move the wisp", "aim & hold-fire the beam", "dash (brief i-frames)"];

function serve() {
  var root = path.join(__dirname, "..", "game");
  return new Promise(function (res) {
    http.createServer(function (req, rq) {
      var f = req.url === "/" ? "/index.html" : req.url.split("?")[0];
      fs.readFile(root + f, function (e, buf) {
        if (e) { rq.writeHead(404); return rq.end("nope"); }
        rq.writeHead(200, { "Content-Type": f.endsWith(".js") ? "text/javascript"
          : f.endsWith(".css") ? "text/css" : "text/html" });
        rq.end(buf);
      });
    }).listen(PORT_HTTP, function () { res(); });
  });
}

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function main() {
  await serve();
  var proc = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--mute-audio",
    "--remote-debugging-port=" + PORT_CDP, "--window-size=1920,1080",
    "http://127.0.0.1:" + PORT_HTTP + "/index.html"
  ], { stdio: ["ignore", "pipe", "pipe"] });
  proc.stderr.on("data", function () {});

  var target;
  for (var i = 0; i < 40 && !target; i++) {
    try {
      var list = await (await fetch("http://127.0.0.1:" + PORT_CDP + "/json")).json();
      target = list.filter(function (t) { return t.type === "page"; })[0];
    } catch (e) { await sleep(300); }
  }
  var ws = new WebSocket(target.webSocketDebuggerUrl);
  var id = 0, pending = {};
  ws.addEventListener("message", function (ev) {
    var m = JSON.parse(ev.data);
    if (m.id && pending[m.id]) pending[m.id](m);
  });
  await new Promise(function (r) { ws.addEventListener("open", r, { once: true }); });
  function send(method, params) {
    return new Promise(function (res) {
      var n = ++id;
      pending[n] = res;
      ws.send(JSON.stringify({ id: n, method: method, params: params || {} }));
    });
  }
  async function ev(expr) {
    var r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result.result.value;
  }

  var report = [];
  for (const [w, h] of [[1280, 720], [1920, 1080]]) {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1 });
    /* phase loop: menu -> win -> lose, each re-recorded through a full frame */
    var phases = ["menu", "win", "lose"];
    if (w === 1280) await ev("(async()=>{window.__start=EMB.state;})()");
    for (const ph of phases) {
      if (ph === "win") await ev("EMB.state.win()");
      if (ph === "lose") await ev("EMB.state.lose()");
      if (ph === "menu") await ev("location.reload()", true); /* only first pass */
      await sleep(400);
      var ops = await ev(`new Promise(r=>{
        window.__ops=[];
        var proto=CanvasRenderingContext2D.prototype, of=proto.fillText;
        proto.fillText=function(t,x,y){
          if(typeof t==="string" && this.canvas.id==="game")
            window.__ops.push({t:t,x:x,y:y,a:this.textAlign,f:this.font});
          return of.apply(this,arguments);};
        requestAnimationFrame(()=>setTimeout(()=>{ proto.fillText=of; r(window.__ops); },120));})`);
      /* glyph widths with the game's own fonts (mono 12px for caps) */
      var glyphProbe = 'JSON.stringify((()=>{' +
        'var ctx=document.getElementById("game").getContext("2d");' +
        'var out={}; ["W","A","S","D","\u2191","\u2193","\u2190","\u2192","SPACE"].forEach(function(g){' +
        'ctx.font="12px Consolas, monospace"; out[g]=ctx.measureText(g).width;}); return out;})())';
      widths = JSON.parse(await ev(glyphProbe));
      /* dedupe by (text,x,y) — the loop redraws every frame */
      var seen = new Set(), uniq = [];
      for (const op of ops) {
        const k = op.t + "|" + Math.round(op.x) + "|" + Math.round(op.y);
        if (!seen.has(k)) { seen.add(k); uniq.push(op); }
      }
      var caps = uniq.filter(o => /Consolas/.test(o.f));
      var labels = uniq.filter(o => LABELS.includes(o.t));
      for (const L of labels) {
        /* labels are 13px UI font, left-aligned; find caps in the same y-band */
        const rowCaps = caps.filter(c => Math.abs(c.y - L.y) < 24);
        var worst = null;
        for (const c of rowCaps) {
          const cw = Math.max(26, (widths[c.t] || 12) + 14);
          const right = c.x + cw / 2; /* kbd() centers its glyph at x */
          if (!worst || right > worst.right) worst = { t: c.t, right };
        }
        report.push({ res: w + "x" + h, screen: ph, label: L.t,
          align: L.a, lx: Math.round(L.x),
          capRight: worst ? Math.round(worst.right) : null,
          nearestCap: worst ? worst.t : null,
          margin: worst ? +(L.x - worst.right).toFixed(1) : null });
      }
    }
  }
  var fails = report.filter(r => r.margin === null || r.margin < 2);
  for (const r of report) {
    console.log(`${r.res} ${r.screen.padEnd(5)} [${String(r.align).padEnd(6)}] "${r.label}" lx=${r.lx} capRight=${r.capRight} margin=${r.margin}`);
  }
  console.log(fails.length ? "COLLISIONS: " + fails.length : "PASS — all labels clear of keycaps, both resolutions, all three screens");
  if (fails.length) process.exitCode = 1;
  ws.close(); proc.kill();
}
main().catch(e => { console.error(e); process.exitCode = 1; });