#!/usr/bin/env node
// AI Game Studio orchestrator: runs 10 isolated qwen4 pi sessions in a shared workspace,
// logs every move/thought/tool call, and runs the CEO release-review loop.
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import {
  ROOT, STUDIO, LOGS, PRODUCER, RUN, SOCKET, NODE, RUNTIME_CLI,
  WORKER_UID, WORKER_GID, AGENTS, CONFIG,
} from './config.mjs';
import { Logger, localTime, truncate, extractText } from './logger.mjs';
import { Worker } from './rpc.mjs';

const JOURNAL = path.join(STUDIO, 'journal.md');
const TASKS = path.join(STUDIO, 'board', 'tasks.json');
const META = path.join(STUDIO, '.meta');
const STATE_FILE = path.join(PRODUCER, 'state', 'state.json');
const STOP_FILE = path.join(PRODUCER, 'STOP');
const TEMPLATES = path.join(PRODUCER, 'templates');
const CEO_AGENT_DIR = path.join(PRODUCER, 'ceo-agent');
const CEO_WORK_ROOT = path.join(PRODUCER, 'ceo-work');
const PLAYTEST = path.join(PRODUCER, 'orchestrator', 'playtest.mjs');
const GAME_DIR = path.join(STUDIO, 'game');

const logger = new Logger(LOGS);
const workers = new Map();
let state = null;
let stopRequested = false;
let currentChild = null;
const runWallStart = Date.now();

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const nowIso = () => new Date().toISOString();
const pad2 = (n) => String(n).padStart(2, '0');

function inboxFile(agentId) { return path.join(STUDIO, 'inbox', `${agentId}.md`); }
function fileSize(file) { try { return fs.statSync(file).size; } catch { return 0; } }
function readRange(file, start, end) {
  try {
    const len = Math.max(0, end - start);
    if (!len) return '';
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, start);
    fs.closeSync(fd);
    return buf.toString('utf8');
  } catch { return ''; }
}
function readJsonSafe(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJsonAtomic(file, data, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}
function writeRootStudio(rel, content) {
  const file = path.join(STUDIO, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-root-${process.pid}`;
  fs.writeFileSync(tmp, content, { mode: 0o644 });
  fs.renameSync(tmp, file);
}
function writeAgentStudio(rel, content) {
  const file = path.join(STUDIO, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, { mode: 0o644 });
  try { fs.chownSync(file, WORKER_UID, WORKER_GID); } catch {}
}
function ensureRootDir(dir, mode = 0o755) {
  fs.mkdirSync(dir, { recursive: true });
  try { fs.chmodSync(dir, mode); } catch {}
}
function ensureOwnedDir(dir, uid, gid, mode = 0o755) {
  fs.mkdirSync(dir, { recursive: true });
  try { fs.chownSync(dir, uid, gid); fs.chmodSync(dir, mode); } catch {}
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
function newState() {
  const agents = {};
  for (const id of AGENTS) {
    agents[id] = {
      turns: 0, lastTurnAt: null, lastTurnEndedAt: null,
      journalOffset: 0, inboxOffset: 0, contextTokens: 0,
      errors: 0, lastError: null, lastIdleWakeAt: null,
      pitchDone: false, voteDone: false, pendingWake: false,
    };
  }
  return {
    version: 1,
    startedAt: nowIso(),
    updatedAt: nowIso(),
    phase: 'pitch',
    turnCount: 0,
    reviewRound: 0,
    lead: null,
    gamePitch: null,
    roles: {},
    leadSetupDone: false,
    cursorsInitialized: false,
    needLeadBriefing: false,
    pendingRelease: null,
    review: null,
    lastVerdict: null,
    lastProcessedRequestId: null,
    inFlight: null,
    lastScheduledAgent: null,
    consecutiveErrors: 0,
    nudge: {},
    stats: {
      inputTokens: 0, outputTokens: 0, cacheReadTokens: 0,
      ceoTokens: 0, ceoCostUsd: 0, compactions: 0, toolCalls: 0, reviewRounds: 0,
    },
    agents,
    stoppedReason: null,
  };
}

function loadState() {
  const existing = readJsonSafe(STATE_FILE, null);
  if (!existing) return newState();
  const base = newState();
  const merged = { ...base, ...existing, stats: { ...base.stats, ...(existing.stats || {}) }, agents: base.agents };
  for (const id of AGENTS) merged.agents[id] = { ...base.agents[id], ...(existing.agents?.[id] || {}) };
  if (merged.inFlight) {
    const id = merged.inFlight.agent;
    if (merged.agents[id]) merged.agents[id].pendingWake = true;
    merged.inFlight = null;
  }
  return merged;
}

function saveState() {
  state.updatedAt = nowIso();
  writeJsonAtomic(STATE_FILE, state, 0o600);
}

function ev(type, data = {}) {
  return logger.event(type, { phase: state?.phase, ...data });
}
function tl(md) { logger.timeline(md); }
function agentNote(agentId, md) { logger.agentLine(agentId, md); }
function roleLabel(id) {
  const r = state.roles?.[id];
  return r ? ` (${r})` : '';
}

// ---------------------------------------------------------------------------
// Workspace environment
// ---------------------------------------------------------------------------
function ensureEnv() {
  for (const d of [
    path.join(STUDIO, 'pitches'), path.join(STUDIO, 'votes'), path.join(STUDIO, 'docs'),
    GAME_DIR, path.join(STUDIO, 'reviews'), path.join(STUDIO, 'inbox'),
    path.join(STUDIO, 'board'), META,
  ]) ensureOwnedDir(d, WORKER_UID, WORKER_GID, 0o2775);
  ensureRootDir(path.join(STUDIO, 'reviews'), 0o755);
  ensureOwnedDir(path.join(LOGS, 'agents'), 1000, 1000, 0o700);
  ensureRootDir(path.join(LOGS, 'reviews'), 0o755);
  ensureRootDir(RUN, 0o755);
  ensureOwnedDir(CEO_WORK_ROOT, CONFIG.ceoUid, CONFIG.ceoGid, 0o755);
  ensureOwnedDir(path.join(PRODUCER, 'ceo-agent', 'sessions'), CONFIG.ceoUid, CONFIG.ceoGid, 0o700);
  for (const id of AGENTS) {
    ensureOwnedDir(path.join(ROOT, 'worker', 'sessions', id), WORKER_UID, WORKER_GID, 0o755);
    if (!fs.existsSync(inboxFile(id))) writeAgentStudio(`inbox/${id}.md`, `# Inbox for ${id}\n\n`);
  }
  // canonical BRIEF (root-owned, read-only for workers)
  const brief = fs.readFileSync(path.join(TEMPLATES, 'BRIEF.md'), 'utf8');
  writeRootStudio('BRIEF.md', brief);
  if (!fs.existsSync(JOURNAL)) writeAgentStudio('journal.md', `# Studio Journal\n\n`);
  if (!fs.existsSync(TASKS)) {
    writeAgentStudio('board/tasks.json', JSON.stringify({ nextId: 1, tasks: [] }, null, 2) + '\n');
    writeAgentStudio('board/TASKS.md', `# Task Board\n\n_no tasks yet_\n`);
  }
  if (!fs.existsSync(path.join(META, 'roles.json'))) writeAgentStudio('.meta/roles.json', '{}\n');
  if (!fs.existsSync(path.join(GAME_DIR, '.git'))) {
    try { execFileSync('git', ['-c', `safe.directory=${GAME_DIR}`, '-C', GAME_DIR, 'init', '-q', '-b', 'main'], { stdio: 'ignore' }); } catch {}
  }
}

// ---------------------------------------------------------------------------
// Studio CLI socket server
// ---------------------------------------------------------------------------
function taskLine(t) {
  return `[${t.id}] (${t.priority}, ${t.status}, owner ${t.owner || 'unassigned'}) ${t.title}`;
}

function handleCliEvent(evt) {
  const agent = AGENTS.includes(evt.agent) ? evt.agent : 'unknown';
  const ts = evt.ts || nowIso();
  switch (evt.type) {
    case 'journal_post': {
      ev('journal_post', { agent, entryId: evt.entryId, kind: evt.kind, text: evt.text, mentions: evt.mentions || [] });
      tl(`- **JOURNAL** [${evt.entryId}] ${agent}${roleLabel(agent)} (${evt.kind}): ${truncate(evt.text, 900)}`);
      agentNote(agent, `\n**JOURNAL [${evt.entryId}]** (${evt.kind}): ${evt.text}\n`);
      break;
    }
    case 'mail': {
      ev('mail', { agent, entryId: evt.entryId, to: evt.to, text: evt.text });
      tl(`- **MAIL** [${evt.entryId}] ${agent}${roleLabel(agent)} -> ${(evt.to || []).join(', ')}: ${truncate(evt.text, 600)}`);
      agentNote(agent, `\n**MAIL [${evt.entryId}] -> ${(evt.to || []).join(', ')}**: ${evt.text}\n`);
      break;
    }
    case 'task_add': {
      ev('task_add', { agent, task: evt.task });
      tl(`- **TASK CREATED** ${taskLine(evt.task)} by ${agent}`);
      break;
    }
    case 'task_claim': case 'task_done': case 'task_block': case 'task_update': {
      const action = evt.type.replace('task_', '');
      ev(evt.type, { agent, task: evt.task, note: evt.note });
      tl(`- **TASK ${action.toUpperCase()}** ${agent}: ${taskLine(evt.task)}${evt.note ? ` -- ${truncate(evt.note, 240)}` : ''}`);
      break;
    }
    case 'role_set': {
      state.roles[evt.target] = evt.role;
      ev('role_set', { agent, target: evt.target, role: evt.role });
      tl(`- **ROLE** ${evt.target} = ${evt.role} (set by ${agent})`);
      saveState();
      break;
    }
    case 'release_request': {
      const req = readJsonSafe(path.join(META, 'release-request.json'), null) ||
        { id: evt.requestId, by: agent, summary: evt.summary, ts };
      ev('release_request', { agent, requestId: req.id, summary: req.summary });
      if (state.phase === 'work' && req.id !== state.lastProcessedRequestId) {
        state.pendingRelease = req;
        saveState();
      }
      break;
    }
    default:
      ev('cli_unknown', { agent, cliType: evt.type });
  }
}

function startSocketServer() {
  try { fs.unlinkSync(SOCKET); } catch {}
  const server = net.createServer((conn) => {
    let buf = '';
    conn.setEncoding('utf8');
    conn.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        try {
          const evt = JSON.parse(line);
          handleCliEvent(evt);
        } catch (e) {
          ev('cli_parse_error', { error: String(e.message || e), line: line.slice(0, 300) });
        }
        try { conn.write('ok\n'); } catch {}
      }
    });
    conn.on('error', () => {});
  });
  server.listen(SOCKET, () => {
    try { fs.chmodSync(SOCKET, 0o666); } catch {}
    ev('socket_listening', { socket: SOCKET });
  });
  server.on('error', (e) => {
    ev('orchestrator_error', { error: `socket server: ${e.message}` });
  });
  return server;
}

