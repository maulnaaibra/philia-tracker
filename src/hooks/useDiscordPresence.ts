import { useCallback, useEffect, useRef, useState } from 'react';

export const DEFAULT_DISCORD_WS_URL = 'ws://127.0.0.1:64630';
const STORAGE_KEY = 'philia_discord_rpc_v1';
const DEFAULT_ASSET_KEY = 'philia-reader-logo';
const RECONNECT_BACKOFF_MS = [8000, 16000, 32000, 60000] as const;

export type DiscordPresenceStatus =
  | 'disabled'
  | 'connecting'
  | 'connected'
  | 'disconnected';

export interface DiscordPresenceConfig {
  enabled: boolean;
  wsUrl: string;
}

export interface DiscordReadingPayloadInput {
  active: boolean;
  bookTitle: string;
  isPaused: boolean;
  getSessionActiveSec: () => number;
  chapterIndex?: number;
  totalChapters?: number;
  coverUrl?: string | null;
}

interface DiscordPresencePayload {
  type: 'presence';
  appName: 'Philia Reader';
  details: string;
  state: string;
  coverUrl: string | null;
  startTimestamp: number | null;
  largeImageKey: string;
  smallImageKey: string;
}

export function normalizeDiscordWsUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_DISCORD_WS_URL;
  try {
    const parsed = new URL(trimmed);
    const isLocalWs =
      parsed.protocol === 'ws:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
    const isSecureWs = parsed.protocol === 'wss:';
    if (!isLocalWs && !isSecureWs) return DEFAULT_DISCORD_WS_URL;
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return DEFAULT_DISCORD_WS_URL;
  }
}

export function loadDiscordPresenceConfig(): DiscordPresenceConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { enabled: false, wsUrl: DEFAULT_DISCORD_WS_URL };
    }
    const parsed = JSON.parse(raw) as Partial<DiscordPresenceConfig>;
    return {
      enabled: Boolean(parsed.enabled),
      wsUrl: normalizeDiscordWsUrl(
        typeof parsed.wsUrl === 'string' ? parsed.wsUrl : DEFAULT_DISCORD_WS_URL
      ),
    };
  } catch {
    return { enabled: false, wsUrl: DEFAULT_DISCORD_WS_URL };
  }
}

export function saveDiscordPresenceConfig(next: DiscordPresenceConfig): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        enabled: Boolean(next.enabled),
        wsUrl: normalizeDiscordWsUrl(next.wsUrl),
      })
    );
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

function sanitizeCoverUrl(coverUrl?: string | null): string | null {
  if (!coverUrl) return null;
  const trimmed = coverUrl.trim();
  if (!trimmed || trimmed.length > 256) return null;
  return /^https?:\/\/\S+$/i.test(trimmed) ? trimmed : null;
}

function truncateText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (!trimmed) return 'Philia Reader';
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

