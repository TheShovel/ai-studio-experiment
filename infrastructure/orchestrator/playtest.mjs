#!/usr/bin/env node
// Automated browser smoke test for AI Game Studio release candidates.
// Usage: node playtest.mjs <gameDir> <outDir> [--play-ms 20000]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/aitv-studio/producer/tools/node_modules/playwright-core');
const { PNG } = require('/home/aitv-studio/producer/tools/node_modules/pngjs');

const args = process.argv.slice(2);
let gameDir = args[0];
let outDir = args[1];
let playMs = 20000;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--play-ms') playMs = parseInt(args[i + 1], 10) || playMs;
}
if (!gameDir || !outDir) { console.error('Usage: playtest.mjs <gameDir> <outDir> [--play-ms N]'); process.exit(2); }
gameDir = path.resolve(gameDir);
outDir = path.resolve(outDir);
fs.mkdirSync(outDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
};

function startServer(root) {
  const server = http.createServer((req, res) => {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const file = path.resolve(root, rel);
      if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403); res.end('forbidden'); return; }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        if (rel === 'favicon.ico') { res.writeHead(204); res.end(); return; }
        res.writeHead(404); res.end('not found'); return;
      }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    } catch (e) { res.writeHead(500); res.end('server error'); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function analyzePng(buf) {
  try {
    const png = PNG.sync.read(buf);
    const colors = new Set();
    let n = 0, sum = 0, sum2 = 0, hash = 2166136261;
    for (let y = 0; y < png.height; y += 4) {
      for (let x = 0; x < png.width; x += 4) {
        const i = (png.width * y + x) * 4;
        const r = png.data[i], g = png.data[i + 1], b = png.data[i + 2];
        if (colors.size < 5000) colors.add((r >> 3) << 10 | (g >> 3) << 5 | (b >> 3));
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        sum += luma; sum2 += luma * luma; n++;
        hash ^= (r + g * 31 + b * 131 + x * 7 + y * 13) | 0; hash = Math.imul(hash, 16777619) >>> 0;
      }
    }
    const mean = sum / n;
    const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    return { distinctColors: colors.size, meanLuma: Math.round(mean * 10) / 10, lumaStd: Math.round(std * 10) / 10, hash: hash.toString(16), width: png.width, height: png.height };
  } catch (e) {
    return { error: String(e) };
  }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

const result = {
  startedAt: new Date().toISOString(),
  gameDir,
  ok: false,
  hookPresent: false,
  initialState: null,
  startedVia: null,
  startAttempts: [],
  statesCount: 0,
  controlChanges: 0,
  keysTried: [],
  changedKeys: [],
  phasesObserved: [],
  endState: null,
  reachedWin: false,
  reachedLose: false,
  restartTested: false,
  restartWorks: null,
  screenshots: [],
  framesDiffer: false,
  consoleErrors: [],
  consoleWarnings: [],
  pageErrors: [],
  requestFailures: [],
  externalRequests: [],
  wideViewport: null,
  readme: null,
  gameFiles: [],
  fatalError: null,
};

try {
  result.gameFiles = (function walk(dir, base = dir) {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === '.git') continue;
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walk(p, base));
      else out.push(path.relative(base, p));
    }
    return out.slice(0, 200);
  })(gameDir);
  const readmePath = path.join(gameDir, 'README.md');
  result.readme = fs.existsSync(readmePath) ? fs.readFileSync(readmePath, 'utf8').slice(0, 6000) : null;
} catch (e) {
  result.fatalError = `Cannot read game dir: ${e.message}`;
}

const server = await startServer(gameDir);
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
const t0 = Date.now();

