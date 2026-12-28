import 'dotenv/config';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { Client } from '@xhayper/discord-rpc';

const CLIENT_ID = (
  process.env.DISCORD_CLIENT_ID || '1586982843488141324'
).trim();
const BRIDGE_HOST = (process.env.BRIDGE_HOST || '127.0.0.1').trim();
const INITIAL_PORT = Number(process.env.BRIDGE_PORT || 8766);
const CANDIDATE_PORTS = Array.from(
  new Set([INITIAL_PORT, 8766, 8767, 8768, 8769, 8770].filter(Number.isFinite))
);
const DEFAULT_ASSET_KEY = (
  process.env.DISCORD_LOGO_ASSET_KEY ||
  'https://philiatracker.my.id/philia-reader-logo.png'
).trim();
const PROTOCOL_VERSION = 1;
const COMPANION_VERSION = '1.0.0';
const RPC_RETRY_MS = 15000;
const STALE_ACTIVITY_MS = 45000;
const WATCHDOG_INTERVAL_MS = 10000;
const MAX_BODY_BYTES = 32 * 1024;

let activePort = CANDIDATE_PORTS[0];

const extraOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean);

const EXACT_ALLOWED_ORIGINS = new Set([
  'https://philiatracker.my.id',
  'https://www.philiatracker.my.id',
  'http://localhost:5173',
  'http://localhost:4173',
  ...extraOrigins,
]);

function isLoopbackAddress(addr) {
  if (!addr) return false;
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function isAllowedOrigin(origin) {
  if (!origin) return true;
  const normalized = origin.trim().toLowerCase();
  if (EXACT_ALLOWED_ORIGINS.has(normalized)) return true;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

function sanitizeText(value, fallback, maxLen = 128) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

function sanitizePublicUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 256) return null;
  return /^https:\/\/\S+$/i.test(trimmed) ? trimmed : null;
}

function normalizeUnixMs(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return value > 1e12 ? Math.floor(value) : Math.floor(value * 1000);
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin, Access-Control-Request-Private-Network');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Philia-Companion-Protocol'
  );
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Max-Age', '600');
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else if (!origin) {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
}

function sendJson(req, res, statusCode, body) {
  setCorsHeaders(req, res);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

let rpc = null;
let discordReady = false;
let rpcConnecting = false;
let rpcRetryTimer = null;
let lastRpcError = null;
let lastSessionId = null;
let lastSnapshot = null;
let lastActivity = null;
let lastHeartbeatAt = 0;
let shuttingDown = false;

function buildHealthPayload() {
  return {
    ok: true,
    app: 'philia-companion',
    protocol: PROTOCOL_VERSION,
    version: COMPANION_VERSION,
    kind: 'node-bridge',
    bridge: 'philia-reader',
    host: BRIDGE_HOST,
    port: activePort,
    discordConnected: discordReady,
    discordUser: rpc?.user?.username || null,
    logoAssetKey: DEFAULT_ASSET_KEY,
    hasActivity: Boolean(lastActivity),
    discord: {
      state: discordReady
        ? 'ready'
        : lastRpcError
          ? 'rpc_error'
          : 'discord_not_running',
      lastError: lastRpcError,
    },
    presence: lastSnapshot
      ? {
          active: true,
          sessionId: lastSessionId,
          title: lastSnapshot.title,
          state: lastSnapshot.state,
          paused: lastSnapshot.paused,
          updatedAtUnix: Math.floor(lastHeartbeatAt / 1000),
        }
      : {
          active: false,
          sessionId: null,
          title: null,
          state: null,
          paused: false,
          updatedAtUnix: null,
        },
  };
}

function broadcastStatus() {
  const msg = JSON.stringify({
    type: 'status',
    discordConnected: discordReady,
    discordUser: rpc?.user?.username || null,
  });
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      try {
        client.send(msg);
      } catch {
        // ignore closed client
      }
    }
  }
}

async function clearDiscordActivity() {
  if (!discordReady || !rpc?.user) return;
  try {
    await rpc.user.clearActivity();
  } catch {
    // ignore if Discord Desktop just closed
  }
}

async function applyDiscordActivity(activity) {
  if (!discordReady || !rpc?.user) return;
  try {
    if (!activity) {
      await rpc.user.clearActivity();
      return;
    }
    await rpc.user.setActivity(activity);
    lastRpcError = null;
  } catch (err) {
    lastRpcError = err?.message || String(err);
    console.warn('[Philia Bridge] Gagal update activity:', lastRpcError);
  }
}