export function useDiscordPresence(input: DiscordReadingPayloadInput) {
  const [config, setConfig] = useState<DiscordPresenceConfig>(
    loadDiscordPresenceConfig
  );
  const [status, setStatus] = useState<DiscordPresenceStatus>(() =>
    loadDiscordPresenceConfig().enabled ? 'disconnected' : 'disabled'
  );
  const [discordConnected, setDiscordConnected] = useState(false);
  const [reconnectTick, setReconnectTick] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const backoffIdxRef = useRef(0);
  const lastSentSigRef = useRef('');
  const activeStartMsRef = useRef<number | null>(null);
  const prevBookTitleRef = useRef('');
  const unmountedRef = useRef(false);

  const getSessionActiveSecRef = useRef(input.getSessionActiveSec);
  const latestInputRef = useRef(input);

  useEffect(() => {
    getSessionActiveSecRef.current = input.getSessionActiveSec;
    latestInputRef.current = input;
  });

  const buildPresenceMessage = useCallback((): DiscordPresencePayload => {
    const cur = latestInputRef.current;
    const details = truncateText(cur.bookTitle, 128);
    const baseState = cur.isPaused ? 'Paused' : 'Reading';
    const hasChapterInfo =
      typeof cur.totalChapters === 'number' &&
      cur.totalChapters > 1 &&
      typeof cur.chapterIndex === 'number' &&
      cur.chapterIndex >= 0;
    const state = hasChapterInfo
      ? `${baseState} · Bab ${(cur.chapterIndex ?? 0) + 1}/${cur.totalChapters}`
      : baseState;

    const bookChanged = prevBookTitleRef.current !== details;
    prevBookTitleRef.current = details;

    if (cur.isPaused) {
      activeStartMsRef.current = null;
    } else if (activeStartMsRef.current === null || bookChanged) {
      const elapsedSec = Math.max(0, getSessionActiveSecRef.current());
      activeStartMsRef.current = Math.floor(Date.now() - elapsedSec * 1000);
    }

    return {
      type: 'presence',
      appName: 'Philia Reader',
      details,
      state,
      coverUrl: sanitizeCoverUrl(cur.coverUrl),
      startTimestamp: cur.isPaused ? null : activeStartMsRef.current,
      largeImageKey: DEFAULT_ASSET_KEY,
      smallImageKey: DEFAULT_ASSET_KEY,
    };
  }, []);

  const sendClearSafe = useCallback((socket: WebSocket | null) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(JSON.stringify({ type: 'clear' }));
    } catch {
      // Abaikan error saat menutup socket
    }
  }, []);

  const sendPresenceIfChanged = useCallback(
    (force = false) => {
      const socket = wsRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      if (!latestInputRef.current.active) return;

      const payload = buildPresenceMessage();
      const sig = JSON.stringify({
        details: payload.details,
        state: payload.state,
        coverUrl: payload.coverUrl,
        paused: payload.startTimestamp === null,
      });

      if (!force && sig === lastSentSigRef.current) return;
      lastSentSigRef.current = sig;
      try {
        socket.send(JSON.stringify(payload));
      } catch {
        // Abaikan error kirim sementara
      }
    },
    [buildPresenceMessage]
  );

  // Koneksi WebSocket dengan gentle exponential backoff (tanpa spam console)
  useEffect(() => {
    unmountedRef.current = false;

    const clearReconnectTimer = () => {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };

    const closeExistingSocket = (sendClear: boolean) => {
      const cur = wsRef.current;
      wsRef.current = null;
      if (!cur) return;
      cur.onopen = null;
      cur.onmessage = null;
      cur.onerror = null;
      cur.onclose = null;
      if (sendClear) sendClearSafe(cur);
      try {
        cur.close(1000);
      } catch {
        // Abaikan
      }
    };

    if (!config.enabled || !input.active) {
      clearReconnectTimer();
      closeExistingSocket(true);
      lastSentSigRef.current = '';
      activeStartMsRef.current = null;
      return;
    }

    const wsUrl = normalizeDiscordWsUrl(config.wsUrl);
    backoffIdxRef.current = 0;

    const scheduleReconnect = () => {
      clearReconnectTimer();
      if (unmountedRef.current) return;
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      const delay =
        RECONNECT_BACKOFF_MS[
          Math.min(backoffIdxRef.current, RECONNECT_BACKOFF_MS.length - 1)
        ];
      backoffIdxRef.current = Math.min(
        backoffIdxRef.current + 1,
        RECONNECT_BACKOFF_MS.length - 1
      );
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        if (!unmountedRef.current) connect();
      }, delay);
    };

    const connect = () => {
      if (unmountedRef.current) return;
      closeExistingSocket(false);
      setStatus('connecting');
      setDiscordConnected(false);

      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        setStatus('disconnected');
        scheduleReconnect();
        return;
      }

      wsRef.current = socket;

      socket.onopen = () => {
        if (wsRef.current !== socket || unmountedRef.current) return;
        backoffIdxRef.current = 0;
        lastSentSigRef.current = '';
        setStatus('connected');
        sendPresenceIfChanged(true);
      };

      socket.onmessage = (event) => {
        if (wsRef.current !== socket || unmountedRef.current) return;
        try {
          const data = JSON.parse(String(event.data)) as {
            type?: string;
            discordConnected?: boolean;
          };
          if (data.type === 'status') {
            setDiscordConnected(Boolean(data.discordConnected));
          }
        } catch {
          // Abaikan pesan yang tidak dikenali
        }
      };

      socket.onerror = () => {
        // Sengaja sunyi agar tidak spam error console saat bridge lokal tidak aktif
      };

      socket.onclose = () => {
        if (wsRef.current !== socket) return;
        wsRef.current = null;
        lastSentSigRef.current = '';
        if (unmountedRef.current) return;
        setDiscordConnected(false);
        setStatus('disconnected');
        scheduleReconnect();
      };
    };

    const handlePageHide = () => {
      sendClearSafe(wsRef.current);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !wsRef.current) {
        backoffIdxRef.current = 0;
        connect();
      }
    };

    window.addEventListener('beforeunload', handlePageHide);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    connect();

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('beforeunload', handlePageHide);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearReconnectTimer();
      closeExistingSocket(true);
      lastSentSigRef.current = '';
      activeStartMsRef.current = null;
    };
  }, [
    config.enabled,
    config.wsUrl,
    input.active,
    reconnectTick,
    sendClearSafe,
    sendPresenceIfChanged,
  ]);

  // Kirim pembaruan payload saat buku, status jeda, bab, atau cover berubah
  useEffect(() => {
    if (!config.enabled || !input.active) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      sendPresenceIfChanged(false);
    }, 250);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [
    config.enabled,
    input.active,
    input.bookTitle,
    input.isPaused,
    input.chapterIndex,
    input.totalChapters,
    input.coverUrl,
    sendPresenceIfChanged,
  ]);

  const setEnabled = useCallback((enabled: boolean) => {
    setConfig((prev) => {
      const next: DiscordPresenceConfig = { ...prev, enabled };
      saveDiscordPresenceConfig(next);
      return next;
    });
  }, []);

  const setWsUrl = useCallback((rawUrl: string) => {
    const normalized = normalizeDiscordWsUrl(rawUrl);
    setConfig((prev) => {
      const next: DiscordPresenceConfig = { ...prev, wsUrl: normalized };
      saveDiscordPresenceConfig(next);
      return next;
    });
  }, []);

  const reconnectNow = useCallback(() => {
    backoffIdxRef.current = 0;
    setReconnectTick((t) => t + 1);
  }, []);

  const effectiveStatus: DiscordPresenceStatus = !config.enabled
    ? 'disabled'
    : !input.active
      ? 'disconnected'
      : status;
  const effectiveDiscordConnected =
    config.enabled && input.active && discordConnected;

  return {
    config,
    status: effectiveStatus,
    discordConnected: effectiveDiscordConnected,
    setEnabled,
    setWsUrl,
    reconnectNow,
  };
}
