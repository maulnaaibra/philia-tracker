import 'dotenv/config';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
const ANKI_CLIENT_ID = (
  process.env.DISCORD_ANKI_CLIENT_ID || '745326655395856514'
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
  'https://philiatracker.my.id/icons/rpc-reading.png'
).trim();
const ANKI_LOGO_URL = (
  process.env.DISCORD_ANKI_LOGO_URL ||
  'https://philiatracker.my.id/anki.png'
).trim();
const LEGACY_LOGO_URL = 'https://philiatracker.my.id/philia-reader-logo.png';
const LEGACY_READER_LOGO_URL = 'https://philiatracker.my.id/philia-reader-icon.png';

const PRIORITY_ORDER = {
  reader: 1,
  watch: 2,
  audio: 3,
  youtube: 4,
  anki: 5,
  tracker: 6,
};
const SLOT_TTL_MS = {
  reader: 180000,
  watch: 180000,
  audio: 180000,
  youtube: 60000,
  anki: 60000,
  tracker: 180000,
};
const SOURCE_LABELS = {
  reader: 'Philia Reader',
  watch: 'Video Immersion',
  audio: 'Audio Immersion',
  youtube: 'External YouTube',
  anki: 'Anki',
  tracker: 'Philia Tracker',
};
const ORIGIN_NAMES = {
  reader: 'philia-reader',
  watch: 'philia-video',
  audio: 'philia-audio',
  youtube: 'external-youtube',
  'extension-youtube': 'external-youtube',
  anki: 'philia-anki',
  tracker: 'philia-tracker',
};

function logoUrlForMode(appMode) {
  if (appMode === 'anki') return ANKI_LOGO_URL;
  return appMode === 'tracker' ? TRACKER_LOGO_URL : READER_LOGO_URL;
}

