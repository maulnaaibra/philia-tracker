/**
 * Jembatan ke ekstensi Philia (postMessage <-> background service worker).
 *
 * Dipakai supaya web tetap bisa memanggil 127.0.0.1:8765 (AnkiConnect) dan
 * 127.0.0.1:41937 (agent) walau browser memblokir "local network access"
 * (Chrome 141+). Ekstensi punya host permission jadi tidak kena blokir.
 */

const WEB_SOURCE = 'philia-tracker-web';
const EXT_SOURCE = 'philia-extension';

export interface BridgeResponse {
  ok: boolean;
  status?: number;
  text?: string;
  error?: string;
}

export interface AnkiBridgeResponse extends BridgeResponse {
  data?: unknown;
}

export interface ExtensionLiveSession {
  tabId?: number;
  title: string;
  category: string;
  site: string;
  browser: string;
  mode: 'video' | 'reading' | 'idle' | string;
  playing: boolean;
  active: boolean;
  chars: number;
  words: number;
  pages: number;
  episode?: number | null;
  chapter?: number | null;
  url?: string;
  thumbnailUrl?: string;
  startedAt?: number;
  activeSeconds: number;
  updatedAt?: number;
}

export interface ExtensionPendingLog {
  id: string;
  title: string;
  category: string;
  duration_minutes: number;
  chars: number;
  words: number;
  pages: number;
  appId: string;
  siteId: string;
  url?: string;
  thumbnailUrl?: string;
  logged_date: string;
  updated_at?: number;
}

export interface ExtensionEpisodeMark {
  id: string;
  mediaId: string;
  anilistId: number;
  episode: number;
  title: string;
  ts?: number;
}

export interface ExtensionLiveState {
  ok: boolean;
  version?: string;
  liveSession: ExtensionLiveSession | null;
  pendingCount: number;
  pendingEpisodeCount?: number;
  agentOnline?: boolean;
  settings?: {
    autoVideo?: boolean;
    autoReading?: boolean;
    showHud?: boolean;
    autoSyncBettermelon?: boolean;
  };
}

interface PendingResolver {
  resolve: (value: Record<string, unknown> | null) => void;
}

const waiters = new Map<string, PendingResolver>();
let listening = false;
let available: boolean | null = null;
let extensionVersion: string | null = null;
let lastCheck = 0;

function isLoopbackUrl(url: string): boolean {
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url);
}

function hasExtensionAnkiMarker(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement?.getAttribute('data-philia-ext-anki') === 'true';
}

function ensureListener(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data) return;
    const isExtMsg = data.source === EXT_SOURCE;
    const isAnkiResp = data.type === 'PHILIA_ANKI_RESPONSE';
    if (!isExtMsg && !isAnkiResp) return;
    if (typeof data.version === 'string' && data.version) {
      extensionVersion = data.version;
    }
    const id = typeof data.id === 'string' ? data.id : '';
    if (!id) return;
    const waiter = waiters.get(id);
    if (!waiter) return;
    waiters.delete(id);
    waiter.resolve(data);
  });
}

function sendRaw(
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<Record<string, unknown> | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  ensureListener();
  const id =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiters.delete(id);
      resolve(null);
    }, timeoutMs);

    waiters.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
    });

    window.postMessage(
      { source: WEB_SOURCE, id, ...payload },
      window.location.origin
    );
  });
}

/** Cek apakah ekstensi Philia terpasang (di-cache sebentar). */
export async function hasPhiliaExtension(force = false): Promise<boolean> {
  if (hasExtensionAnkiMarker()) {
    available = true;
    const v = document.documentElement?.getAttribute('data-philia-ext-version');
    if (v) extensionVersion = v;
    return true;
  }
  if (available === true && !force) return true;
  if (available === false && !force && Date.now() - lastCheck < 30_000) {
    return false;
  }
  const res = await sendRaw({ kind: 'ping' }, 800);
  lastCheck = Date.now();
  available = Boolean(res && res.ok);
  if (res && typeof res.version === 'string') {
    extensionVersion = res.version;
  }
  return available;
}

