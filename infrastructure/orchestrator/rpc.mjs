import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  NODE, RUNTIME_CLI, STUDIO, WORKER_UID, WORKER_GID, WORKER_HOME, WORKER_AGENT_DIR,
  WORKER_SESSIONS, WORKER_PATH, CONFIG, LOGS,
} from './config.mjs';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

export class Worker {
  constructor(agentId, onEvent) {
    this.id = agentId;
    this.onEvent = onEvent;
    this.proc = null;
    this.alive = false;
    this.stdoutBuf = '';
    this.pending = new Map();
    this.cmdSeq = 0;
    this.turn = null;
    this.stderrTail = '';
    this.manualStop = false;
    this.sessionDir = path.join(WORKER_SESSIONS, agentId);
    this.stderrLog = path.join(LOGS, 'agents', `${agentId}.stderr.log`);
    this.starts = 0;
  }

  get args() {
    return [
      RUNTIME_CLI,
      '--mode', 'rpc',
      '--provider', CONFIG.workerProvider,
      '--model', CONFIG.workerModel,
      '--thinking', CONFIG.workerThinking,
      '--agent-dir', WORKER_AGENT_DIR,
      '--session-dir', this.sessionDir,
      '--session-id', this.id,
      '--name', `studio-${this.id}`,
      '--no-extensions',
      '--no-skills',
      '--no-mcp',
      '--no-prompt-templates',
      '--no-context-files',
      '--no-approve',
      '--no-themes',
    ];
  }

  async ensureStarted() {
    if (this.proc && this.alive) return;
    await this.start();
  }

  async start() {
    fs.mkdirSync(this.sessionDir, { recursive: true });
    try { fs.chownSync(this.sessionDir, WORKER_UID, WORKER_GID); } catch {}
    this.manualStop = false;
    this.stdoutBuf = '';
    const env = {
      HOME: WORKER_HOME,
      PATH: WORKER_PATH,
      LANG: 'C.UTF-8',
      LC_ALL: 'C.UTF-8',
      TERM: 'dumb',
      STUDIO_AGENT: this.id,
    };
    this.starts++;
    const proc = spawn(NODE, this.args, {
      cwd: STUDIO,
      uid: WORKER_UID,
      gid: WORKER_GID,
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc = proc;
    this.alive = true;
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => this._onStdout(chunk));
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => {
      this.stderrTail = (this.stderrTail + chunk).slice(-4000);
      try { fs.appendFileSync(this.stderrLog, chunk); } catch {}
    });
    proc.on('error', (err) => this._onExit(-1, null, `spawn error: ${err.message}`));
    proc.on('exit', (code, signal) => this._onExit(code, signal, null));
    // probe readiness
    try {
      const st = await this.sendCommand({ type: 'get_state' }, 60000);
      if (!st.success) throw new Error(st.error || 'get_state failed');
      this.state = st.data;
      return st.data;
    } catch (e) {
      this.kill();
      throw e;
    }
  }