// ---------------------------------------------------------------------------
// Worker event logging
// ---------------------------------------------------------------------------
function onWorkerEvent(rec, agentId) {
  if (rec.type === 'message_end' && rec.message?.role === 'assistant') {
    const m = rec.message;
    const role = roleLabel(agentId);
    if (m.usage) {
      state.stats.inputTokens += m.usage.input || 0;
      state.stats.outputTokens += m.usage.output || 0;
      state.stats.cacheReadTokens += m.usage.cacheRead || 0;
    }
    if (Array.isArray(m.content)) {
      for (const block of m.content) {
        if (block.type === 'thinking' && block.thinking) {
          ev('thinking', { agent: agentId, text: block.thinking });
          tl(`- THINK${role}: ${truncate(block.thinking, 700)}`);
          agentNote(agentId, `\n**THINKING**:\n${block.thinking}\n`);
        } else if (block.type === 'text' && block.text) {
          ev('text', { agent: agentId, text: block.text });
          tl(`- SAY${role}: ${truncate(block.text, 500)}`);
          agentNote(agentId, `\n**ASSISTANT**:\n${block.text}\n`);
        }
      }
    }
    if (m.stopReason === 'error') {
      ev('agent_error', { agent: agentId, error: m.errorMessage || 'model error' });
      tl(`- **MODEL ERROR** ${agentId}: ${truncate(m.errorMessage || '', 300)}`);
    }
  } else if (rec.type === 'tool_execution_start') {
    state.stats.toolCalls++;
    const args = truncateArgs(rec.args);
    ev('tool_call', { agent: agentId, tool: rec.toolName, toolCallId: rec.toolCallId, args });
    tl(`- TOOL ${agentId}${roleLabel(agentId)} \`${rec.toolName}\`: ${truncate(JSON.stringify(rec.args || {}), 260)}`);
    agentNote(agentId, `\n**TOOL** \`${rec.toolName}\`\n\`\`\`json\n${truncate(JSON.stringify(rec.args || {}, null, 2), 3000)}\n\`\`\`\n`);
  } else if (rec.type === 'tool_execution_end') {
    const text = extractText(rec.result);
    ev('tool_result', {
      agent: agentId, tool: rec.toolName, toolCallId: rec.toolCallId,
      isError: !!rec.isError, durationMs: rec.durationMs ?? null, text: truncate(text, 3000),
    });
    tl(`- RESULT ${agentId} ${rec.isError ? '(ERROR) ' : ''}${rec.durationMs != null ? `[${rec.durationMs}ms] ` : ''}: ${truncate(text.replace(/\s+/g, ' '), 240)}`);
    agentNote(agentId, `\n**RESULT**${rec.isError ? ' (ERROR)' : ''}:\n\`\`\`\n${truncate(text, 4000)}\n\`\`\`\n`);
  } else if (rec.type === 'extension_error') {
    ev('extension_error', { agent: agentId, error: String(rec.error || '') });
  }
}

function truncateArgs(args, max = 1500) {
  const out = {};
  for (const [k, v] of Object.entries(args || {})) {
    if (typeof v === 'string') out[k] = v.length > max ? `${v.slice(0, max)} ...[${v.length} chars]` : v;
    else if (v && typeof v === 'object') out[k] = JSON.parse(truncate(JSON.stringify(v), max));
    else out[k] = v;
  }
  return out;
}

function getWorker(agentId) {
  if (!workers.has(agentId)) {
    workers.set(agentId, new Worker(agentId, onWorkerEvent));
  }
  return workers.get(agentId);
}

// ---------------------------------------------------------------------------
// Running turns
// ---------------------------------------------------------------------------
async function compactAgent(agentId, worker) {
  const a = state.agents[agentId];
  ev('compaction_start', { agent: agentId, tokensBefore: a.contextTokens });
  tl(`- **COMPACT** ${agentId}: context ${a.contextTokens} tok > threshold, summarizing...`);
  agentNote(agentId, `\n**COMPACTING CONTEXT** (${a.contextTokens} tokens)\n`);
  try {
    const r = await worker.compact(
      'Preserve: your role and responsibilities, decisions you made, tasks you own or touched, files you changed, teammates and open coordination points, any blockers, and your next steps. Be concise.'
    );
    a.contextTokens = r?.estimatedTokensAfter ?? null;
    state.stats.compactions++;
    ev('compaction_end', { agent: agentId, ok: true, tokensBefore: r?.tokensBefore ?? null, tokensAfter: r?.estimatedTokensAfter ?? null, summary: truncate(r?.summary || '', 3000) });
    tl(`- COMPACT done ${agentId}: ~${a.contextTokens ?? '?'} tokens remain`);
    agentNote(agentId, `\n**COMPACTED**: ${r?.tokensBefore ?? '?'} -> ${r?.estimatedTokensAfter ?? '?'} tokens\n`);
  } catch (e) {
    ev('compaction_end', { agent: agentId, ok: false, error: String(e.message || e) });
    tl(`- COMPACT FAILED ${agentId}: ${truncate(String(e.message || e), 200)}`);
  }
  saveState();
}

function autoCommit(agentId, turnNum) {
  if (!CONFIG.gitEnabled) return;
  try {
    const gitBase = ['-c', `safe.directory=${GAME_DIR}`, '-C', GAME_DIR];
    const status = execFileSync('git', [...gitBase, 'status', '--porcelain']).toString().trim();
    if (!status) return;
    execFileSync('git', [...gitBase, 'add', '-A']);
    const role = state.roles[agentId] || 'member';
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: agentId, GIT_AUTHOR_EMAIL: `${agentId}@aitv.studio`,
      GIT_COMMITTER_NAME: agentId, GIT_COMMITTER_EMAIL: `${agentId}@aitv.studio`,
    };
    execFileSync('git', [...gitBase, 'commit', '-q', '-m', `turn ${turnNum}: ${agentId} (${role})`], { env });
    const hash = execFileSync('git', [...gitBase, 'rev-parse', '--short', 'HEAD']).toString().trim();
    ev('commit', { agent: agentId, turn: turnNum, hash, files: status.split('\n').slice(0, 60) });
    tl(`- COMMIT \`${hash}\` by ${agentId}${roleLabel(agentId)}`);
  } catch (e) {
    ev('commit_error', { agent: agentId, error: String(e.message || e).slice(0, 500) });
  }
}

