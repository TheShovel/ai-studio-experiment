import fs from 'node:fs';
import path from 'node:path';

function pad(n) { return String(n).padStart(2, '0'); }
export function localTime(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
export function truncate(s, n) {
  if (s === undefined || s === null) return '';
  const str = typeof s === 'string' ? s : JSON.stringify(s);
  if (str.length <= n) return str;
  return str.slice(0, n) + ` ... [truncated ${str.length - n} chars]`;
}
export function extractText(result) {
  if (!result) return '';
  if (typeof result === 'string') return result;
  if (Array.isArray(result.content)) {
    return result.content.filter(c => c && (c.type === 'text' || typeof c.text === 'string')).map(c => c.text || '').join('\n');
  }
  if (typeof result.text === 'string') return result.text;
  if (result.content) return JSON.stringify(result.content);
  return JSON.stringify(result);
}

export class Logger {
  constructor(logsDir) {
    this.logsDir = logsDir;
    this.eventsFile = path.join(logsDir, 'events.jsonl');
    this.timelineFile = path.join(logsDir, 'timeline.md');
    this.agentsDir = path.join(logsDir, 'agents');
    this.seq = 0;
    fs.mkdirSync(this.agentsDir, { recursive: true });
    try {
      const last = fs.readFileSync(this.eventsFile, 'utf8').trim().split('\n').pop();
      if (last) this.seq = JSON.parse(last).seq || 0;
    } catch {}
    if (!fs.existsSync(this.timelineFile)) {
      fs.writeFileSync(this.timelineFile, `# AI Game Studio Timeline\n\nStarted: ${localTime()}\n\n`);
    }
    // truncate live tails on restart marker handled by caller
  }

  event(type, data = {}) {
    const rec = { seq: ++this.seq, ts: new Date().toISOString(), type, ...data };
    fs.appendFileSync(this.eventsFile, JSON.stringify(rec) + '\n');
    return rec;
  }

  timeline(md) {
    fs.appendFileSync(this.timelineFile, md.endsWith('\n') ? md : md + '\n');
  }

  agentLine(agent, md) {
    const file = path.join(this.agentsDir, `${agent}.md`);
    fs.appendFileSync(file, md.endsWith('\n') ? md : md + '\n');
  }
}
