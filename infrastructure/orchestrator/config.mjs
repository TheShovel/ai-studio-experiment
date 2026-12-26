export const ROOT = '/home/aitv-studio';
export const STUDIO = `${ROOT}/studio`;
export const LOGS = `${ROOT}/logs`;
export const PRODUCER = `${ROOT}/producer`;
export const RUN = `${ROOT}/run`;
export const SOCKET = `${RUN}/studio.sock`;
export const NODE = '/usr/bin/node';
export const RUNTIME_CLI = `${ROOT}/runtime/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`;
export const WORKER_UID = 995;
export const WORKER_GID = 1001;
export const WORKER_HOME = `${ROOT}/worker/home`;
export const WORKER_AGENT_DIR = `${ROOT}/worker/pi-agent`;
export const WORKER_SESSIONS = `${ROOT}/worker/sessions`;
export const WORKER_PATH = `${ROOT}/studio-tools:/usr/local/bin:/usr/bin:/bin`;

export const AGENTS = Array.from({ length: 10 }, (_, i) => `agent-${String(i + 1).padStart(2, '0')}`);

export const CONFIG = {
  workerProvider: 'home-server',
  workerModel: 'qwen4',
  workerThinking: 'low',
  ceoProvider: 'vercel-ai-gateway',
  ceoModel: 'deepseek/deepseek-v4.1-flash-1214',
  ceoThinking: 'high',
  ceoUid: 1000,
  ceoGid: 1000,

  maxWallclockMs: 7 * 24 * 3600 * 1000,
  maxTotalTurns: 4000,
  maxReviewRounds: 25,

  turnTimeoutMs: 25 * 60 * 1000,
  stopToolCallCount: 14,
  steerTimeout: 60 * 1000,
  promptResponseTimeoutMs: 90 * 1000,
  statsTimeoutMs: 30 * 1000,

  compactThresholdTokens: 30000,
  compactTimeoutMs: 12 * 60 * 1000,

  smokeTimeoutMs: 150 * 1000,
  ceoTimeoutMs: 25 * 60 * 1000,
  ceoMaxRetries: 1,

  maxConsecutiveErrors: 5,
  errorBackoffMs: 2 * 60 * 1000,
  llamaHealthTimeoutMs: 8000,
  llamaHealthUrl: 'http://127.0.0.1:8080/v1/models',

  gitEnabled: true,
};
