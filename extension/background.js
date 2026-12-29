/* Philia Tracker v2.7.4 - Background Service Worker
 * 1) Menggabungkan state video (termasuk iframe) + bacaan manga/novel per tab.
 * 2) Deteksi idle otomatis (chrome.idle) agar waktu tidak tercatat saat AFK/layar terkunci.
 * 3) Tracking sesi review Anki opsional lewat AnkiConnect (127.0.0.1:8765) dengan backoff hening.
 * 4) Menyimpan sesi live & pending logs di chrome.storage.local dan mengirim ke tab Philia.
 * 5) Antrean tanda episode selesai dari Bettermelon untuk disinkronkan ke timeline Philia.
 * 6) Jembatan request AnkiConnect langsung untuk Chrome 141+.
 * 7) Kamus offline Jitendex JP-ID (IndexedDB) + exact-match lookup & audio fallback.
 */

try {
  importScripts('philia-dict-db.js');
} catch {
  // ignore if unavailable
}

const ANKI_CONNECT_URL = 'http://127.0.0.1:8765';
const LOCAL_URL_RE = /^http:\/\/(127\.0\.0\.1|localhost):(8765|8766|8767|8768|8769|8770)(\/|$)/i;
const FETCH_TIMEOUT_MS = 8000;
const EXT_VERSION =
  (typeof chrome !== 'undefined' &&
    chrome.runtime &&
    chrome.runtime.getManifest &&
    chrome.runtime.getManifest().version) ||
  '2.7.4';
const MAX_MEDIA_BYTES = 16 * 1024 * 1024;
const ALLOWED_ANKI_ACTIONS = new Set([
  'version',
  'deckNames',
  'deckNamesAndIds',
  'modelNames',
  'modelFieldNames',
  'canAddNotes',
  'storeMediaFile',
  'addNote',
  'multi',
  'getNumCardsReviewedToday',
  'getNumCardsReviewedByDay',
  'findNotes',
  'findCards',
  'cardReviews',
  'notesInfo',
  'cardsInfo',
  'getReviewsOfCards',
  'requestPermission',
]);
const TAB_STALE_MS = 35000;
const IDLE_THRESHOLD_SEC = 180;
const RPC_BRIDGE_PORTS = [8766, 8767, 8768, 8769, 8770];
let activeRpcBridgePort = 8766;
let lastYtBridgeClearAt = 0;

function isPhiliaTabUrl(rawUrl) {
  return /^https?:\/\/([^/]*\.)?philiatracker\.my\.id(\/|$)/i.test(String(rawUrl || ''));
}

function isReaderOrPhiliaActive(activeTab) {
  const readerFresh =
    readerPresence &&
    readerPresence.active === true &&
    Date.now() - (readerPresence.updatedAt || 0) <= 180000;
  if (readerFresh) return true;
  if (activeTab && isPhiliaTabUrl(activeTab.url)) return true;
  return false;
}