export function getExtensionVersion(): string | null {
  return extensionVersion;
}

export async function getExtensionLiveState(): Promise<ExtensionLiveState | null> {
  if (!(await hasPhiliaExtension())) return null;
  const res = await sendRaw({ kind: 'get-live-state' }, 1500);
  if (!res || !res.ok) return null;
  return {
    ok: true,
    version:
      typeof res.version === 'string'
        ? res.version
        : extensionVersion ?? undefined,
    liveSession: (res.liveSession as ExtensionLiveSession | null) ?? null,
    pendingCount: Number(res.pendingCount) || 0,
    pendingEpisodeCount: Number(res.pendingEpisodeCount) || 0,
    agentOnline: Boolean(res.agentOnline),
    settings:
      (res.settings as ExtensionLiveState['settings']) ?? undefined,
  };
}

export async function flushExtensionLiveSession(): Promise<{
  ok: boolean;
  committed: ExtensionPendingLog | null;
}> {
  if (!(await hasPhiliaExtension())) {
    return { ok: false, committed: null };
  }
  const res = await sendRaw({ kind: 'flush-live-session' }, 2000);
  return {
    ok: Boolean(res && res.ok),
    committed: (res?.committed as ExtensionPendingLog | null) ?? null,
  };
}

export async function claimExtensionLogs(): Promise<ExtensionPendingLog[]> {
  if (!(await hasPhiliaExtension())) return [];
  const res = await sendRaw({ kind: 'claim-ext-logs' }, 2000);
  if (!res || !res.ok || !Array.isArray(res.logs)) return [];
  return res.logs as ExtensionPendingLog[];
}

export async function ackExtensionLogs(ids: string[]): Promise<boolean> {
  if (!ids.length || !(await hasPhiliaExtension())) return false;
  const res = await sendRaw({ kind: 'ack-ext-logs', ids }, 2000);
  return Boolean(res && res.ok);
}

/** Ambil antrean episode selesai dari auto-sync Bettermelon. */
export async function claimExtensionEpisodes(): Promise<
  ExtensionEpisodeMark[]
> {
  if (!(await hasPhiliaExtension())) return [];
  const res = await sendRaw({ kind: 'claim-ext-episodes' }, 2000);
  if (!res || !res.ok || !Array.isArray(res.episodes)) return [];
  return res.episodes as ExtensionEpisodeMark[];
}

export async function ackExtensionEpisodes(ids: string[]): Promise<boolean> {
  if (!ids.length || !(await hasPhiliaExtension())) return false;
  const res = await sendRaw({ kind: 'ack-ext-episodes', ids }, 2000);
  return Boolean(res && res.ok);
}

/**
 * Jalankan request ke localhost lewat ekstensi.
 * Mengembalikan null kalau ekstensi tidak ada / tidak menjawab.
 */
export async function bridgeFetch(
  url: string,
  init?: RequestInit,
  timeoutMs = 15_000
): Promise<BridgeResponse | null> {
  if (!isLoopbackUrl(url)) return null;
  if (!(await hasPhiliaExtension())) return null;

  const headers: Record<string, string> = {};
  const rawHeaders = init?.headers;
  if (rawHeaders) {
    if (rawHeaders instanceof Headers) {
      rawHeaders.forEach((value, key) => {
        headers[key] = value;
      });
    } else if (Array.isArray(rawHeaders)) {
      for (const [key, value] of rawHeaders) headers[key] = value;
    } else {
      Object.assign(headers, rawHeaders as Record<string, string>);
    }
  }

  const body = typeof init?.body === 'string' ? init.body : undefined;

  const res = await sendRaw(
    {
      kind: 'http',
      url,
      method: init?.method || 'GET',
      headers,
      body,
      timeoutMs,
    },
    timeoutMs
  );
  return (res as BridgeResponse | null) ?? null;
}

/**
 * Kirim request AnkiConnect langsung lewat jembatan ekstensi Philia v2.5+
 * (PHILIA_ANKI_REQUEST / PHILIA_ANKI_RESPONSE), sehingga bebas CORS tanpa
 * perlu memasang .ankiaddon atau mengedit webCorsOriginList.
 */
