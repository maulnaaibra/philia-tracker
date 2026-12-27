import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_DISCORD_BRIDGE_URL,
  DEFAULT_DISCORD_LOGO_ASSET_KEY,
  DISCORD_RPC_CONFIG_EVENT,
  checkDiscordBridgeHealth,
  clearDiscordPresence,
  loadDiscordRpcConfig,
  normalizeDiscordBridgeUrl,
  resolvePublicCoverUrl,
  saveDiscordRpcConfig,
  sendDiscordPresence,
  type DiscordPresenceUpdate,
  type DiscordRpcConfig,
} from '../lib/discordRpcClient';

export { DEFAULT_DISCORD_BRIDGE_URL, DEFAULT_DISCORD_LOGO_ASSET_KEY };
export const DEFAULT_DISCORD_WS_URL = DEFAULT_DISCORD_BRIDGE_URL;

const HEARTBEAT_INTERVAL_MS = 15000;

export type DiscordPresenceStatus =
  | 'disabled'
  | 'connecting'
  | 'connected'
  | 'disconnected';

export type DiscordPresenceConfig = DiscordRpcConfig;

export interface DiscordReadingPayloadInput {
  active: boolean;
  bookTitle: string;
  isPaused: boolean;
  getSessionActiveSec: () => number;
  chapterIndex?: number;
  totalChapters?: number;
  coverUrl?: string | null;
}

export function loadDiscordPresenceConfig(): DiscordPresenceConfig {
  return loadDiscordRpcConfig();
}

export function saveDiscordPresenceConfig(next: DiscordPresenceConfig): void {
  saveDiscordRpcConfig(next);
}

function truncateText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (!trimmed) return 'Philia Reader';
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