async function clearYoutubePresenceOnBridge(reason = 'youtube-idle', force = false) {
  const now = Date.now();
  if (!force && now - lastYtBridgeClearAt < 2000) return;
  lastYtBridgeClearAt = now;

  const ports = [
    activeRpcBridgePort,
    ...RPC_BRIDGE_PORTS.filter((p) => p !== activeRpcBridgePort),
  ];
  const body = JSON.stringify({ source: 'youtube', reason });
  try {
    console.info(`[Philia Ext RPC] clear source=external-youtube reason=${reason}`);
  } catch {
    // ignore console errors
  }
  for (const port of ports) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/v1/presence/clear`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
      });
      if (res.ok) {
        activeRpcBridgePort = port;
        return;
      }
    } catch {
      // ignore if bridge port is offline
    } finally {
      clearTimeout(timer);
    }
  }
}

function ensureAnkiOriginStripRules() {
  try {
    if (
      !chrome.declarativeNetRequest ||
      typeof chrome.declarativeNetRequest.updateDynamicRules !== 'function'
    ) {
      return;
    }
    const rules = [
      { id: 8765, urlFilter: '|http://127.0.0.1:8765' },
      { id: 8766, urlFilter: '|http://localhost:8765' },
    ].map(({ id, urlFilter }) => ({
      id,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [{ header: 'origin', operation: 'remove' }],
      },
      condition: {
        urlFilter,
        resourceTypes: ['xmlhttprequest', 'other'],
      },
    }));
    chrome.declarativeNetRequest
      .updateDynamicRules({ removeRuleIds: [8765, 8766], addRules: rules })
      .catch(() => {});
  } catch {
    // ignore if DNR API is unavailable
  }
}

ensureAnkiOriginStripRules();
try {
  if (self.PhiliaDictDb && typeof self.PhiliaDictDb.initStatus === 'function') {
    self.PhiliaDictDb.initStatus().catch(() => {});
  }
  if (chrome.runtime && chrome.runtime.onInstalled) {
    chrome.runtime.onInstalled.addListener(() => {
      ensureAnkiOriginStripRules();
      if (self.PhiliaDictDb && typeof self.PhiliaDictDb.installOrUpdate === 'function') {
        self.PhiliaDictDb.installOrUpdate(false).catch(() => {});
      }
    });
  }
  if (chrome.runtime && chrome.runtime.onStartup) {
    chrome.runtime.onStartup.addListener(() => {
      ensureAnkiOriginStripRules();
      if (self.PhiliaDictDb && typeof self.PhiliaDictDb.initStatus === 'function') {
        self.PhiliaDictDb.initStatus().catch(() => {});
      }
    });
  }
} catch {
  // ignore runtime hook errors
}

function isAllowedAnkiAction(action, params) {
  if (!ALLOWED_ANKI_ACTIONS.has(action)) return false;
  if (action === 'multi') {
    const nested = params && Array.isArray(params.actions) ? params.actions : null;
    if (!nested) return false;
    for (const item of nested) {
      const subAction = item && typeof item.action === 'string' ? item.action : '';
      if (!subAction || subAction === 'multi' || !ALLOWED_ANKI_ACTIONS.has(subAction)) {
        return false;
      }
    }
  }
  return true;
}

async function handleAnkiConnectRequest(message) {
  const ankiAction = String(
    message.ankiAction ||
      (message.type === 'philia-ankiconnect-request' ? message.action : '') ||
      ''
  ).trim();
  const safeParams =
    message.params && typeof message.params === 'object' ? message.params : {};
  if (!isAllowedAnkiAction(ankiAction, safeParams)) {
    return { ok: false, error: `Action AnkiConnect tidak diizinkan: ${ankiAction}` };
  }
  const rawUrl = String(message.url || ANKI_CONNECT_URL).trim().replace(/\/+$/, '');
  if (!LOCAL_URL_RE.test(rawUrl)) {
    return { ok: false, error: 'URL AnkiConnect lokal tidak diizinkan' };
  }
  const payload = {
    action: ankiAction,
    version: Number(message.version) || 6,
    params: safeParams,
  };
  if (typeof message.apiKey === 'string' && message.apiKey.trim()) {
    payload.key = message.apiKey.trim();
  }
  const res = await localRequest(
    rawUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    message.timeoutMs
  );
  if (!res || !res.ok) {
    return {
      ok: false,
      status: res && res.status,
      error:
        (res && res.error) ||
        'Gagal menghubungi AnkiConnect di http://127.0.0.1:8765',
    };
  }
  if (res.status && res.status >= 400) {
    return {
      ok: false,
      status: res.status,
      text: res.text,
      error: `HTTP ${res.status} dari AnkiConnect`,
    };
  }
  try {
    const data = res.text ? JSON.parse(res.text) : null;
    return { ok: true, status: res.status, data, text: res.text };
  } catch {
    return {
      ok: false,
      status: res.status,
      text: res.text,
      error: 'Respons AnkiConnect bukan JSON valid',
    };
  }
}

try {
  chrome.storage.local.remove(['philia_discord_gateway_token_v1']).catch(() => {});
} catch {
  // ignore storage cleanup errors
}

const DEFAULT_SETTINGS = {
  autoVideo: true,
  autoReading: true,
  showHud: false,
  autoSyncBettermelon: true,
  autoAnkiReview: true,
};

const READER_PRESENCE_STORAGE_KEY = 'philia_reader_presence_v1';
let readerPresence = { active: false, updatedAt: 0, tabId: null };

function sanitizeReaderPresence(raw, tabId) {
  if (!raw || typeof raw !== 'object' || raw.active !== true) {
    return { active: false, updatedAt: Date.now(), tabId: null };
  }
  const next = {
    active: true,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 128)
        : 'Philia Reader',
    state: raw.state === 'paused' ? 'paused' : 'reading',
    updatedAt: Date.now(),
    tabId: typeof tabId === 'number' ? tabId : null,
  };
  if (
    typeof raw.chapter === 'number' &&
    Number.isFinite(raw.chapter) &&
    raw.chapter > 0
  ) {
    next.chapter = Math.floor(raw.chapter);
  }
  if (
    typeof raw.totalChapters === 'number' &&
    Number.isFinite(raw.totalChapters) &&
    raw.totalChapters > 0
  ) {
    next.totalChapters = Math.floor(raw.totalChapters);
  }
  if (
    next.state === 'reading' &&
    typeof raw.startTimestamp === 'number' &&
    Number.isFinite(raw.startTimestamp) &&
    raw.startTimestamp > 0
  ) {
    next.startTimestamp = Math.floor(raw.startTimestamp);
  }
  if (
    typeof raw.coverUrl === 'string' &&
    raw.coverUrl.trim().startsWith('https://')
  ) {
    next.coverUrl = raw.coverUrl.trim();
  }
  return next;
}

const tabStates = new Map();
let settings = { ...DEFAULT_SETTINGS };
let liveSession = null;
let pendingLogs = [];
let pendingEpisodeMarks = [];
let userIdleState = 'active';
let ankiNextPollAt = 0;
let ankiBackoffMs = 15000;
let ankiActiveSnapshot = null;
let ankiActiveSnapshotAt = 0;
let storageLoaded = false;

try {
  if (chrome.idle && typeof chrome.idle.setDetectionInterval === 'function') {
    chrome.idle.setDetectionInterval(IDLE_THRESHOLD_SEC);
  }
  if (chrome.idle && chrome.idle.onStateChanged) {
    chrome.idle.onStateChanged.addListener((state) => {
      userIdleState = state || 'active';
    });
  }
} catch {
  // ignore idle listener setup errors
}

function queryIdleState() {
  return new Promise((resolve) => {
    try {
      if (!chrome.idle || typeof chrome.idle.queryState !== 'function') {
        resolve(userIdleState || 'active');
        return;
      }
      chrome.idle.queryState(IDLE_THRESHOLD_SEC, (state) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          resolve(userIdleState || 'active');
          return;
        }
        userIdleState = state || 'active';
        resolve(userIdleState);
      });
    } catch {
      resolve(userIdleState || 'active');
    }
  });
}

function getTodayDateString() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function ensureStorageLoaded() {
  if (storageLoaded) return;
  try {
    const res = await chrome.storage.local.get([
      'philia_settings',
      'philia_live_session',
      'philia_pending_logs',
      'philia_pending_episodes',
      READER_PRESENCE_STORAGE_KEY,
    ]);
    if (res.philia_settings && typeof res.philia_settings === 'object') {
      settings = { ...DEFAULT_SETTINGS, ...res.philia_settings };
    }
    if (res.philia_live_session && typeof res.philia_live_session === 'object') {
      liveSession = res.philia_live_session;
    }
    if (Array.isArray(res.philia_pending_logs)) {
      pendingLogs = res.philia_pending_logs;
    }
    if (Array.isArray(res.philia_pending_episodes)) {
      pendingEpisodeMarks = res.philia_pending_episodes;
    }
    const storedPresence = res[READER_PRESENCE_STORAGE_KEY];
    if (storedPresence && typeof storedPresence === 'object') {
      readerPresence = sanitizeReaderPresence(
        storedPresence,
        typeof storedPresence.tabId === 'number' ? storedPresence.tabId : null
      );
    }
  } catch {
    // ignore storage errors
  }
  storageLoaded = true;
}

async function persistLiveAndPending() {
  try {
    await chrome.storage.local.set({
      philia_live_session: liveSession,
      philia_pending_logs: pendingLogs.slice(-100),
      philia_pending_episodes: pendingEpisodeMarks.slice(-200),
      philia_settings: settings,
    });
  } catch {
    // ignore storage quota errors
  }
}

async function localRequest(url, options, timeoutMs = FETCH_TIMEOUT_MS) {
  if (!LOCAL_URL_RE.test(url)) {
    return { ok: false, error: 'URL lokal tidak diizinkan' };
  }
  const safeTimeout = Math.min(20000, Math.max(1500, Number(timeoutMs) || FETCH_TIMEOUT_MS));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), safeTimeout);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return { ok: true, status: res.status, text: await res.text() };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { ok: false, error: 'Timeout menghubungi layanan lokal' };
    }
    return { ok: false, error: String((err && err.message) || err) };
  } finally {
    clearTimeout(timer);
  }
}

function uint8ToBase64(bytes) {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

function isMarkupBytes(bytes) {
  for (let i = 0; i < Math.min(bytes.length, 16); i += 1) {
    const b = bytes[i];
    if (b === 0x20 || b === 0x0a || b === 0x0d || b === 0x09) continue;
    return b === 0x3c || b === 0x7b;
  }
  return false;
}

function detectExtFromMagicBytes(bytes) {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'gif';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return 'webp';
  if (bytes.length >= 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return 'ogg';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45
  ) return 'wav';
  if (
    (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] === 0xfb || bytes[1] === 0xf3 || bytes[1] === 0xf2))
  ) return 'mp3';
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'mp4';
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'webm';
  return null;
}

function detectMediaExt(bytes, mime, url, fallbackKind) {
  const magic = detectExtFromMagicBytes(bytes);
  if (magic) return magic;
  const m = String(mime || '').toLowerCase();
  if (m.includes('gif')) return 'gif';
  if (m.includes('webp')) return 'webp';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('png')) return 'png';
  if (m.includes('ogg') || m.includes('opus')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  if (m.includes('webm')) return 'webm';
  if (m.includes('mp4') || m.includes('m4a')) return 'mp4';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  const match = String(url || '').split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i);
  if (match) {
    const ext = match[1].toLowerCase();
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp3', 'ogg', 'wav', 'm4a', 'mp4', 'webm', 'opus'].includes(ext)) {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
  }
  return fallbackKind === 'video' ? 'mp4' : fallbackKind === 'audio' ? 'mp3' : 'png';
}

function buildSafeMediaFilename(prefix, ext) {
  const cleanPrefix = String(prefix || 'philia').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'philia';
  const cleanExt = String(ext || 'bin').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  const rand = Math.random().toString(36).slice(2, 7);
  return `${cleanPrefix}-${Date.now()}-${rand}.${cleanExt}`;
}

async function handleBridgeStoreMedia(message) {
  const rawUrl = String(message.url || ANKI_CONNECT_URL).trim().replace(/\/+$/, '');
  if (!LOCAL_URL_RE.test(rawUrl)) {
    return { ok: false, stage: 'validate', error: 'URL AnkiConnect lokal tidak diizinkan' };
  }
  const mediaUrl = String(message.mediaUrl || '').trim();
  if (!/^https?:\/\//i.test(mediaUrl)) {
    return { ok: false, stage: 'validate', error: 'URL media harus http(s)' };
  }
  const mediaKind = message.mediaKind === 'audio' || message.mediaKind === 'video' ? message.mediaKind : 'image';
  const safeTimeout = Math.min(20000, Math.max(3000, Number(message.timeoutMs) || 15000));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(12000, safeTimeout));
  let mimeType = '';
  let bytes = null;
  try {
    const res = await fetch(mediaUrl, { signal: controller.signal });
    mimeType = res.headers.get('content-type') || '';
    if (!res.ok) {
      return { ok: false, stage: 'fetch-media', error: `Fetch media HTTP ${res.status}`, mimeType, byteLength: 0 };
    }
    const buf = await res.arrayBuffer();
    bytes = new Uint8Array(buf);
  } catch (err) {
    const msg = err && err.name === 'AbortError' ? 'Timeout mengambil URL media' : String((err && err.message) || err);
    return { ok: false, stage: 'fetch-media', error: msg, mimeType, byteLength: 0 };
  } finally {
    clearTimeout(timer);
  }

  if (!bytes || bytes.byteLength <= 0) {
    return { ok: false, stage: 'validate-bytes', error: 'Bytes media kosong (0 B)', mimeType, byteLength: 0 };
  }
  if (bytes.byteLength > MAX_MEDIA_BYTES) {
    return { ok: false, stage: 'validate-bytes', error: `Ukuran media terlalu besar (${bytes.byteLength} B > 16 MB)`, mimeType, byteLength: bytes.byteLength };
  }
  if (/^(text\/|application\/json|application\/xml)/i.test(mimeType) || isMarkupBytes(bytes)) {
    return { ok: false, stage: 'validate-bytes', error: `Respons bukan file media (${mimeType || 'markup'})`, mimeType, byteLength: bytes.byteLength };
  }

  const ext = detectMediaExt(bytes, mimeType, mediaUrl, mediaKind);
  const filename = buildSafeMediaFilename(message.filenamePrefix || 'philia', ext);
  const base64 = uint8ToBase64(bytes);

  const payload = {
    action: 'storeMediaFile',
    version: 6,
    params: {
      filename,
      data: base64,
      deleteExisting: true,
    },
  };
  if (typeof message.apiKey === 'string' && message.apiKey.trim()) {
    payload.key = message.apiKey.trim();
  }

  const ankiRes = await localRequest(
    rawUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    safeTimeout
  );
  if (!ankiRes.ok) {
    return {
      ok: false,
      stage: 'storeMediaFile',
      error: ankiRes.error || 'Gagal mengirim storeMediaFile',
      filename,
      mimeType,
      byteLength: bytes.byteLength,
      base64Length: base64.length,
    };
  }
  try {
    const parsed = JSON.parse(ankiRes.text || '{}');
    if (parsed.error) {
      return {
        ok: false,
        stage: 'storeMediaFile',
        error: String(parsed.error),
        filename,
        mimeType,
        byteLength: bytes.byteLength,
        base64Length: base64.length,
        status: ankiRes.status,
      };
    }
    const storedFilename = typeof parsed.result === 'string' ? parsed.result.trim() : '';
    if (!storedFilename) {
      return {
        ok: false,
        stage: 'storeMediaFile',
        error: 'AnkiConnect mengembalikan result kosong untuk storeMediaFile',
        filename,
        mimeType,
        byteLength: bytes.byteLength,
        base64Length: base64.length,
        status: ankiRes.status,
      };
    }
    return {
      ok: true,
      storedFilename,
      filename,
      mimeType,
      byteLength: bytes.byteLength,
      base64Length: base64.length,
      status: ankiRes.status,
      error: null,
    };
  } catch {
    return {
      ok: false,
      stage: 'storeMediaFile',
      error: 'Respons AnkiConnect bukan JSON valid',
      filename,
      mimeType,
      byteLength: bytes.byteLength,
      base64Length: base64.length,
      status: ankiRes.status,
    };
  }
}

const BG_BLOCKED_HOST_RE =
  /(^|\.)(discord\.com|discordapp\.com|whatsapp\.com|telegram\.org|slack\.com|teams\.microsoft\.com|meet\.google\.com|zoom\.us|messenger\.com|facebook\.com|instagram\.com|threads\.net|x\.com|twitter\.com|tiktok\.com|reddit\.com|linkedin\.com|pinterest\.com|github\.com|gitlab\.com|bitbucket\.org|cloudflare\.com|supabase\.com|supabase\.co|vercel\.com|netlify\.com|render\.com|railway\.app|mail\.google\.com|docs\.google\.com|drive\.google\.com|sheets\.google\.com|slides\.google\.com|calendar\.google\.com|gemini\.google\.com|chatgpt\.com|openai\.com|claude\.ai|anthropic\.com|perplexity\.ai|notion\.so|figma\.com|canva\.com|trello\.com|linear\.app|stackoverflow\.com|npmjs\.com|bing\.com|duckduckgo\.com|search\.brave\.com|shopee\.co\.id|tokopedia\.com|lazada\.co\.id|bukalapak\.com|blibli\.com|philiatracker\.my\.id)$/i;

const BG_BLOCKED_TITLE_RE =
  /(^\(\d+\)\s*Discord\b|\bDiscord\s*\||\|\s*Discord$|\bPhilia Tracker\b|\bSupabase\b|\bCloudflare\b|\bWhatsApp\b|\bGoogle Meet\b|\bChatGPT\b|\bClaude\b)/i;

const BG_IMMERSION_SITE_RULES = [
  { re: /bettermelon/i, site: 'bettermelon', category: 'anime' },
  { re: /samehadaku/i, site: 'samehadaku', category: 'anime' },
  { re: /anoboy/i, site: 'bettermelon', category: 'anime' },
  { re: /animelon|crunchyroll|hianime|miruro|animepahe|aniwatch|aniwave|gogoanime|otakudesu|kuramanime|kusonime|nontonanimeid/i, site: 'browser', category: 'anime' },
  { re: /netflix|disneyplus|primevideo|vidio\.com|iq\.com|wetv\.vip|viu\.com/i, site: 'netflix', category: 'anime' },
  { re: /music\.youtube/i, site: 'youtube', category: 'audio' },
  { re: /youtube|youtu\.be/i, site: 'youtube', category: 'video' },
  { re: /twitch\.tv|kick\.com/i, site: 'twitch', category: 'video' },
  { re: /nicovideo|niconico/i, site: 'browser', category: 'video' },
  { re: /bilibili/i, site: 'browser', category: 'anime' },
  { re: /abema|tver|viki\.com|dramacool|kissasian|asbplayer/i, site: 'browser', category: 'video' },
  { re: /mokuro|manatan/i, site: 'mokuro', category: 'manga' },
  { re: /mangadex|rawkuma|comick|mangaplus|shonenjump|comic-walker|tonarinoyj|cmoa|pixiv\.net\/user|comic\.pixiv/i, site: 'mangadex', category: 'manga' },
  { re: /yatsu\.moe/i, site: 'yatsu', category: 'light_novel' },
  { re: /ttsu|epub\.moe|syosetu|kakuyomu|aozora|tmw|satorireader|bookwalker|read\.amazon|nhk\.or\.jp\/news\/easy|pixiv\.net\/novel/i, site: 'reader', category: 'light_novel' },
  { re: /open\.spotify|soundcloud\.com|podcasts\.apple\.com|pocketcasts\.com|radiko\.jp|voicy\.jp/i, site: 'spotify', category: 'audio' },
  { re: /wanikani|jpdb|bunpro|renshuu|marumori|ankiweb/i, site: 'anki', category: 'study' },
];

function isBlockedNonImmersionTarget(rawUrl, rawTitle) {
  const title = String(rawTitle || '').trim();
  if (title && BG_BLOCKED_TITLE_RE.test(title)) return true;
  if (rawUrl) {
    try {
      const u = new URL(String(rawUrl));
      const host = u.hostname.toLowerCase();
      if (host === 'localhost' || host === '127.0.0.1') return true;
      if (/^(www\.)?google\.(com|co\.id|co\.jp)$/i.test(host)) return true;
      if (BG_BLOCKED_HOST_RE.test(host)) return true;
    } catch {
      // ignore invalid url
    }
  }
  return false;
}

function detectImmersionSiteFromUrl(rawUrl) {
  if (!rawUrl) return null;
  try {
    const u = new URL(String(rawUrl));
    if (isBlockedNonImmersionTarget(rawUrl, '')) return null;
    const target = `${u.hostname} ${u.pathname}`;
    for (const rule of BG_IMMERSION_SITE_RULES) {
      if (rule.re.test(target)) return rule;
    }
  } catch {
    return null;
  }
  return null;
}

function getTabRecord(tabId) {
  const prev = tabStates.get(tabId);
  if (prev) return prev;
  const fresh = {
    tabId,
    url: '',
    thumbnailUrl: '',
    title: '',
    browser: 'chrome',
    site: '',
    category: 'video',
    mode: 'idle',
    chars: 0,
    words: 0,
    pages: 0,
    episode: null,
    chapter: null,
    anilistId: null,
    watchTitle: null,
    watchKey: null,
    syncedWatchKey: null,
    active: false,
    manualPinned: false,
    ytPausedSince: 0,
    ytClearSent: false,
    video: { playing: false, paused: true, hidden: false, currentTime: 0, duration: 0, ts: 0 },
    pageTs: 0,
    updatedAt: 0,
  };
  tabStates.set(tabId, fresh);
  return fresh;
}

function parseBettermelonWatchUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (!/(^|\.)bettermelon\.ru$/i.test(u.hostname)) return null;
    const match = u.pathname.match(/^\/watch\/(\d+)(?:\/(\d+))?\/?$/i);
    if (!match) return null;
    const anilistId = Number(match[1]);
    const episode = Number(match[2] || 1);
    if (!Number.isFinite(anilistId) || anilistId <= 0) return null;
    if (!Number.isFinite(episode) || episode <= 0) return null;
    return {
      anilistId,
      episode,
      mediaId: `bm-${anilistId}`,
      watchKey: `${anilistId}:${episode}`,
    };
  } catch {
    return null;
  }
}

function queueEpisodeMark(rec, watch) {
  if (!watch) return false;
  const alreadyQueued = pendingEpisodeMarks.some(
    (m) => m.mediaId === watch.mediaId && Number(m.episode) === watch.episode
  );
  if (alreadyQueued) return false;
  const rawTitle = String(rec?.watchTitle || rec?.title || 'Bettermelon')
    .replace(/\s*\((?:episode|eps?\.?)\s*\d+\)\s*$/i, '')
    .trim();
  const mark = {
    id: `ep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    mediaId: watch.mediaId,
    anilistId: watch.anilistId,
    episode: watch.episode,
    title: rawTitle && rawTitle.toLowerCase() !== 'bettermelon' ? rawTitle : 'Bettermelon',
    ts: Date.now(),
  };
  pendingEpisodeMarks.push(mark);
  if (pendingEpisodeMarks.length > 200) {
    pendingEpisodeMarks = pendingEpisodeMarks.slice(-200);
  }
  return true;
}

