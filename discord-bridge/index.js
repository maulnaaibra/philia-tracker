import 'dotenv/config';
import { WebSocketServer } from 'ws';
import { Client } from '@xhayper/discord-rpc';

const CLIENT_ID = (process.env.DISCORD_CLIENT_ID || '').trim();
const BRIDGE_HOST = (process.env.BRIDGE_HOST || '127.0.0.1').trim();
const BRIDGE_PORT = Number(process.env.BRIDGE_PORT || 64630);
const DEFAULT_ASSET_KEY = 'philia-reader-logo';
const RPC_RETRY_MS = 15000;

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
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : null;
}

let rpc = null;
let discordReady = false;
let rpcConnecting = false;
let rpcRetryTimer = null;
let lastActivity = null;
let shuttingDown = false;

const wss = new WebSocketServer({
  host: BRIDGE_HOST,
  port: BRIDGE_PORT,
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

function broadcastStatus() {
  const msg = JSON.stringify({
    type: 'status',
    discordConnected: discordReady,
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
    console.log('[Philia Bridge] Koneksi Discord terputus. Mencoba ulang dalam 15 detik...');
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
  const appName = sanitizeText(payload.appName, 'Philia Reader', 64);
  const details = sanitizeText(payload.details, 'Philia Reader', 128);
  const state = sanitizeText(payload.state, 'Reading', 128);
  const defaultAsset = sanitizeText(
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
    largeImageKey: coverUrl || defaultAsset,
    largeImageText: details,
  };

  if (coverUrl) {
    activity.smallImageKey = smallAsset;
    activity.smallImageText = appName;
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

wss.on('connection', (ws) => {
  try {
    ws.send(
      JSON.stringify({
        type: 'status',
        discordConnected: discordReady,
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
      void clearDiscordActivity();
      return;
    }

    if (payload.type === 'presence') {
      lastActivity = buildDiscordActivity(payload);
      void applyDiscordActivity(lastActivity);
    }
  });

  ws.on('close', () => {
    if (wss.clients.size === 0) {
      lastActivity = null;
      void clearDiscordActivity();
    }
  });
});

wss.on('listening', () => {
  console.log(
    `[Philia Bridge] WebSocket aktif di ws://${BRIDGE_HOST}:${BRIDGE_PORT}`
  );
  console.log(
    '[Philia Bridge] Origin diizinkan: localhost, 127.0.0.1, philiatracker.my.id'
  );
  void connectDiscordRpc();
});

wss.on('error', (err) => {
  console.error('[Philia Bridge] Error WebSocket server:', err?.message || err);
  process.exit(1);
});

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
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
  wss.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
