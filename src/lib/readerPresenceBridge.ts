export const PHILIA_PRESENCE_BRIDGE_ID = 'philia-presence-bridge';
export const PHILIA_PRESENCE_EVENT = 'philia:presence-updated';

export const LOCAL_DISCORD_BRIDGE_URL = 'http://127.0.0.1:8766';
export const LOCAL_DISCORD_LOGO_ASSET_KEY = 'philia-reader-logo';
const LOCAL_DISCORD_HEARTBEAT_MS = 15000;

export interface PhiliaReaderPresencePayload {
  active: boolean;
  title?: string;
  chapter?: number;
  totalChapters?: number;
  state?: 'reading' | 'paused';
  startTimestamp?: number;
  coverUrl?: string;
}

interface LocalDiscordBridgePayload {
  appName: 'Philia Reader';
  details: string;
  state: string;
  coverUrl: string | null;
  startTimestamp: number | null;
  largeImageKey: string;
  smallImageKey: string;
}

declare global {
  interface Window {
    __PHILIA_PRESENCE__?: PhiliaReaderPresencePayload;
  }
}

export function sanitizeHttpsCoverUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (
    trimmed.startsWith('/') &&
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:'
  ) {
    return `${window.location.origin}${trimmed}`;
  }
  return undefined;
}

function ensurePresenceBridgeElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;

  let el = document.getElementById(PHILIA_PRESENCE_BRIDGE_ID);
  if (el) return el;

  const parent = document.body || document.documentElement;
  if (!parent) return null;

  el = document.createElement('div');
  el.id = PHILIA_PRESENCE_BRIDGE_ID;
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');
  el.style.display = 'none';
  parent.appendChild(el);
  return el;
}

function writePresenceSnapshot(payload: PhiliaReaderPresencePayload): void {
  window.__PHILIA_PRESENCE__ = payload;

  // Keep the DOM attribute in sync every time. PreMiD/content scripts may run
  // in an isolated world where window.__PHILIA_PRESENCE__ is not visible, but
  // the shared DOM node and its attribute are.
  const el = ensurePresenceBridgeElement();
  if (el) {
    try {
      el.setAttribute('data-philia-presence', JSON.stringify(payload));
    } catch {
      // ignore serialization error
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PHILIA_PRESENCE_EVENT, { detail: payload })
    );
  }
}

function clampText(raw: string, maxLen: number): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Philia Reader';
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

function buildLocalDiscordBridgePayload(
  payload: PhiliaReaderPresencePayload
): LocalDiscordBridgePayload | null {
  if (payload.active !== true) return null;

  const isReading = payload.state !== 'paused';
  const statusLabel = isReading ? 'Reading' : 'Paused';
  const chapter =
    typeof payload.chapter === 'number' &&
    Number.isFinite(payload.chapter) &&
    payload.chapter > 0
      ? Math.floor(payload.chapter)
      : 0;
  const totalChapters =
    typeof payload.totalChapters === 'number' &&
    Number.isFinite(payload.totalChapters) &&
    payload.totalChapters > 0
      ? Math.floor(payload.totalChapters)
      : 0;

  let stateText = statusLabel;
  if (chapter > 0 && totalChapters > 0) {
    stateText = `Bab ${chapter}/${totalChapters} · ${statusLabel}`;
  } else if (chapter > 0) {
    stateText = `Bab ${chapter} · ${statusLabel}`;
  }

  const rawCover = sanitizeHttpsCoverUrl(payload.coverUrl);
  const coverUrl =
    rawCover && rawCover.length <= 256 && /^https:\/\/\S+$/i.test(rawCover)
      ? rawCover
      : null;

  const startTimestamp =
    isReading &&
    typeof payload.startTimestamp === 'number' &&
    Number.isFinite(payload.startTimestamp) &&
    payload.startTimestamp > 0
      ? payload.startTimestamp > 1e12
        ? Math.floor(payload.startTimestamp)
        : Math.floor(payload.startTimestamp * 1000)
      : null;

  return {
    appName: 'Philia Reader',
    details: clampText(payload.title || 'Philia Reader', 128),
    state: clampText(stateText, 128),
    coverUrl,
    startTimestamp,
    largeImageKey: LOCAL_DISCORD_LOGO_ASSET_KEY,
    smallImageKey: LOCAL_DISCORD_LOGO_ASSET_KEY,
  };
}