export async function requestAnkiViaExtension(
  req: {
    url: string;
    action: string;
    params?: Record<string, unknown>;
    version?: number;
    apiKey?: string;
  },
  timeoutMs = 10000
): Promise<AnkiBridgeResponse | null> {
  if (!isLoopbackUrl(req.url)) return null;
  if (!(await hasPhiliaExtension())) return null;

  const safeTimeout = Math.min(20000, Math.max(1500, timeoutMs));
  if (hasExtensionAnkiMarker()) {
    ensureListener();
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `anki-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    const res = await new Promise<Record<string, unknown> | null>((resolve) => {
      const timer = setTimeout(() => {
        waiters.delete(id);
        resolve(null);
      }, safeTimeout + 1500);

      waiters.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
      });

      window.postMessage(
        {
          type: 'PHILIA_ANKI_REQUEST',
          id,
          ankiAction: req.action,
          params: req.params ?? {},
          version: req.version ?? 6,
          url: req.url,
          apiKey: req.apiKey,
          timeoutMs: safeTimeout,
        },
        window.location.origin
      );
    });
    if (res) {
      return res as unknown as AnkiBridgeResponse;
    }
  }

  return bridgeAnkiConnect(
    {
      url: req.url,
      action: req.action,
      params: req.params,
      apiKey: req.apiKey,
    },
    safeTimeout
  );
}

/**
 * Forward an AnkiConnect action through the Philia extension service worker
 * so web pages never need manual webCorsOriginList configuration.
 */
export async function bridgeAnkiConnect(
  req: {
    url: string;
    action: string;
    params?: Record<string, unknown>;
    apiKey?: string;
  },
  timeoutMs = 7500
): Promise<AnkiBridgeResponse | null> {
  if (!isLoopbackUrl(req.url)) return null;
  if (!(await hasPhiliaExtension())) return null;

  const safeTimeout = Math.min(18000, Math.max(1500, timeoutMs));
  if (hasExtensionAnkiMarker()) {
    ensureListener();
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `anki-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const directRes = await new Promise<Record<string, unknown> | null>(
      (resolve) => {
        const timer = setTimeout(() => {
          waiters.delete(id);
          resolve(null);
        }, safeTimeout + 1500);
        waiters.set(id, {
          resolve: (value) => {
            clearTimeout(timer);
            resolve(value);
          },
        });
        window.postMessage(
          {
            type: 'PHILIA_ANKI_REQUEST',
            id,
            ankiAction: req.action,
            params: req.params ?? {},
            version: 6,
            url: req.url,
            apiKey: req.apiKey,
            timeoutMs: safeTimeout,
          },
          window.location.origin
        );
      }
    );
    if (directRes) {
      return directRes as unknown as AnkiBridgeResponse;
    }
  }

  const res = await sendRaw(
    {
      kind: 'ankiconnect',
      url: req.url,
      action: req.action,
      params: req.params ?? {},
      apiKey: req.apiKey,
      timeoutMs: safeTimeout,
    },
    safeTimeout + 1500
  );
  if (res) {
    return res as unknown as AnkiBridgeResponse;
  }

  // Fallback for older extension versions (<=2.1.0) that only handle kind: 'http'
  const payload: Record<string, unknown> = {
    action: req.action,
    version: 6,
    params: req.params ?? {},
  };
  if (req.apiKey?.trim()) {
    payload.key = req.apiKey.trim();
  }
  return bridgeFetch(
    req.url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    safeTimeout
  );
}

export interface BridgeStoreMediaResponse {
  ok: boolean;
  storedFilename?: string;
  filename?: string;
  mimeType?: string;
  byteLength?: number;
  base64Length?: number;
  status?: number;
  stage?: string;
  error?: string | null;
}

/**
 * Ask Philia extension service worker (>=2.4.0) to fetch an external media URL
 * CORS-free, encode pure base64 (no data: prefix), and upload directly via
 * AnkiConnect storeMediaFile. Returns null if extension is unavailable/outdated.
 */
