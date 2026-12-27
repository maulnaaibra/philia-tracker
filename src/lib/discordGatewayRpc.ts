export const DISCORD_GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';
export const DEFAULT_DISCORD_APP_ID = '1577000048607105204';
export const DEFAULT_DISCORD_LOGO_ASSET_ID = '1586750966890234121';
export const DISCORD_APP_ID = (
  import.meta.env.VITE_DISCORD_APP_ID || DEFAULT_DISCORD_APP_ID
).trim();
export const DISCORD_LOGO_ASSET_ID = (
  import.meta.env.VITE_DISCORD_LOGO_ASSET_ID || DEFAULT_DISCORD_LOGO_ASSET_ID
).trim();
export const DISCORD_GATEWAY_CONFIG_EVENT =
  'philia:discord-gateway-config-changed';

const STORAGE_KEY = 'philia_discord_gateway_rpc_v1';
const PUBLIC_SITE_ORIGIN = 'https://philiatracker.my.id';
const PRESENCE_RATE_LIMIT_MS = 12000;
const RECONNECT_BACKOFF_MS = [5000, 15000, 30000] as const;
const MAX_RECONNECT_ATTEMPTS = RECONNECT_BACKOFF_MS.length;
const EXT_SOURCE = 'philia-extension';
const WEB_SOURCE = 'philia-tracker-web';
const EXT_TIMEOUT_MS = 2500;

export type DiscordGatewayStatus =
  | 'disabled'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'invalid_token';

export interface DiscordGatewayConfig {
  enabled: boolean;
  token: string;
}

export interface DiscordGatewayState {
  status: DiscordGatewayStatus;
  username: string | null;
  errorMessage: string | null;
}

export interface DiscordGatewayActivityInput {
  details: string;
  state: string;
  isPaused: boolean;
  startTimestamp: number | null;
  coverUrl?: string | null;
}

interface DiscordActivityPayload {
  name: 'Philia Reader';
  type: 0;
  application_id?: string;
  details: string;
  state: string;
  timestamps?: { start: number };
  assets?: {
    large_image: string;
    large_text: string;
    small_image?: string;
    small_text?: string;
  };
}

const externalAssetCache = new Map<string, string | null>();
let extReqSeq = 0;

function truncateText(text: string, maxLen: number, fallback: string): string {
  const trimmed = text.trim();
  if (!trimmed) return fallback;
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

export function loadDiscordGatewayConfig(): DiscordGatewayConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: false, token: '' };
    const parsed = JSON.parse(raw) as { enabled?: unknown; token?: unknown };
    return {
      enabled: Boolean(parsed.enabled),
      token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
    };
  } catch {
    return { enabled: false, token: '' };
  }
}

export function saveDiscordGatewayConfig(next: DiscordGatewayConfig): void {
  const payload: DiscordGatewayConfig = {
    enabled: Boolean(next.enabled),
    token: typeof next.token === 'string' ? next.token.trim() : '',
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Abaikan jika storage tidak tersedia
  }
  try {
    window.dispatchEvent(new Event(DISCORD_GATEWAY_CONFIG_EVENT));
  } catch {
    // Abaikan
  }
}

export function clearDiscordGatewayToken(): void {
  saveDiscordGatewayConfig({ enabled: false, token: '' });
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

export function resolveExternalAssetViaExtension(
  coverUrl: string,
  appId: string,
  token: string
): Promise<string | null> {
  if (typeof window === 'undefined' || !coverUrl || !appId || !token) {
    return Promise.resolve(null);
  }
  const cacheKey = `${appId}|${coverUrl}`;
  if (externalAssetCache.has(cacheKey)) {
    return Promise.resolve(externalAssetCache.get(cacheKey) ?? null);
  }

  return new Promise((resolve) => {
    const id = `dgw-${++extReqSeq}-${Date.now()}`;
    let settled = false;

    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      externalAssetCache.set(cacheKey, value);
      if (externalAssetCache.size > 200) {
        const oldest = externalAssetCache.keys().next().value;
        if (oldest !== undefined) externalAssetCache.delete(oldest);
      }
      resolve(value);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as {
        source?: string;
        kind?: string;
        id?: string;
        ok?: boolean;
        externalAsset?: string | null;
      } | null;
      if (
        !data ||
        data.source !== EXT_SOURCE ||
        data.kind !== 'discord-external-asset-response' ||
        data.id !== id
      ) {
        return;
      }
      const asset =
        data.ok && typeof data.externalAsset === 'string' && data.externalAsset.trim()
          ? data.externalAsset.trim()
          : null;
      finish(asset);
    };

    const timer = window.setTimeout(() => finish(null), EXT_TIMEOUT_MS);
    window.addEventListener('message', onMessage);

    try {
      window.postMessage(
        {
          source: WEB_SOURCE,
          kind: 'discord-external-asset',
          id,
          appId,
          url: coverUrl,
          token,
        },
        window.location.origin
      );
    } catch {
      finish(null);
    }
  });
}

