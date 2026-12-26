#!/usr/bin/env node
// Studio CLI for worker agents. Immutable, root-owned, run by the aitv user.
// All team state changes go through this CLI so they are logged canonically.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';

const ROOT = '/home/aitv-studio/studio';
const META = path.join(ROOT, '.meta');
const SOCKET = '/home/aitv-studio/run/studio.sock';
const AGENT = process.env.STUDIO_AGENT || 'unknown';
const AGENTS = Array.from({ length: 10 }, (_, i) => `agent-${String(i + 1).padStart(2, '0')}`);

function sleepMs(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function nowIso() { return new Date().toISOString(); }
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJsonAtomic(file, data) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}
function withLock(fn) {
  fs.mkdirSync(META, { recursive: true });
  const lock = path.join(META, 'lock');
  for (let i = 0; i < 200; i++) {
    try {
      fs.mkdirSync(lock);
      try { return fn(); } finally { try { fs.rmdirSync(lock); } catch {} }
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      sleepMs(25);
    }
  }
  throw new Error('Could not acquire studio lock (busy). Try again.');
}
function nextId(prefix) {
  return withLock(() => {
    const file = path.join(META, 'counter.json');
    const c = readJson(file, { seq: 0 });
    c.seq = (c.seq || 0) + 1;
    writeJsonAtomic(file, c);
    return `${prefix}-${String(c.seq).padStart(6, '0')}`;
  });
}

function emitEvent(ev) {
  return new Promise((resolve) => {
    const payload = JSON.stringify({ ts: nowIso(), source: 'cli', agent: AGENT, ...ev }) + '\n';
    let finished = false;
    const sock = net.connect(SOCKET);
    const finish = (ok) => {
      if (finished) return;
      finished = true;
      sock.destroy();
      if (!ok) {
        try {
          fs.mkdirSync(META, { recursive: true });
          fs.appendFileSync(path.join(META, 'cli-fallback.jsonl'), payload);
        } catch {}
      }
      resolve();
    };
    sock.setTimeout(1500);
    sock.on('connect', () => sock.write(payload));
    sock.on('data', (d) => { if (String(d).includes('ok')) finish(true); });
    sock.on('timeout', () => finish(false));
    sock.on('error', () => finish(false));
  });
}

function parseArgs(argv) {
  const flags = {};
  const pos = [];
  const boolFlags = new Set(['stdin']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (boolFlags.has(key)) { flags[key] = true; continue; }
      const val = argv[i + 1];
      if (val === undefined) throw new Error(`Flag --${key} needs a value`);
      flags[key] = val;
      i++;
    } else pos.push(a);
  }
  return { flags, pos };
}

function leadId() {
  return readJson(path.join(META, 'lead.json'), null)?.lead || null;
}
function rolesMap() {
  return readJson(path.join(META, 'roles.json'), {});
}