function checkBettermelonProgress(rec, now) {
  if (!settings.autoSyncBettermelon) return false;
  if (!rec || !rec.anilistId || !rec.episode) return false;
  const v = rec.video;
  if (!v || !v.ts || now - v.ts > 15000) return false;
  const duration = Number(v.duration) || 0;
  const time = Number(v.currentTime) || 0;
  const nearEnd = duration > 60 ? time >= duration * 0.85 : time >= 20 * 60;
  if (!nearEnd) return false;
  const watchKey = `${rec.anilistId}:${rec.episode}`;
  if (rec.syncedWatchKey === watchKey) return false;
  const queued = queueEpisodeMark(rec, {
    anilistId: rec.anilistId,
    episode: rec.episode,
    mediaId: `bm-${rec.anilistId}`,
    watchKey,
  });
  rec.syncedWatchKey = watchKey;
  rec.updatedAt = Date.now();
  return queued;
}

function computeTabSnapshot(rec, now) {
  const videoFresh =
    rec.video && rec.video.ts && now - rec.video.ts < TAB_STALE_MS;
  const pageFresh = rec.pageTs && now - rec.pageTs < TAB_STALE_MS;
  const videoPlaying = Boolean(videoFresh && rec.video.playing);
  const pageActive = Boolean(pageFresh && rec.active);
  const effectiveMode = videoPlaying
    ? 'video'
    : rec.mode === 'reading' && (pageActive || rec.manualPinned)
      ? 'reading'
      : rec.manualPinned && pageFresh
        ? rec.mode || 'reading'
        : 'idle';

  return {
    tabId: rec.tabId,
    url: rec.url,
    thumbnailUrl: rec.thumbnailUrl || '',
    title: rec.title,
    browser: rec.browser || 'chrome',
    site: rec.site || '',
    category: videoPlaying
      ? ['movie', 'video', 'anime', 'audio'].includes(rec.category)
        ? rec.category
        : 'video'
      : rec.category || 'manga',
    mode: effectiveMode,
    playing: videoPlaying,
    active: videoPlaying || pageActive || Boolean(rec.manualPinned),
    chars: Math.max(0, Math.round(Number(rec.chars) || 0)),
    words: Math.max(0, Math.round(Number(rec.words) || 0)),
    pages: Math.max(0, Math.round(Number(rec.pages) || 0)),
    episode: rec.episode || null,
    chapter: rec.chapter || null,
    manualPinned: Boolean(rec.manualPinned),
    currentTime: rec.video?.currentTime || 0,
    duration: rec.video?.duration || 0,
    updatedAt: Math.max(rec.video?.ts || 0, rec.pageTs || 0),
  };
}