async function runAgentPrompt(agentId, promptText, kind) {
  const a = state.agents[agentId];
  const worker = getWorker(agentId);
  state.turnCount++;
  a.turns++;
  const turnNum = state.turnCount;
  a.lastTurnAt = nowIso();
  ev('turn_start', { agent: agentId, turn: turnNum, kind, role: state.roles[agentId] || null });
  tl(`\n## TURN ${turnNum} | ${agentId}${roleLabel(agentId)} | ${kind} | ${localTime()}\n`);
  agentNote(agentId, `\n\n# TURN ${turnNum} | ${kind} | ${localTime()}\n\n## PROMPT\n${promptText}\n`);
  ev('turn_prompt', { agent: agentId, turn: turnNum, kind, text: promptText });
  state.inFlight = { agent: agentId, kind, turn: turnNum, startedAt: nowIso() };
  saveState();
  let result;
  try {
    result = await worker.runTurn(promptText, CONFIG.turnTimeoutMs);
    state.consecutiveErrors = 0;
    a.errors = 0;
  } catch (e) {
    result = { outcome: 'error', error: String(e.message || e), durationMs: 0, toolCalls: 0 };
    state.consecutiveErrors++;
    a.errors++;
    a.lastError = result.error;
    ev('agent_error', { agent: agentId, turn: turnNum, error: result.error });
    tl(`- **ERROR** ${agentId}: ${truncate(result.error, 300)}`);
    agentNote(agentId, `\n**ERROR**: ${result.error}\n`);
  }
  a.lastTurnEndedAt = nowIso();
  state.inFlight = null;
  if (result.outcome === 'timeout' || result.outcome === 'killed') {
    ev('turn_timeout', { agent: agentId, turn: turnNum, outcome: result.outcome });
    tl(`- **TURN TIMEOUT** ${agentId} (${result.outcome})`);
  }
  if (worker.alive) {
    const stats = await worker.getStats();
    if (stats?.contextUsage) {
      const tok = stats.contextUsage.tokens;
      if (tok !== null && tok !== undefined) a.contextTokens = tok;
    }
  }
  const dur = result.durationMs || 0;
  ev('turn_end', {
    agent: agentId, turn: turnNum, kind, outcome: result.outcome,
    durationMs: dur, toolCalls: result.toolCalls ?? null, steered: !!result.steered,
    contextTokens: a.contextTokens ?? null, error: result.error || null,
  });
  tl(`- END TURN ${turnNum} ${agentId}: ${result.outcome} in ${Math.round(dur / 1000)}s, tools ${result.toolCalls ?? '?'}, ctx ${a.contextTokens ?? '?'} tok`);
  agentNote(agentId, `\n---\n_Turn ${turnNum} ended: ${result.outcome}, ${Math.round(dur / 1000)}s, tools ${result.toolCalls ?? '?'}, context ${a.contextTokens ?? '?'} tokens_\n`);
  saveState();
  if (result.outcome !== 'error' && result.outcome !== 'handled' && a.contextTokens && a.contextTokens > CONFIG.compactThresholdTokens && worker.alive) {
    await compactAgent(agentId, worker);
  }
  if (['pitch', 'vote', 'lead_setup', 'work'].includes(state.phase)) autoCommit(agentId, turnNum);
  return result;
}

// ---------------------------------------------------------------------------
// Prompt building helpers
// ---------------------------------------------------------------------------
function readBoard() {
  return readJsonSafe(TASKS, { nextId: 1, tasks: [] });
}
function rosterLine() {
  return AGENTS.map(id => `${id}${roleLabel(id)}`).join(', ');
}

function latestVerdictBlock() {
  if (!state.lastVerdict) return '';
  const rel = state.lastVerdict.verdictRel;
  const file = path.join(STUDIO, rel);
  const text = readJsonSafe ? (() => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } })() : '';
  if (!text) return '';
  return `\n## LATEST CEO REVIEW (round ${state.lastVerdict.round}: ${state.lastVerdict.passed ? 'PASS' : 'FAIL'})\nFull verdict: \`${rel}\`\n${truncate(text, 2500)}\n`;
}