function appendInbox(to, from, body, kind, entryId) {
  const file = path.join(ROOT, 'inbox', `${to}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const header = `### [${entryId}] ${nowIso()} | from ${from} | ${kind}\n`;
  fs.appendFileSync(file, `${header}${body}\n\n`);
}
function mentionsIn(text) {
  const out = new Set();
  for (const m of text.matchAll(/@(agent-\d{2})/g)) if (AGENTS.includes(m[1])) out.add(m[1]);
  return [...out];
}

function tasksFile() { return path.join(ROOT, 'board', 'tasks.json'); }
function loadTasks() {
  const d = readJson(tasksFile(), { nextId: 1, tasks: [] });
  if (!Array.isArray(d.tasks)) d.tasks = [];
  if (!d.nextId) d.nextId = d.tasks.length + 1;
  return d;
}
function saveTasks(d) {
  fs.mkdirSync(path.join(ROOT, 'board'), { recursive: true });
  writeJsonAtomic(tasksFile(), d);
  renderTasksMd(d);
}
function renderTasksMd(d) {
  const groups = [
    ['Doing', t => t.status === 'doing'],
    ['Blocked', t => t.status === 'blocked'],
    ['Todo', t => t.status === 'todo'],
    ['Done', t => t.status === 'done'],
  ];
  const lines = [`# Task Board`, ``, `Updated: ${nowIso()}`, ``];
  for (const [name, pred] of groups) {
    const list = d.tasks.filter(pred);
    lines.push(`## ${name} (${list.length})`, '');
    if (!list.length) lines.push('_none_', '');
    for (const t of list) {
      const bits = [`- [${t.id}] (${t.priority}) ${t.title} - owner: ${t.owner || 'unassigned'} - status: ${t.status}`];
      if (t.detail) bits.push(`  - detail: ${t.detail.replace(/\n+/g, ' ')}`);
      if (t.acceptance) bits.push(`  - acceptance: ${t.acceptance.replace(/\n+/g, ' ')}`);
      if (t.notes?.length) bits.push(`  - latest note: ${t.notes[t.notes.length - 1]}`);
      lines.push(...bits);
    }
    lines.push('');
  }
  fs.writeFileSync(path.join(ROOT, 'board', 'TASKS.md'), lines.join('\n'));
}
function taskSummary(t) {
  return `[${t.id}] (${t.priority}, ${t.status}, owner ${t.owner || 'unassigned'}) ${t.title}`;
}
function findTask(d, id) {
  const t = d.tasks.find(x => x.id.toLowerCase() === String(id).toLowerCase());
  if (!t) throw new Error(`Task ${id} not found. Run: studio task list`);
  return t;
}

async function cmdJournal(pos, flags) {
  let text = (pos[0] === 'post' ? pos.slice(1) : pos).join(' ').trim();
  if (flags.stdin) text = (text ? text + '\n' : '') + fs.readFileSync(0, 'utf8').trim();
  if (!text) throw new Error('Usage: studio journal post "text" [--kind note|plan|decision|blocker|done|review|art|qa]');
  const kind = flags.kind || 'note';
  const id = nextId('J');
  const mentions = mentionsIn(text);
  let extraTo = [];
  if (flags.to) {
    extraTo = flags.to.split(',').map(s => s.trim().replace(/^@/, '')).filter(s => AGENTS.includes(s));
  }
  const recipients = [...new Set([...mentions, ...extraTo])].filter(a => a !== AGENT);
  const entry = `### [${id}] ${nowIso()} | ${AGENT} | ${kind}\n${text}\n\n`;
  withLock(() => {
    fs.mkdirSync(ROOT, { recursive: true });
    fs.appendFileSync(path.join(ROOT, 'journal.md'), entry);
  });
  for (const to of recipients) appendInbox(to, AGENT, text, 'journal', id);
  await emitEvent({ type: 'journal_post', entryId: id, kind, text, mentions: recipients });
  console.log(`Posted journal entry ${id}${recipients.length ? ` (notified ${recipients.join(', ')})` : ''}.`);
}

async function cmdMail(pos, flags) {
  const sub = pos[0];
  if (sub === 'inbox' || sub === 'read') {
    const file = path.join(ROOT, 'inbox', `${AGENT}.md`);
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '(empty inbox)';
    console.log(text);
    return;
  }
  if (sub !== 'send') throw new Error('Usage: studio mail send <agent-id|all> "text"  |  studio mail inbox');
  let to = (pos[1] || '').replace(/^@/, '');
  const text = pos.slice(2).join(' ').trim();
  if (!to || !text) throw new Error('Usage: studio mail send <agent-id|all> "text"');
  let targets;
  if (to === 'all') targets = AGENTS.filter(a => a !== AGENT);
  else { targets = to.split(',').map(s => s.trim().replace(/^@/, '')); }
  for (const t of targets) if (!AGENTS.includes(t)) throw new Error(`Unknown agent "${t}". Use agent-01..agent-10 or all.`);
  const id = nextId('M');
  for (const t of targets) appendInbox(t, AGENT, text, 'mail', id);
  await emitEvent({ type: 'mail', entryId: id, to: targets, text });
  console.log(`Mail ${id} sent to ${targets.join(', ')}.`);
}

async function cmdTask(pos, flags) {
  const sub = pos[0];
  if (sub === 'list' || !sub) {
    const d = loadTasks();
    if (!d.tasks.length) { console.log('No tasks yet. Create one: studio task add "Title" --detail "..." --acceptance "..."'); return; }
    for (const t of d.tasks) {
      console.log(taskSummary(t));
      if (t.detail) console.log(`   detail: ${t.detail}`);
      if (t.acceptance) console.log(`   acceptance: ${t.acceptance}`);
      if (t.notes?.length) console.log(`   latest note: ${t.notes[t.notes.length - 1]}`);
    }
    return;
  }
  if (sub === 'add') {
    const title = pos.slice(1).join(' ').trim();
    if (!title) throw new Error('Usage: studio task add "Title" [--detail "..."] [--acceptance "..."] [--owner agent-XX] [--priority high|med|low]');
    let owner = flags.owner ? String(flags.owner).replace(/^@/, '') : null;
    if (owner && !AGENTS.includes(owner)) throw new Error(`Unknown owner ${owner}`);
    const priority = ['high', 'med', 'low'].includes(flags.priority) ? flags.priority : 'med';
    const result = withLock(() => {
      const d = loadTasks();
      const id = `T-${String(d.nextId).padStart(3, '0')}`;
      d.nextId++;
      const now = nowIso();
      const t = {
        id, title, detail: flags.detail || '', acceptance: flags.acceptance || '',
        owner, status: 'todo', priority, createdBy: AGENT, createdAt: now, updatedAt: now,
        notes: [], history: [{ ts: now, agent: AGENT, action: 'created', note: '' }],
      };
      d.tasks.push(t);
      saveTasks(d);
      return t;
    });
    if (result.owner && result.owner !== AGENT) {
      appendInbox(result.owner, AGENT, `Task ${result.id} assigned to you: ${result.title}${result.detail ? `\n${result.detail}` : ''}`, 'task', result.id);
    }
    await emitEvent({ type: 'task_add', task: result });
    console.log(`Created ${taskSummary(result)}`);
    return;
  }
  if (sub === 'show') {
    const d = loadTasks();
    const t = findTask(d, pos[1]);
    console.log(JSON.stringify(t, null, 2));
    return;
  }
  if (['claim', 'done', 'block', 'update'].includes(sub)) {
    const id = pos[1];
    if (!id) throw new Error(`Usage: studio task ${sub} <task-id> [--note "..."]`);
    const note = flags.note || pos.slice(2).join(' ').trim();
    let notify = null;
    const updated = withLock(() => {
      const d = loadTasks();
      const t = findTask(d, id);
      const now = nowIso();
      let action = sub;
      if (sub === 'claim') {
        if (t.owner && t.owner !== AGENT) throw new Error(`Task ${t.id} is already owned by ${t.owner}. Ask the Lead to reassign it with: studio task update ${t.id} --owner ${AGENT}`);
        t.owner = AGENT; t.status = 'doing';
      } else if (sub === 'done') {
        if (t.owner !== AGENT && t.owner) {
          // allow anyone to complete, but record it
        }
        t.status = 'done';
        if (!t.owner) t.owner = AGENT;
      } else if (sub === 'block') {
        t.status = 'blocked';
        if (!t.owner) t.owner = AGENT;
      } else if (sub === 'update') {
        if (flags.status) t.status = flags.status;
        if (flags.priority) t.priority = flags.priority;
        if (flags.detail !== undefined) t.detail = flags.detail;
        if (flags.acceptance !== undefined) t.acceptance = flags.acceptance;
        if (flags.owner !== undefined) {
          const newOwner = flags.owner === 'unassigned' || flags.owner === 'none' ? null : String(flags.owner).replace(/^@/, '');
          if (newOwner && !AGENTS.includes(newOwner)) throw new Error(`Unknown owner ${newOwner}`);
          if (newOwner && newOwner !== t.owner && newOwner !== AGENT) notify = newOwner;
          t.owner = newOwner;
          if (newOwner && t.status === 'todo' && flags.status === undefined) t.status = 'todo';
        }
      }
      t.updatedAt = now;
      if (note) t.notes.push(`${now} ${AGENT}: ${note}`);
      t.history.push({ ts: now, agent: AGENT, action, note: note || '' });
      saveTasks(d);
      return t;
    });
    if (notify) {
      appendInbox(notify, AGENT, `Task ${updated.id} assigned to you: ${updated.title}${updated.detail ? `\n${updated.detail}` : ''}`, 'task', updated.id);
    }
    await emitEvent({ type: `task_${sub === 'update' ? 'update' : sub}`, agent: AGENT, task: updated, note });
    console.log(`Updated ${taskSummary(updated)}`);
    return;
  }
  throw new Error('Usage: studio task list|add|show|claim|done|block|update ...');
}

async function cmdRole(pos, flags) {
  const sub = pos[0];
  if (sub === 'list' || !sub) {
    const r = rolesMap();
    for (const a of AGENTS) console.log(`${a}: ${r[a] || '(unassigned)'}`);
    return;
  }
  if (sub === 'set') {
    const who = (pos[1] || '').replace(/^@/, '');
    const role = pos.slice(2).join(' ').trim();
    if (!AGENTS.includes(who) || !role) throw new Error('Usage: studio role set <agent-id> "Role title"');
    const lead = leadId();
    if (lead && AGENT !== lead) throw new Error(`Only the Lead (${lead}) can set roles.`);
    const roles = withLock(() => {
      const r = rolesMap();
      r[who] = role;
      writeJsonAtomic(path.join(META, 'roles.json'), r);
      return r;
    });
    await emitEvent({ type: 'role_set', agent: AGENT, target: who, role });
    console.log(`Role set: ${who} = ${role}`);
    return;
  }
  throw new Error('Usage: studio role list | studio role set <agent-id> "Role title"');
}

async function cmdRelease(pos, flags) {
  if (pos[0] !== 'request') throw new Error('Usage: studio release request "summary of the build"');
  const summary = pos.slice(1).join(' ').trim();
  if (!summary) throw new Error('Provide a summary: studio release request "summary of the build"');
  const lead = leadId();
  if (!lead) throw new Error('No Lead has been elected yet.');
  if (AGENT !== lead) throw new Error(`Only the Lead (${lead}) can request a release review.`);
  const id = nextId('R');
  const req = { id, by: AGENT, summary, ts: nowIso(), status: 'pending' };
  writeJsonAtomic(path.join(META, 'release-request.json'), req);
  await emitEvent({ type: 'release_request', requestId: id, summary });
  console.log(`Release review ${id} requested. The team should pause new work until the CEO verdict arrives.`);
}

async function cmdStatus() {
  const lead = leadId();
  const roles = rolesMap();
  const d = loadTasks();
  const counts = { todo: 0, doing: 0, blocked: 0, done: 0 };
  for (const t of d.tasks) counts[t.status] = (counts[t.status] || 0) + 1;
  console.log(`You: ${AGENT} | Role: ${roles[AGENT] || '(unassigned)'} | Lead: ${lead || '(not elected)'}`);
  console.log(`Tasks: todo ${counts.todo}, doing ${counts.doing}, blocked ${counts.blocked}, done ${counts.done}`);
  const req = readJson(path.join(META, 'release-request.json'), null);
  if (req) console.log(`Release request pending: ${req.id} (${req.ts})`);
}

function help() {
  console.log(`studio - AI Game Studio team CLI
Usage:
  studio whoami
  studio status
  studio journal post "text with @agent-03 mentions" [--kind note]
  studio mail send <agent-id|all> "text"
  studio mail inbox
  studio task add "Title" [--detail "..."] [--acceptance "..."] [--owner agent-03] [--priority high|med|low]
  studio task list | show <id> | claim <id> | update <id> [--note "..."] [--status ...] [--owner ...] [--priority ...] | done <id> --note "..." | block <id> --note "..."
  studio role list | set <agent-id> "Role title"
  studio release request "summary"   (Lead only)
`);
}

async function main() {
  const argv = process.argv.slice(2);
  const { flags, pos } = parseArgs(argv);
  const cmd = pos[0];
  const rest = pos.slice(1);
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') return help();
  switch (cmd) {
    case 'whoami': console.log(AGENT); return;
    case 'status': return cmdStatus();
    case 'journal': return cmdJournal(rest, flags);
    case 'mail': return cmdMail(rest, flags);
    case 'task': return cmdTask(rest, flags);
    case 'board': {
      const file = path.join(ROOT, 'board', 'TASKS.md');
      console.log(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : 'Board is empty.');
      return;
    }
    case 'role': return cmdRole(rest, flags);
    case 'release': return cmdRelease(rest, flags);
    default: throw new Error(`Unknown command "${cmd}". Run: studio help`);
  }
}

main().catch((e) => { console.error(`studio error: ${e.message}`); process.exit(1); });