function resolveLogoKey(rawKey, appMode) {
  if (appMode === 'reader') return READER_LOGO_URL;
  const cleaned = sanitizeText(rawKey, '', 256);
  if (!cleaned || cleaned === LEGACY_LOGO_URL || cleaned === LEGACY_READER_LOGO_URL) {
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

function normalizeSource(body, raw, appMode) {
  const s = String(raw?.source || body?.source || '').trim().toLowerCase();
  if (s && ['reader', 'watch', 'audio', 'anki', 'tracker', 'youtube', 'extension-youtube'].includes(s)) {
    return s;
  }
  if (appMode === 'reader') return 'reader';
  const t = normalizeActivityType(raw?.activityType ?? raw?.type ?? body?.activityType ?? body?.type);
  if (t === 2) return 'audio';
  if (t === 3) return 'watch';
  return 'tracker';
}

function isModeLogoUrl(url) {
  return (
    url === TRACKER_LOGO_URL ||
    url === READER_LOGO_URL ||
    url === LEGACY_LOGO_URL ||
    url === LEGACY_READER_LOGO_URL
  );
}

const PROTOCOL_VERSION = 1;
const COMPANION_VERSION = '1.0.12';
const LOCK_FILE_PATH = path.join(os.tmpdir(), 'philia-discord-rpc-bridge.lock.json');

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function readLockfile() {
  try {
    if (!fs.existsSync(LOCK_FILE_PATH)) return null;
    const parsed = JSON.parse(fs.readFileSync(LOCK_FILE_PATH, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeLockfile(port) {
  const payload = {
    pid: process.pid,
    kind: 'node-bridge',
    port: Number(port),
    version: COMPANION_VERSION,
    startedAt: Math.floor(Date.now() / 1000),
  };
  const tmpPath = `${LOCK_FILE_PATH}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
    fs.renameSync(tmpPath, LOCK_FILE_PATH);
  } catch {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup errors
    }
  }
}

function releaseLockfile() {
  const data = readLockfile();
  if (data && Number(data.pid) === process.pid) {
    try {
      fs.unlinkSync(LOCK_FILE_PATH);
    } catch {
      // ignore
    }
  }
}

function isLockOwnedBySelf() {
  const data = readLockfile();
  if (!data) return true;
  const ownerPid = Number(data.pid) || 0;
  if (ownerPid <= 0 || ownerPid === process.pid) return true;
  return !isPidAlive(ownerPid);
}

async function requestGracefulShutdown(port) {
  if (!CANDIDATE_PORTS.includes(Number(port))) return false;
  try {
    const res = await fetch(`http://${BRIDGE_HOST}:${port}/v1/shutdown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reason: 'single-instance-takeover',
        newPid: process.pid,
        newKind: 'node-bridge',
      }),
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function acquireSingleInstanceLock() {
  const data = readLockfile();
  if (!data) return;
  const oldPid = Number(data.pid) || 0;
  const oldPort = Number(data.port) || 0;
  const oldKind = String(data.kind || '').trim().toLowerCase();
  if (oldPid <= 0 || oldPid === process.pid || !isPidAlive(oldPid)) return;
  if (CANDIDATE_PORTS.includes(oldPort)) {
    await requestGracefulShutdown(oldPort);
    const deadline = Date.now() + 1000;
    while (Date.now() < deadline) {
      const cur = readLockfile();
      if (!cur || Number(cur.pid) !== oldPid || !isPidAlive(oldPid)) return;
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  // Never kill Anki Desktop itself; only terminate stale standalone node-bridge daemons
  if (oldKind === 'node-bridge' && isPidAlive(oldPid)) {
    try {
      process.kill(oldPid, 'SIGTERM');
      await new Promise((r) => setTimeout(r, 350));
    } catch {
      // ignore
    }
  }
}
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
const STALE_ACTIVITY_MS = 180000;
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
let activeSource = null;
let voicePriority = true;
let imageMode = 'cover';
let ankiOnlyReview = true;
let rpcConfigUpdatedAt = 0;
const alternateChoiceByKey = new Map();
let alternateNextUseLogo = false;
const presenceSlots = new Map();
const activityLog = [];
let lastLoggedActiveKey = '';
let shuttingDown = false;

function recordRpcEvent(origin, action, detail = '') {
  const cleanDetail = String(detail || '').slice(0, 120);
  activityLog.push({
    ts: Math.floor(Date.now() / 1000),
    source: origin,
    action,
    detail: cleanDetail,
  });
  if (activityLog.length > 20) activityLog.splice(0, activityLog.length - 20);
  console.log(`[Philia Bridge RPC] ${action} source=${origin} detail=${cleanDetail}`);
}

function getExclusiveLock() {
  if (presenceSlots.has('reader')) return 'philia-reader';
  if (presenceSlots.has('watch')) return 'philia-video';
  return null;
}

function normalizeImageMode(raw) {
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'logo' || s === 'alternate' || s === 'cover') return s;
  }
  return 'cover';
}

function extractChapter(raw) {
  if (typeof raw?.chapter === 'number' && Number.isFinite(raw.chapter) && raw.chapter > 0) {
    return Math.floor(raw.chapter);
  }
  const m = String(raw?.state || '').match(/\bBab\s+(\d+)\b/i);
  if (m) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return null;
}

function resolveUseLogo(snap) {
  if (snap && snap.source === 'anki') return false;
  if (!snap || !snap.coverUrl) return true;
  if (imageMode === 'logo') return true;
  if (imageMode === 'cover') return false;
  if (snap.source === 'reader' && snap.chapter && snap.chapter > 0) {
    return snap.chapter % 2 === 0;
  }
  const key = `${snap.source || snap.appMode}:${String(snap.details || snap.title || '').trim().toLowerCase()}`;
  if (!alternateChoiceByKey.has(key)) {
    if (alternateChoiceByKey.size >= 64) {
      const oldest = alternateChoiceByKey.keys().next();
      if (!oldest.done) alternateChoiceByKey.delete(oldest.value);
    }
    alternateChoiceByKey.set(key, alternateNextUseLogo);
    alternateNextUseLogo = !alternateNextUseLogo;
  }
  return alternateChoiceByKey.get(key) === true;
}

function clientIdForMode(appMode) {
  if (appMode === 'anki') return ANKI_CLIENT_ID;
  return appMode === 'tracker' ? TRACKER_CLIENT_ID : READER_CLIENT_ID;
}

function purgeExpiredSlots(now = Date.now()) {
  let removed = false;
  for (const [src, entry] of presenceSlots.entries()) {
    const ttl = SLOT_TTL_MS[src] || STALE_ACTIVITY_MS;
    if (now - entry.updatedAt > ttl) {
      presenceSlots.delete(src);
      removed = true;
    }
  }
  return removed;
}

function resolveEffectiveActivity(snap) {
  const effectiveType =
    voicePriority && (snap.source === 'reader' || snap.source === 'watch')
      ? 0
      : !voicePriority && (snap.source === 'reader' || snap.source === 'watch')
        ? 3
        : snap.activityType;
  const useLogo = resolveUseLogo(snap);
  const modeLogo = logoUrlForMode(snap.appMode);
  const activity = {
    type: effectiveType,
    details: snap.details,
    state: snap.state,
    largeImageKey: useLogo ? modeLogo : snap.coverUrl || modeLogo,
    largeImageText: snap.largeText,
  };
  if (snap.appMode === 'reader') {
    if (!useLogo && snap.coverUrl) {
      activity.smallImageKey = READER_LOGO_URL;
      activity.smallImageText = snap.smallText || 'Membaca di Philia Reader';
    }
  } else if (snap.source === 'anki') {
    activity.largeImageKey = snap.coverUrl || ANKI_LOGO_URL;
    activity.smallImageKey = snap.smallImageKey || TRACKER_LOGO_URL;
    activity.smallImageText = snap.smallText || 'Philia Tracker';
  } else if (!useLogo && (snap.coverUrl || effectiveType === 3)) {
    activity.smallImageKey = snap.smallImageKey;
    activity.smallImageText = snap.smallText;
  }
  if (!snap.paused && snap.startMs) {
    activity.startTimestamp = new Date(snap.startMs);
  }
  return { activity, effectiveType, useLogo };
}

function reconcileWinner(now = Date.now()) {
  purgeExpiredSlots(now);
  if (presenceSlots.size === 0) {
    if (modeSwitchTimer) {
      clearTimeout(modeSwitchTimer);
      modeSwitchTimer = null;
    }
    activeSource = null;
    lastSessionId = null;
    lastSnapshot = null;
    lastActivity = null;
    lastHeartbeatAt = 0;
    lastLoggedActiveKey = '';
    void applyDiscordActivity(null);
    return;
  }
  let bestSrc = null;
  let bestRank = 999;
  for (const src of presenceSlots.keys()) {
    const rank = PRIORITY_ORDER[src] ?? 99;
    if (rank < bestRank) {
      bestRank = rank;
      bestSrc = src;
    }
  }
  const entry = presenceSlots.get(bestSrc);
  const { activity, effectiveType } = resolveEffectiveActivity(entry.snapshot);
  activeSource = bestSrc;
  lastSessionId = entry.sessionId;
  lastSnapshot = { ...entry.snapshot, activityType: effectiveType };
  lastActivity = activity;
  lastHeartbeatAt = entry.updatedAt;
  const origin = ORIGIN_NAMES[bestSrc] || bestSrc;
  const activeKey = `${origin}|${lastSnapshot.details || lastSnapshot.title || ''}`;
  if (activeKey !== lastLoggedActiveKey) {
    lastLoggedActiveKey = activeKey;
    recordRpcEvent(origin, 'active', lastSnapshot.details || lastSnapshot.title || '');
  }
  schedulePresenceSync(
    lastActivity,
    clientIdForMode(lastSnapshot.appMode),
    bestSrc === 'reader' || bestSrc === 'watch'
  );
}

function buildActiveSourcesList() {
  purgeExpiredSlots();
  return Array.from(presenceSlots.entries())
    .sort(([a], [b]) => (PRIORITY_ORDER[a] ?? 99) - (PRIORITY_ORDER[b] ?? 99))
    .map(([src, entry]) => {
      const cid = clientIdForMode(entry.snapshot.appMode);
      return {
        source: ORIGIN_NAMES[src] || src,
        slot: src,
        label: SOURCE_LABELS[src] || 'Philia Tracker',
        title: entry.snapshot.title || entry.snapshot.details || null,
        pid: process.pid,
        clientId: cid,
        client_id: cid,
        active: src === activeSource,
        paused: Boolean(entry.snapshot.paused),
        updatedAt: Math.floor(entry.updatedAt / 1000),
      };
    });
}

function buildHealthPayload() {
  purgeExpiredSlots();
  const activeLabel = activeSource ? (SOURCE_LABELS[activeSource] || 'Philia Tracker') : 'Idle';
  const activeSources = buildActiveSourcesList();
  return {
    ok: true,
    app: 'philia-companion',
    protocol: PROTOCOL_VERSION,
    version: COMPANION_VERSION,
    kind: 'node-bridge',
    pid: process.pid,
    lockFile: LOCK_FILE_PATH,
    bridge: 'philia-reader',
    host: BRIDGE_HOST,
    port: activePort,
    voicePriority,
    rpc_voice_priority: voicePriority,
    imageMode,
    rpc_image_mode: imageMode,
    ankiOnlyReview,
    rpc_anki_only_review: ankiOnlyReview,
    rpcConfigUpdatedAt,
    rpc_config_updated_at: rpcConfigUpdatedAt,
    activeSource,
    activeOrigin: activeSource ? (ORIGIN_NAMES[activeSource] || activeSource) : null,
    activeLabel,
    exclusiveLock: getExclusiveLock(),
    detectedSources: Array.from(new Set(Array.from(presenceSlots.keys()).map((k) => ORIGIN_NAMES[k] || k))).sort(),
    active_sources: activeSources,
    activeSources,
    activityLog: activityLog.slice(-20),
    discordConnected: discordReady,
    discordUser: rpc?.user?.username || null,
    logoAssetKey: READER_LOGO_URL,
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
      ? (() => {
          const useLogo = resolveUseLogo(lastSnapshot);
          const modeLogo = logoUrlForMode(lastSnapshot.appMode);
          return {
            active: true,
            sessionId: lastSessionId,
            appMode: lastSnapshot.appMode,
            activeSource,
            activeOrigin: activeSource ? (ORIGIN_NAMES[activeSource] || activeSource) : null,
            activeLabel,
            voicePriority,
            imageMode,
            activityType: lastSnapshot.activityType ?? 0,
            targetClientId: clientIdForMode(lastSnapshot.appMode),
            title: lastSnapshot.title,
            details: lastSnapshot.details,
            state: lastSnapshot.state,
            paused: lastSnapshot.paused,
            coverUrl: lastSnapshot.coverUrl,
            largeImage: useLogo ? modeLogo : lastSnapshot.coverUrl || modeLogo,
            largeText: lastSnapshot.largeText,
            smallImage: useLogo
              ? null
              : lastSnapshot.appMode === 'reader'
                ? READER_LOGO_URL
                : lastSnapshot.coverUrl
                  ? lastSnapshot.smallImageKey
                  : null,
            smallText: lastSnapshot.smallText,
            updatedAtUnix: Math.floor(lastHeartbeatAt / 1000),
            staleTtlSeconds: Math.round((SLOT_TTL_MS[activeSource] || STALE_ACTIVITY_MS) / 1000),
            heartbeatAgeSeconds:
              lastHeartbeatAt > 0
                ? Math.floor(Math.max(0, Date.now() - lastHeartbeatAt) / 1000)
                : null,
          };
        })()
      : {
          active: false,
          sessionId: null,
          appMode: null,
          activeSource: null,
          activeLabel: 'Idle',
          voicePriority,
          imageMode,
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

function schedulePresenceSync(activity, desiredClientId, immediate = false) {
  if (!immediate && activeClientId && desiredClientId && activeClientId !== desiredClientId) {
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
  const rawModeLower = typeof rawMode === 'string' ? rawMode.trim().toLowerCase() : '';
  const rawSourceLower = String(raw?.source || body?.source || '').trim().toLowerCase();
  const appMode =
    rawModeLower === 'anki' || rawSourceLower === 'anki'
      ? 'anki'
      : rawModeLower === 'tracker'
        ? 'tracker'
        : 'reader';
  const source = normalizeSource(body, raw, appMode);
  const brand =
    appMode === 'anki'
      ? 'Anki'
      : appMode === 'tracker'
        ? 'Philia Tracker'
        : 'Philia Reader';
  const activityType = normalizeActivityType(
    raw.activityType ?? raw.type ?? body?.activityType ?? body?.type
  );
  const state = sanitizeText(
    raw.state,
    appMode === 'anki'
      ? 'Reviewing cards'
      : appMode === 'tracker'
        ? 'Tracking Immersion'
        : raw.paused || raw.trackerPaused
          ? 'Paused'
          : 'Membaca',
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
  const largeImageKey = appMode === 'reader'
    ? (coverUrl || READER_LOGO_URL)
    : resolveLogoKey(raw.largeImageKey || raw.largeImage, appMode);
  const smallImageKey = appMode === 'reader'
    ? READER_LOGO_URL
    : resolveLogoKey(raw.smallImageKey || raw.smallImage, appMode);
  const rawLargeText = sanitizeText(raw.largeText || raw.largeImageText, '', 128);
  const largeText = appMode === 'reader'
    ? sanitizeText(
        rawLargeText
          ? (rawLargeText.toLowerCase().startsWith('philia reader') ? rawLargeText : `Philia Reader · ${rawLargeText}`)
          : `Philia Reader · ${details}`,
        'Philia Reader',
        128
      )
    : sanitizeText(rawLargeText, coverUrl ? details : brand, 128);
  const smallText = sanitizeText(
    raw.smallText || raw.smallImageText,
    appMode === 'reader' ? 'Membaca di Philia Reader' : brand,
    128
  );
  const startMs = paused ? null : normalizeUnixMs(raw.startTimestamp ?? raw.timerStartedAtUnix);

  const snapshot = {
    appMode,
    source,
    activityType,
    title,
    details,
    state,
    chapter: extractChapter(raw),
    paused,
    coverUrl,
    largeImageKey,
    smallImageKey,
    largeText,
    smallText,
    startMs,
  };

  const { activity } = resolveEffectiveActivity(snapshot);
  return { snapshot, activity };
}

function handlePresenceUpdate(payload) {
  const hasVoice =
    typeof payload?.voicePriority === 'boolean' ||
    typeof payload?.rpc_voice_priority === 'boolean';
  const hasImage =
    typeof payload?.imageMode === 'string' ||
    typeof payload?.rpc_image_mode === 'string';
  if (hasVoice || hasImage) {
    const rawTs = Number(payload?.rpcConfigUpdatedAt ?? payload?.rpc_config_updated_at ?? 0);
    const incomingTs = Number.isFinite(rawTs) && rawTs > 0
      ? (rawTs >= 1e12 ? Math.floor(rawTs) : Math.floor(rawTs * 1000))
      : 0;
    if (rpcConfigUpdatedAt === 0 || incomingTs >= rpcConfigUpdatedAt) {
      if (hasVoice) {
        voicePriority = Boolean(
          typeof payload.voicePriority === 'boolean'
            ? payload.voicePriority
            : payload.rpc_voice_priority
        );
      }
      if (hasImage) {
        imageMode = normalizeImageMode(
          typeof payload.imageMode === 'string' ? payload.imageMode : payload.rpc_image_mode
        );
      }
      if (incomingTs > rpcConfigUpdatedAt) {
        rpcConfigUpdatedAt = incomingTs;
      }
    }
  }
  const { snapshot } = buildNormalizedPresence(payload);
  let src = snapshot.source;
  purgeExpiredSlots();
  const prevActive = activeSource;
  const readerActive = presenceSlots.has('reader');
  const videoActive = presenceSlots.has('watch');
  if (src === 'youtube' || src === 'extension-youtube') {
    if (readerActive) {
      recordRpcEvent('external-youtube', 'dropped', 'locked-by-philia-reader');
      return;
    }
    if (videoActive) {
      recordRpcEvent('external-youtube', 'dropped', 'locked-by-philia-video');
      return;
    }
    src = 'youtube';
    snapshot.source = 'youtube';
  } else if (src === 'watch' && readerActive) {
    recordRpcEvent('philia-video', 'dropped', 'locked-by-philia-reader');
    return;
  }

  let forceClearPrev = false;
  if (src === 'reader') {
    for (const k of ['watch', 'youtube', 'extension-youtube', 'anki']) {
      if (presenceSlots.delete(k)) {
        recordRpcEvent('philia-reader', 'evicted', `cleared ${ORIGIN_NAMES[k] || k}`);
      }
    }
    if (prevActive && ['watch', 'youtube', 'extension-youtube', 'anki', 'tracker'].includes(prevActive)) {
      forceClearPrev = true;
    }
  } else if (src === 'watch') {
    for (const k of ['youtube', 'extension-youtube', 'anki']) {
      if (presenceSlots.delete(k)) {
        recordRpcEvent('philia-video', 'evicted', `cleared ${ORIGIN_NAMES[k] || k}`);
      }
    }
    if (prevActive === 'youtube' || prevActive === 'extension-youtube') {
      forceClearPrev = true;
    }
  }

  const sid =
    typeof payload?.sessionId === 'string' && payload.sessionId.trim()
      ? payload.sessionId.trim()
      : null;
  presenceSlots.set(src, { snapshot, sessionId: sid, updatedAt: Date.now() });
  if (forceClearPrev) {
    void applyDiscordActivity(null);
  }
  reconcileWinner();
}

function clearPresenceForSession(sessionId, source = null) {
  const normSrc = typeof source === 'string' && source.trim() ? source.trim().toLowerCase() : null;
  if (normSrc) {
    let removedAny = false;
    if (normSrc === 'youtube' || normSrc === 'extension-youtube') {
      for (const k of ['youtube', 'extension-youtube']) {
        const existing = presenceSlots.get(k);
        if (existing && (!sessionId || !existing.sessionId || existing.sessionId === sessionId)) {
          presenceSlots.delete(k);
          removedAny = true;
        }
      }
    } else {
      const existing = presenceSlots.get(normSrc);
      if (existing && (!sessionId || !existing.sessionId || existing.sessionId === sessionId)) {
        presenceSlots.delete(normSrc);
        removedAny = true;
      }
    }
    if (removedAny) {
      recordRpcEvent(ORIGIN_NAMES[normSrc] || normSrc, 'cleared', sessionId || 'manual');
    }
  } else if (sessionId) {
    for (const [src, entry] of presenceSlots.entries()) {
      if (entry.sessionId === sessionId) {
        presenceSlots.delete(src);
        recordRpcEvent(ORIGIN_NAMES[src] || src, 'cleared', sessionId);
      }
    }
  } else {
    if (presenceSlots.size > 0) recordRpcEvent('all', 'cleared', 'reset');
    presenceSlots.clear();
  }
  reconcileWinner();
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

  if (
    req.method === 'GET' &&
    (cleanPath === '/v1/health' || cleanPath === '/health' || cleanPath === '/v1/status' || cleanPath === '/status')
  ) {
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
    const u = new URL(req.url || '/', `http://${BRIDGE_HOST}:${activePort}`);
    const sessionId = decodeURIComponent(cleanPath.slice('/v1/presence/'.length)).trim();
    const src = u.searchParams.get('source') || null;
    clearPresenceForSession(sessionId || null, src);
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

    if (cleanPath === '/v1/config' || cleanPath === '/config') {
      const hasVoice =
        typeof payload?.voicePriority === 'boolean' ||
        typeof payload?.rpc_voice_priority === 'boolean';
      const hasImage =
        typeof payload?.imageMode === 'string' ||
        typeof payload?.rpc_image_mode === 'string';
      const hasAnkiOnly =
        typeof payload?.ankiOnlyReview === 'boolean' ||
        typeof payload?.rpc_anki_only_review === 'boolean';
      const rawTs = Number(
        payload?.rpcConfigUpdatedAt ?? payload?.rpc_config_updated_at ?? payload?.updatedAtMs ?? 0
      );
      const incomingTs = Number.isFinite(rawTs) && rawTs > 0
        ? (rawTs >= 1e12 ? Math.floor(rawTs) : Math.floor(rawTs * 1000))
        : 0;
      const stale = incomingTs > 0 && rpcConfigUpdatedAt > 0 && incomingTs < rpcConfigUpdatedAt;
      if (!stale && (hasVoice || hasImage || hasAnkiOnly)) {
        if (hasVoice) {
          voicePriority = Boolean(
            typeof payload.voicePriority === 'boolean'
              ? payload.voicePriority
              : payload.rpc_voice_priority
          );
        }
        if (hasImage) {
          imageMode = normalizeImageMode(
            typeof payload.imageMode === 'string' ? payload.imageMode : payload.rpc_image_mode
          );
        }
        if (hasAnkiOnly) {
          ankiOnlyReview = Boolean(
            typeof payload.ankiOnlyReview === 'boolean'
              ? payload.ankiOnlyReview
              : payload.rpc_anki_only_review
          );
          if (ankiOnlyReview) {
            const ankiEntry = presenceSlots.get('anki');
            if (ankiEntry && /browsing/i.test(String(ankiEntry.snapshot?.state || ''))) {
              presenceSlots.delete('anki');
            }
          }
        }
        rpcConfigUpdatedAt = incomingTs > 0 ? incomingTs : Date.now();
        reconcileWinner();
      }
      sendJson(req, res, 200, buildHealthPayload());
      return;
    }

    if (cleanPath === '/v1/presence' || cleanPath === '/presence') {
      if (typeof payload?.voicePriority === 'boolean') {
        voicePriority = payload.voicePriority;
      }
      if (payload?.enabled === false) {
        clearPresenceForSession(payload?.sessionId || null, payload?.source || null);
      } else {
        handlePresenceUpdate(payload);
      }
      sendJson(req, res, 200, buildHealthPayload());
      return;
    }

    if (cleanPath === '/v1/presence/reset-timer') {
      if (lastSnapshot && activeSource && presenceSlots.has(activeSource)) {
        const nextMs = normalizeUnixMs(payload?.updatedAtUnix) || Date.now();
        const entry = presenceSlots.get(activeSource);
        entry.snapshot.startMs = nextMs;
        entry.updatedAt = Date.now();
        reconcileWinner();
      }
      sendJson(req, res, 200, buildHealthPayload());
      return;
    }

    if (cleanPath === '/v1/presence/clear' || cleanPath === '/clear') {
      clearPresenceForSession(payload?.sessionId || null, payload?.source || null);
      sendJson(req, res, 200, buildHealthPayload());
      return;
    }

    if (cleanPath === '/v1/shutdown' || cleanPath === '/shutdown') {
      const newPid = Number(payload?.newPid) || 0;
      if (newPid === process.pid) {
        sendJson(req, res, 200, { ok: true, stopping: false, pid: process.pid });
        return;
      }
      sendJson(req, res, 200, { ok: true, stopping: true, pid: process.pid });
      setTimeout(() => void shutdown(), 30);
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
      clearPresenceForSession(payload.sessionId || null, payload.source || null);
      return;
    }

    if (payload.type === 'presence') {
      handlePresenceUpdate(payload);
    }
  });
});

const watchdogTimer = setInterval(() => {
  if (!isLockOwnedBySelf()) {
    console.log('[Philia Bridge] step-down: lockfile owned by newer bridge instance');
    void shutdown();
    return;
  }
  if (purgeExpiredSlots()) {
    reconcileWinner();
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
    writeLockfile(activePort);
    console.log(
      `[Philia Bridge] HTTP & WS aktif di http://${BRIDGE_HOST}:${activePort} (PID ${process.pid})`
    );
    console.log(
      '[Philia Bridge] Endpoints: GET /v1/health | GET /status | POST /v1/presence | POST /v1/presence/reset-timer | DELETE /v1/presence/:sessionId | POST /v1/presence/clear | POST /v1/shutdown'
    );
    void connectDiscordRpc();
  });
}

void acquireSingleInstanceLock().finally(() => listenOnAvailablePort(0));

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
  releaseLockfile();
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