function isFatalAuthCloseCode(code: number): boolean {
  return code === 4004 || (code >= 4010 && code <= 4014);
}

export class DiscordGatewayRpcClient {
  private ws: WebSocket | null = null;
  private token = '';
  private heartbeatTimer: number | null = null;
  private heartbeatJitterTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private rateLimitTimer: number | null = null;
  private lastSequence: number | null = null;
  private reconnectAttempts = 0;
  private stopped = true;
  private ready = false;
  private lastPresenceSentAt = 0;
  private pendingActivity: DiscordGatewayActivityInput | null = null;
  private lastSentSignature = '';
  private onStateChange: (state: DiscordGatewayState) => void;
  private state: DiscordGatewayState = {
    status: 'disabled',
    username: null,
    errorMessage: null,
  };

  constructor(onStateChange: (state: DiscordGatewayState) => void) {
    this.onStateChange = onStateChange;
  }

  private emit(partial: Partial<DiscordGatewayState>) {
    this.state = { ...this.state, ...partial };
    this.onStateChange(this.state);
  }

  private clearHeartbeatTimers() {
    if (this.heartbeatJitterTimer !== null) {
      window.clearTimeout(this.heartbeatJitterTimer);
      this.heartbeatJitterTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearRateLimitTimer() {
    if (this.rateLimitTimer !== null) {
      window.clearTimeout(this.rateLimitTimer);
      this.rateLimitTimer = null;
    }
  }

  private sendJson(payload: unknown): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private startHeartbeat(intervalMs: number) {
    this.clearHeartbeatTimers();
    const safeInterval = Math.max(5000, intervalMs || 41250);
    const jitter = Math.floor(safeInterval * (0.25 + Math.random() * 0.5));
    this.heartbeatJitterTimer = window.setTimeout(() => {
      this.heartbeatJitterTimer = null;
      this.sendJson({ op: 1, d: this.lastSequence });
      this.heartbeatTimer = window.setInterval(() => {
        this.sendJson({ op: 1, d: this.lastSequence });
      }, safeInterval);
    }, jitter);
  }

  private sendIdentify() {
    if (!this.token) return;
    this.sendJson({
      op: 2,
      d: {
        token: this.token,
        capabilities: 0,
        properties: {
          os: 'Windows',
          browser: 'Chrome',
          device: '',
        },
        presence: {
          status: 'online',
          since: 0,
          activities: [],
          afk: false,
        },
      },
    });
  }

  public connect(rawToken: string) {
    const cleanToken = rawToken.trim();
    if (!cleanToken) {
      this.clearAndDisconnect('disabled');
      return;
    }

    this.stopSocketOnly();
    this.token = cleanToken;
    this.stopped = false;
    this.ready = false;
    this.lastSequence = null;
    this.reconnectAttempts = 0;
    this.lastSentSignature = '';
    this.openSocket();
  }

  private openSocket() {
    if (this.stopped || !this.token) return;
    this.clearReconnectTimer();
    this.clearHeartbeatTimers();
    this.emit({ status: 'connecting', errorMessage: null });

    let socket: WebSocket;
    try {
      socket = new WebSocket(DISCORD_GATEWAY_URL);
    } catch {
      this.handleUnexpectedClose(0);
      return;
    }
    this.ws = socket;

    socket.onmessage = (event) => {
      if (this.ws !== socket || this.stopped) return;
      let msg: {
        op?: number;
        t?: string | null;
        s?: number | null;
        d?: Record<string, unknown>;
      };
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (typeof msg.s === 'number') {
        this.lastSequence = msg.s;
      }

      if (msg.op === 10) {
        const interval =
          typeof msg.d?.heartbeat_interval === 'number'
            ? msg.d.heartbeat_interval
            : 41250;
        this.startHeartbeat(interval);
        this.sendIdentify();
        return;
      }

      if (msg.op === 1) {
        this.sendJson({ op: 1, d: this.lastSequence });
        return;
      }

      if (msg.op === 0 && msg.t === 'READY') {
        const userObj = msg.d?.user as
          | { global_name?: string | null; username?: string | null }
          | undefined;
        const username =
          (typeof userObj?.global_name === 'string' && userObj.global_name.trim()) ||
          (typeof userObj?.username === 'string' && userObj.username.trim()) ||
          null;
        this.ready = true;
        this.reconnectAttempts = 0;
        this.lastSentSignature = '';
        this.emit({ status: 'connected', username, errorMessage: null });
        if (this.pendingActivity) {
          void this.dispatchPresence(this.pendingActivity, true);
        }
      }
    };

    socket.onerror = () => {
      // Penanganan error dilakukan di onclose (sunyi agar tidak spam console)
    };

    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.ready = false;
      this.clearHeartbeatTimers();
      this.clearRateLimitTimer();

      if (this.stopped || event.code === 1000) {
        return;
      }

      if (isFatalAuthCloseCode(event.code)) {
        // Perlindungan akun: hentikan seluruh reconnect pada error auth 4004 / 4010-4014
        this.stopped = true;
        this.token = '';
        this.emit({
          status: 'invalid_token',
          username: null,
          errorMessage: 'Token tidak valid / kedaluwarsa',
        });
        return;
      }

      this.handleUnexpectedClose(event.code);
    };
  }

  private handleUnexpectedClose(_code: number) {
    if (this.stopped) return;
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.emit({
        status: 'disconnected',
        username: null,
        errorMessage: 'Koneksi ke Discord Gateway terputus',
      });
      return;
    }
    const delay =
      RECONNECT_BACKOFF_MS[
        Math.min(this.reconnectAttempts, RECONNECT_BACKOFF_MS.length - 1)
      ];
    this.reconnectAttempts += 1;
    this.emit({ status: 'disconnected', errorMessage: null });
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  public updatePresence(
    input: DiscordGatewayActivityInput,
    options?: { immediate?: boolean }
  ) {
    this.pendingActivity = input;
    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return;
    }
    void this.dispatchPresence(input, Boolean(options?.immediate));
  }