async function selectWinningTabSnapshot() {
  const now = Date.now();
  for (const [id, rec] of tabStates.entries()) {
    const latest = Math.max(rec.video?.ts || 0, rec.pageTs || 0);
    if (now - latest > 90000) {
      tabStates.delete(id);
    }
  }

  let activeTabId = null;
  let activeTab = null;
  try {
    const activeTabs = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (activeTabs && activeTabs[0] && typeof activeTabs[0].id === 'number') {
      activeTab = activeTabs[0];
      activeTabId = activeTabs[0].id;
    }
  } catch {
    // ignore tab query failures
  }
  const philiaActive = isReaderOrPhiliaActive(activeTab);

  const candidates = [];
  for (const rec of tabStates.values()) {
    if (isBlockedNonImmersionTarget(rec.url, rec.title)) continue;
    const matchedSite = rec.site || detectImmersionSiteFromUrl(rec.url)?.site || '';
    if (!matchedSite && !rec.manualPinned) continue;
    const snap = computeTabSnapshot(rec, now);
    if (!snap.title || snap.mode === 'idle') continue;
    if (matchedSite === 'youtube' || snap.site === 'youtube') {
      if (
        philiaActive ||
        snap.tabId !== activeTabId ||
        !snap.playing ||
        rec.video?.paused ||
        rec.video?.hidden
      ) {
        continue;
      }
    }
    if (snap.mode === 'video' && !settings.autoVideo && !snap.manualPinned) {
      continue;
    }
    if (snap.mode === 'reading' && !settings.autoReading && !snap.manualPinned) {
      continue;
    }
    candidates.push(snap);
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    // 1) Playing video takes priority
    if (a.playing !== b.playing) return a.playing ? -1 : 1;
    // 2) Active focused tab takes priority
    const aFocused = a.tabId === activeTabId;
    const bFocused = b.tabId === activeTabId;
    if (aFocused !== bFocused) return aFocused ? -1 : 1;
    // 3) Manual pinned or reading active
    if (a.manualPinned !== b.manualPinned) return a.manualPinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });

  return candidates[0];
}

function formatSessionTitle(snap) {
  let cleanTitle = String(snap.title || '').trim() || 'Sesi Browser';
  const unit = ['manga', 'light_novel', 'book'].includes(snap.category)
    ? 'Chapter'
    : 'Episode';
  const unitNum = unit === 'Chapter' ? snap.chapter : snap.episode;
  if (
    unitNum &&
    unitNum > 0 &&
    !new RegExp(`(?:episode|chapter|bab)\\s*${unitNum}`, 'i').test(cleanTitle)
  ) {
    cleanTitle = `${cleanTitle} (${unit} ${unitNum})`;
  }
  return cleanTitle;
}

function enqueueExtensionPendingLog(entry) {
  if (!entry || (!entry.durationMinutes && !entry.chars)) return null;
  const safeMinutes = Math.max(1, Math.min(240, Math.round(entry.durationMinutes || 0)));
  const today = getTodayDateString();
  const idx = pendingLogs.findIndex(
    (p) =>
      p.logged_date === today &&
      p.category === entry.category &&
      p.title === entry.title &&
      p.appId === entry.browser &&
      p.siteId === entry.site
  );
  if (idx >= 0) {
    pendingLogs[idx].duration_minutes = Math.min(
      1440,
      (pendingLogs[idx].duration_minutes || 0) + safeMinutes
    );
    pendingLogs[idx].chars = Math.max(pendingLogs[idx].chars || 0, entry.chars || 0);
    pendingLogs[idx].words = Math.max(pendingLogs[idx].words || 0, entry.words || 0);
    pendingLogs[idx].pages = Math.max(pendingLogs[idx].pages || 0, entry.pages || 0);
    if (entry.thumbnailUrl) pendingLogs[idx].thumbnailUrl = entry.thumbnailUrl;
    if (entry.url) pendingLogs[idx].url = entry.url;
    pendingLogs[idx].updated_at = Date.now();
    return pendingLogs[idx];
  }
  const item = {
    id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: entry.title,
    category: entry.category,
    duration_minutes: safeMinutes,
    chars: Math.max(0, Math.round(entry.chars || 0)),
    words: Math.max(0, Math.round(entry.words || 0)),
    pages: Math.max(0, Math.round(entry.pages || 0)),
    appId: entry.browser || 'chrome',
    siteId: entry.site || '',
    url: entry.url || '',
    thumbnailUrl: entry.thumbnailUrl || '',
    logged_date: today,
    updated_at: Date.now(),
  };
  pendingLogs.push(item);
  return item;
}

function commitLiveSessionDelta(force) {
  if (!liveSession) return null;
  const uncheckpointedSec = Math.max(
    0,
    (liveSession.activeSeconds || 0) - (liveSession.checkpointedSeconds || 0)
  );
  const minThresholdSec = force ? 10 : 60;
  if (uncheckpointedSec < minThresholdSec && (!force || (liveSession.chars || 0) < 10)) {
    return null;
  }

  const mins = Math.max(1, Math.round(uncheckpointedSec / 60));
  const created = enqueueExtensionPendingLog({
    title: liveSession.title,
    category: liveSession.category,
    durationMinutes: mins,
    chars: liveSession.chars || 0,
    words: liveSession.words || 0,
    pages: liveSession.pages || 0,
    browser: liveSession.browser || 'chrome',
    site: liveSession.site || '',
    url: liveSession.url || '',
    thumbnailUrl: liveSession.thumbnailUrl || '',
  });
  liveSession.checkpointedSeconds = liveSession.activeSeconds;
  return created;
}

async function pollAnkiReviewSnapshot(now) {
  if (settings.autoAnkiReview === false || userIdleState !== 'active') {
    ankiActiveSnapshot = null;
    ankiActiveSnapshotAt = 0;
    return null;
  }

  if (now < ankiNextPollAt) {
    if (ankiActiveSnapshot && now - ankiActiveSnapshotAt <= 20000) {
      return { ...ankiActiveSnapshot, updatedAt: now };
    }
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(ANKI_CONNECT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'guiCurrentCard', version: 6 }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error('anki-http-error');
    }
    const json = await res.json();
    ankiBackoffMs = 15000;
    ankiNextPollAt = now + 15000;
    const card = json && !json.error ? json.result : null;
    if (card && typeof card === 'object') {
      const topDeck = String(card.deckName || 'Review').split('::')[0].trim() || 'Review';
      ankiActiveSnapshot = {
        tabId: -1,
        url: '',
        thumbnailUrl: '',
        title: `Anki: ${topDeck}`,
        browser: 'anki',
        site: 'anki',
        category: 'study',
        mode: 'anki',
        playing: false,
        active: true,
        chars: 0,
        words: 0,
        pages: 0,
        episode: null,
        chapter: null,
        updatedAt: now,
      };
      ankiActiveSnapshotAt = now;
      return ankiActiveSnapshot;
    }
    ankiActiveSnapshot = null;
    ankiActiveSnapshotAt = 0;
    return null;
  } catch {
    // Anki Desktop tertutup / AnkiConnect offline — backoff hening tanpa spam log
    ankiBackoffMs = Math.min(60000, ankiBackoffMs * 2);
    ankiNextPollAt = now + ankiBackoffMs;
    ankiActiveSnapshot = null;
    ankiActiveSnapshotAt = 0;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function runTicker() {
  await ensureStorageLoaded();
  const now = Date.now();
  const idleState = await queryIdleState();
  for (const rec of tabStates.values()) {
    checkBettermelonProgress(rec, now);
    if (
      rec.site === 'youtube' &&
      rec.ytPausedSince > 0 &&
      now - rec.ytPausedSince >= 10000 &&
      !rec.ytClearSent
    ) {
      rec.ytClearSent = true;
      void clearYoutubePresenceOnBridge('paused-10s');
    }
  }

  let winner = await selectWinningTabSnapshot();
  if (winner) {
    if (idleState === 'locked') {
      winner = null;
    } else if (idleState === 'idle' && !(winner.mode === 'video' && winner.playing)) {
      winner = null;
    }
  } else if (idleState === 'active') {
    winner = await pollAnkiReviewSnapshot(now);
  }

  if (winner) {
    const formattedTitle =
      winner.mode === 'anki' ? winner.title : formatSessionTitle(winner);
    const sameSession =
      liveSession &&
      liveSession.tabId === winner.tabId &&
      liveSession.category === winner.category &&
      (liveSession.site === winner.site || liveSession.title === formattedTitle);

    if (sameSession) {
      const dt = Math.min(
        10,
        Math.max(1, Math.round((now - (liveSession.lastTickAt || now)) / 1000))
      );
      liveSession.title = formattedTitle;
      liveSession.url = winner.url;
      if (winner.thumbnailUrl) liveSession.thumbnailUrl = winner.thumbnailUrl;
      liveSession.mode = winner.mode;
      liveSession.playing = winner.playing;
      liveSession.active = true;
      liveSession.chars = Math.max(liveSession.chars || 0, winner.chars || 0);
      liveSession.words = Math.max(liveSession.words || 0, winner.words || 0);
      liveSession.pages = Math.max(liveSession.pages || 0, winner.pages || 0);
      liveSession.episode = winner.episode;
      liveSession.chapter = winner.chapter;
      liveSession.activeSeconds = (liveSession.activeSeconds || 0) + dt;
      liveSession.lastTickAt = now;
      liveSession.updatedAt = now;

      if (
        liveSession.activeSeconds - (liveSession.checkpointedSeconds || 0) >=
        60
      ) {
        commitLiveSessionDelta(false);
      }
    } else {
      if (liveSession) {
        commitLiveSessionDelta(true);
      }
      liveSession = {
        tabId: winner.tabId,
        title: formattedTitle,
        category: winner.category,
        site: winner.site,
        browser: winner.browser,
        mode: winner.mode,
        playing: winner.playing,
        active: true,
        chars: winner.chars || 0,
        words: winner.words || 0,
        pages: winner.pages || 0,
        episode: winner.episode,
        chapter: winner.chapter,
        url: winner.url,
        thumbnailUrl: winner.thumbnailUrl || '',
        startedAt: now,
        lastTickAt: now,
        updatedAt: now,
        activeSeconds: 3,
        checkpointedSeconds: 0,
      };
    }
  } else if (liveSession) {
    liveSession.active = false;
    liveSession.playing = false;
    const staleMs = now - (liveSession.updatedAt || liveSession.lastTickAt || now);
    const staleLimit =
      liveSession.site === 'youtube'
        ? 0
        : idleState === 'active'
          ? 120000
          : 60000;
    if (staleMs >= staleLimit) {
      const wasYouTube = liveSession.site === 'youtube';
      commitLiveSessionDelta(true);
      liveSession = null;
      if (wasYouTube) {
        void clearYoutubePresenceOnBridge('youtube-idle');
      }
    }
  }

  await persistLiveAndPending();
}

setInterval(() => {
  void runTicker();
}, 4000);

try {
  if (chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
      try {
        if (!changeInfo || !changeInfo.url) return;
        if (tab && tab.active && isPhiliaTabUrl(changeInfo.url)) {
          if (liveSession && liveSession.site === 'youtube') {
            void (async () => {
              await ensureStorageLoaded();
              if (liveSession && liveSession.site === 'youtube') {
                commitLiveSessionDelta(true);
                liveSession = null;
                await persistLiveAndPending();
              }
            })();
          }
          void clearYoutubePresenceOnBridge('navigated-to-philia', true);
        }
      } catch {
        // ignore tab update errors
      }
    });
  }
} catch {
  // ignore tabs.onUpdated setup errors
}