function scheduleRpcReconnect() {
  if (shuttingDown || rpcRetryTimer) return;
  rpcRetryTimer = setTimeout(() => {
    rpcRetryTimer = null;
    void connectDiscordRpc();
  }, RPC_RETRY_MS);
}

async function connectDiscordRpc() {
  if (shuttingDown || rpcConnecting || discordReady) return;
  rpcConnecting = true;

  if (rpc) {
    const stale = rpc;
    rpc = null;
    try {
      stale.removeAllListeners?.();
      await stale.destroy();
    } catch {
      // ignore destroy errors
    }
  }

  const client = new Client({ clientId: CLIENT_ID });
  rpc = client;

  client.on('ready', () => {
    if (rpc !== client) return;
    discordReady = true;
    rpcConnecting = false;
    lastRpcError = null;
    console.log(
      `[Philia Bridge] Terhubung ke Discord RPC sebagai ${client.user?.username || 'user'}.`
    );
    broadcastStatus();
    if (lastActivity) {
      void applyDiscordActivity(lastActivity);
    }
  });

  client.on('disconnected', () => {
    if (rpc !== client) return;
    discordReady = false;
    rpcConnecting = false;
    console.log(
      '[Philia Bridge] Koneksi Discord terputus. Mencoba ulang dalam 15 detik...'
    );
    broadcastStatus();
    scheduleRpcReconnect();
  });

  try {
    await client.login();
  } catch {
    if (rpc === client) {
      discordReady = false;
      rpcConnecting = false;
      lastRpcError = null;
      console.log(
        '[Philia Bridge] Discord Desktop belum terdeteksi. Mencoba ulang dalam 15 detik...'
      );
      broadcastStatus();
      scheduleRpcReconnect();
    }
  }
}

function buildNormalizedPresence(body) {
  const raw =
    body && typeof body.activity === 'object' && body.activity !== null
      ? body.activity
      : body || {};
  const paused = Boolean(raw.paused || raw.trackerPaused);
  const title = sanitizeText(raw.title || raw.bookTitle || raw.details, 'Philia Reader', 128);
  const details = sanitizeText(raw.details || title, 'Philia Reader', 128);
  const state = sanitizeText(raw.state, paused ? 'Paused' : 'Reading', 128);
  const coverUrl = sanitizePublicUrl(raw.coverUrl);
  const largeImageKey = sanitizeText(raw.largeImageKey, DEFAULT_ASSET_KEY, 256);
  const smallImageKey = sanitizeText(raw.smallImageKey, DEFAULT_ASSET_KEY, 256);
  const startMs = normalizeUnixMs(raw.startTimestamp ?? raw.timerStartedAtUnix);

  const snapshot = {
    title,
    details,
    state,
    paused,
    coverUrl,
    largeImageKey,
    smallImageKey,
    startMs,
  };

  const activity = {
    details,
    state,
    largeImageKey: coverUrl || largeImageKey,
    largeImageText: coverUrl ? details : 'Philia Reader',
  };

  if (coverUrl) {
    activity.smallImageKey = smallImageKey;
    activity.smallImageText = 'Philia Reader';
  }

  if (!paused && startMs) {
    activity.startTimestamp = new Date(startMs);
  }

  return { snapshot, activity };
}

function clearPresenceForSession(sessionId) {
  if (sessionId && lastSessionId && sessionId !== lastSessionId) {
    return;
  }
  lastSessionId = null;
  lastSnapshot = null;
  lastActivity = null;
  lastHeartbeatAt = 0;
  void clearDiscordActivity();
}