async function snap(page, name) {
  const file = path.join(outDir, name);
  const buf = await page.screenshot({ path: file });
  const a = analyzePng(buf);
  const entry = { file: path.relative(outDir, file), ts: Date.now() - t0, ...a };
  result.screenshots.push(entry);
  return entry;
}
async function getState(page) {
  try {
    const s = await page.evaluate(() => {
      if (typeof window.__gameState !== 'function') return null;
      try { return window.__gameState(); } catch (e) { return { __error: String(e) }; }
    });
    if (s === null) return null;
    try { return JSON.parse(JSON.stringify(s)); } catch { return String(s); }
  } catch { return null; }
}
function phaseOf(s) {
  return s && typeof s === 'object' && typeof s.phase === 'string' ? s.phase.toLowerCase() : null;
}
function addPhase(s) {
  const p = phaseOf(s);
  if (p && !result.phasesObserved.includes(p)) result.phasesObserved.push(p);
}

try {
  browser = await chromium.launch({
    executablePath: '/usr/bin/chromium-browser',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on('console', (msg) => {
    const t = msg.type();
    if (t === 'error') result.consoleErrors.push(msg.text().slice(0, 500));
    else if (t === 'warning') { if (result.consoleWarnings.length < 30) result.consoleWarnings.push(msg.text().slice(0, 300)); }
  });
  page.on('pageerror', (err) => result.pageErrors.push(String(err).slice(0, 500)));
  page.on('requestfailed', (req) => {
    if (result.requestFailures.length < 30) result.requestFailures.push(`${req.method()} ${req.url()} :: ${req.failure()?.errorText}`);
  });
  page.on('request', (req) => {
    const u = req.url();
    if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) {
      if (result.externalRequests.length < 30) result.externalRequests.push(u.slice(0, 300));
    }
  });

  const indexExists = fs.existsSync(path.join(gameDir, 'index.html'));
  if (!indexExists) {
    result.fatalError = 'game/index.html is missing';
  } else {
    await page.goto(base + '/index.html', { waitUntil: 'load', timeout: 30000 });
    // wait for hook to appear (modules may load async)
    for (let i = 0; i < 20; i++) {
      result.hookPresent = await page.evaluate(() => typeof window.__gameState === 'function');
      if (result.hookPresent) break;
      await sleep(250);
    }
    await sleep(900);
    await snap(page, '01-load.png');
    let state = await getState(page);
    result.initialState = state;
    addPhase(state);

    const tryStart = async (label, fn) => {
      const before = JSON.stringify(await getState(page));
      const beforeShot = await snap(page, `start-try-${result.startAttempts.length}.png`);
      await fn();
      await sleep(700);
      const afterState = await getState(page);
      const after = JSON.stringify(afterState);
      const p = phaseOf(afterState);
      let changed = before !== after || (p && p !== 'menu');
      if (!changed && !result.hookPresent) {
        const s2 = await snap(page, `start-try-after-${result.startAttempts.length}.png`);
        changed = s2.hash !== beforeShot.hash;
      }
      result.startAttempts.push({ label, changed, phase: p });
      if (changed) {
        if (p && p !== 'menu') result.startedVia = label;
        else if (!result.startedVia) result.startedVia = label;
        addPhase(afterState);
        return afterState;
      }
      return null;
    };

    if (phaseOf(state) && phaseOf(state) !== 'menu') {
      result.startedVia = `already-${phaseOf(state)}`;
    } else {
      const tries = [
        ['Enter', () => page.keyboard.press('Enter')],
        ['Space', () => page.keyboard.press('Space')],
        ['click-center', () => page.mouse.click(640, 360)],
        ['KeyW', () => page.keyboard.press('KeyW')],
        ['click-start-area', () => page.mouse.click(640, 480)],
        ['ArrowUp', () => page.keyboard.press('ArrowUp')],
      ];
      for (const [label, fn] of tries) {
        if (result.startedVia) break;
        state = await tryStart(label, fn) || await getState(page);
      }
    }
    state = await getState(page);
    addPhase(state);
    await sleep(500);
    await snap(page, '02-after-start.png');

    // Play loop
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'KeyA', 'KeyD', 'KeyS', 'Space', 'KeyJ', 'ArrowUp', 'KeyW', 'KeyK', 'KeyE', 'KeyZ', 'KeyX', 'KeyC'];
    let seed = 1234567;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const playStart = Date.now();
    let lastShot = playStart;
    let prevState = JSON.stringify(state);
    let lastShotHash = result.screenshots[result.screenshots.length - 1]?.hash;
    let shotIdx = 0;
    let i = 0;
    let endState = null;
    const endPhases = new Set(['win', 'won', 'victory', 'lose', 'lost', 'gameover', 'game_over', 'dead', 'defeat', 'failed']);
    while (Date.now() - playStart < playMs) {
      const key = keys[Math.floor(rnd() * keys.length)];
      result.keysTried.push(key);
      const hold = 150 + Math.floor(rnd() * 350);
      try {
        await page.keyboard.down(key);
        await sleep(hold);
        await page.keyboard.up(key);
      } catch {}
      await sleep(120);
      state = await getState(page);
      addPhase(state);
      const cur = JSON.stringify(state);
      if (cur !== prevState) {
        result.controlChanges++;
        if (!result.changedKeys.includes(key)) result.changedKeys.push(key);
        prevState = cur;
      }
      i++;
      if (Date.now() - lastShot > 2500) {
        const s = await snap(page, `03-play-${String(shotIdx++).padStart(2, '0')}.png`);
        if (lastShotHash && s.hash !== lastShotHash) result.framesDiffer = true;
        lastShotHash = s.hash;
        lastShot = Date.now();
      }
      const p = phaseOf(state);
      if (p && endPhases.has(p)) {
        endState = state;
        result.endState = state;
        result.reachedWin = ['win', 'won', 'victory'].includes(p);
        result.reachedLose = ['lose', 'lost', 'gameover', 'game_over', 'dead', 'defeat', 'failed'].includes(p);
        await snap(page, '04-end-state.png');
        break;
      }
    }
    if (result.framesDiffer === false && result.screenshots.length >= 4) {
      const extra = await snap(page, '05-final-play.png');
      const prev = result.screenshots[result.screenshots.length - 2];
      if (prev && extra.hash !== prev.hash) result.framesDiffer = true;
    }
    result.statesCount = result.controlChanges;

    // Restart test if an end state was reached
    if (result.endState) {
      result.restartTested = true;
      for (const key of ['KeyR', 'Enter', 'Space']) {
        try { await page.keyboard.press(key); } catch {}
        await sleep(700);
        const s = await getState(page);
        addPhase(s);
        const p = phaseOf(s);
        if (!p || p === 'menu' || p === 'playing') {
          result.restartWorks = true;
          result.restartVia = key;
          break;
        }
      }
      if (result.restartWorks === null) result.restartWorks = false;
      await snap(page, '06-after-restart.png');
    }

    // Wide viewport sanity
    await page.setViewportSize({ width: 1920, height: 1080 });
    await sleep(700);
    const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    const wideShot = await snap(page, '07-wide-1920.png');
    result.wideViewport = { screenshot: wideShot.file, overflowX };
    state = await getState(page);
    result.finalState = state;
  }
} catch (e) {
  result.fatalError = `Playtest exception: ${String(e && e.stack || e).slice(0, 1500)}`;
} finally {
  try { if (browser) await browser.close(); } catch {}
  try { server.close(); } catch {}
}

result.durationMs = Date.now() - t0;
result.ok = Boolean(
  !result.fatalError && result.hookPresent && result.startedVia &&
  result.controlChanges > 0 && result.pageErrors.length === 0
);
fs.writeFileSync(path.join(outDir, 'smoke.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  ok: result.ok, hookPresent: result.hookPresent, startedVia: result.startedVia,
  controlChanges: result.controlChanges, phasesObserved: result.phasesObserved,
  reachedWin: result.reachedWin, reachedLose: result.reachedLose, restartWorks: result.restartWorks,
  framesDiffer: result.framesDiffer, consoleErrors: result.consoleErrors.length,
  pageErrors: result.pageErrors.length, fatalError: result.fatalError,
}, null, 2));
process.exit(0);