try {
  if (chrome.tabs && chrome.tabs.onActivated) {
    chrome.tabs.onActivated.addListener((activeInfo) => {
      try {
        const nextTabId = activeInfo && activeInfo.tabId;
        if (typeof nextTabId !== 'number') return;

        let backgroundedYouTube = false;
        for (const [id, rec] of tabStates.entries()) {
          if (id !== nextTabId && rec.site === 'youtube') {
            if (rec.video && (rec.video.playing || !rec.video.hidden)) {
              backgroundedYouTube = true;
            }
            rec.video.hidden = true;
            rec.video.playing = false;
          }
        }

        chrome.tabs.get(nextTabId, (tab) => {
          if (chrome.runtime && chrome.runtime.lastError) return;
          if (tab && isPhiliaTabUrl(tab.url)) {
            if (liveSession && liveSession.site === 'youtube') {
              void (async () => {
                await ensureStorageLoaded();
                if (liveSession && liveSession.site === 'youtube') {
                  commitLiveSessionDelta(true);
                  liveSession = null;
                  await persistLiveAndPending();
                }
              })();
            }
            void clearYoutubePresenceOnBridge('tab-switch-philia', true);
          } else if (backgroundedYouTube) {
            void clearYoutubePresenceOnBridge('youtube-backgrounded');
          }
        });
      } catch {
        // ignore tab activation errors
      }
    });
  }
} catch {
  // ignore tabs.onActivated setup errors
}