let bridgeHeartbeatTimer: number | null = null;
let latestBridgePayload: LocalDiscordBridgePayload | null = null;
let bridgeReachable: boolean | null = null;

async function postLocalDiscordPresence(
  payload: LocalDiscordBridgePayload
): Promise<void> {
  if (typeof fetch !== 'function') return;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${LOCAL_DISCORD_BRIDGE_URL}/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (bridgeReachable !== true) {
      bridgeReachable = true;
      console.debug(
        '[Philia Reader Presence] local Discord bridge connected',
        LOCAL_DISCORD_BRIDGE_URL
      );
    }
  } catch (err) {
    if (bridgeReachable !== false) {
      bridgeReachable = false;
      console.debug(
        '[Philia Reader Presence] local Discord bridge unavailable',
        err instanceof Error ? err.message : err
      );
    }
  } finally {
    window.clearTimeout(timer);
  }
}

function sendLocalDiscordClear(keepalive: boolean): void {
  if (typeof window === 'undefined') return;
  const url = `${LOCAL_DISCORD_BRIDGE_URL}/clear`;
  if (keepalive) {
    try {
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function'
      ) {
        const blob = new Blob(['{}'], { type: 'text/plain' });
        if (navigator.sendBeacon(url, blob)) return;
      }
    } catch {
      // fall through to fetch keepalive
    }
  }
  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      keepalive,
    }).catch(() => {
      // bridge offline
    });
  } catch {
    // ignore
  }
}

function stopLocalDiscordHeartbeat(): void {
  if (bridgeHeartbeatTimer !== null) {
    window.clearInterval(bridgeHeartbeatTimer);
    bridgeHeartbeatTimer = null;
  }
}

function syncLocalDiscordBridge(payload: PhiliaReaderPresencePayload): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  if (payload.active !== true) {
    clearLocalDiscordBridgePresence();
    return;
  }
  const bridged = buildLocalDiscordBridgePayload(payload);
  if (!bridged) return;
  latestBridgePayload = bridged;
  void postLocalDiscordPresence(bridged);
  if (bridgeHeartbeatTimer === null) {
    bridgeHeartbeatTimer = window.setInterval(() => {
      if (latestBridgePayload) {
        void postLocalDiscordPresence(latestBridgePayload);
      }
    }, LOCAL_DISCORD_HEARTBEAT_MS);
  }
}

function clearLocalDiscordBridgePresence(): void {
  latestBridgePayload = null;
  stopLocalDiscordHeartbeat();
  sendLocalDiscordClear(false);
}

if (typeof window !== 'undefined') {
  const handlePageExit = () => {
    if (!latestBridgePayload) return;
    latestBridgePayload = null;
    stopLocalDiscordHeartbeat();
    sendLocalDiscordClear(true);
  };
  window.addEventListener('pagehide', handlePageExit);
  window.addEventListener('beforeunload', handlePageExit);
}

export function publishReaderPresence(
  payload: PhiliaReaderPresencePayload
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  writePresenceSnapshot(payload);
  syncLocalDiscordBridge(payload);
}

export function clearReaderPresence(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // Keep the hidden bridge node in the DOM with an explicit inactive payload
  // so PreMiD's DOM reader and the extension bridge always see a consistent
  // latest state (active: false) instead of racing against node removal.
  writePresenceSnapshot({ active: false });
  clearLocalDiscordBridgePresence();
}