function buildWorkPacket(agentId) {
  const a = state.agents[agentId];
  const jSize = fileSize(JOURNAL);
  const iSize = fileSize(inboxFile(agentId));
  const jDelta = readRange(JOURNAL, a.journalOffset, jSize);
  const iDelta = readRange(inboxFile(agentId), a.inboxOffset, iSize);
  a.journalOffset = jSize;
  a.inboxOffset = iSize;
  a.pendingWake = false;

  const parseEntries = (text, maxEntries, maxEach, totalCap) => {
    const parts = text.split(/\n(?=### \[)/).map(s => s.trim()).filter(Boolean);
    const picked = parts.slice(-maxEntries);
    let out = '';
    for (const p of picked) {
      const chunk = truncate(p, maxEach) + '\n';
      if (out.length + chunk.length > totalCap) break;
      out += chunk;
    }
    return out || '(none)';
  };

  const d = readBoard();
  const tasks = d.tasks || [];
  const mine = tasks.filter(t => t.owner === agentId && t.status !== 'done');
  const unowned = tasks.filter(t => !t.owner && t.status === 'todo');
  const othersDoing = tasks.filter(t => t.owner && t.owner !== agentId && t.status === 'doing');
  const counts = { todo: 0, doing: 0, blocked: 0, done: 0 };
  for (const t of tasks) counts[t.status] = (counts[t.status] || 0) + 1;

  let mineText = '(none)';
  if (mine.length) {
    mineText = mine.slice(0, 12).map(t => {
      let s = `- [${t.id}] (${t.priority}, ${t.status}) ${t.title}`;
      if (t.detail) s += `\n  detail: ${truncate(t.detail, 300)}`;
      if (t.acceptance) s += `\n  acceptance: ${truncate(t.acceptance, 200)}`;
      if (t.notes?.length) s += `\n  latest note: ${truncate(t.notes[t.notes.length - 1], 200)}`;
      return s;
    }).join('\n');
  }
  const unownedText = unowned.length
    ? unowned.slice(0, 10).map(t => `- [${t.id}] (${t.priority}) ${t.title}`).join('\n')
    : '(none)';
  const othersText = othersDoing.length
    ? othersDoing.slice(0, 10).map(t => `- [${t.id}] ${t.owner}${roleLabel(t.owner)}: ${t.title}`).join('\n')
    : '(none)';

  return {
    jDelta,
    iDelta,
    hasUnreadMail: iDelta.trim().length > 0,
    mentioned: new RegExp(`@${agentId}(?![0-9])`).test(jDelta),
    prompt: `=== AI GAME STUDIO | TURN ===
You are ${agentId} | Role: ${state.roles[agentId] || 'member'} | Phase: work | Review round: ${state.reviewRound}
Lead: ${state.lead || '(none)'} | Team: ${rosterLine()}
Workspace: /home/aitv-studio/studio (game in game/, brief in BRIEF.md, board in board/TASKS.md)

## TASK BOARD (todo ${counts.todo}, doing ${counts.doing}, blocked ${counts.blocked}, done ${counts.done})
### Your tasks
${mineText}
### Open unowned tasks
${unownedText}
### Teammates currently working on
${othersText}

## UNREAD MAIL
${parseEntries(iDelta, 5, 900, 3500)}

## NEW JOURNAL ENTRIES SINCE YOUR LAST TURN
${parseEntries(jDelta, 6, 900, 3500)}
${latestVerdictBlock()}
## INSTRUCTIONS FOR THIS TURN
- You are on shift. Do concrete work NOW with your tools (read, write, edit, bash, grep, find, ls). Do not only talk.
- Keep this turn focused: aim for at most about 12 tool calls. If the job is big, split off tasks and finish a meaningful piece now.
- Use the studio CLI for team state: \`studio journal post "..."\`, \`studio mail send agent-XX "..."\`, \`studio task claim T-001\`, \`studio task done T-001 --note "..."\`, \`studio task add "..." --detail "..." --acceptance "..." --owner agent-XX\`. Run \`studio help\` if unsure.
- Test code you touch where practical (\`node --check file.js\`). Keep game/README.md accurate.
- Finish by posting a concise journal entry: what you did, what is next, any blockers/asks. Then write a short final message and end your turn with no further tool calls.
- Never edit journal.md, inbox files, tasks.json, or anything outside /home/aitv-studio/studio.
`,
    unread: iDelta.trim().length > 0 || new RegExp(`@${agentId}(?![0-9])`).test(jDelta),
  };
}

function pitchPrompt(agentId) {
  return `=== AI GAME STUDIO | KICKOFF ROUND 1: PITCH ===
You are ${agentId}, one of 10 AI agents running an independent game studio. Workspace: /home/aitv-studio/studio.
First read BRIEF.md completely.

Your job this turn: pitch a game concept and state your preferred role.
1. Write the file pitches/${agentId}.md with EXACTLY this structure:
# Pitch by ${agentId}
STUDIO_NAME: <a memorable studio name>
GAME_CONCEPT: <2-3 sentences: what the game is, what the player does, why it is fun>
CORE_LOOP: <the action the player repeats and the feedback they get>
WHY_WE_CAN_FINISH: <why this fits vanilla browser JS and 10 agents within days>
PREFERRED_ROLE: <the role you most want, e.g. Lead, Gameplay Coder, Artist, Game Designer, Audio, QA, Writer>
SECOND_CHOICE_ROLE: <a backup role>

2. Post one short journal entry:
studio journal post "<studio name> / <concept in one line> / preferred role: <role>"

Do not edit any other file. Do not use @mentions. End your turn with a short message.`;
}

function votePrompt(agentId) {
  return `=== AI GAME STUDIO | KICKOFF ROUND 2: VOTE ===
You are ${agentId}. Workspace: /home/aitv-studio/studio.
Read BRIEF.md, then read ALL pitches in pitches/ (agent-01.md through agent-10.md).

Decide:
- Which pitch should the studio build? (vote for its author)
- Who should be the Lead who coordinates the studio and owns the plan?

Write the file votes/${agentId}.md with EXACTLY these lines:
GAME: agent-XX
LEAD: agent-YY
ROLE: <the role you want>
REASON: <1-2 sentences>

GAME and LEAD must be agent ids from agent-01 to agent-10. You may vote for yourself.
Then run: studio journal post "Vote: GAME agent-XX, LEAD agent-YY, role <role>"
End your turn with a short message.`;
}

function leadSetupPrompt(leadId) {
  return `=== AI GAME STUDIO | LEAD SETUP ===
You are ${leadId}, elected LEAD of the studio. Workspace: /home/aitv-studio/studio.
Read BRIEF.md, docs/DECISION.md, all pitches in pitches/, and all votes in votes/.

Your job this turn is to turn the team's votes into an executable plan:
1. Finalize the studio name and game concept (the team voted for ${state.gamePitch}'s pitch; respect it and sharpen it).
2. Assign every agent (agent-01 through agent-10) a clear role with:
   studio role set agent-01 "Lead"
   studio role set agent-02 "<role>"
   ... (all 10 agents; match preferences where sensible; include yourself as Lead)
3. Write docs/ROLES.md (who does what, responsibilities, coordination rules) and docs/PLAN.md (final concept, core loop, controls, win and lose rules, file structure, art direction, audio plan, milestones, QA plan, what "done" means).
4. Create 8-15 concrete tasks on the board with:
   studio task add "Title" --detail "what and why" --acceptance "how we know it is done" --owner agent-XX --priority high|med|low
   Cover all roles. The first tasks should get a playable skeleton into game/ quickly, then core gameplay, art, audio, polish, QA.
5. Announce the kickoff with BOTH:
   studio journal post "<short kickoff message: concept, what to read, first action for everyone>"
   studio mail send all "Kickoff: read docs/PLAN.md and docs/ROLES.md, then claim and start your first task from the board."

Use your tools to write the docs. Do not start coding game/ yet. End your turn with a short summary.`;
}

function pickupInstruction(reason) {
  if (reason === 'unowned-tasks') {
    return `\n## SPECIAL NOTE\nNo unread messages right now, but there are unowned tasks on the board. Run \`studio task list\`, claim one that fits your role (or create a needed task if you see a gap), and do it.`;
  }
  if (reason === 'lead-nudge') {
    return `\n## SPECIAL NOTE (Lead coordination check)\nReview \`studio task list\` and \`studio status\`. If important work is unowned or unclear, create/assign tasks via the studio CLI. If the game in game/ is complete and meets BRIEF.md, run \`studio release request "summary"\` now. Otherwise make sure every agent has clear work and drive the next milestone. Do not idle.`;
  }
  return `\n## SPECIAL NOTE\nNo unread messages and no tasks assigned to you. Inspect the current game in game/ and the board. Find a real bug, gap, or next step; create or claim a task for it, then work on it. If you are blocked, tell the Lead via \`studio mail send ${state.lead || 'agent-01'} "..."\`.`;
}

// ---------------------------------------------------------------------------
// Phase: pitch / vote / lead setup
// ---------------------------------------------------------------------------
async function runPitchPhase() {
  for (const id of AGENTS) {
    const file = path.join(STUDIO, 'pitches', `${id}.md`);
    const hasFile = fs.existsSync(file) && fs.statSync(file).size > 40;
    if (hasFile) {
      if (!state.agents[id].pitchDone) { state.agents[id].pitchDone = true; saveState(); }
      continue;
    }
    if (state.agents[id].pitchDone) { state.agents[id].pitchDone = false; saveState(); }
    const res = await runAgentPrompt(id, pitchPrompt(id), 'pitch');
    if (res.outcome !== 'settled' && res.outcome !== 'timeout') throw new Error(`pitch turn ${res.outcome} for ${id}: ${res.error || ''}`);
    state.agents[id].pitchDone = true;
    saveState();
  }
  state.phase = 'vote';
  ev('phase_change', { phase: 'vote' });
  tl(`\n---\n## PHASE CHANGE: VOTE (${localTime()})`);
  saveState();
}

function parseField(text, field) {
  const m = text.match(new RegExp(`^\\s*${field}\\s*:\\s*(.+)$`, 'mi'));
  return m ? m[1].trim() : '';
}

function tallyVotes() {
  const pitches = {};
  for (const id of AGENTS) {
    const file = path.join(STUDIO, 'pitches', `${id}.md`);
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    pitches[id] = {
      studioName: parseField(text, 'STUDIO_NAME') || '(unnamed)',
      concept: parseField(text, 'GAME_CONCEPT') || '(no concept)',
      coreLoop: parseField(text, 'CORE_LOOP') || '',
      role: parseField(text, 'PREFERRED_ROLE') || '',
      secondRole: parseField(text, 'SECOND_CHOICE_ROLE') || '',
      present: !!text,
    };
  }
  const votes = {};
  const leadVotes = Object.fromEntries(AGENTS.map(id => [id, 0]));
  const gameVotes = Object.fromEntries(AGENTS.map(id => [id, 0]));
  for (const id of AGENTS) {
    const file = path.join(STUDIO, 'votes', `${id}.md`);
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const g = (text.match(/GAME\s*:\s*\**\s*(agent-\d{2})/i) || [])[1];
    const l = (text.match(/LEAD\s*:\s*\**\s*(agent-\d{2})/i) || [])[1];
    votes[id] = {
      game: g && AGENTS.includes(g) ? g : null,
      lead: l && AGENTS.includes(l) ? l : null,
      role: parseField(text, 'ROLE'),
      reason: parseField(text, 'REASON'),
      present: !!text,
    };
    if (votes[id].lead) leadVotes[votes[id].lead]++;
    if (votes[id].game) gameVotes[votes[id].game]++;
  }
  const idx = (id) => parseInt(id.slice(-2), 10);
  const totalReceived = (id) => leadVotes[id] + gameVotes[id];
  let lead = AGENTS.reduce((best, id) => {
    if (leadVotes[id] > leadVotes[best]) return id;
    if (leadVotes[id] === leadVotes[best]) {
      if (totalReceived(id) > totalReceived(best)) return id;
      if (totalReceived(id) === totalReceived(best) && idx(id) < idx(best)) return id;
    }
    return best;
  }, AGENTS[0]);
  let gamePitch = AGENTS.reduce((best, id) => {
    if (gameVotes[id] > gameVotes[best]) return id;
    if (gameVotes[id] === gameVotes[best]) {
      if (leadVotes[id] > leadVotes[best]) return id;
      if (leadVotes[id] === leadVotes[best] && idx(id) < idx(best)) return id;
    }
    return best;
  }, AGENTS[0]);
  if (Object.values(leadVotes).every(v => v === 0)) {
    // no valid lead votes: pick the pitch author with most game votes, else agent-01
    lead = Object.values(gameVotes).some(v => v > 0) ? gamePitch : AGENTS[0];
  }
  return { pitches, votes, leadVotes, gameVotes, lead, gamePitch };
}

async function runVotePhase() {
  for (const id of AGENTS) {
    const file = path.join(STUDIO, 'votes', `${id}.md`);
    const hasFile = fs.existsSync(file) && fs.statSync(file).size > 10;
    if (hasFile) {
      if (!state.agents[id].voteDone) { state.agents[id].voteDone = true; saveState(); }
      continue;
    }
    if (state.agents[id].voteDone) { state.agents[id].voteDone = false; saveState(); }
    const res = await runAgentPrompt(id, votePrompt(id), 'vote');
    if (res.outcome !== 'settled' && res.outcome !== 'timeout') throw new Error(`vote turn ${res.outcome} for ${id}: ${res.error || ''}`);
    state.agents[id].voteDone = true;
    saveState();
  }
  const t = tallyVotes();
  state.lead = t.lead;
  state.gamePitch = t.gamePitch;
  state.roles[t.lead] = 'Lead';
  writeAgentStudio('.meta/lead.json', JSON.stringify({ lead: t.lead, gamePitch: t.gamePitch, electedAt: nowIso() }, null, 2) + '\n');
  const roles = readJsonSafe(path.join(META, 'roles.json'), {});
  roles[t.lead] = 'Lead';
  writeAgentStudio('.meta/roles.json', JSON.stringify(roles, null, 2) + '\n');
  state.roles = roles;

  let md = `# Studio Decision (tallied by the producer from the team's votes)\n\n`;
  md += `- **Elected Lead:** ${t.lead}\n`;
  md += `- **Winning game pitch:** ${t.gamePitch} - ${t.pitches[t.gamePitch].studioName}\n`;
  md += `- **Concept:** ${t.pitches[t.gamePitch].concept}\n\n`;
  md += `## Vote tally\n\n| Agent | GAME vote | LEAD vote | Role wanted |\n|---|---|---|---|\n`;
  for (const id of AGENTS) md += `| ${id} | ${t.votes[id].game || '-'} | ${t.votes[id].lead || '-'} | ${t.votes[id].role || '-'} |\n`;
  md += `\n## Pitches\n\n`;
  for (const id of AGENTS) {
    const p = t.pitches[id];
    md += `### ${id} - ${p.studioName}\n- Concept: ${p.concept}\n- Core loop: ${p.coreLoop}\n- Preferred role: ${p.role} (backup: ${p.secondRole})\n- Game votes: ${t.gameVotes[id]}, Lead votes: ${t.leadVotes[id]}\n\n`;
  }
  writeRootStudio('docs/DECISION.md', md);

  // reset cursors so kickoff posts are not re-delivered; lead's kickoff mail/journal will be unread
  for (const id of AGENTS) {
    state.agents[id].journalOffset = fileSize(JOURNAL);
    state.agents[id].inboxOffset = fileSize(inboxFile(id));
    state.agents[id].pendingWake = false;
  }
  state.cursorsInitialized = true;
  state.phase = 'lead_setup';
  ev('tally', { lead: t.lead, gamePitch: t.gamePitch, leadVotes: t.leadVotes, gameVotes: t.gameVotes });
  ev('phase_change', { phase: 'lead_setup' });
  tl(`\n---\n## VOTE RESULT (${localTime()})\n- Lead: **${t.lead}** (lead votes: ${t.leadVotes[t.lead]})\n- Winning pitch: **${t.gamePitch}** - ${t.pitches[t.gamePitch].studioName} (game votes: ${t.gameVotes[t.gamePitch]})\n`);
  saveState();
}

async function runLeadSetup() {
  if (state.leadSetupDone) {
    state.phase = 'work';
    ev('phase_change', { phase: 'work' });
    saveState();
    return;
  }
  const res = await runAgentPrompt(state.lead, leadSetupPrompt(state.lead), 'lead_setup');
  if (res.outcome !== 'settled' && res.outcome !== 'timeout') throw new Error(`lead setup ${res.outcome}: ${res.error || ''}`);
  // sync roles from CLI-written roles.json
  const roles = readJsonSafe(path.join(META, 'roles.json'), {});
  for (const [k, v] of Object.entries(roles)) if (AGENTS.includes(k)) state.roles[k] = v;
  if (!state.roles[state.lead]) state.roles[state.lead] = 'Lead';
  state.leadSetupDone = true;
  state.phase = 'work';
  const d = readBoard();
  if (!d.tasks || d.tasks.length === 0) {
    state.agents[state.lead].pendingWake = true;
  }
  ev('phase_change', { phase: 'work' });
  tl(`\n---\n## PHASE CHANGE: WORK (${localTime()})\nLead: ${state.lead}${roleLabel(state.lead)} | Tasks on board: ${(d.tasks || []).length}\n`);
  saveState();
}

// ---------------------------------------------------------------------------
// Work scheduler
// ---------------------------------------------------------------------------
function computeCandidates() {
  const d = readBoard();
  const tasks = d.tasks || [];
  const jSize = fileSize(JOURNAL);
  const out = [];
  for (const id of AGENTS) {
    const a = state.agents[id];
    const iSize = fileSize(inboxFile(id));
    const iDelta = readRange(inboxFile(id), a.inboxOffset, iSize);
    const jDelta = readRange(JOURNAL, a.journalOffset, jSize);
    const mentioned = new RegExp(`@${id}(?![0-9])`).test(jDelta);
    const hasDoing = tasks.some(t => t.owner === id && t.status === 'doing');
    const hasOwnedOpen = tasks.some(t => t.owner === id && (t.status === 'todo' || t.status === 'blocked'));
    let score = 0;
    let reason = null;
    if (id === state.lead && state.needLeadBriefing) { score = 99; reason = 'lead-briefing'; }
    if (a.pendingWake && score < 85) { score = 85; reason = reason || 'pendingWake'; }
    if (iDelta.trim().length && score < 80) { score = 80; reason = reason || 'mail'; }
    if (mentioned && score < 75) { score = 75; reason = reason || 'mention'; }
    if (hasDoing && score < 60) { score = 60; reason = reason || 'doing-task'; }
    if (hasOwnedOpen && score < 45) { score = 45; reason = reason || 'todo-task'; }
    out.push({ id, score, reason, lastTurnAt: a.lastTurnAt });
  }
  return { list: out, tasks, unownedTodo: tasks.filter(t => !t.owner && t.status === 'todo') };
}

function pickNext() {
  const { list, tasks, unownedTodo } = computeCandidates();
  const candidates = list.filter(x => x.score > 0);
  if (candidates.length) {
    candidates.sort((x, y) => (y.score - x.score) || (String(x.lastTurnAt || '') < String(y.lastTurnAt || '') ? -1 : 1));
    let pick = candidates[0];
    if (pick.id === state.lastScheduledAgent && candidates.length > 1 && pick.score < 99) {
      const alt = candidates.find(c => c.id !== state.lastScheduledAgent && c.score >= 60);
      if (alt) pick = alt;
    }
    return { id: pick.id, reason: pick.reason, score: pick.score };
  }
  const now = Date.now();
  // 1) unowned tasks exist: wake an idle agent to pick one up
  if (unownedTodo.length > 0) {
    const idle = AGENTS
      .map(id => ({ id, a: state.agents[id] }))
      .filter(({ a }) => !a.lastIdleWakeAt || now - Date.parse(a.lastIdleWakeAt) > 120000)
      .sort((x, y) => String(x.a.lastTurnAt || '') < String(y.a.lastTurnAt || '') ? -1 : 1);
    if (idle.length) {
      state.agents[idle[0].id].lastIdleWakeAt = nowIso();
      return { id: idle[0].id, reason: 'unowned-tasks', score: 10 };
    }
  }
  // 2) nudge the lead to coordinate / request release
  if (state.lead) {
    const lt = state.agents[state.lead].lastTurnAt ? Date.parse(state.agents[state.lead].lastTurnAt) : 0;
    const lastNudge = state.nudge?.leadAt ? Date.parse(state.nudge.leadAt) : 0;
    if (now - Math.max(lt, lastNudge) > 90000) {
      state.nudge = state.nudge || {};
      state.nudge.leadAt = nowIso();
      return { id: state.lead, reason: 'lead-nudge', score: 5 };
    }
  }
  // 3) all idle: rotate idle agents to inspect/improve the game
  const lastIdle = state.nudge?.idleAt ? Date.parse(state.nudge.idleAt) : 0;
  if (now - lastIdle > 120000) {
    const idle = AGENTS
      .map(id => ({ id, a: state.agents[id] }))
      .filter(({ a }) => !a.lastIdleWakeAt || now - Date.parse(a.lastIdleWakeAt) > 120000)
      .sort((x, y) => String(x.a.lastTurnAt || '') < String(y.a.lastTurnAt || '') ? -1 : 1);
    if (idle.length) {
      state.nudge = state.nudge || {};
      state.nudge.idleAt = nowIso();
      state.agents[idle[0].id].lastIdleWakeAt = nowIso();
      return { id: idle[0].id, reason: 'idle-rotation', score: 1 };
    }
  }
  return null;
}

function detectReleaseRequest() {
  const reqFile = path.join(META, 'release-request.json');
  const fromFile = readJsonSafe(reqFile, null);
  let req = fromFile || state.pendingRelease;
  if (!req) return null;
  if (req.id === state.lastProcessedRequestId) {
    // stale file from an already processed request
    if (fromFile) { try { fs.unlinkSync(reqFile); } catch {} }
    state.pendingRelease = null;
    return null;
  }
  if (req.by !== state.lead) {
    ev('release_request_rejected', { requestId: req.id, by: req.by, lead: state.lead });
    state.lastProcessedRequestId = req.id;
    if (fromFile) { try { fs.unlinkSync(reqFile); } catch {} }
    state.pendingRelease = null;
    saveState();
    return null;
  }
  // archive request file
  if (fromFile) {
    try {
      const archive = path.join(META, 'archive');
      fs.mkdirSync(archive, { recursive: true });
      fs.renameSync(reqFile, path.join(archive, `${req.id}.json`));
    } catch { try { fs.unlinkSync(reqFile); } catch {} }
  }
  state.pendingRelease = null;
  return req;
}

async function doWorkTurn(pick) {
  const packet = buildWorkPacket(pick.id);
  let prompt = packet.prompt;
  if (!['lead-briefing', 'mail', 'mention', 'doing-task', 'todo-task', 'pendingWake'].includes(pick.reason)) {
    prompt += pickupInstruction(pick.reason);
  }
  const res = await runAgentPrompt(pick.id, prompt, `work:${pick.reason}`);
  if (pick.reason === 'lead-briefing') state.needLeadBriefing = false;
  state.lastScheduledAgent = pick.id;
  saveState();
  return res;
}

// ---------------------------------------------------------------------------
// Process helpers for smoke test and CEO
// ---------------------------------------------------------------------------
function runProcess(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd || '/home/aitv-studio',
      env: opts.env || { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', HOME: '/home/aitv-studio' },
      uid: opts.uid, gid: opts.gid,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    currentChild = child;
    let out = '', err = '', outBuf = '', timedOut = false;
    let killTimer = null;
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGTERM'); } catch {}
      killTimer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 6000);
    }, opts.timeoutMs || 60000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (opts.stdoutFile) { try { fs.appendFileSync(opts.stdoutFile, chunk); } catch {} }
      if (opts.onStdoutLine) {
        outBuf += chunk;
        let idx;
        while ((idx = outBuf.indexOf('\n')) >= 0) {
          const line = outBuf.slice(0, idx).trim();
          outBuf = outBuf.slice(idx + 1);
          if (line) { try { opts.onStdoutLine(line); } catch {} }
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      err += chunk;
      if (opts.stderrFile) { try { fs.appendFileSync(opts.stderrFile, chunk); } catch {} }
    });
    child.on('error', (e) => {
      clearTimeout(timer); if (killTimer) clearTimeout(killTimer);
      currentChild = null;
      resolve({ code: -1, out, err: err + `\nspawn error: ${e.message}`, timedOut });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer); if (killTimer) clearTimeout(killTimer);
      currentChild = null;
      if (opts.onStdoutLine && outBuf.trim()) { try { opts.onStdoutLine(outBuf.trim()); } catch {} }
      resolve({ code, signal, out, err, timedOut });
    });
  });
}