chrome.tabs.onRemoved.addListener((tabId) => {
  tabStates.delete(tabId);
  if (readerPresence && readerPresence.tabId === tabId) {
    readerPresence = { active: false, updatedAt: Date.now(), tabId: null };
    try {
      chrome.storage.local
        .set({ [READER_PRESENCE_STORAGE_KEY]: readerPresence })
        .catch(() => {});
    } catch {
      // ignore storage error
    }
  }
  if (liveSession && liveSession.tabId === tabId) {
    void (async () => {
      await ensureStorageLoaded();
      commitLiveSessionDelta(true);
      liveSession = null;
      await persistLiveAndPending();
    })();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;

  const senderTabId = sender?.tab?.id;

  if (message.type === 'philia-frame-video' && typeof senderTabId === 'number') {
    const p = message.payload || {};
    const topUrl = String(sender?.tab?.url || p.url || '');
    const topTitle = String(sender?.tab?.title || p.title || '');
    if (isBlockedNonImmersionTarget(topUrl, topTitle)) {
      sendResponse({ ok: false, ignored: 'blocked-host' });
      return false;
    }
    const rec = getTabRecord(senderTabId);
    const detected = detectImmersionSiteFromUrl(topUrl);
    if (!detected && !rec.site && !rec.manualPinned) {
      sendResponse({ ok: false, ignored: 'non-immersion-site' });
      return false;
    }
    const isYouTube = detected?.site === 'youtube' || rec.site === 'youtube';
    const isPaused = Boolean(p.paused || !p.playing);
    const isHidden = Boolean(p.hidden);
    const readerLocked = isYouTube && isReaderOrPhiliaActive(null);
    rec.video = {
      playing: isYouTube ? Boolean(!isPaused && !isHidden && !readerLocked) : Boolean(p.playing),
      paused: isPaused,
      hidden: isHidden,
      currentTime: Number(p.time) || 0,
      duration: Number(p.duration) || 0,
      ts: Date.now(),
    };
    if (isYouTube) {
      if (readerLocked || isPaused || isHidden) {
        if (!rec.ytPausedSince) rec.ytPausedSince = Date.now();
        if (liveSession && liveSession.site === 'youtube' && liveSession.tabId === senderTabId) {
          void (async () => {
            await ensureStorageLoaded();
            if (liveSession && liveSession.site === 'youtube' && liveSession.tabId === senderTabId) {
              commitLiveSessionDelta(true);
              liveSession = null;
              await persistLiveAndPending();
            }
          })();
        }
        if (!rec.ytClearSent) {
          rec.ytClearSent = true;
          const reason = readerLocked ? 'reader-active' : (isHidden ? 'hidden' : 'paused');
          void clearYoutubePresenceOnBridge(reason, true);
        }
      } else {
        rec.ytPausedSince = 0;
        rec.ytClearSent = false;
      }
    }
    if (detected) {
      if (!rec.site) rec.site = detected.site;
      if (!rec.pageTs) rec.category = detected.category;
    }
    if (!rec.title && topTitle) rec.title = topTitle.slice(0, 300);
    if (!rec.url && topUrl) rec.url = topUrl.slice(0, 500);
    if (p.browser) rec.browser = String(p.browser);
    rec.updatedAt = Date.now();
    if (rec.video.playing) {
      void runTicker();
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'philia-youtube-rpc-clear') {
    if (typeof senderTabId === 'number' && tabStates.has(senderTabId)) {
      const rec = tabStates.get(senderTabId);
      rec.video.playing = false;
      rec.video.paused = true;
      rec.ytClearSent = true;
      rec.updatedAt = Date.now();
    }
    if (
      liveSession &&
      liveSession.site === 'youtube' &&
      (typeof senderTabId !== 'number' || liveSession.tabId === senderTabId)
    ) {
      void (async () => {
        await ensureStorageLoaded();
        if (
          liveSession &&
          liveSession.site === 'youtube' &&
          (typeof senderTabId !== 'number' || liveSession.tabId === senderTabId)
        ) {
          commitLiveSessionDelta(true);
          liveSession = null;
          await persistLiveAndPending();
        }
      })();
    }
    void clearYoutubePresenceOnBridge(message.reason || 'youtube-idle', true);
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'philia-page-state' && typeof senderTabId === 'number') {
    const p = message.payload || {};
    const topUrl = String(sender?.tab?.url || p.url || '');
    const topTitle = String(p.title || sender?.tab?.title || '');
    if (isBlockedNonImmersionTarget(topUrl, topTitle) && !p.manualPinned) {
      sendResponse({ ok: false, ignored: 'blocked-host' });
      return false;
    }
    const rec = getTabRecord(senderTabId);
    rec.url = String(p.url || rec.url || '').slice(0, 500);
    if (typeof p.thumbnailUrl === 'string' && /^https?:\/\//i.test(p.thumbnailUrl)) {
      rec.thumbnailUrl = p.thumbnailUrl.slice(0, 580);
    }
    rec.title = String(p.title || rec.title || '').slice(0, 300);
    rec.browser = String(p.browser || rec.browser || 'chrome');
    rec.site = String(p.site || '');
    rec.category = String(p.category || 'manga');
    rec.mode = String(p.mode || 'idle');
    rec.active = Boolean(p.active);
    rec.chars = Math.max(rec.chars || 0, Math.round(Number(p.chars) || 0));
    rec.words = Math.max(rec.words || 0, Math.round(Number(p.words) || 0));
    rec.pages = Math.max(rec.pages || 0, Math.round(Number(p.pages) || 0));
    if (p.episode) rec.episode = Number(p.episode);
    if (p.chapter) rec.chapter = Number(p.chapter);
    if (typeof p.manualPinned === 'boolean') rec.manualPinned = p.manualPinned;
    const nextAnilistId =
      p.anilistId && Number.isFinite(Number(p.anilistId))
        ? Number(p.anilistId)
        : null;
    const nextEpisode =
      p.episode && Number.isFinite(Number(p.episode))
        ? Number(p.episode)
        : null;
    const nextWatchKey =
      nextAnilistId && nextEpisode ? `${nextAnilistId}:${nextEpisode}` : null;
    if (rec.watchKey && nextWatchKey && rec.watchKey !== nextWatchKey) {
      rec.video = { playing: false, currentTime: 0, duration: 0, ts: 0 };
      rec.syncedWatchKey = null;
    }
    rec.anilistId = nextAnilistId;
    rec.watchKey = nextWatchKey;
    rec.watchTitle =
      typeof p.watchTitle === 'string' && p.watchTitle.trim()
        ? p.watchTitle.trim().slice(0, 200)
        : null;
    rec.pageTs = Date.now();
    rec.updatedAt = Date.now();
    if (rec.site === 'youtube' && !rec.active) {
      rec.video.playing = false;
      if (liveSession && liveSession.site === 'youtube' && liveSession.tabId === senderTabId) {
        void (async () => {
          await ensureStorageLoaded();
          if (liveSession && liveSession.site === 'youtube' && liveSession.tabId === senderTabId) {
            commitLiveSessionDelta(true);
            liveSession = null;
            await persistLiveAndPending();
          }
        })();
      }
      void clearYoutubePresenceOnBridge('youtube-inactive');
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === 'philia-get-live-state') {
    void (async () => {
      await ensureStorageLoaded();
      let hudInfo = null;
      if (typeof senderTabId === 'number' && tabStates.has(senderTabId)) {
        const snap = computeTabSnapshot(tabStates.get(senderTabId), Date.now());
        if (snap.mode !== 'idle') {
          hudInfo = {
            ...snap,
            title: formatSessionTitle(snap),
            activeSeconds:
              liveSession && liveSession.tabId === senderTabId
                ? liveSession.activeSeconds
                : 0,
            chars:
              liveSession && liveSession.tabId === senderTabId
                ? Math.max(liveSession.chars || 0, snap.chars)
                : snap.chars,
            words:
              liveSession && liveSession.tabId === senderTabId
                ? Math.max(liveSession.words || 0, snap.words)
                : snap.words,
            pages:
              liveSession && liveSession.tabId === senderTabId
                ? Math.max(liveSession.pages || 0, snap.pages)
                : snap.pages,
          };
        }
      }
      sendResponse({
        ok: true,
        version: EXT_VERSION,
        liveSession,
        tabSession: hudInfo,
        pendingCount: pendingLogs.length,
        pendingEpisodeCount: pendingEpisodeMarks.length,
        settings,
      });
    })();
    return true;
  }

  if (message.type === 'philia-flush-session') {
    void (async () => {
      await ensureStorageLoaded();
      const committed = commitLiveSessionDelta(true);
      if (liveSession) {
        liveSession.activeSeconds = 0;
        liveSession.checkpointedSeconds = 0;
        liveSession.chars = 0;
        liveSession.words = 0;
      }
      await persistLiveAndPending();
      sendResponse({
        ok: true,
        committed,
        pendingCount: pendingLogs.length,
      });
    })();
    return true;
  }

  if (message.type === 'philia-claim-logs') {
    void (async () => {
      await ensureStorageLoaded();
      sendResponse({
        ok: true,
        logs: pendingLogs.slice(),
      });
    })();
    return true;
  }

  if (message.type === 'philia-ack-logs') {
    void (async () => {
      await ensureStorageLoaded();
      const ackIds = new Set(Array.isArray(message.ids) ? message.ids : []);
      pendingLogs = pendingLogs.filter((l) => !ackIds.has(l.id));
      await persistLiveAndPending();
      sendResponse({ ok: true, remaining: pendingLogs.length });
    })();
    return true;
  }

  if (message.type === 'philia-claim-episodes') {
    void (async () => {
      await ensureStorageLoaded();
      sendResponse({
        ok: true,
        episodes: pendingEpisodeMarks.slice(),
      });
    })();
    return true;
  }

  if (message.type === 'philia-ack-episodes') {
    void (async () => {
      await ensureStorageLoaded();
      const ackIds = new Set(Array.isArray(message.ids) ? message.ids : []);
      pendingEpisodeMarks = pendingEpisodeMarks.filter(
        (m) => !ackIds.has(m.id)
      );
      await persistLiveAndPending();
      sendResponse({ ok: true, remaining: pendingEpisodeMarks.length });
    })();
    return true;
  }

  if (message.type === 'philia-sync-active-episode') {
    void (async () => {
      await ensureStorageLoaded();
      let tab = null;
      try {
        const tabs = await chrome.tabs.query({
          active: true,
          lastFocusedWindow: true,
        });
        tab = tabs?.[0] ?? null;
      } catch {
        tab = null;
      }
      if (!tab || typeof tab.id !== 'number') {
        sendResponse({ ok: false, error: 'Tab aktif tidak ditemukan' });
        return;
      }
      const rec = tabStates.get(tab.id);
      const watch = parseBettermelonWatchUrl(tab.url || rec?.url || '');
      if (!watch) {
        sendResponse({
          ok: false,
          error: 'Buka halaman tonton Bettermelon dulu',
        });
        return;
      }
      let queued = queueEpisodeMark(rec, watch);
      if (rec) {
        rec.anilistId = watch.anilistId;
        rec.episode = watch.episode;
        rec.watchKey = watch.watchKey;
        rec.syncedWatchKey = watch.watchKey;
      }
      // Kalau episode sudah pernah diantrekan, pastikan tetap dilaporkan sukses.
      if (!queued) {
        const already = pendingEpisodeMarks.some(
          (m) => m.mediaId === watch.mediaId && Number(m.episode) === watch.episode
        );
        queued = already;
      }
      await persistLiveAndPending();
      sendResponse({
        ok: true,
        queued,
        pendingEpisodeCount: pendingEpisodeMarks.length,
        mediaId: watch.mediaId,
        episode: watch.episode,
      });
    })();
    return true;
  }

  if (message.type === 'philia-manual-track-tab') {
    void (async () => {
      await ensureStorageLoaded();
      const tabs = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      const tab = tabs?.[0];
      if (!tab || typeof tab.id !== 'number') {
        sendResponse({ ok: false, error: 'Tab aktif tidak ditemukan' });
        return;
      }
      const rec = getTabRecord(tab.id);
      rec.title = String(tab.title || rec.title || 'Sesi Browser').slice(0, 300);
      rec.url = String(tab.url || rec.url || '').slice(0, 500);
      rec.category = String(message.category || rec.category || 'manga');
      rec.mode = 'reading';
      rec.active = true;
      rec.manualPinned = true;
      rec.pageTs = Date.now();
      rec.updatedAt = Date.now();
      await runTicker();
      sendResponse({ ok: true, liveSession });
    })();
    return true;
  }

  if (message.type === 'philia-update-settings') {
    void (async () => {
      await ensureStorageLoaded();
      settings = { ...settings, ...(message.settings || {}) };
      await persistLiveAndPending();
      sendResponse({ ok: true, settings });
    })();
    return true;
  }

  if (message.type === 'philia-ankiconnect-store-media') {
    handleBridgeStoreMedia(message).then(sendResponse);
    return true;
  }

  if (
    message.action === 'ankiConnectRequest' ||
    message.type === 'philia-ankiconnect-request'
  ) {
    handleAnkiConnectRequest(message).then(sendResponse);
    return true;
  }

  if (message.type === 'philia-local-request') {
    const method = String(message.method || 'GET').toUpperCase();
    const headers =
      message.headers && typeof message.headers === 'object'
        ? message.headers
        : {};
    const options = { method, headers };
    if (typeof message.body === 'string' && method !== 'GET' && method !== 'HEAD') {
      options.body = message.body;
    }
    localRequest(String(message.url || ''), options, message.timeoutMs).then(sendResponse);
    return true;
  }

  if (message.type === 'philia-reader-presence-update') {
    readerPresence = sanitizeReaderPresence(message.presence, senderTabId);
    if (readerPresence.active === true) {
      if (liveSession && liveSession.site === 'youtube') {
        void (async () => {
          await ensureStorageLoaded();
          if (liveSession && liveSession.site === 'youtube') {
            commitLiveSessionDelta(true);
            liveSession = null;
            await persistLiveAndPending();
          }
        })();
      }
      void clearYoutubePresenceOnBridge('reader-active', true);
    }
    try {
      chrome.storage.local
        .set({ [READER_PRESENCE_STORAGE_KEY]: readerPresence })
        .catch(() => {});
    } catch {
      // ignore storage error
    }
    sendResponse({ ok: true, presence: readerPresence });
    return false;
  }

  if (message.type === 'philia-reader-presence-get') {
    void (async () => {
      if (readerPresence && readerPresence.updatedAt > 0) {
        sendResponse({ ok: true, presence: readerPresence });
        return;
      }
      try {
        const res = await chrome.storage.local.get([READER_PRESENCE_STORAGE_KEY]);
        const stored = res && res[READER_PRESENCE_STORAGE_KEY];
        readerPresence = sanitizeReaderPresence(
          stored,
          stored && typeof stored.tabId === 'number' ? stored.tabId : null
        );
      } catch {
        readerPresence = { active: false, updatedAt: 0, tabId: null };
      }
      sendResponse({ ok: true, presence: readerPresence });
    })();
    return true;
  }

  /* ---- v2.7: Dictionary lookup, Offline Jitendex, Audio, Anki Mining, Status & Options ---- */
  if (message.type === 'philia-dict-status') {
    void (async () => {
      try {
        if (!self.PhiliaDictDb || typeof self.PhiliaDictDb.initStatus !== 'function') {
          sendResponse({ ok: false, error: 'Modul kamus offline tidak tersedia' });
          return;
        }
        const dict = await self.PhiliaDictDb.initStatus();
        sendResponse({ ok: true, dict });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  if (message.type === 'philia-dict-install') {
    void (async () => {
      try {
        const db = self.PhiliaDictDb;
        if (!db || typeof db.installOrUpdate !== 'function') {
          sendResponse({ ok: false, error: 'Modul kamus offline tidak tersedia' });
          return;
        }
        const cur = await db.initStatus();
        const force = Boolean(message.force);
        if (force || cur.status === 'idle' || cur.status === 'error') {
          void db.installOrUpdate(force);
          sendResponse({
            ok: true,
            dict: {
              ...cur,
              status: 'downloading',
              progressPct: Math.max(5, cur.progressPct || 0),
              error: '',
            },
          });
          return;
        }
        sendResponse({ ok: true, dict: cur });
      } catch (err) {
        sendResponse({ ok: false, error: String(err) });
      }
    })();
    return true;
  }

  if (message.type === 'philia-dict-lookup') {
    handlePhiliaDictLookup(message).then(sendResponse);
    return true;
  }

  if (message.type === 'philia-audio-lookup') {
    handlePhiliaAudioLookup(message).then(sendResponse);
    return true;
  }

  if (message.type === 'philia-mine-anki') {
    handlePhiliaMineAnki(message.payload || {}).then(sendResponse);
    return true;
  }

  if (message.type === 'philia-open-options') {
    try {
      chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: String(err) });
    }
    return false;
  }

  if (message.type === 'philia-check-status') {
    handlePhiliaCheckStatus().then(sendResponse);
    return true;
  }

  if (message.type === 'philia-get-sub-prefs') {
    chrome.storage.local.get(['philiaSubSettings'], (res) => {
      sendResponse({
        ok: true,
        prefs: (res && res.philiaSubSettings) || null,
      });
    });
    return true;
  }

  if (message.type === 'philia-set-sub-prefs') {
    chrome.storage.local.get(['philiaSubSettings'], (res) => {
      const prev = (res && res.philiaSubSettings && typeof res.philiaSubSettings === 'object')
        ? res.philiaSubSettings
        : {};
      const next = { ...prev, ...(message.prefs || {}) };
      chrome.storage.local.set({ philiaSubSettings: next }, () => {
        sendResponse({ ok: true, prefs: next });
      });
    });
    return true;
  }

  return false;
});

/* ---------------- v2.6 Dictionary, Audio & Mining Helpers ---------------- */
const DICT_CACHE_LIMIT = 300;
const dictCache = new Map();
const audioCache = new Map();

function putLruCache(map, key, value) {
  map.delete(key);
  map.set(key, value);
  while (map.size > DICT_CACHE_LIMIT) {
    const first = map.keys().next();
    if (first.done) break;
    map.delete(first.value);
  }
}

async function fetchWithTimeout(url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...(init || {}), signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function tryWebJitendexLookup(text, candidates) {
  try {
    const tabs = await chrome.tabs.query({
      url: ['https://philiatracker.my.id/*', 'https://www.philiatracker.my.id/*'],
    });
    for (const tab of tabs || []) {
      if (typeof tab.id !== 'number') continue;
      const res = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), 400);
        try {
          chrome.tabs.sendMessage(
            tab.id,
            { type: 'philia-web-jitendex-lookup', text, candidates },
            (resp) => {
              clearTimeout(timer);
              if (chrome.runtime.lastError || !resp || !resp.ok) {
                resolve(null);
                return;
              }
              resolve(resp);
            }
          );
        } catch {
          clearTimeout(timer);
          resolve(null);
        }
      });
      if (res && Array.isArray(res.entries) && res.entries.length > 0) {
        return res.entries;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function translateGlossesEnToId(lines) {
  if (!Array.isArray(lines) || !lines.length) return [];
  const joined = lines.join('\n');
  try {
    const url =
      'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=id&dt=t&q=' +
      encodeURIComponent(joined);
    const res = await fetchWithTimeout(url, { method: 'GET' }, 1800);
    if (!res.ok) return lines;
    const data = await res.json();
    const parts = Array.isArray(data && data[0]) ? data[0] : [];
    const translated = parts.map((p) => (Array.isArray(p) ? String(p[0] || '') : '')).join('');
    const out = translated.split('\n').map((s) => s.trim());
    return out.length === lines.length ? out : lines;
  } catch {
    return lines;
  }
}

function isExcludedJishoSense(sense) {
  const pos = Array.isArray(sense && sense.parts_of_speech) ? sense.parts_of_speech : [];
  return pos.some((p) => /^(wikipedia definition|place)$/i.test(String(p || '').trim()));
}

async function handlePhiliaDictLookup(message) {
  const rawText = String(message && message.text ? message.text : '').trim();
  if (!rawText) return { ok: false, error: 'Kata kosong' };

  const candidates = [];
  const seenCand = new Set();
  const rawCandidates =
    Array.isArray(message.candidates) && message.candidates.length
      ? message.candidates
      : [rawText];
  for (const c of rawCandidates) {
    const clean = String(c || '').trim();
    if (clean && !seenCand.has(clean)) {
      seenCand.add(clean);
      candidates.push(clean);
    }
  }
  if (!candidates.length) candidates.push(rawText);

  const cacheKey = candidates.slice(0, 4).join('|');
  const cached = dictCache.get(cacheKey);
  if (cached) return cached;

  const db = self.PhiliaDictDb || null;
  let dictReady = false;
  let dictStatus = 'idle';

  // 1) Utamakan kamus offline Jitendex JP-ID bawaan ekstensi (exact match terperingkat)
  if (db) {
    try {
      dictReady = await db.isReady();
      const st = db.getStatus();
      dictStatus = (st && st.status) || (dictReady ? 'ready' : 'idle');
      if (dictReady) {
        const localEntries = await db.lookupExact(candidates);
        if (Array.isArray(localEntries) && localEntries.length > 0) {
          const out = {
            ok: true,
            source: 'jitendex',
            dictStatus: 'ready',
            query: rawText,
            entries: localEntries,
          };
          putLruCache(dictCache, cacheKey, out);
          return out;
        }
      } else {
        // Picu unduh & indeks Jitendex di background tanpa memblokir lookup saat ini
        if (dictStatus === 'idle' || dictStatus === 'error') {
          void db.installOrUpdate(false);
          dictStatus = 'downloading';
        }
      }
    } catch {
      dictReady = false;
    }
  }

  // 2) Alternatif Jitendex JP-ID jika tab philiatracker.my.id sedang terbuka
  const webEntries = await tryWebJitendexLookup(rawText, candidates);
  if (webEntries && webEntries.length) {
    const out = {
      ok: true,
      source: 'jitendex',
      dictStatus: dictReady ? 'ready' : dictStatus,
      query: rawText,
      entries: webEntries,
    };
    if (dictReady) putLruCache(dictCache, cacheKey, out);
    return out;
  }

  // 3) Fallback Jisho API dengan filter STRICT exact match (tolak Wikipedia/Place & prefix ngawur)
  let matchedItems = [];
  const tried = new Set();
  for (const cand of candidates.slice(0, 4)) {
    if (!cand || tried.has(cand)) continue;
    tried.add(cand);
    try {
      const url = 'https://jisho.org/api/v1/search/words?keyword=' + encodeURIComponent(cand);
      const res = await fetchWithTimeout(url, { method: 'GET' }, 3500);
      if (!res.ok) continue;
      const json = await res.json();
      const rows = json && Array.isArray(json.data) ? json.data : [];
      const exactRows = rows
        .map((item) => {
          const jpList = Array.isArray(item && item.japanese) ? item.japanese : [];
          const hasExactWord = jpList.some((j) => j && j.word === cand);
          const hasExactReading = jpList.some((j) => j && j.reading === cand);
          if (!hasExactWord && !hasExactReading) return null;
          const validSenses = (Array.isArray(item && item.senses) ? item.senses : []).filter(
            (s) => s && !isExcludedJishoSense(s) && Array.isArray(s.english_definitions) && s.english_definitions.length > 0
          );
          if (!validSenses.length) return null;
          return {
            item,
            validSenses,
            cand,
            exactWord: hasExactWord ? 1 : 0,
            isCommon: item.is_common ? 1 : 0,
          };
        })
        .filter(Boolean);

      if (exactRows.length > 0) {
        exactRows.sort((a, b) => {
          if (b.exactWord !== a.exactWord) return b.exactWord - a.exactWord;
          if (b.isCommon !== a.isCommon) return b.isCommon - a.isCommon;
          return b.cand.length - a.cand.length;
        });
        matchedItems = exactRows.slice(0, 4);
        break;
      }
    } catch {
      // try next candidate
    }
  }

  if (!matchedItems.length) {
    const out = { ok: true, source: 'jisho', dictStatus, query: rawText, entries: [] };
    if (dictReady) putLruCache(dictCache, cacheKey, out);
    return out;
  }

  const entries = matchedItems.map(({ item, validSenses, cand }) => {
    const jpList = Array.isArray(item.japanese) ? item.japanese : [];
    const jp =
      jpList.find((j) => j && j.word === cand) ||
      jpList.find((j) => j && j.reading === cand) ||
      jpList[0] ||
      {};
    const englishMeanings = [];
    const partsOfSpeech = [];
    for (const s of validSenses.slice(0, 4)) {
      englishMeanings.push(s.english_definitions.slice(0, 3).join(', '));
      if (Array.isArray(s.parts_of_speech)) {
        for (const p of s.parts_of_speech) {
          if (p && !partsOfSpeech.includes(p)) partsOfSpeech.push(p);
        }
      }
    }
    return {
      word: jp.word || jp.reading || rawText,
      reading: jp.reading || '',
      jlpt: Array.isArray(item.jlpt) && item.jlpt[0] ? String(item.jlpt[0]) : '',
      isCommon: Boolean(item.is_common),
      isPriority: Boolean(item.is_common),
      partsOfSpeech: partsOfSpeech.slice(0, 3),
      englishMeanings,
      meanings: englishMeanings.slice(),
    };
  });

  // Translate top glosses in a single batched call
  const flatEn = [];
  const sliceMap = [];
  for (const e of entries) {
    const count = Math.min(3, e.englishMeanings.length);
    sliceMap.push({ start: flatEn.length, count });
    for (let i = 0; i < count; i++) flatEn.push(e.englishMeanings[i]);
  }
  if (flatEn.length > 0) {
    const flatId = await translateGlossesEnToId(flatEn);
    entries.forEach((e, idx) => {
      const m = sliceMap[idx];
      if (m.count > 0) {
        e.meanings = flatId.slice(m.start, m.start + m.count);
      }
    });
  }

  const out = { ok: true, source: 'jisho', dictStatus, query: rawText, entries };
  // Jangan cache hasil Jisho sementara Jitendex offline masih mengunduh/mengindeks
  if (dictReady) putLruCache(dictCache, cacheKey, out);
  return out;
}

async function handlePhiliaAudioLookup(message) {
  const term = String((message && message.term) || '').trim();
  const reading = String((message && message.reading) || term).trim();
  if (!term) return { ok: false, error: 'Kata kosong' };
  const cacheKey = `${term}|${reading}`;
  const cached = audioCache.get(cacheKey);
  if (cached) return { ok: true, audioUrl: cached };

  const fallbackTts =
    'https://audio.philiaspace.my.id/audio?text=' +
    encodeURIComponent(reading || term) +
    '&speed=1';

  try {
    const url =
      'https://audio.philiaspace.my.id/?term=' +
      encodeURIComponent(term) +
      '&reading=' +
      encodeURIComponent(reading || term);
    const res = await fetchWithTimeout(url, { method: 'GET' }, 4000);
    if (!res.ok) throw new Error('audio-http-error');
    const json = await res.json();
    const sources = Array.isArray(json && json.audioSources)
      ? json.audioSources.filter((s) => s && typeof s.url === 'string' && s.url)
      : [];
    const preferred =
      sources.find((s) => !/local\s*tts/i.test(String(s.name || ''))) || sources[0];
    if (preferred && preferred.url) {
      putLruCache(audioCache, cacheKey, preferred.url);
      return { ok: true, audioUrl: preferred.url };
    }
  } catch {
    // try Anki Add-on local audio helper next
  }

  try {
    const localUrl =
      'http://127.0.0.1:8766/v1/audio?mode=word&kanji=' +
      encodeURIComponent(term) +
      '&kana=' +
      encodeURIComponent(reading || term);
    const localRes = await fetchWithTimeout(localUrl, { method: 'GET' }, 1500);
    if (localRes.ok) {
      const ct = String(localRes.headers.get('content-type') || '').toLowerCase();
      if (ct.startsWith('audio/')) {
        putLruCache(audioCache, cacheKey, localUrl);
        return { ok: true, audioUrl: localUrl };
      }
      if (ct.includes('json')) {
        const localJson = await localRes.json();
        const foundUrl = (localJson && (localJson.audioUrl || localJson.url)) || '';
        if (typeof foundUrl === 'string' && foundUrl) {
          putLruCache(audioCache, cacheKey, foundUrl);
          return { ok: true, audioUrl: foundUrl };
        }
      }
    }
  } catch {
    // fall through to TTS
  }

  return { ok: true, audioUrl: fallbackTts };
}

async function callAnkiJson(action, params, timeoutMs = 4000) {
  const res = await handleAnkiConnectRequest({
    url: ANKI_CONNECT_URL,
    ankiAction: action,
    params: params || {},
    version: 6,
    timeoutMs,
  });
  if (!res || !res.ok || !res.text) {
    throw new Error((res && res.error) || 'AnkiConnect tidak merespons');
  }
  const parsed = JSON.parse(res.text);
  if (parsed.error) throw new Error(String(parsed.error));
  return parsed.result;
}

function pickBestField(fields, patterns) {
  const lower = fields.map((f) => ({ raw: f, lc: f.toLowerCase() }));
  for (const pat of patterns) {
    const hit = lower.find((f) => pat.test(f.lc));
    if (hit) return hit.raw;
  }
  return '';
}

async function handlePhiliaMineAnki(payload) {
  try {
    const word = String(payload.word || '').trim();
    if (!word) return { ok: false, error: 'Kata kosong' };

    const decks = await callAnkiJson('deckNames', {});
    const models = await callAnkiJson('modelNames', {});
    if (!Array.isArray(decks) || !decks.length) {
      return { ok: false, error: 'Tidak ada deck di Anki.' };
    }
    if (!Array.isArray(models) || !models.length) {
      return { ok: false, error: 'Tidak ada Note Type di Anki.' };
    }

    const deck = payload.deck && decks.includes(payload.deck)
      ? payload.deck
      : decks.find((d) => !/^default$/i.test(d)) || decks[0];

    const preferredModels = [/senren/i, /lapis/i, /kiku/i, /japanese/i, /mining/i, /basic/i];
    let model = payload.model && models.includes(payload.model) ? payload.model : '';
    if (!model) {
      for (const re of preferredModels) {
        const hit = models.find((m) => re.test(m));
        if (hit) {
          model = hit;
          break;
        }
      }
      if (!model) model = models[0];
    }

    const fieldNames = await callAnkiJson('modelFieldNames', { modelName: model });
    if (!Array.isArray(fieldNames) || !fieldNames.length) {
      return { ok: false, error: 'Field Note Type tidak terbaca.' };
    }

    const fields = {};
    const exprField = pickBestField(fieldNames, [/^word$/, /expression/, /vocab/, /front/, /kanji/, /term/]) || fieldNames[0];
    const readField = pickBestField(fieldNames, [/reading/, /furigana/, /kana/, /pronunciation/]);
    const meanField = pickBestField(fieldNames, [/glossary/, /meaning/, /definition/, /back/, /translation/, /arti/]);
    const sentField = pickBestField(fieldNames, [/^sentence$/, /sentence/, /example/, /context/]);
    const audioField = pickBestField(fieldNames, [/word.?audio/, /^audio$/, /sound/, /pronunciation.?audio/]);
    const srcField = pickBestField(fieldNames, [/misc/, /source/, /reference/, /notes/]);

    fields[exprField] = word;
    if (readField && readField !== exprField && payload.reading) {
      fields[readField] = String(payload.reading);
    }
    if (meanField && meanField !== exprField) {
      fields[meanField] = String(payload.meaning || '').replace(/\n/g, '<br>');
    } else if (fieldNames[1] && fieldNames[1] !== exprField) {
      fields[fieldNames[1]] = [payload.reading, payload.meaning].filter(Boolean).join('<br>');
    }
    if (sentField && payload.sentence) {
      fields[sentField] = String(payload.sentence);
    }
    if (srcField && payload.sourceTitle) {
      fields[srcField] = String(payload.sourceTitle);
    }

    let audioStored = false;
    if (audioField) {
      let audioUrl = String(payload.audioUrl || '').trim();
      if (!audioUrl) {
        const audioRes = await handlePhiliaAudioLookup({ term: word, reading: payload.reading || word });
        if (audioRes && audioRes.ok && audioRes.audioUrl) audioUrl = audioRes.audioUrl;
      }
      if (audioUrl) {
        const stored = await handleBridgeStoreMedia({
          url: ANKI_CONNECT_URL,
          mediaUrl: audioUrl,
          mediaKind: 'audio',
          filenamePrefix: 'philia_ext',
          timeoutMs: 10000,
        });
        if (stored && stored.ok && stored.storedFilename) {
          fields[audioField] = `[sound:${stored.storedFilename}]`;
          audioStored = true;
        }
      }
    }

    const noteId = await callAnkiJson('addNote', {
      note: {
        deckName: deck,
        modelName: model,
        fields,
        options: { allowDuplicate: false },
        tags: ['philia', 'philia-ext'],
      },
    });
    return { ok: true, noteId, deck, model, audioStored };
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    if (/duplicate/i.test(msg)) {
      return { ok: false, error: 'Kata sudah ada di deck Anki.' };
    }
    return { ok: false, error: msg };
  }
}

async function handlePhiliaCheckStatus() {
  let philiaConnected = false;
  try {
    const tabs = await chrome.tabs.query({
      url: ['https://philiatracker.my.id/*', 'https://www.philiatracker.my.id/*'],
    });
    philiaConnected = Boolean(tabs && tabs.length > 0);
  } catch {
    philiaConnected = false;
  }

  let ankiConnected = false;
  let ankiVersion = null;
  let decks = [];
  let models = [];
  try {
    ankiVersion = await callAnkiJson('version', {}, 1500);
    ankiConnected = true;
    const [d, m] = await Promise.all([
      callAnkiJson('deckNames', {}, 2000).catch(() => []),
      callAnkiJson('modelNames', {}, 2000).catch(() => []),
    ]);
    decks = Array.isArray(d) ? d : [];
    models = Array.isArray(m) ? m : [];
  } catch {
    ankiConnected = false;
  }

  return {
    ok: true,
    version: EXT_VERSION,
    philiaConnected,
    ankiConnected,
    ankiVersion,
    decks,
    models,
  };
}
