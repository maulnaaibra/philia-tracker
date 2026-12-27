export const DEFAULT_DISCORD_BRIDGE_URL = 'http://127.0.0.1:8766';
export const DEFAULT_DISCORD_LOGO_ASSET_KEY = 'philia-reader-logo';
export const DISCORD_RPC_CONFIG_EVENT = 'philia:discord-rpc-config-changed';

const STORAGE_KEY = 'philia_discord_rpc_v1';
const PUBLIC_SITE_ORIGIN = 'https://philiatracker.my.id';

export interface DiscordRpcConfig {
  enabled: boolean;
  bridgeUrl: string;
}

export interface DiscordBridgeHealth {
  reachable: boolean;
  discordConnected: boolean;
  discordUser: string | null;
  bridgeUrl: string;
}

export interface DiscordPresenceUpdate {
  appName: 'Philia Reader';
  details: string;
  state: string;
  coverUrl: string | null;
  startTimestamp: number | null;
  largeImageKey: string;
  smallImageKey: string;
}

export function normalizeDiscordBridgeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_DISCORD_BRIDGE_URL;
  try {
    // Auto-migrate legacy WebSocket URL (ws://127.0.0.1:64630) -> HTTP bridge (http://127.0.0.1:8766)
    const legacyNormalized = trimmed
      .replace(/^ws:\/\//i, 'http://')
      .replace(/^wss:\/\//i, 'https://');
    const parsed = new URL(legacyNormalized);
    const isLoopback =
      parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (isLoopback && parsed.port === '64630') {
      return DEFAULT_DISCORD_BRIDGE_URL;
    }
    const isAllowedLocalHttp = parsed.protocol === 'http:' && isLoopback;
    const isSecure = parsed.protocol === 'https:';
    if (!isAllowedLocalHttp && !isSecure) return DEFAULT_DISCORD_BRIDGE_URL;
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`.replace(
      /\/+$/,
      ''
    );
  } catch {
    return DEFAULT_DISCORD_BRIDGE_URL;
  }
}

export function loadDiscordRpcConfig(): DiscordRpcConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { enabled: false, bridgeUrl: DEFAULT_DISCORD_BRIDGE_URL };
    }
    const parsed = JSON.parse(raw) as {
      enabled?: unknown;
      bridgeUrl?: unknown;
      wsUrl?: unknown;
    };
    const rawUrl =
      typeof parsed.bridgeUrl === 'string'
        ? parsed.bridgeUrl
        : typeof parsed.wsUrl === 'string'
          ? parsed.wsUrl
          : DEFAULT_DISCORD_BRIDGE_URL;
    return {
      enabled: Boolean(parsed.enabled),
      bridgeUrl: normalizeDiscordBridgeUrl(rawUrl),
    };
  } catch {
    return { enabled: false, bridgeUrl: DEFAULT_DISCORD_BRIDGE_URL };
  }
}

export function saveDiscordRpcConfig(next: DiscordRpcConfig): void {
  const normalized: DiscordRpcConfig = {
    enabled: Boolean(next.enabled),
    bridgeUrl: normalizeDiscordBridgeUrl(next.bridgeUrl),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Abaikan jika storage tidak tersedia
  }
  try {
    window.dispatchEvent(new Event(DISCORD_RPC_CONFIG_EVENT));
  } catch {
    // Abaikan
  }
}

export function resolvePublicCoverUrl(coverUrl?: string | null): string | null {
  if (!coverUrl) return null;
  const trimmed = coverUrl.trim();
  if (!trimmed) return null;
  if (/^(data:|blob:)/i.test(trimmed)) return null;
  if (/^https:\/\/\S+$/i.test(trimmed)) {
    return trimmed.length <= 256 ? trimmed : null;
  }
  if (/^\/?covers\/\S+$/i.test(trimmed)) {
    const resolved = `${PUBLIC_SITE_ORIGIN}/${trimmed.replace(/^\/+/, '')}`;
    return resolved.length <= 256 ? resolved : null;
  }
  return null;
}

export async function checkDiscordBridgeHealth(
  bridgeUrl: string,
  timeoutMs = 2500
): Promise<DiscordBridgeHealth> {
  const base = normalizeDiscordBridgeUrl(bridgeUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/health`, {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        reachable: false,
        discordConnected: false,
        discordUser: null,
        bridgeUrl: base,
      };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      discordConnected?: boolean;
      discordUser?: string | null;
    };
    return {
      reachable: Boolean(data?.ok !== false),
      discordConnected: Boolean(data?.discordConnected),
      discordUser:
        typeof data?.discordUser === 'string' && data.discordUser.trim()
          ? data.discordUser.trim()
          : null,
      bridgeUrl: base,
    };
  } catch {
    return {
      reachable: false,
      discordConnected: false,
      discordUser: null,
      bridgeUrl: base,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function sendDiscordPresence(
  bridgeUrl: string,
  payload: DiscordPresenceUpdate,
  timeoutMs = 3000
): Promise<{ ok: boolean; discordConnected: boolean }> {
  const base = normalizeDiscordBridgeUrl(bridgeUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, discordConnected: false };
    }
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      discordConnected?: boolean;
    } | null;
    return {
      ok: data?.ok !== false,
      discordConnected: Boolean(data?.discordConnected),
    };
  } catch {
    return { ok: false, discordConnected: false };
  } finally {
    window.clearTimeout(timer);
  }
}

export function clearDiscordPresence(
  bridgeUrl: string,
  options?: { keepalive?: boolean }
): void {
  const base = normalizeDiscordBridgeUrl(bridgeUrl);
  const url = `${base}/clear`;

  if (options?.keepalive) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob(['{}'], { type: 'text/plain' });
        if (navigator.sendBeacon(url, blob)) return;
      }
    } catch {
      // Fallback ke fetch keepalive
    }
  }

  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{}',
      keepalive: Boolean(options?.keepalive),
    }).catch(() => {
      // Fail silently jika bridge lokal tidak aktif
    });
  } catch {
    // Fail silently
  }
}
