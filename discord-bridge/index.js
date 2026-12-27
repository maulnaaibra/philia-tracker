import 'dotenv/config';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { Client } from '@xhayper/discord-rpc';

const CLIENT_ID = (process.env.DISCORD_CLIENT_ID || '').trim();
const BRIDGE_HOST = (process.env.BRIDGE_HOST || '127.0.0.1').trim();
const BRIDGE_PORT = Number(process.env.BRIDGE_PORT || 8766);
const DEFAULT_ASSET_KEY =
  (process.env.DISCORD_LOGO_ASSET_KEY || 'philia-reader-logo').trim() ||
  'philia-reader-logo';
const RPC_RETRY_MS = 15000;
const STALE_ACTIVITY_MS = 65000;
const WATCHDOG_INTERVAL_MS = 20000;
const MAX_BODY_BYTES = 32 * 1024;

if (!CLIENT_ID || CLIENT_ID === '1234567890123456789') {
  console.error(
    '[Philia Bridge] DISCORD_CLIENT_ID belum diisi di file .env.\n' +
      'Salin .env.example menjadi .env lalu masukkan Application ID dari Discord Developer Portal.'
  );
  process.exit(1);
}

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
  return (
    addr === '127.0.0.1' ||
    addr === '::1' ||
    addr === '::ffff:127.0.0.1'
  );
}

function isAllowedOrigin(origin) {
  if (!origin) return true; // Izinkan tool CLI lokal tanpa header Origin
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

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin, Access-Control-Request-Private-Network');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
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
let lastActivity = null;
let lastHeartbeatAt = 0;
let shuttingDown = false;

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
        // Abaikan error kirim ke client yang baru tertutup
      }
    }
  }
}

async function clearDiscordActivity() {
  if (!discordReady || !rpc?.user) return;
  try {
    await rpc.user.clearActivity();
  } catch {
    // Abaikan jika Discord Desktop baru saja ditutup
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
  } catch (err) {
    console.warn('[Philia Bridge] Gagal update activity:', err?.message || err);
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
      // Abaikan error destroy instance lama
    }
  }

  const client = new Client({ clientId: CLIENT_ID });
  rpc = client;

  client.on('ready', () => {
    if (rpc !== client) return;
    discordReady = true;
    rpcConnecting = false;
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
      console.log(
        '[Philia Bridge] Discord Desktop belum terdeteksi. Mencoba ulang dalam 15 detik...'
      );
      broadcastStatus();
      scheduleRpcReconnect();
    }
  }
}

function buildDiscordActivity(payload) {
  const details = sanitizeText(payload.details, 'Philia Reader', 128);
  const state = sanitizeText(payload.state, 'Reading', 128);
  const logoAsset = sanitizeText(
    payload.largeImageKey,
    DEFAULT_ASSET_KEY,
    64
  );
  const smallAsset = sanitizeText(
    payload.smallImageKey,
    DEFAULT_ASSET_KEY,
    64
  );
  const coverUrl = sanitizePublicUrl(payload.coverUrl);

  const activity = {
    details,
    state,
    largeImageKey: coverUrl || logoAsset,
    largeImageText: 'Philia Reader',
  };

  if (coverUrl) {
    activity.smallImageKey = smallAsset;
    activity.smallImageText = 'Philia Reader';
  }

  if (
    typeof payload.startTimestamp === 'number' &&
    Number.isFinite(payload.startTimestamp) &&
    payload.startTimestamp > 0
  ) {
    activity.startTimestamp = new Date(payload.startTimestamp);
  }

  return activity;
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
    pathname = new URL(req.url || '/', `http://${BRIDGE_HOST}:${BRIDGE_PORT}`).pathname;
  } catch {
    pathname = '/';
  }

  if (req.method === 'GET' && pathname === '/health') {
    sendJson(req, res, 200, {
      ok: true,
      bridge: 'philia-reader',
      host: BRIDGE_HOST,
      port: BRIDGE_PORT,
      discordConnected: discordReady,
      discordUser: rpc?.user?.username || null,
      logoAssetKey: DEFAULT_ASSET_KEY,
      hasActivity: Boolean(lastActivity),
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/presence') {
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

    lastActivity = buildDiscordActivity(payload || {});
    lastHeartbeatAt = Date.now();
    void applyDiscordActivity(lastActivity);
    sendJson(req, res, 200, {
      ok: true,
      discordConnected: discordReady,
    });
    return;
  }

  if (req.method === 'POST' && pathname === '/clear') {
    lastActivity = null;
    lastHeartbeatAt = 0;
    void clearDiscordActivity();
    sendJson(req, res, 200, {
      ok: true,
      discordConnected: discordReady,
    });
    return;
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
    // Abaikan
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
      lastActivity = null;
      lastHeartbeatAt = 0;
      void clearDiscordActivity();
      return;
    }

    if (payload.type === 'presence') {
      lastActivity = buildDiscordActivity(payload);
      lastHeartbeatAt = Date.now();
      void applyDiscordActivity(lastActivity);
    }
  });

  ws.on('close', () => {
    if (wss.clients.size === 0 && lastHeartbeatAt === 0) {
      lastActivity = null;
      void clearDiscordActivity();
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
    lastActivity = null;
    lastHeartbeatAt = 0;
    void clearDiscordActivity();
  }
}, WATCHDOG_INTERVAL_MS);
watchdogTimer.unref?.();

server.listen(BRIDGE_PORT, BRIDGE_HOST, () => {
  console.log(
    `[Philia Bridge] HTTP & WS aktif di http://${BRIDGE_HOST}:${BRIDGE_PORT}`
  );
  console.log(
    `[Philia Bridge] Endpoints: GET /health | POST /presence | POST /clear`
  );
  console.log(
    `[Philia Bridge] Logo Asset Key: ${DEFAULT_ASSET_KEY}`
  );
  console.log(
    '[Philia Bridge] Origin diizinkan: philiatracker.my.id, localhost:5173, localhost:4173'
  );
  void connectDiscordRpc();
});

server.on('error', (err) => {
  console.error('[Philia Bridge] Error server:', err?.message || err);
  process.exit(1);
});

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
    // Abaikan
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