  _onStdout(chunk) {
    this.stdoutBuf += chunk;
    let idx;
    while ((idx = this.stdoutBuf.indexOf('\n')) >= 0) {
      let line = this.stdoutBuf.slice(0, idx);
      this.stdoutBuf = this.stdoutBuf.slice(idx + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (!line.trim()) continue;
      let rec;
      try { rec = JSON.parse(line); } catch (e) {
        try { fs.appendFileSync(path.join(LOGS, 'agents', 'rpc-parse-errors.log'), `${this.id}: ${line.slice(0, 300)}\n`); } catch {}
        continue;
      }
      this._onRecord(rec);
    }
  }

  _onRecord(rec) {
    if (rec.type === 'response') {
      const p = this.pending.get(rec.id);
      if (p) {
        this.pending.delete(rec.id);
        clearTimeout(p.timer);
        p.resolve(rec);
      }
      return;
    }
    if (rec.type === 'agent_settled') {
      if (this.turn) {
        this.turn.settled = true;
        if (this.turn.resolveSettled) this.turn.resolveSettled('settled');
      }
    }
    if (rec.type === 'tool_execution_start' && this.turn) {
      this.turn.toolCalls++;
      if (!this.turn.steered && this.turn.toolCalls >= CONFIG.stopToolCallCount) {
        this.turn.steered = true;
        this.turn.steerAtToolCall = this.turn.toolCalls;
        this.sendCommand({
          type: 'steer',
          message: `You have made ${this.turn.toolCalls} tool calls this turn. Wrap up now: finish the current edit if needed, post your journal entry with the studio CLI, then give your short final report and end your turn.`,
        }, 20000).catch(() => {});
      }
    }
    try { this.onEvent(rec, this.id); } catch (e) {
      try { fs.appendFileSync(path.join(LOGS, 'orchestrator.err.log'), `onEvent error: ${e.stack}\n`); } catch {}
    }
  }

  _onExit(code, signal, errMsg) {
    const wasAlive = this.alive;
    this.alive = false;
    this.proc = null;
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error(`worker ${this.id} exited (code ${code}, signal ${signal}) ${errMsg || ''}`));
    }
    this.pending.clear();
    if (this.turn) {
      this.turn.settled = true;
      this.turn.crashed = true;
      if (this.turn.resolveSettled) this.turn.resolveSettled('crashed');
    }
    if (wasAlive && !this.manualStop) {
      try { this.onExitUnexpected?.(this.id, code, signal, this.stderrTail); } catch {}
    }
  }

  _nextId(prefix = 'cmd') { return `${prefix}-${++this.cmdSeq}`; }

  sendCommand(obj, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      if (!this.proc || !this.alive) { reject(new Error(`worker ${this.id} is not running`)); return; }
      const id = obj.id || this._nextId(obj.type);
      const rec = { ...obj, id };
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`worker ${this.id} command ${obj.type} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.proc.stdin.write(JSON.stringify(rec) + '\n');
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  async runTurn(message, timeoutMs) {
    await this.ensureStarted();
    let resolveSettled;
    const settledPromise = new Promise(r => { resolveSettled = r; });
    const turn = {
      settled: false, crashed: false, toolCalls: 0, steered: false,
      start: Date.now(), resolveSettled,
    };
    this.turn = turn;
    try {
      const resp = await this.sendCommand({ type: 'prompt', message }, CONFIG.promptResponseTimeoutMs);
      if (!resp.success) throw new Error(`prompt rejected: ${resp.error || 'unknown error'}`);
      if (resp.data?.disposition === 'handled') {
        return { outcome: 'handled', durationMs: Date.now() - turn.start, toolCalls: 0 };
      }
      let outcome = await Promise.race([
        settledPromise,
        sleep(timeoutMs).then(() => 'timeout'),
      ]);
      if (outcome === 'timeout') {
        // ask politely to stop, then abort
        try {
          await this.sendCommand({ type: 'abort' }, 70000);
        } catch {}
        const second = await Promise.race([
          settledPromise,
          sleep(45000).then(() => 'wait_timeout'),
        ]);
        if (second === 'wait_timeout') {
          this.kill();
          outcome = 'killed';
        } else {
          outcome = 'timeout';
        }
      }
      return {
        outcome,
        durationMs: Date.now() - turn.start,
        toolCalls: turn.toolCalls,
        steered: turn.steered,
        steerAtToolCall: turn.steerAtToolCall || null,
      };
    } finally {
      this.turn = null;
    }
  }

  async getStats() {
    try {
      const resp = await this.sendCommand({ type: 'get_session_stats' }, CONFIG.statsTimeoutMs);
      if (resp.success) return resp.data;
    } catch {}
    return null;
  }

  async compact(customInstructions) {
    const resp = await this.sendCommand({ type: 'compact', customInstructions }, CONFIG.compactTimeoutMs);
    if (!resp.success) throw new Error(resp.error || 'compact failed');
    return resp.data;
  }

  kill() {
    this.manualStop = true;
    if (this.proc) {
      try { this.proc.kill('SIGKILL'); } catch {}
    }
    this.proc = null;
    this.alive = false;
  }

  async stop() {
    this.manualStop = true;
    const proc = this.proc;
    if (!proc) { this.alive = false; return; }
    try { proc.stdin.end(); } catch {}
    const exited = new Promise(r => proc.once('exit', r));
    await Promise.race([exited, sleep(8000)]);
    if (this.alive || this.proc) {
      try { proc.kill('SIGTERM'); } catch {}
      await Promise.race([exited, sleep(3000)]);
    }
    if (this.alive || this.proc) {
      try { proc.kill('SIGKILL'); } catch {}
      await sleep(300);
    }
    this.proc = null;
    this.alive = false;
  }
}
