import 'dotenv/config';
import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { Client } from '@xhayper/discord-rpc';

const TRACKER_CLIENT_ID = (
  process.env.DISCORD_TRACKER_CLIENT_ID || '1577000048607105204'
).trim();
const READER_CLIENT_ID = (
  process.env.DISCORD_READER_CLIENT_ID ||
  process.env.DISCORD_CLIENT_ID ||
  '1586982843488141324'
).trim();
const MODE_SWITCH_DEBOUNCE_MS = 1500;
const CLIENT_SWITCH_COOLDOWN_MS = 500;
const BRIDGE_HOST = (process.env.BRIDGE_HOST || '127.0.0.1').trim();
const INITIAL_PORT = Number(process.env.BRIDGE_PORT || 8766);
const CANDIDATE_PORTS = Array.from(
  new Set([INITIAL_PORT, 8766, 8767, 8768, 8769, 8770].filter(Number.isFinite))
);
const TRACKER_LOGO_URL = (
  process.env.DISCORD_TRACKER_LOGO_URL ||
  'https://philiatracker.my.id/philia-tracker-logo.png'
).trim();
const READER_LOGO_URL = (
  process.env.DISCORD_READER_LOGO_URL ||
  process.env.DISCORD_LOGO_ASSET_KEY ||
  'https://philiatracker.my.id/philia-reader-icon.png'
).trim();
const LEGACY_LOGO_URL = 'https://philiatracker.my.id/philia-reader-logo.png';

function logoUrlForMode(appMode) {
  return appMode === 'tracker' ? TRACKER_LOGO_URL : READER_LOGO_URL;
}

function resolveLogoKey(rawKey, appMode) {
  const cleaned = sanitizeText(rawKey, '', 256);
  if (!cleaned || cleaned === LEGACY_LOGO_URL) {
    return logoUrlForMode(appMode);
  }
  return cleaned;
}
const VALID_ACTIVITY_TYPES = new Set([0, 2, 3, 5]);

function normalizeActivityType(raw) {
  if (typeof raw === 'boolean' || raw === null || raw === undefined) return 0;
  const n = Number(raw);
  return Number.isInteger(n) && VALID_ACTIVITY_TYPES.has(n) ? n : 0;
}

function isModeLogoUrl(url) {
  return (
    url === TRACKER_LOGO_URL ||
    url === READER_LOGO_URL ||
    url === LEGACY_LOGO_URL
  );
}

const PROTOCOL_VERSION = 1;
const COMPANION_VERSION = '1.0.4';
const JPOD101_PLACEHOLDER_MD5 = '7e2c2f954ef6051373ba916f000168dc';
const JPOD101_PLACEHOLDER_SIZE = 52288;

async function fetchAudioPayload({ mode = 'word', kanji = '', kana = '', text = '' }) {
  const cleanMode = mode === 'sentence' ? 'sentence' : 'word';
  const cleanKanji = String(kanji || '').trim();
  const cleanKana = String(kana || cleanKanji).trim();
  const cleanText = String(text || cleanKana || cleanKanji).trim().slice(0, 200);
  const candidates = [];
  if (cleanMode === 'sentence') {
    if (!cleanText) return { ok: false, error: 'Teks kalimat kosong' };
    const qt = encodeURIComponent(cleanText);
    candidates.push(['google-tts', `https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q=${qt}`, false]);
    candidates.push(['philia-tts', `https://audio.philiaspace.my.id/audio?text=${qt}&speed=1.0`, false]);
  } else {
    if (!cleanKanji && !cleanKana) return { ok: false, error: 'Kata kosong' };
    const qk = encodeURIComponent(cleanKanji || cleanKana);
    const qr = encodeURIComponent(cleanKana || cleanKanji);
    candidates.push(['jpod101', `https://assets.languagepod101.com/dictionary/japanese/audiomp3.php?kanji=${qk}&kana=${qr}`, true]);
    candidates.push(['google-tts', `https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q=${qr}`, false]);
  }
  let lastErr = 'Audio tidak tersedia';
  for (const [source, url, rejectJpod] of candidates) {
    try {
      const resp = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(6000),
      });
      if (!resp.ok) { lastErr = `${source}: HTTP ${resp.status}`; continue; }
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 256 || buf.length > 4000000 || buf[0] === 0x3c || buf[0] === 0x7b) {
        lastErr = `${source}: invalid (${buf.length} B)`;
        continue;
      }
      const md5 = crypto.createHash('md5').update(buf).digest('hex').toLowerCase();
      if (rejectJpod && (buf.length === JPOD101_PLACEHOLDER_SIZE || md5 === JPOD101_PLACEHOLDER_MD5)) {
        lastErr = 'jpod101: placeholder skipped';
        continue;
      }
      return { ok: true, source, mimeType: 'audio/mpeg', byteLength: buf.length, md5, data: buf.toString('base64') };
    } catch (err) {
      lastErr = `${source}: ${err?.message || err}`;
    }
  }
  return { ok: false, error: lastErr };
}
const RPC_RETRY_MS = 15000;
const STALE_ACTIVITY_MS = 300000;
const WATCHDOG_INTERVAL_MS = 15000;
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
let activeClientId = null;
let targetClientId = TRACKER_CLIENT_ID;
let discordReady = false;
let rpcConnecting = false;
let rpcRetryTimer = null;
let modeSwitchTimer = null;
let rpcQueue = Promise.resolve();
let lastRpcError = null;
let lastSessionId = null;
let lastSnapshot = null;
let lastActivity = null;
let lastHeartbeatAt = 0;
let shuttingDown = false;