export function useDiscordPresence(input: DiscordReadingPayloadInput) {
  const [config, setConfig] = useState<DiscordPresenceConfig>(
    loadDiscordRpcConfig
  );
  const [status, setStatus] = useState<DiscordPresenceStatus>(() =>
    loadDiscordRpcConfig().enabled ? 'disconnected' : 'disabled'
  );
  const [discordConnected, setDiscordConnected] = useState(false);
  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const [reconnectTick, setReconnectTick] = useState(0);

  const debounceTimerRef = useRef<number | null>(null);
  const activeStartMsRef = useRef<number | null>(null);
  const prevBookTitleRef = useRef('');
  const mountedRef = useRef(true);
  const lastClearedForRef = useRef(false);

  const getSessionActiveSecRef = useRef(input.getSessionActiveSec);
  const latestInputRef = useRef(input);
  const latestTabHiddenRef = useRef(tabHidden);
  const latestConfigRef = useRef(config);

  useEffect(() => {
    getSessionActiveSecRef.current = input.getSessionActiveSec;
    latestInputRef.current = input;
    latestTabHiddenRef.current = tabHidden;
    latestConfigRef.current = config;
  });

  // Sync config if toggled from /settings or another tab
  useEffect(() => {
    const syncConfig = () => {
      const next = loadDiscordRpcConfig();
      setConfig((prev) =>
        prev.enabled === next.enabled && prev.bridgeUrl === next.bridgeUrl
          ? prev
          : next
      );
    };
    window.addEventListener(DISCORD_RPC_CONFIG_EVENT, syncConfig);
    window.addEventListener('storage', syncConfig);
    return () => {
      window.removeEventListener(DISCORD_RPC_CONFIG_EVENT, syncConfig);
      window.removeEventListener('storage', syncConfig);
    };
  }, []);

  // Track tab visibility -> pause timer when user switches away from tab
  useEffect(() => {
    const onVisibility = () => {
      setTabHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const buildPayload = useCallback((): DiscordPresenceUpdate => {
    const cur = latestInputRef.current;
    const effectivePaused = Boolean(cur.isPaused || latestTabHiddenRef.current);
    const details = truncateText(cur.bookTitle, 128);
    const modeLabel = effectivePaused ? 'Paused' : 'Reading';
    const hasChapterInfo =
      typeof cur.totalChapters === 'number' &&
      cur.totalChapters > 1 &&
      typeof cur.chapterIndex === 'number' &&
      cur.chapterIndex >= 0;
    const state = hasChapterInfo
      ? `Bab ${(cur.chapterIndex ?? 0) + 1}/${cur.totalChapters} · ${modeLabel}`
      : modeLabel;

    const bookChanged = prevBookTitleRef.current !== details;
    prevBookTitleRef.current = details;

    if (effectivePaused) {
      activeStartMsRef.current = null;
    } else if (activeStartMsRef.current === null || bookChanged) {
      const elapsedSec = Math.max(0, getSessionActiveSecRef.current());
      activeStartMsRef.current = Math.floor(Date.now() - elapsedSec * 1000);
    }

    return {
      appName: 'Philia Reader',
      details,
      state,
      coverUrl: resolvePublicCoverUrl(cur.coverUrl),
      startTimestamp: effectivePaused ? null : activeStartMsRef.current,
      largeImageKey: DEFAULT_DISCORD_LOGO_ASSET_KEY,
      smallImageKey: DEFAULT_DISCORD_LOGO_ASSET_KEY,
    };
  }, []);

  const pushPresence = useCallback(async () => {
    const cfg = latestConfigRef.current;
    if (!cfg.enabled || !latestInputRef.current.active) return;
    lastClearedForRef.current = false;
    const payload = buildPayload();
    const result = await sendDiscordPresence(cfg.bridgeUrl, payload);
    if (!mountedRef.current) return;
    if (result.ok) {
      setStatus('connected');
      setDiscordConnected(result.discordConnected);
    } else {
      setStatus('disconnected');
      setDiscordConnected(false);
    }
  }, [buildPayload]);

  // Initial connect + 15s heartbeat + clear on disable/unmount/tab close
  useEffect(() => {
    mountedRef.current = true;

    if (!config.enabled || !input.active) {
      if (!lastClearedForRef.current) {
        clearDiscordPresence(config.bridgeUrl);
        lastClearedForRef.current = true;
      }
      setDiscordConnected(false);
      setStatus(config.enabled ? 'disconnected' : 'disabled');
      activeStartMsRef.current = null;
      return;
    }

    let cancelled = false;
    lastClearedForRef.current = false;
    setStatus('connecting');

    void (async () => {
      const health = await checkDiscordBridgeHealth(config.bridgeUrl);
      if (cancelled || !mountedRef.current) return;
      if (!health.reachable) {
        setStatus('disconnected');
        setDiscordConnected(false);
        return;
      }
      setStatus('connected');
      setDiscordConnected(health.discordConnected);
      await pushPresence();
    })();

    const heartbeatTimer = window.setInterval(() => {
      if (cancelled || !mountedRef.current) return;
      void pushPresence();
    }, HEARTBEAT_INTERVAL_MS);

    const handlePageExit = () => {
      clearDiscordPresence(config.bridgeUrl, { keepalive: true });
      lastClearedForRef.current = true;
    };

    window.addEventListener('beforeunload', handlePageExit);
    window.addEventListener('pagehide', handlePageExit);

    return () => {
      cancelled = true;
      mountedRef.current = false;
      window.clearInterval(heartbeatTimer);
      window.removeEventListener('beforeunload', handlePageExit);
      window.removeEventListener('pagehide', handlePageExit);
      if (!lastClearedForRef.current) {
        clearDiscordPresence(config.bridgeUrl, { keepalive: true });
        lastClearedForRef.current = true;
      }
      activeStartMsRef.current = null;
    };
  }, [config.enabled, config.bridgeUrl, input.active, reconnectTick, pushPresence]);

  // Push immediate updates when book, chapter, cover, pause, or tab visibility changes
  useEffect(() => {
    if (!config.enabled || !input.active) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const delay = tabHidden ? 0 : 200;
    if (delay === 0) {
      void pushPresence();
      return;
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void pushPresence();
    }, delay);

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
    tabHidden,
    pushPresence,
  ]);

  const setEnabled = useCallback((enabled: boolean) => {
    setConfig((prev) => {
      const next: DiscordPresenceConfig = { ...prev, enabled };
      saveDiscordRpcConfig(next);
      return next;
    });
  }, []);

  const setBridgeUrl = useCallback((rawUrl: string) => {
    const normalized = normalizeDiscordBridgeUrl(rawUrl);
    setConfig((prev) => {
      const next: DiscordPresenceConfig = { ...prev, bridgeUrl: normalized };
      saveDiscordRpcConfig(next);
      return next;
    });
  }, []);

  const reconnectNow = useCallback(() => {
    setReconnectTick((t) => t + 1);
  }, []);

  const clearNow = useCallback(() => {
    lastClearedForRef.current = true;
    activeStartMsRef.current = null;
    clearDiscordPresence(latestConfigRef.current.bridgeUrl, { keepalive: true });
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
    setBridgeUrl,
    setWsUrl: setBridgeUrl,
    reconnectNow,
    clearNow,
  };
}
