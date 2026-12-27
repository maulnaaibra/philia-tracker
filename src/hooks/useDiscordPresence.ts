import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DISCORD_APP_ID,
  DISCORD_GATEWAY_CONFIG_EVENT,
  DiscordGatewayRpcClient,
  loadDiscordGatewayConfig,
  saveDiscordGatewayConfig,
  type DiscordGatewayConfig,
  type DiscordGatewayStatus,
} from '../lib/discordGatewayRpc';

export interface DiscordReadingPayloadInput {
  active: boolean;
  bookTitle: string;
  isPaused: boolean;
  getSessionActiveSec: () => number;
  chapterIndex?: number;
  totalChapters?: number;
  coverUrl?: string | null;
}

function formatStateLabel(
  isPaused: boolean,
  chapterIndex?: number,
  totalChapters?: number
): string {
  const mode = isPaused ? 'Paused' : 'Reading';
  if (
    typeof totalChapters === 'number' &&
    totalChapters > 1 &&
    typeof chapterIndex === 'number' &&
    chapterIndex >= 0
  ) {
    return `Bab ${chapterIndex + 1}/${totalChapters} · ${mode}`;
  }
  return mode;
}

function truncateTitle(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return 'Philia Reader';
  return trimmed.length > 128 ? `${trimmed.slice(0, 127)}…` : trimmed;
}

export function useDiscordPresence(input: DiscordReadingPayloadInput) {
  const [config, setConfig] = useState<DiscordGatewayConfig>(
    loadDiscordGatewayConfig
  );
  const [status, setStatus] = useState<DiscordGatewayStatus>(() => {
    const initial = loadDiscordGatewayConfig();
    if (!initial.enabled) return 'disabled';
    return initial.token ? 'disconnected' : 'disconnected';
  });
  const [username, setUsername] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  );
  const [reconnectTick, setReconnectTick] = useState(0);

  const clientRef = useRef<DiscordGatewayRpcClient | null>(null);
  const activeStartMsRef = useRef<number | null>(null);
  const prevBookTitleRef = useRef('');
  const prevPausedRef = useRef<boolean | null>(null);
  const getSessionActiveSecRef = useRef(input.getSessionActiveSec);

  useEffect(() => {
    getSessionActiveSecRef.current = input.getSessionActiveSec;
  });

  // Sync config changes made in /settings or another browser tab
  useEffect(() => {
    const syncConfig = () => {
      const next = loadDiscordGatewayConfig();
      setConfig((prev) =>
        prev.enabled === next.enabled && prev.token === next.token ? prev : next
      );
    };
    window.addEventListener(DISCORD_GATEWAY_CONFIG_EVENT, syncConfig);
    window.addEventListener('storage', syncConfig);
    return () => {
      window.removeEventListener(DISCORD_GATEWAY_CONFIG_EVENT, syncConfig);
      window.removeEventListener('storage', syncConfig);
    };
  }, []);

  // Track browser tab visibility -> switch to Paused when hidden
  useEffect(() => {
    const onVisibility = () => {
      setTabHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Manage Gateway WebSocket lifecycle
  useEffect(() => {
    if (!config.enabled || !config.token.trim() || !input.active) {
      clientRef.current?.clearAndDisconnect(
        config.enabled ? 'disconnected' : 'disabled'
      );
      clientRef.current = null;
      activeStartMsRef.current = null;
      prevBookTitleRef.current = '';
      prevPausedRef.current = null;
      setStatus(config.enabled ? 'disconnected' : 'disabled');
      setUsername(null);
      setErrorMessage(null);
      return;
    }

    const client = new DiscordGatewayRpcClient((nextState) => {
      setStatus(nextState.status);
      setUsername(nextState.username);
      setErrorMessage(nextState.errorMessage);
    });
    clientRef.current = client;
    client.connect(config.token);

    const handlePageExit = () => {
      client.clearAndDisconnect('disconnected');
    };
    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);

    return () => {
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
      client.clearAndDisconnect('disconnected');
      if (clientRef.current === client) {
        clientRef.current = null;
      }
      activeStartMsRef.current = null;
      prevBookTitleRef.current = '';
      prevPausedRef.current = null;
    };
  }, [config.enabled, config.token, input.active, reconnectTick]);

  // Push presence updates (immediate on book open/change & pause/resume; rate-limited on chapter change)
  useEffect(() => {
    const client = clientRef.current;
    if (!client || !config.enabled || !config.token.trim() || !input.active) {
      return;
    }
    const effectivePaused = Boolean(input.isPaused || tabHidden);
    const details = truncateTitle(input.bookTitle);
    const bookChanged = prevBookTitleRef.current !== details;
    const pauseChanged =
      prevPausedRef.current !== null && prevPausedRef.current !== effectivePaused;

    prevBookTitleRef.current = details;
    prevPausedRef.current = effectivePaused;

    if (effectivePaused) {
      activeStartMsRef.current = null;
    } else if (activeStartMsRef.current === null || bookChanged || pauseChanged) {
      const elapsedSec = Math.max(0, getSessionActiveSecRef.current());
      activeStartMsRef.current = Math.floor(Date.now() - elapsedSec * 1000);
    }

    client.updatePresence(
      {
        details,
        state: formatStateLabel(
          effectivePaused,
          input.chapterIndex,
          input.totalChapters
        ),
        isPaused: effectivePaused,
        startTimestamp: effectivePaused ? null : activeStartMsRef.current,
        coverUrl: input.coverUrl ?? null,
      },
      { immediate: bookChanged || pauseChanged }
    );
  }, [
    config.enabled,
    config.token,
    input.active,
    input.bookTitle,
    input.isPaused,
    input.chapterIndex,
    input.totalChapters,
    input.coverUrl,
    tabHidden,
    reconnectTick,
  ]);

  const setEnabled = useCallback((enabled: boolean) => {
    setConfig((prev) => {
      const next: DiscordGatewayConfig = { ...prev, enabled };
      saveDiscordGatewayConfig(next);
      return next;
    });
  }, []);

  const reconnectNow = useCallback(() => {
    setReconnectTick((t) => t + 1);
  }, []);

  const clearNow = useCallback(() => {
    activeStartMsRef.current = null;
    prevBookTitleRef.current = '';
    prevPausedRef.current = null;
    clientRef.current?.clearAndDisconnect('disconnected');
  }, []);

  const hasToken = Boolean(config.token.trim());
  const effectiveStatus: DiscordGatewayStatus = !config.enabled
    ? 'disabled'
    : !hasToken || !input.active
      ? 'disconnected'
      : status;

  return {
    config,
    status: effectiveStatus,
    username,
    errorMessage,
    appIdConfigured: Boolean(DISCORD_APP_ID),
    hasToken,
    setEnabled,
    reconnectNow,
    clearNow,
  };
}