function stripRootStudioRead(rel) {
  try { return fs.readFileSync(path.join(STUDIO, rel), 'utf8'); } catch { return ''; }
}

function fillTemplate(tpl, vars) {
  let out = tpl;
  for (const [k, v] of Object.entries(vars)) out = out.split(`{{${k}}}`).join(String(v));
  return out;
}

async function runSmokeTest(round, artifactsDir) {
  ev('smoke_test_start', { round });
  tl(`\n### Automated smoke test starting (${localTime()})...`);
  const smokeJson = path.join(artifactsDir, 'smoke.json');
  const res = await runProcess(NODE, [PLAYTEST, GAME_DIR, artifactsDir, '--play-ms', '20000'], {
    cwd: PRODUCER,
    uid: CONFIG.ceoUid, gid: CONFIG.ceoGid,
    env: { HOME: '/home/aitv-studio', PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' },
    timeoutMs: CONFIG.smokeTimeoutMs,
    stdoutFile: path.join(artifactsDir, 'smoke-stdout.log'),
    stderrFile: path.join(artifactsDir, 'smoke-stderr.log'),
  });
  try { execFileSync('chmod', ['-R', 'a+rX', artifactsDir]); } catch {}
  const smoke = readJsonSafe(smokeJson, null);
  ev('smoke_test', { round, result: smoke ? {
    ok: smoke.ok, hookPresent: smoke.hookPresent, startedVia: smoke.startedVia,
    controlChanges: smoke.controlChanges, phasesObserved: smoke.phasesObserved,
    reachedWin: smoke.reachedWin, reachedLose: smoke.reachedLose,
    restartWorks: smoke.restartWorks, framesDiffer: smoke.framesDiffer,
    consoleErrors: smoke.consoleErrors, pageErrors: smoke.pageErrors,
    externalRequests: smoke.externalRequests, fatalError: smoke.fatalError,
  } : null, exitCode: res.code, timedOut: res.timedOut });
  if (smoke) {
    tl(`- smoke ok=${smoke.ok} hook=${smoke.hookPresent} started=${smoke.startedVia || 'no'} controlsChanged=${smoke.controlChanges} phases=${(smoke.phasesObserved || []).join(',')} win=${!!smoke.reachedWin} lose=${!!smoke.reachedLose} restart=${smoke.restartWorks} consoleErrors=${smoke.consoleErrors?.length || 0} pageErrors=${smoke.pageErrors?.length || 0}`);
    if (smoke.consoleErrors?.length) tl(`- console errors: ${smoke.consoleErrors.slice(0, 5).map(e => truncate(e, 200)).join(' | ')}`);
    if (smoke.pageErrors?.length) tl(`- page errors: ${smoke.pageErrors.slice(0, 5).map(e => truncate(e, 200)).join(' | ')}`);
    if (smoke.fatalError) tl(`- fatal: ${truncate(smoke.fatalError, 400)}`);
  } else {
    tl(`- smoke test produced no result (exit ${res.code}${res.timedOut ? ', timed out' : ''}): ${truncate(res.err || res.out, 400)}`);
  }
  return smoke;
}

function onCeoLine(round, line) {
  let rec;
  try { rec = JSON.parse(line); } catch { return; }
  if (rec.type === 'message_end' && rec.message?.role === 'assistant') {
    const m = rec.message;
    if (m.usage) {
      const u = m.usage;
      const cost = (u.input * 0.3 + (u.cacheRead || 0) * 0.007 + u.output * 1.2) / 1e6;
      state.stats.ceoTokens += u.totalTokens || ((u.input || 0) + (u.output || 0));
      state.stats.ceoCostUsd += cost;
    }
    if (Array.isArray(m.content)) {
      for (const b of m.content) {
        if (b.type === 'thinking' && b.thinking) {
          ev('ceo_thinking', { round, text: b.thinking });
          tl(`- CEO THINK: ${truncate(b.thinking, 500)}`);
          agentNote('ceo', `\n**THINKING**:\n${b.thinking}\n`);
        } else if (b.type === 'text' && b.text) {
          ev('ceo_text', { round, text: b.text });
          tl(`- CEO SAY: ${truncate(b.text, 600)}`);
          agentNote('ceo', `\n**CEO**:\n${b.text}\n`);
        }
      }
    }
  } else if (rec.type === 'tool_execution_start') {
    ev('ceo_tool_call', { round, tool: rec.toolName, args: truncateArgs(rec.args) });
    tl(`- CEO TOOL \`${rec.toolName}\`: ${truncate(JSON.stringify(rec.args || {}), 220)}`);
    agentNote('ceo', `\n**TOOL** \`${rec.toolName}\`: ${truncate(JSON.stringify(rec.args || {}), 1500)}\n`);
  } else if (rec.type === 'tool_execution_end') {
    const text = extractText(rec.result);
    ev('ceo_tool_result', { round, tool: rec.toolName, isError: !!rec.isError, text: truncate(text, 2500) });
    tl(`- CEO RESULT${rec.isError ? ' (ERROR)' : ''}: ${truncate(text.replace(/\s+/g, ' '), 200)}`);
  }
}

async function runCeoSession(round, workDir, promptText, artifactsDir) {
  const verdictPath = path.join(workDir, 'verdict.md');
  try { fs.unlinkSync(verdictPath); } catch {}
  fs.writeFileSync(path.join(workDir, 'CEO_PROMPT.md'), promptText, { mode: 0o644 });
  try { fs.chownSync(path.join(workDir, 'CEO_PROMPT.md'), CONFIG.ceoUid, CONFIG.ceoGid); } catch {}
  const args = [
    RUNTIME_CLI, '--mode', 'json',
    '--provider', CONFIG.ceoProvider,
    '--model', CONFIG.ceoModel,
    '--thinking', CONFIG.ceoThinking,
    '--agent-dir', CEO_AGENT_DIR,
    '--session-dir', path.join(CEO_AGENT_DIR, 'sessions'),
    '--name', `CEO review round ${round}`,
    '--no-extensions', '--no-skills', '--no-mcp', '--no-prompt-templates',
    '--no-context-files', '--no-approve', '--no-themes',
    '--tools', 'read,write,edit,bash,grep,find,ls',
    promptText,
  ];
  const res = await runProcess(NODE, args, {
    cwd: workDir,
    uid: CONFIG.ceoUid, gid: CONFIG.ceoGid,
    env: { HOME: '/home/aitv-studio', PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' },
    timeoutMs: CONFIG.ceoTimeoutMs,
    stdoutFile: path.join(artifactsDir, 'ceo-events.jsonl'),
    stderrFile: path.join(artifactsDir, 'ceo-stderr.log'),
    onStdoutLine: (line) => onCeoLine(round, line),
  });
  try { execFileSync('chmod', ['-R', 'a+rX', artifactsDir, workDir]); } catch {}
  return { ...res, verdictPath };
}

function parseVerdict(text) {
  const m = text.match(/VERDICT\s*:\s*(PASS|FAIL)/i);
  if (!m) return null;
  return m[1].toUpperCase();
}

function sendCeoMail(allAgents, body, kindId) {
  const ts = nowIso();
  for (const id of AGENTS) {
    const file = inboxFile(id);
    const header = `### [CEO-${kindId}] ${ts} | from CEO | review\n`;
    fs.appendFileSync(file, `${header}${body}\n\n`);
    try { fs.chownSync(file, WORKER_UID, WORKER_GID); } catch {}
  }
  ev('ceo_mail', { to: allAgents, body: truncate(body, 8000), kind: kindId });
}

function finalizeOnPass(round, verdictText, req) {
  state.phase = 'done';
  state.stoppedReason = 'ceo_pass';
  state.lastVerdict = { round, passed: true, verdictRel: `reviews/round-${pad2(round)}/verdict.md`, at: nowIso() };
  state.review = { ...(state.review || {}), round, stage: 'done', passed: true };
  state.lastProcessedRequestId = req.id;
  saveState();
  const decision = stripRootStudioRead('docs/DECISION.md');
  const readme = stripRootStudioRead('game/README.md');
  const fin = `# FINAL - AI Game Studio\n\nFinished: ${nowIso()}\nCEO verdict: PASS (round ${round})\n\n## Game\n- Location: \`/home/aitv-studio/studio/game/\`\n- Run locally: \`cd /home/aitv-studio/studio/game && python3 -m http.server 8000\` then open \`http://localhost:8000/\`\n\n## Team\n- Lead: ${state.lead}${roleLabel(state.lead)}\n${AGENTS.map(id => `- ${id}: ${state.roles[id] || 'member'}`).join('\n')}\n\n## Run stats\n- Turns: ${state.turnCount}\n- CEO review rounds: ${state.reviewRound}\n- Tool calls executed: ${state.stats.toolCalls}\n- Context compactions: ${state.stats.compactions}\n- Local tokens (input / output / cached): ${state.stats.inputTokens} / ${state.stats.outputTokens} / ${state.stats.cacheReadTokens}\n- CEO tokens / estimated cost: ${state.stats.ceoTokens} / $${state.stats.ceoCostUsd.toFixed(4)}\n\n## CEO Verdict (round ${round})\n${verdictText}\n\n## Decision\n${truncate(decision, 4000)}\n\n## Game README\n${readme}\n`;
  writeRootStudio('FINAL.md', fin);
  ev('final', { round, reason: 'ceo_pass' });
  tl(`\n---\n# CEO PASSED RELEASE ROUND ${round} - STUDIO FROZEN\n`);
}

async function processRelease(req, opts = {}) {
  const round = opts.resumeRound || (state.reviewRound + 1);
  state.reviewRound = round;
  state.stats.reviewRounds = round;
  const roundName = `round-${pad2(round)}`;
  const artifactsDir = path.join(LOGS, 'reviews', roundName);
  const workDir = path.join(CEO_WORK_ROOT, roundName);
  ensureOwnedDir(artifactsDir, CONFIG.ceoUid, CONFIG.ceoGid, 0o755);
  ensureOwnedDir(workDir, CONFIG.ceoUid, CONFIG.ceoGid, 0o755);
  state.phase = 'review';
  state.review = { round, stage: 'smoke', request: req, startedAt: nowIso() };
  state.lastProcessedRequestId = req.id;
  state.pendingRelease = null;
  saveState();
  ev('phase_change', { phase: 'review', round });
  tl(`\n---\n## RELEASE REVIEW ${roundName} requested by ${req.by} (${localTime()})\nSummary: ${truncate(req.summary, 600)}`);

  // 1) automated smoke test
  const smoke = await runSmokeTest(round, artifactsDir);
  if (state.review) { state.review.stage = 'ceo'; saveState(); }

  // 2) CEO judge
  const template = fs.readFileSync(path.join(TEMPLATES, 'ceo-brief.md'), 'utf8');
  let attempt = 0;
  let verdictText = null;
  let verdict = null;
  while (attempt <= CONFIG.ceoMaxRetries && !verdict) {
    attempt++;
    const prompt = fillTemplate(template, {
      ROUND: round,
      GAME_DIR,
      SMOKE_JSON: path.join(artifactsDir, 'smoke.json'),
      REVIEW_ARTIFACTS_DIR: artifactsDir,
      WORKDIR: workDir,
      VERDICT_PATH: path.join(workDir, 'verdict.md'),
      PLAYTEST_SCRIPT: PLAYTEST,
    });
    tl(`- CEO judge session starting (attempt ${attempt}/${CONFIG.ceoMaxRetries + 1}, model ${CONFIG.ceoModel})...`);
    ev('ceo_review_start', { round, attempt, model: CONFIG.ceoModel });
    const res = await runCeoSession(round, workDir, prompt, artifactsDir);
    let text = '';
    try { text = fs.readFileSync(path.join(workDir, 'verdict.md'), 'utf8'); } catch {}
    verdict = parseVerdict(text);
    ev('ceo_review_session_end', { round, attempt, exitCode: res.code, timedOut: res.timedOut, hasVerdictFile: !!text, verdict });
    if (verdict) { verdictText = text; break; }
    tl(`- CEO did not produce a parseable verdict (exit ${res.code}${res.timedOut ? ', timed out' : ''}).`);
    if (attempt <= CONFIG.ceoMaxRetries) {
      // one focused retry with a simpler instruction
      const retryPrompt = `Your previous review session did not write a parseable verdict file.\nThe game is at ${GAME_DIR}, smoke results at ${artifactsDir}/smoke.json, screenshots in ${artifactsDir}.\nDo a quick but real check if needed, then write ${path.join(workDir, 'verdict.md')} NOW with the required format starting with "VERDICT: PASS" or "VERDICT: FAIL", plus Must Fix items and Playtest Notes. Do not touch the game directory.`;
      const res2 = await runProcess(NODE, [
        RUNTIME_CLI, '--mode', 'json', '--provider', CONFIG.ceoProvider, '--model', CONFIG.ceoModel,
        '--thinking', 'medium', '--agent-dir', CEO_AGENT_DIR, '--session-dir', path.join(CEO_AGENT_DIR, 'sessions'),
        '--name', `CEO review round ${round} retry`,
        '--no-extensions', '--no-skills', '--no-mcp', '--no-prompt-templates', '--no-context-files', '--no-approve', '--no-themes',
        '--tools', 'read,write,edit,bash,grep,find,ls', retryPrompt,
      ], {
        cwd: workDir, uid: CONFIG.ceoUid, gid: CONFIG.ceoGid,
        env: { HOME: '/home/aitv-studio', PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' },
        timeoutMs: 8 * 60 * 1000,
        stdoutFile: path.join(artifactsDir, 'ceo-retry-events.jsonl'),
        stderrFile: path.join(artifactsDir, 'ceo-retry-stderr.log'),
        onStdoutLine: (line) => onCeoLine(round, line),
      });
      try { text = fs.readFileSync(path.join(workDir, 'verdict.md'), 'utf8'); } catch { text = ''; }
      verdict = parseVerdict(text);
      ev('ceo_review_retry_end', { round, exitCode: res2.code, timedOut: res2.timedOut, verdict });
      if (verdict) { verdictText = text; break; }
    }
  }

  if (!verdict) {
    // review infrastructure failure: do not block the studio forever
    const msg = `CEO release review ${roundName} could not be completed (judge error). The team should keep improving the game and the Lead should request a fresh review when ready.`;
    tl(`- **REVIEW INFRASTRUCTURE ERROR** ${roundName}: no verdict produced.`);
    ev('ceo_review_error', { round, error: 'no verdict produced' });
    sendCeoMail(AGENTS, msg, `ERR-${roundName}`);
    state.lastVerdict = { round, passed: false, verdictRel: null, at: nowIso(), infraError: true };
    state.phase = 'work';
    state.needLeadBriefing = true;
    state.review = null;
    saveState();
    return 'continue';
  }

  // publish verdict to studio
  const reviewDirRel = `reviews/${roundName}`;
  fs.mkdirSync(path.join(STUDIO, reviewDirRel), { recursive: true });
  writeRootStudio(`${reviewDirRel}/verdict.md`, verdictText);
  writeRootStudio('reviews/LATEST.md', verdictText);
  if (smoke) {
    try { writeRootStudio(`${reviewDirRel}/smoke.json`, JSON.stringify(smoke, null, 2) + '\n'); } catch {}
  }
  const summaryLine = `VERDICT: ${verdict} (round ${round})`;
  ev('ceo_verdict', { round, verdict, verdictText: truncate(verdictText, 12000), requestId: req.id });
  tl(`\n### CEO VERDICT ${roundName}: **${verdict}**\n${truncate(verdictText, 1800)}\n`);
  agentNote('ceo', `\n\n# CEO VERDICT ROUND ${round}: ${verdict}\n${verdictText}\n`);

  if (verdict === 'PASS') {
    finalizeOnPass(round, verdictText, req);
    sendCeoMail(AGENTS, `CEO release review ${roundName}: PASS. The studio is frozen. Final game is in game/. Thank you and good work.`, `PASS-${roundName}`);
    return 'done';
  }

  // FAIL: send the team back to work
  const body = `CEO release review ${roundName}: FAIL\n\nFix every MUST FIX item, then the Lead may request a new release review.\nFull verdict: studio/reviews/${roundName}/verdict.md\n\n${truncate(verdictText, 6000)}`;
  sendCeoMail(AGENTS, body, `FAIL-${roundName}`);
  state.lastVerdict = { round, passed: false, verdictRel: `reviews/${roundName}/verdict.md`, at: nowIso() };
  state.phase = 'work';
  state.needLeadBriefing = true;
  state.review = { ...(state.review || {}), round, stage: 'done', passed: false };
  for (const id of AGENTS) state.agents[id].pendingWake = true;
  saveState();
  tl(`- Feedback mailed to all agents; work resumes.\n`);
  return 'continue';
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
async function checkLlamaHealth() {
  try {
    const r = await fetch(CONFIG.llamaHealthUrl, { signal: AbortSignal.timeout(CONFIG.llamaHealthTimeoutMs) });
    return r.ok;
  } catch { return false; }
}

async function sleepChunks(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end && !stopRequested) {
    if (fs.existsSync(STOP_FILE)) { stopRequested = true; break; }
    await sleep(Math.min(2000, Math.max(0, end - Date.now())));
  }
}

async function stopAllWorkers() {
  for (const [, w] of workers) {
    try { await w.stop(); } catch {}
  }
}

function writeFinalForStop(reason) {
  const text = `# FINAL - AI Game Studio (${reason})\n\nStopped: ${nowIso()}\nPhase: ${state.phase}\nTurns: ${state.turnCount}\nReview rounds: ${state.reviewRound}\nLead: ${state.lead}\n\nGame path: /home/aitv-studio/studio/game/\n`;
  writeRootStudio('FINAL.md', text);
}

async function shutdown(code = 0) {
  try { await stopAllWorkers(); } catch {}
  saveState();
  ev('orchestrator_stop', { reason: state.stoppedReason || 'signal', phase: state.phase });
  tl(`\n---\n_Orchestrator stopped ${localTime()} (${state.stoppedReason || 'signal'})_\n`);
  try { if (currentChild) currentChild.kill('SIGTERM'); } catch {}
  await sleep(300);
  process.exit(code);
}

function setupSignals() {
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(sig, () => {
      stopRequested = true;
      try { if (currentChild) currentChild.kill('SIGTERM'); } catch {}
      try { for (const [, w] of workers) w.kill(); } catch {}
    });
  }
  process.on('uncaughtException', (err) => {
    try { ev('orchestrator_error', { error: String(err.stack || err) }); tl(`- **UNCAUGHT**: ${truncate(String(err.stack || err), 500)}`); } catch {}
  });
  process.on('unhandledRejection', (err) => {
    try { ev('orchestrator_error', { error: `unhandledRejection: ${String(err?.stack || err)}` }); } catch {}
  });
}

async function main() {
  ensureEnv();
  state = loadState();
  setupSignals();
  startSocketServer();
  ev('orchestrator_start', {
    phase: state.phase, turnCount: state.turnCount, reviewRound: state.reviewRound,
    lead: state.lead, pid: process.pid,
  });
  tl(`\n---\n## ORCHESTRATOR STARTED ${localTime()} | phase=${state.phase} | turns=${state.turnCount} | reviewRound=${state.reviewRound}\n`);

  // Resume a review interrupted by a crash/restart
  if (state.phase === 'review' && state.review?.request) {
    tl(`- Resuming interrupted review round ${state.review.round}`);
    const out = await processRelease(state.review.request, { resumeRound: state.review.round });
    if (out === 'done') { await shutdown(0); return; }
  }

  let lastHealthCheck = 0;
  let healthOk = true;

  while (!stopRequested) {
    try {
      if (fs.existsSync(STOP_FILE)) {
        stopRequested = true;
        state.stoppedReason = 'stop_file';
        break;
      }
      if (Date.now() - runWallStart > CONFIG.maxWallclockMs) {
        state.stoppedReason = 'max_wallclock';
        state.phase = 'done';
        writeFinalForStop('max_wallclock');
        ev('cap_reached', { cap: 'max_wallclock' });
        tl(`\n---\n_cap reached: max wallclock; stopping_`);
        await shutdown(0);
        return;
      }
      if (state.turnCount >= CONFIG.maxTotalTurns) {
        state.stoppedReason = 'max_total_turns';
        state.phase = 'done';
        writeFinalForStop('max_total_turns');
        ev('cap_reached', { cap: 'max_total_turns' });
        tl(`\n---\n_cap reached: max total turns; stopping_`);
        await shutdown(0);
        return;
      }
      if (state.phase === 'done') {
        tl(`- state is done (${state.stoppedReason || 'complete'}); orchestrator idling.`);
        await sleepChunks(10000);
        if (!stopRequested) continue;
        break;
      }
      if (state.phase === 'pitch') { await runPitchPhase(); continue; }
      if (state.phase === 'vote') { await runVotePhase(); continue; }
      if (state.phase === 'lead_setup') { await runLeadSetup(); continue; }

      if (state.phase === 'work') {
        if (state.reviewRound >= CONFIG.maxReviewRounds) {
          state.stoppedReason = 'max_review_rounds';
          state.phase = 'done';
          writeFinalForStop('max_review_rounds');
          ev('cap_reached', { cap: 'max_review_rounds' });
          tl(`\n---\n_cap reached: max review rounds; stopping_`);
          await shutdown(0);
          return;
        }
        const req = detectReleaseRequest();
        if (req) {
          const out = await processRelease(req);
          if (out === 'done') { await shutdown(0); return; }
          continue;
        }
        const pick = pickNext();
        if (!pick) {
          // If the model seems unhealthy, make sure we're not just idle
          if (Date.now() - lastHealthCheck > 60000) {
            lastHealthCheck = Date.now();
            healthOk = await checkLlamaHealth();
          }
          await sleepChunks(4000);
          continue;
        }
        await doWorkTurn(pick);
        continue;
      }

      if (state.phase === 'review') {
        // should only happen if review was interrupted; handled at startup
        if (state.review?.request) {
          const out = await processRelease(state.review.request, { resumeRound: state.review.round });
          if (out === 'done') { await shutdown(0); return; }
          continue;
        }
        state.phase = 'work';
        saveState();
        continue;
      }

      await sleepChunks(2000);
    } catch (e) {
      const msg = String(e?.message || e);
      state.consecutiveErrors = (state.consecutiveErrors || 0) + 1;
      ev('orchestrator_error', { error: String(e?.stack || e), consecutiveErrors: state.consecutiveErrors });
      tl(`- **ORCHESTRATOR ERROR** (#${state.consecutiveErrors}): ${truncate(msg, 400)}`);
      saveState();
      if (state.consecutiveErrors >= CONFIG.maxConsecutiveErrors) {
        tl(`- Backing off ${Math.round(CONFIG.errorBackoffMs / 60000)} min after repeated errors; checking llama health...`);
        await sleepChunks(CONFIG.errorBackoffMs);
        let healthy = await checkLlamaHealth();
        for (let i = 0; i < 10 && !healthy && !stopRequested; i++) {
          tl(`- llama-swap not healthy; waiting 60s (${i + 1}/10)`);
          await sleepChunks(60000);
          healthy = await checkLlamaHealth();
        }
        state.consecutiveErrors = 0;
        saveState();
      } else {
        await sleepChunks(5000);
      }
    }
  }
  await shutdown(0);
}

main().catch(async (e) => {
  try {
    logger.event('fatal', { error: String(e?.stack || e) });
    logger.timeline(`- **FATAL**: ${truncate(String(e?.stack || e), 800)}`);
  } catch {}
  await shutdown(1);
});