  private async dispatchPresence(
    input: DiscordGatewayActivityInput,
    immediate: boolean
  ) {
    const now = Date.now();
    const elapsed = now - this.lastPresenceSentAt;
    if (!immediate && this.lastPresenceSentAt > 0 && elapsed < PRESENCE_RATE_LIMIT_MS) {
      this.clearRateLimitTimer();
      this.rateLimitTimer = window.setTimeout(() => {
        this.rateLimitTimer = null;
        if (this.pendingActivity && this.ready) {
          void this.dispatchPresence(this.pendingActivity, true);
        }
      }, PRESENCE_RATE_LIMIT_MS - elapsed);
      return;
    }

    this.clearRateLimitTimer();
    const details = truncateText(input.details, 128, 'Philia Reader');
    const state = truncateText(
      input.state,
      128,
      input.isPaused ? 'Paused' : 'Reading'
    );
    const sig = JSON.stringify({
      details,
      state,
      isPaused: input.isPaused,
      coverUrl: input.coverUrl || null,
      startTimestamp: input.isPaused ? null : input.startTimestamp,
    });
    if (!immediate && sig === this.lastSentSignature) return;

    const publicCover = resolvePublicCoverUrl(input.coverUrl);
    let externalAsset: string | null = null;
    if (publicCover && DISCORD_APP_ID && this.token) {
      externalAsset = await resolveExternalAssetViaExtension(
        publicCover,
        DISCORD_APP_ID,
        this.token
      );
    }

    // Pastikan socket masih siap setelah await
    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const activity: DiscordActivityPayload = {
      name: 'Philia Reader',
      type: 0,
      details,
      state,
    };
    if (DISCORD_APP_ID) {
      activity.application_id = DISCORD_APP_ID;
    }
    if (!input.isPaused && typeof input.startTimestamp === 'number' && input.startTimestamp > 0) {
      activity.timestamps = { start: Math.floor(input.startTimestamp) };
    }

    if (externalAsset) {
      activity.assets = {
        large_image: externalAsset,
        large_text: 'Philia Reader',
      };
      if (DISCORD_LOGO_ASSET_ID) {
        activity.assets.small_image = DISCORD_LOGO_ASSET_ID;
        activity.assets.small_text = 'Philia Reader';
      }
    } else if (DISCORD_LOGO_ASSET_ID) {
      activity.assets = {
        large_image: DISCORD_LOGO_ASSET_ID,
        large_text: 'Philia Reader',
      };
    }

    const sent = this.sendJson({
      op: 3,
      d: {
        since: input.isPaused ? Date.now() : 0,
        activities: [activity],
        status: 'online',
        afk: false,
      },
    });
    if (sent) {
      this.lastPresenceSentAt = Date.now();
      this.lastSentSignature = sig;
    }
  }