export async function bridgeAnkiStoreMediaFromUrl(
  req: {
    url: string;
    mediaUrl: string;
    mediaKind: 'image' | 'audio' | 'video';
    filenamePrefix?: string;
    apiKey?: string;
  },
  timeoutMs = 15000
): Promise<BridgeStoreMediaResponse | null> {
  if (!isLoopbackUrl(req.url)) return null;
  if (!/^https?:\/\//i.test(req.mediaUrl)) return null;
  if (!(await hasPhiliaExtension())) return null;

  const safeTimeout = Math.min(20000, Math.max(3000, timeoutMs));
  const res = await sendRaw(
    {
      kind: 'ankiconnect-store-media',
      url: req.url,
      mediaUrl: req.mediaUrl,
      mediaKind: req.mediaKind,
      filenamePrefix: req.filenamePrefix ?? 'philia',
      apiKey: req.apiKey,
      timeoutMs: safeTimeout,
    },
    safeTimeout + 2000
  );
  if (!res || typeof res !== 'object') return null;
  if (
    !('storedFilename' in res) &&
    !('stage' in res) &&
    res.kind !== 'ankiconnect-store-media-response'
  ) {
    return null;
  }
  return res as unknown as BridgeStoreMediaResponse;
}

export interface ExtensionSyncedSubPrefs {
  font?: 'default' | 'mincho' | 'maru' | 'kaku';
  letterSpacing?: number;
  showBackground?: boolean;
  shadow?: 'none' | 'soft' | 'strong';
  outlineWidth?: number;
  hideSubtitle?: boolean;
  maskEnabled?: boolean;
  maskMode?: 'blur' | 'solid';
  maskBlur?: number;
  maskRect?: { left: number; top: number; width: number; height: number };
  autoPauseOnLookup?: boolean;
  autoResumeOnClose?: boolean;
}

export async function getExtensionSubPrefs(): Promise<Partial<ExtensionSyncedSubPrefs> | null> {
  if (typeof window === 'undefined' || !hasExtensionAnkiMarker()) return null;
  ensureListener();
  const id = `subget-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onReply);
      resolve(null);
    }, 900);
    function onReply(event: MessageEvent) {
      if (event.source !== window) return;
      const d = event.data as Record<string, unknown> | null;
      if (!d || d.type !== 'PHILIA_SUB_PREFS_RESPONSE' || d.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener('message', onReply);
      resolve(
        d.ok && d.prefs && typeof d.prefs === 'object'
          ? (d.prefs as Partial<ExtensionSyncedSubPrefs>)
          : null
      );
    }
    window.addEventListener('message', onReply);
    window.postMessage({ type: 'PHILIA_SUB_PREFS_GET', id }, window.location.origin);
  });
}

export async function syncExtensionSubPrefs(
  prefs: Partial<ExtensionSyncedSubPrefs>
): Promise<boolean> {
  if (typeof window === 'undefined' || !hasExtensionAnkiMarker()) return false;
  const id = `subset-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onReply);
      resolve(false);
    }, 900);
    function onReply(event: MessageEvent) {
      if (event.source !== window) return;
      const d = event.data as Record<string, unknown> | null;
      if (!d || d.type !== 'PHILIA_SUB_PREFS_RESPONSE' || d.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener('message', onReply);
      resolve(Boolean(d.ok));
    }
    window.addEventListener('message', onReply);
    window.postMessage(
      { type: 'PHILIA_SUB_PREFS_SET', id, prefs },
      window.location.origin
    );
  });
}

export function subscribeExtensionSubPrefs(
  cb: (prefs: Partial<ExtensionSyncedSubPrefs>) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: MessageEvent) => {
    if (event.source !== window) return;
    const d = event.data as Record<string, unknown> | null;
    if (!d || d.type !== 'PHILIA_SUB_PREFS_CHANGED') return;
    if (d.prefs && typeof d.prefs === 'object') {
      cb(d.prefs as Partial<ExtensionSyncedSubPrefs>);
    }
  };
  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}