function clientIdForMode(appMode) {
  return appMode === 'tracker' ? TRACKER_CLIENT_ID : READER_CLIENT_ID;
}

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
      activeClientId,
      lastError: lastRpcError,
    },
    presence: lastSnapshot
      ? {
          active: true,
          sessionId: lastSessionId,
          appMode: lastSnapshot.appMode,
          activityType: lastSnapshot.activityType ?? 0,
          targetClientId: clientIdForMode(lastSnapshot.appMode),
          title: lastSnapshot.title,
          details: lastSnapshot.details,
          state: lastSnapshot.state,
          paused: lastSnapshot.paused,
          coverUrl: lastSnapshot.coverUrl,
          largeImage: lastSnapshot.coverUrl || lastSnapshot.largeImageKey,
          largeText: lastSnapshot.largeText,
          smallImage: lastSnapshot.coverUrl ? lastSnapshot.smallImageKey : logoUrlForMode(lastSnapshot.appMode),
          smallText: lastSnapshot.smallText,
          updatedAtUnix: Math.floor(lastHeartbeatAt / 1000),
          staleTtlSeconds: Math.round(STALE_ACTIVITY_MS / 1000),
          heartbeatAgeSeconds:
            lastHeartbeatAt > 0
              ? Math.floor(Math.max(0, Date.now() - lastHeartbeatAt) / 1000)
              : null,
        }
      : {
          active: false,
          sessionId: null,
          appMode: null,
          activityType: 0,
          targetClientId: null,
          title: null,
          details: null,
          state: null,
          paused: false,
          coverUrl: null,
          largeImage: null,
          largeText: null,
          smallImage: null,
          smallText: null,
          updatedAtUnix: null,
          staleTtlSeconds: Math.round(STALE_ACTIVITY_MS / 1000),
          heartbeatAgeSeconds: null,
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function enqueueRpc(fn) {
  const next = rpcQueue.then(fn, fn);
  rpcQueue = next.catch(() => {});
  return next;
}

async function applyDiscordActivity(activity, desiredClientId = targetClientId) {
  return enqueueRpc(async () => {
    if (shuttingDown) return;
    if (!activity) {
      if (discordReady && rpc?.user) {
        try {
          await rpc.user.clearActivity();
        } catch (err) {
          lastRpcError = err?.message || String(err);
        }
      }
      return;
    }

    targetClientId = desiredClientId || targetClientId;
    if (activeClientId && activeClientId !== targetClientId) {
      if (discordReady && rpc?.user) {
        try {
          await rpc.user.clearActivity();
        } catch {
          // ignore clear errors while switching apps
        }
      }
      const stale = rpc;
      rpc = null;
      discordReady = false;
      activeClientId = null;
      if (stale) {
        try {
          stale.removeAllListeners?.();
          await stale.destroy();
        } catch {
          // ignore destroy errors
        }
      }
      await sleep(CLIENT_SWITCH_COOLDOWN_MS);
      await connectDiscordRpc(targetClientId);
      return;
    }

    if (!discordReady || !rpc?.user) {
      await connectDiscordRpc(targetClientId);
      return;
    }

    try {
      await rpc.user.setActivity(activity);
      lastRpcError = null;
    } catch (err) {
      lastRpcError = err?.message || String(err);
      console.warn('[Philia Bridge] Gagal update activity:', lastRpcError);
    }
  });
}

function schedulePresenceSync(activity, desiredClientId) {
  if (activeClientId && desiredClientId && activeClientId !== desiredClientId) {
    if (modeSwitchTimer) clearTimeout(modeSwitchTimer);
    modeSwitchTimer = setTimeout(() => {
      modeSwitchTimer = null;
      if (lastActivity && lastSnapshot) {
        void applyDiscordActivity(lastActivity, clientIdForMode(lastSnapshot.appMode));
      }
    }, MODE_SWITCH_DEBOUNCE_MS);
    return;
  }
  if (modeSwitchTimer) {
    clearTimeout(modeSwitchTimer);
    modeSwitchTimer = null;
  }
  void applyDiscordActivity(activity, desiredClientId);
}

function scheduleRpcReconnect() {
  if (shuttingDown || rpcRetryTimer) return;
  rpcRetryTimer = setTimeout(() => {
    rpcRetryTimer = null;
    void connectDiscordRpc(targetClientId);
  }, RPC_RETRY_MS);
}

async function connectDiscordRpc(clientId = targetClientId) {
  if (shuttingDown || rpcConnecting) return;
  if (discordReady && activeClientId === clientId) return;
  rpcConnecting = true;
  targetClientId = clientId;

  if (rpc) {
    const stale = rpc;
    rpc = null;
    activeClientId = null;
    discordReady = false;
    try {
      stale.removeAllListeners?.();
      await stale.destroy();
    } catch {
      // ignore destroy errors
    }
  }

  const client = new Client({ clientId });
  rpc = client;

  client.on('ready', () => {
    if (rpc !== client) return;
    discordReady = true;
    activeClientId = clientId;
    rpcConnecting = false;
    lastRpcError = null;
    console.log(
      `[Philia Bridge] Terhubung ke Discord RPC (${clientId}) sebagai ${client.user?.username || 'user'}.`
    );
    broadcastStatus();
    if (lastActivity && clientIdForMode(lastSnapshot?.appMode) === clientId) {
      void client.user?.setActivity(lastActivity).catch((err) => {
        lastRpcError = err?.message || String(err);
      });
    }
  });

  client.on('disconnected', () => {
    if (rpc !== client) return;
    discordReady = false;
    activeClientId = null;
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
      activeClientId = null;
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
  const rawMode =
    typeof body?.appMode === 'string' && body.appMode.trim()
      ? body.appMode
      : raw.appMode;
  const appMode =
    typeof rawMode === 'string' && rawMode.trim().toLowerCase() === 'tracker'
      ? 'tracker'
      : 'reader';
  const brand = appMode === 'tracker' ? 'Philia Tracker' : 'Philia Reader';
  const activityType = normalizeActivityType(
    raw.activityType ?? raw.type ?? body?.activityType ?? body?.type
  );
  const state = sanitizeText(
    raw.state,
    appMode === 'tracker' ? 'Tracking Immersion' : raw.paused || raw.trackerPaused ? 'Paused' : 'Reading',
    128
  );
  const paused =
    Boolean(raw.paused || raw.trackerPaused) || /paused/i.test(state);
  const title = sanitizeText(raw.title || raw.bookTitle || raw.details, brand, 128);
  const details = sanitizeText(raw.details || title, brand, 128);
  let coverUrl = sanitizePublicUrl(raw.coverUrl);
  if (!coverUrl) {
    const cand = sanitizePublicUrl(raw.largeImage || raw.largeImageKey);
    if (cand && !isModeLogoUrl(cand)) {
      coverUrl = cand;
    }
  }
  const largeImageKey = resolveLogoKey(raw.largeImageKey || raw.largeImage, appMode);
  const smallImageKey = resolveLogoKey(raw.smallImageKey || raw.smallImage, appMode);
  const largeText = sanitizeText(
    raw.largeText || raw.largeImageText,
    coverUrl ? details : brand,
    128
  );
  const smallText = sanitizeText(raw.smallText || raw.smallImageText, brand, 128);
  const startMs = paused ? null : normalizeUnixMs(raw.startTimestamp ?? raw.timerStartedAtUnix);

  const snapshot = {
    appMode,
    activityType,
    title,
    details,
    state,
    paused,
    coverUrl,
    largeImageKey,
    smallImageKey,
    largeText,
    smallText,
    startMs,
  };

  const activity = {
    type: activityType,
    details,
    state,
    largeImageKey: coverUrl || logoUrlForMode(appMode),
    largeImageText: largeText,
  };

  if (coverUrl || activityType === 3) {
    activity.smallImageKey = smallImageKey;
    activity.smallImageText = smallText;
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
  if (modeSwitchTimer) {
    clearTimeout(modeSwitchTimer);
    modeSwitchTimer = null;
  }
  lastSessionId = null;
  lastSnapshot = null;
  lastActivity = null;
  lastHeartbeatAt = 0;
  void applyDiscordActivity(null);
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

  if (req.method === 'GET' && (cleanPath === '/v1/audio' || cleanPath === '/audio')) {
    const u = new URL(req.url || '/', `http://${BRIDGE_HOST}:${activePort}`);
    const aud = await fetchAudioPayload({
      mode: u.searchParams.get('mode') || 'word',
      kanji: u.searchParams.get('kanji') || '',
      kana: u.searchParams.get('kana') || '',
      text: u.searchParams.get('text') || '',
    });
    sendJson(req, res, aud.ok ? 200 : 404, aud);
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
        schedulePresenceSync(lastActivity, clientIdForMode(snapshot.appMode));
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
        schedulePresenceSync(lastActivity, clientIdForMode(snapshot.appMode));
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
  } else if (lastActivity && lastSnapshot && !discordReady && !rpcConnecting) {
    void applyDiscordActivity(lastActivity, clientIdForMode(lastSnapshot.appMode));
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