  private stopSocketOnly() {
    this.stopped = true;
    this.ready = false;
    this.clearReconnectTimer();
    this.clearHeartbeatTimers();
    this.clearRateLimitTimer();
    const cur = this.ws;
    this.ws = null;
    if (cur) {
      cur.onmessage = null;
      cur.onerror = null;
      cur.onclose = null;
      try {
        cur.close(1000);
      } catch {
        // Abaikan
      }
    }
  }

  public clearAndDisconnect(nextStatus: DiscordGatewayStatus = 'disabled') {
    this.stopped = true;
    this.ready = false;
    this.pendingActivity = null;
    this.lastSentSignature = '';
    this.clearReconnectTimer();
    this.clearHeartbeatTimers();
    this.clearRateLimitTimer();

    const cur = this.ws;
    this.ws = null;
    if (cur) {
      cur.onmessage = null;
      cur.onerror = null;
      cur.onclose = null;
      if (cur.readyState === WebSocket.OPEN) {
        try {
          cur.send(
            JSON.stringify({
              op: 3,
              d: {
                since: 0,
                activities: [],
                status: 'online',
                afk: false,
              },
            })
          );
        } catch {
          // Abaikan
        }
      }
      try {
        cur.close(1000);
      } catch {
        // Abaikan
      }
    }

    this.emit({
      status: nextStatus,
      username: null,
      errorMessage: null,
    });
  }
}

export function testDiscordGatewayToken(
  rawToken: string,
  timeoutMs = 9000
): Promise<{
  ok: boolean;
  username?: string | null;
  invalidToken?: boolean;
  error?: string;
}> {
  const cleanToken = rawToken.trim();
  if (!cleanToken) {
    return Promise.resolve({
      ok: false,
      invalidToken: true,
      error: 'Masukkan Discord User Token terlebih dahulu.',
    });
  }

  return new Promise((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    let jitterTimer: number | null = null;

    const cleanup = () => {
      if (jitterTimer !== null) {
        window.clearTimeout(jitterTimer);
        jitterTimer = null;
      }
      window.clearTimeout(timeoutTimer);
      if (ws) {
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
          ws.close(1000);
        } catch {
          // Abaikan
        }
        ws = null;
      }
    };

    const done = (result: {
      ok: boolean;
      username?: string | null;
      invalidToken?: boolean;
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const timeoutTimer = window.setTimeout(() => {
      done({
        ok: false,
        invalidToken: false,
        error: 'Timeout menghubungi Discord Gateway.',
      });
    }, timeoutMs);

    try {
      ws = new WebSocket(DISCORD_GATEWAY_URL);
    } catch {
      done({
        ok: false,
        invalidToken: false,
        error: 'Browser gagal membuka koneksi WebSocket ke Discord Gateway.',
      });
      return;
    }

    ws.onmessage = (event) => {
      let msg: {
        op?: number;
        t?: string | null;
        d?: Record<string, unknown>;
      };
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg.op === 10 && ws?.readyState === WebSocket.OPEN) {
        const interval =
          typeof msg.d?.heartbeat_interval === 'number'
            ? msg.d.heartbeat_interval
            : 41250;
        const jitter = Math.floor(interval * 0.25);
        jitterTimer = window.setTimeout(() => {
          jitterTimer = null;
          if (ws?.readyState === WebSocket.OPEN) {
            try {
              ws.send(JSON.stringify({ op: 1, d: null }));
            } catch {
              // Abaikan
            }
          }
        }, jitter);

        try {
          ws.send(
            JSON.stringify({
              op: 2,
              d: {
                token: cleanToken,
                capabilities: 0,
                properties: {
                  os: 'Windows',
                  browser: 'Chrome',
                  device: '',
                },
                presence: {
                  status: 'online',
                  since: 0,
                  activities: [],
                  afk: false,
                },
              },
            })
          );
        } catch {
          done({ ok: false, error: 'Gagal mengirim Identify ke Discord.' });
        }
        return;
      }

      if (msg.op === 0 && msg.t === 'READY') {
        const userObj = msg.d?.user as
          | { global_name?: string | null; username?: string | null }
          | undefined;
        const username =
          (typeof userObj?.global_name === 'string' && userObj.global_name.trim()) ||
          (typeof userObj?.username === 'string' && userObj.username.trim()) ||
          null;
        done({ ok: true, username });
      }
    };

    ws.onerror = () => {
      // Ditangani oleh onclose
    };

    ws.onclose = (event) => {
      if (isFatalAuthCloseCode(event.code)) {
        done({
          ok: false,
          invalidToken: true,
          error: 'Token tidak valid / kedaluwarsa',
        });
      } else {
        done({
          ok: false,
          invalidToken: false,
          error: `Koneksi tertutup (kode ${event.code || 'jaringan'}).`,
        });
      }
    };
  });
}