const server = http.createServer(async (req, res) => {
  const remote = req.socket?.remoteAddress;
  if (!isLoopbackAddress(remote)) {
    res.statusCode = 403;
    res.end('Loopback connections only');
    return;
  }

  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin)) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
    return;
  }

  if (req.method === 'OPTIONS') {
    setCorsHeaders(req, res);
    res.statusCode = 204;
    res.end();
    return;
  }

  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', `http://${BRIDGE_HOST}:${activePort}`).pathname;
  } catch {
    pathname = '/';
  }
  const cleanPath = pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'GET' && (cleanPath === '/v1/health' || cleanPath === '/health')) {
    sendJson(req, res, 200, buildHealthPayload());
    return;
  }

  if (req.method === 'DELETE' && cleanPath.startsWith('/v1/presence/')) {
    const sessionId = decodeURIComponent(cleanPath.slice('/v1/presence/'.length)).trim();
    clearPresenceForSession(sessionId || null);
    sendJson(req, res, 200, buildHealthPayload());
    return;
  }

  if (req.method === 'POST') {
    let payload;
    try {
      payload = await readJsonBody(req);
    } catch (err) {
      sendJson(req, res, 400, {
        ok: false,
        error: err?.message || 'Invalid JSON body',
      });
      return;
    }

    if (cleanPath === '/v1/presence' || cleanPath === '/presence') {
      if (payload?.enabled === false) {
        clearPresenceForSession(payload?.sessionId || null);
      } else {
        const { snapshot, activity } = buildNormalizedPresence(payload);
        lastSessionId =
          typeof payload?.sessionId === 'string' && payload.sessionId.trim()
            ? payload.sessionId.trim()
            : lastSessionId;
        lastSnapshot = snapshot;
        lastActivity = activity;
        lastHeartbeatAt = Date.now();
        void applyDiscordActivity(lastActivity);
      }
      sendJson(req, res, 200, buildHealthPayload());
      return;
    }

    if (cleanPath === '/v1/presence/reset-timer') {
      if (lastSnapshot && lastActivity) {
        const nextMs = normalizeUnixMs(payload?.updatedAtUnix) || Date.now();
        lastSnapshot.startMs = nextMs;
        if (!lastSnapshot.paused) {
          lastActivity.startTimestamp = new Date(nextMs);
        }
        lastHeartbeatAt = Date.now();
        void applyDiscordActivity(lastActivity);
      }
      sendJson(req, res, 200, buildHealthPayload());
      return;
    }

    if (cleanPath === '/v1/presence/clear' || cleanPath === '/clear') {
      clearPresenceForSession(payload?.sessionId || null);
      sendJson(req, res, 200, buildHealthPayload());
      return;
    }
  }

  sendJson(req, res, 404, { ok: false, error: 'Not found' });
});

const wss = new WebSocketServer({
  server,
  verifyClient: ({ req, origin }, done) => {
    const remote = req.socket?.remoteAddress;
    if (!isLoopbackAddress(remote)) {
      done(false, 403, 'Loopback connections only');
      return;
    }
    if (!isAllowedOrigin(origin)) {
      done(false, 403, 'Origin not allowed');
      return;
    }
    done(true);
  },
});

wss.on('connection', (ws) => {
  try {
    ws.send(
      JSON.stringify({
        type: 'status',
        discordConnected: discordReady,
        discordUser: rpc?.user?.username || null,
      })
    );
  } catch {
    // ignore
  }

  ws.on('message', (raw) => {
    let payload;
    try {
      payload = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!payload || typeof payload !== 'object') return;

    if (payload.type === 'clear') {
      clearPresenceForSession(payload.sessionId || null);
      return;
    }

    if (payload.type === 'presence') {
      const { snapshot, activity } = buildNormalizedPresence(payload);
      lastSnapshot = snapshot;
      lastActivity = activity;
      lastHeartbeatAt = Date.now();
      void applyDiscordActivity(lastActivity);
    }
  });
});

const watchdogTimer = setInterval(() => {
  if (
    lastActivity &&
    wss.clients.size === 0 &&
    lastHeartbeatAt > 0 &&
    Date.now() - lastHeartbeatAt > STALE_ACTIVITY_MS
  ) {
    lastSessionId = null;
    lastSnapshot = null;
    lastActivity = null;
    lastHeartbeatAt = 0;
    void clearDiscordActivity();
  }
}, WATCHDOG_INTERVAL_MS);
watchdogTimer.unref?.();

function listenOnAvailablePort(index = 0) {
  if (index >= CANDIDATE_PORTS.length) {
    console.error('[Philia Bridge] Tidak ada port tersedia (8766-8770).');
    process.exit(1);
    return;
  }
  const port = CANDIDATE_PORTS[index];
  const onError = (err) => {
    if (err && err.code === 'EADDRINUSE') {
      listenOnAvailablePort(index + 1);
      return;
    }
    console.error('[Philia Bridge] Error server:', err?.message || err);
    process.exit(1);
  };
  server.once('error', onError);
  server.listen(port, BRIDGE_HOST, () => {
    server.removeListener('error', onError);
    activePort = port;
    console.log(
      `[Philia Bridge] HTTP & WS aktif di http://${BRIDGE_HOST}:${activePort}`
    );
    console.log(
      '[Philia Bridge] Endpoints: GET /v1/health | POST /v1/presence | POST /v1/presence/reset-timer | DELETE /v1/presence/:sessionId | POST /v1/presence/clear'
    );
    void connectDiscordRpc();
  });
}

listenOnAvailablePort(0);

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(watchdogTimer);
  if (rpcRetryTimer) {
    clearTimeout(rpcRetryTimer);
    rpcRetryTimer = null;
  }
  await clearDiscordActivity();
  try {
    await rpc?.destroy();
  } catch {
    // ignore
  }
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
