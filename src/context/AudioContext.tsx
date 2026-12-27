import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AUDIO_CUSTOM_TRACKS_STORAGE_KEY,
  AUDIO_SETTINGS_STORAGE_KEY,
  AUDIO_TRACKS,
  DEFAULT_AUDIO_VOLUME,
  getCustomAudioTrack,
  parseYouTubeVideoId,
  resolveAudioTrackKey,
  type AudioTrackConfig,
  type CustomAudioTrack,
  type CustomAudioTrackMap,
} from '../config/audio';
import {
  formatYouTubeError,
  isIosBrowser,
  loadYouTubeIframeApi,
  YT_PLAYER_STATE,
  type YTPlayer,
} from '../lib/youtubeIframeApi';
import { useAuth } from './AuthContext';
import {
  AudioContext,
  type AudioContextValue,
  type AudioPlaybackStatus,
  type SetCustomTrackResult,
} from './audioContextStore';

interface StoredAudioSettings {
  volume: number;
  muted: boolean;
  enabled: boolean;
}

const DEFAULT_SETTINGS: StoredAudioSettings = {
  volume: DEFAULT_AUDIO_VOLUME,
  muted: false,
  enabled: false,
};

function readAudioSettings(): StoredAudioSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<StoredAudioSettings>;
    const rawVol = Number(parsed?.volume);
    const volume = Number.isFinite(rawVol)
      ? Math.min(100, Math.max(0, Math.round(rawVol)))
      : DEFAULT_AUDIO_VOLUME;
    return {
      volume,
      muted: Boolean(parsed?.muted),
      enabled: Boolean(parsed?.enabled),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function writeAudioSettings(settings: StoredAudioSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AUDIO_SETTINGS_STORAGE_KEY,
      JSON.stringify(settings)
    );
  } catch {
    // ignore storage quota / private mode errors
  }
}

function readCustomTracks(): CustomAudioTrackMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(AUDIO_CUSTOM_TRACKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: CustomAudioTrackMap = {};
    for (const key of Object.keys(AUDIO_TRACKS) as Array<
      keyof typeof AUDIO_TRACKS
    >) {
      const rec = parsed[key];
      if (!rec || typeof rec !== 'object') continue;
      const videoId = parseYouTubeVideoId(
        String((rec as Record<string, unknown>).videoId ?? '')
      );
      if (!videoId) continue;
      result[key] = {
        videoId,
        url: `https://youtu.be/${videoId}`,
        label:
          typeof (rec as Record<string, unknown>).label === 'string' &&
          String((rec as Record<string, unknown>).label).trim()
            ? String((rec as Record<string, unknown>).label)
            : `${AUDIO_TRACKS[key].label} · Kustom`,
      };
    }
    return result;
  } catch {
    return {};
  }
}

function writeCustomTracks(map: CustomAudioTrackMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      AUDIO_CUSTOM_TRACKS_STORAGE_KEY,
      JSON.stringify(map)
    );
  } catch {
    // ignore storage quota / private mode errors
  }
}

export const AudioProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user } = useAuth();
  const location = useLocation();

  const activeTrackKey = resolveAudioTrackKey(
    location.pathname,
    Boolean(user)
  );
  const baseTrack = AUDIO_TRACKS[activeTrackKey];

  const [initialSettings] = useState<StoredAudioSettings>(() =>
    readAudioSettings()
  );
  const [customTracks, setCustomTracks] =
    useState<CustomAudioTrackMap>(() => readCustomTracks());
  const customTrack = getCustomAudioTrack(customTracks, activeTrackKey);
  const isCustomTrack = Boolean(customTrack);
  const activeTrack: AudioTrackConfig = customTrack
    ? {
        ...baseTrack,
        videoId: customTrack.videoId,
        url: customTrack.url,
        label: customTrack.label,
      }
    : baseTrack;
  const effectiveVideoId = activeTrack.videoId;

  const [volume, setVolumeState] = useState<number>(initialSettings.volume);
  const [isMuted, setIsMutedState] = useState<boolean>(initialSettings.muted);
  const [status, setStatus] = useState<AudioPlaybackStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [isIos] = useState(() => isIosBrowser());
  const [isExpanded, setExpanded] = useState(false);

  const hostElRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const playerReadyRef = useRef(false);
  const initializingRef = useRef(false);
  const wantPlayRef = useRef(false);
  const enabledRef = useRef(initialSettings.enabled);
  const loadedVideoIdRef = useRef<string | null>(null);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(isMuted);
  const videoIdRef = useRef(effectiveVideoId);
  const autoplayCheckTimerRef = useRef(0);
  const unmountedRef = useRef(false);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    mutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    videoIdRef.current = effectiveVideoId;
  }, [effectiveVideoId]);

  const persistCurrentSettings = useCallback(() => {
    writeAudioSettings({
      volume: volumeRef.current,
      muted: mutedRef.current,
      enabled: enabledRef.current,
    });
  }, []);

  const clearAutoplayTimer = useCallback(() => {
    if (autoplayCheckTimerRef.current) {
      window.clearTimeout(autoplayCheckTimerRef.current);
      autoplayCheckTimerRef.current = 0;
    }
  }, []);

  const scheduleAutoplayCheck = useCallback(() => {
    clearAutoplayTimer();
    autoplayCheckTimerRef.current = window.setTimeout(() => {
      autoplayCheckTimerRef.current = 0;
      if (unmountedRef.current || !wantPlayRef.current) return;
      const player = playerRef.current;
      if (!player || !playerReadyRef.current) return;
      try {
        const state = player.getPlayerState();
        if (
          state !== YT_PLAYER_STATE.PLAYING &&
          state !== YT_PLAYER_STATE.BUFFERING
        ) {
          wantPlayRef.current = false;
          setStatus('blocked');
        }
      } catch {
        // ignore player state error
      }
    }, 4000);
  }, [clearAutoplayTimer]);

  const applyPlayerAudioPrefs = useCallback((player: YTPlayer) => {
    try {
      // On iOS Safari, setVolume is ignored by OS policy; keep wrapped safely
      player.setVolume(volumeRef.current);
    } catch {
      // ignore iOS/browser restriction
    }
    try {
      if (mutedRef.current || volumeRef.current === 0) {
        player.mute();
      } else {
        player.unMute();
      }
    } catch {
      // ignore if player is not yet ready
    }
  }, []);

  const destroyPlayerInstance = useCallback(() => {
    clearAutoplayTimer();
    playerReadyRef.current = false;
    initializingRef.current = false;
    loadedVideoIdRef.current = null;
    const player = playerRef.current;
    playerRef.current = null;
    if (player) {
      try {
        player.stopVideo();
        player.destroy();
      } catch {
        // ignore cleanup errors
      }
    }
  }, [clearAutoplayTimer]);

  const preloadApi = useCallback(() => {
    void loadYouTubeIframeApi().catch(() => {
      // errors are surfaced when user explicitly initiates playback
    });
  }, []);

  const ensurePlayer = useCallback(
    async (autoPlayOnReady: boolean) => {
      if (typeof window === 'undefined' || unmountedRef.current) return;
      const hostEl = hostElRef.current;
      if (!hostEl) return;

      if (playerRef.current && playerReadyRef.current) {
        const player = playerRef.current;
        const targetVideoId = videoIdRef.current;
        applyPlayerAudioPrefs(player);
        if (loadedVideoIdRef.current !== targetVideoId) {
          loadedVideoIdRef.current = targetVideoId;
          setErrorMessage(null);
          setErrorCode(null);
          if (autoPlayOnReady) {
            setStatus('loading');
            player.loadVideoById({ videoId: targetVideoId });
            scheduleAutoplayCheck();
          } else {
            player.cueVideoById({ videoId: targetVideoId });
          }
          return;
        }
        if (autoPlayOnReady) {
          setErrorMessage(null);
          setErrorCode(null);
          player.playVideo();
          scheduleAutoplayCheck();
        }
        return;
      }

      if (initializingRef.current) return;
      initializingRef.current = true;
      setErrorMessage(null);
      setErrorCode(null);
      setStatus('loading');

      try {
        const yt = await loadYouTubeIframeApi();
        if (unmountedRef.current || !hostElRef.current) {
          initializingRef.current = false;
          return;
        }

        const mountNode = document.createElement('div');
        hostElRef.current.innerHTML = '';
        hostElRef.current.appendChild(mountNode);

        const initialVideoId = videoIdRef.current;
        loadedVideoIdRef.current = initialVideoId;

        const player = new yt.Player(mountNode, {
          width: '100%',
          height: '100%',
          videoId: initialVideoId,
          playerVars: {
            autoplay: autoPlayOnReady ? 1 : 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            loop: 1,
            playlist: initialVideoId,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              initializingRef.current = false;
              if (unmountedRef.current) {
                try {
                  event.target.destroy();
                } catch {
                  // ignore
                }
                return;
              }
              playerRef.current = event.target;
              playerReadyRef.current = true;
              applyPlayerAudioPrefs(event.target);

              const latestVideoId = videoIdRef.current;
              if (loadedVideoIdRef.current !== latestVideoId) {
                loadedVideoIdRef.current = latestVideoId;
                if (wantPlayRef.current) {
                  event.target.loadVideoById({ videoId: latestVideoId });
                  scheduleAutoplayCheck();
                } else {
                  event.target.cueVideoById({ videoId: latestVideoId });
                  setStatus('paused');
                }
                return;
              }

              if (wantPlayRef.current) {
                event.target.playVideo();
                scheduleAutoplayCheck();
              } else {
                setStatus('paused');
              }
            },
            onStateChange: (event) => {
              if (unmountedRef.current) return;
              const nextState = event.data;
              if (nextState === YT_PLAYER_STATE.PLAYING) {
                clearAutoplayTimer();
                wantPlayRef.current = true;
                enabledRef.current = true;
                persistCurrentSettings();
                setErrorMessage(null);
                setErrorCode(null);
                setStatus('playing');
              } else if (nextState === YT_PLAYER_STATE.BUFFERING) {
                setStatus('loading');
              } else if (nextState === YT_PLAYER_STATE.ENDED) {
                // Guarantee single-video loop even after dynamic loadVideoById
                try {
                  event.target.seekTo(0, true);
                  event.target.playVideo();
                } catch {
                  // ignore
                }
              } else if (
                nextState === YT_PLAYER_STATE.PAUSED ||
                nextState === YT_PLAYER_STATE.CUED
              ) {
                if (!wantPlayRef.current) {
                  setStatus('paused');
                }
              }
            },
            onError: (event) => {
              initializingRef.current = false;
              clearAutoplayTimer();
              wantPlayRef.current = false;
              const code = Number(event.data);
              setErrorCode(Number.isFinite(code) ? code : null);
              setErrorMessage(
                Number.isFinite(code)
                  ? formatYouTubeError(code)
                  : 'Gagal memutar video YouTube'
              );
              setStatus('error');
            },
          },
        });

        playerRef.current = player;
      } catch (err) {
        initializingRef.current = false;
        clearAutoplayTimer();
        wantPlayRef.current = false;
        setErrorCode(null);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Script YouTube API terblokir atau gagal dimuat'
        );
        setStatus('error');
      }
    },
    [
      applyPlayerAudioPrefs,
      clearAutoplayTimer,
      persistCurrentSettings,
      scheduleAutoplayCheck,
    ]
  );

  const registerPlayerHost = useCallback((el: HTMLDivElement | null) => {
    hostElRef.current = el;
  }, []);

  // Auto-init if user previously enabled playback
  useEffect(() => {
    unmountedRef.current = false;
    if (!enabledRef.current) return;

    const timer = window.setTimeout(() => {
      if (unmountedRef.current || !hostElRef.current) return;
      wantPlayRef.current = true;
      void ensurePlayer(true);
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [ensurePlayer]);

  // Switch track seamlessly on route/auth/custom-link change using the single player instance
  useEffect(() => {
    if (!playerRef.current || !playerReadyRef.current) return;
    if (loadedVideoIdRef.current === effectiveVideoId) return;

    const player = playerRef.current;
    loadedVideoIdRef.current = effectiveVideoId;
    applyPlayerAudioPrefs(player);
    setErrorMessage(null);
    setErrorCode(null);

    try {
      if (wantPlayRef.current) {
        setStatus('loading');
        player.loadVideoById({ videoId: effectiveVideoId });
        scheduleAutoplayCheck();
      } else {
        player.cueVideoById({ videoId: effectiveVideoId });
        setStatus('paused');
      }
    } catch {
      // onError callback handles playback errors cleanly
    }
  }, [effectiveVideoId, applyPlayerAudioPrefs, scheduleAutoplayCheck]);

  // Cleanup single player instance cleanly on provider unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      destroyPlayerInstance();
    };
  }, [destroyPlayerInstance]);

  const play = useCallback(() => {
    wantPlayRef.current = true;
    enabledRef.current = true;
    persistCurrentSettings();
    setErrorMessage(null);
    setErrorCode(null);

    if (isIos) {
      setExpanded(true);
    }

    if (playerRef.current && playerReadyRef.current) {
      applyPlayerAudioPrefs(playerRef.current);
      if (loadedVideoIdRef.current !== videoIdRef.current) {
        loadedVideoIdRef.current = videoIdRef.current;
        setStatus('loading');
        playerRef.current.loadVideoById({ videoId: videoIdRef.current });
      } else {
        playerRef.current.playVideo();
      }
      scheduleAutoplayCheck();
      return;
    }
    void ensurePlayer(true);
  }, [
    applyPlayerAudioPrefs,
    ensurePlayer,
    isIos,
    persistCurrentSettings,
    scheduleAutoplayCheck,
  ]);

  const pause = useCallback(() => {
    clearAutoplayTimer();
    wantPlayRef.current = false;
    enabledRef.current = false;
    persistCurrentSettings();
    if (playerRef.current && playerReadyRef.current) {
      try {
        playerRef.current.pauseVideo();
      } catch {
        // ignore
      }
    }
    setStatus('paused');
  }, [clearAutoplayTimer, persistCurrentSettings]);

  const togglePlay = useCallback(() => {
    if (status === 'playing' || status === 'loading') {
      pause();
    } else {
      play();
    }
  }, [pause, play, status]);

  const retry = useCallback(() => {
    destroyPlayerInstance();
    setErrorMessage(null);
    setErrorCode(null);
    wantPlayRef.current = true;
    enabledRef.current = true;
    persistCurrentSettings();
    void ensurePlayer(true);
  }, [destroyPlayerInstance, ensurePlayer, persistCurrentSettings]);

  const loadEffectiveTrack = useCallback(
    (targetVideoId: string) => {
      setErrorMessage(null);
      setErrorCode(null);
      videoIdRef.current = targetVideoId;

      const player = playerRef.current;
      if (player && playerReadyRef.current) {
        loadedVideoIdRef.current = targetVideoId;
        applyPlayerAudioPrefs(player);
        if (wantPlayRef.current) {
          setStatus('loading');
          try {
            player.loadVideoById({ videoId: targetVideoId });
          } catch {
            destroyPlayerInstance();
            void ensurePlayer(true);
            return;
          }
          scheduleAutoplayCheck();
        } else {
          try {
            player.cueVideoById({ videoId: targetVideoId });
          } catch {
            // ignore
          }
          setStatus('paused');
        }
        return;
      }

      destroyPlayerInstance();
      if (wantPlayRef.current) {
        void ensurePlayer(true);
      }
    },
    [
      applyPlayerAudioPrefs,
      destroyPlayerInstance,
      ensurePlayer,
      scheduleAutoplayCheck,
    ]
  );

  const setCustomTrack = useCallback(
    (input: string, options?: { label?: string }): SetCustomTrackResult => {
      const videoId = parseYouTubeVideoId(input);
      if (!videoId) {
        return {
          ok: false,
          error:
            'Link YouTube tidak valid. Contoh: https://youtu.be/xxxxxxxxxxx',
        };
      }

      const pickedLabel = (options?.label || '').trim().slice(0, 80);
      const nextCustom: CustomAudioTrack = {
        videoId,
        url: `https://youtu.be/${videoId}`,
        label: pickedLabel || `${baseTrack.label} · Kustom`,
      };
      const nextMap: CustomAudioTrackMap = {
        ...customTracks,
        [activeTrackKey]: nextCustom,
      };
      setCustomTracks(nextMap);
      writeCustomTracks(nextMap);

      wantPlayRef.current = true;
      enabledRef.current = true;
      persistCurrentSettings();
      loadEffectiveTrack(videoId);
      return { ok: true };
    },
    [
      activeTrackKey,
      baseTrack.label,
      customTracks,
      loadEffectiveTrack,
      persistCurrentSettings,
    ]
  );

  const clearCustomTrack = useCallback(() => {
    const nextMap: CustomAudioTrackMap = { ...customTracks };
    delete nextMap[activeTrackKey];
    setCustomTracks(nextMap);
    writeCustomTracks(nextMap);

    loadEffectiveTrack(baseTrack.videoId);
  }, [activeTrackKey, baseTrack.videoId, customTracks, loadEffectiveTrack]);

  const setVolume = useCallback(
    (nextVolume: number) => {
      const clamped = Math.min(100, Math.max(0, Math.round(nextVolume)));
      volumeRef.current = clamped;
      setVolumeState(clamped);

      const shouldMute = clamped === 0;
      if (mutedRef.current !== shouldMute) {
        mutedRef.current = shouldMute;
        setIsMutedState(shouldMute);
      }
      persistCurrentSettings();

      const player = playerRef.current;
      if (player && playerReadyRef.current) {
        try {
          player.setVolume(clamped);
        } catch {
          // iOS Safari ignores programmatic setVolume safely
        }
        try {
          if (shouldMute) {
            player.mute();
          } else {
            player.unMute();
          }
        } catch {
          // ignore
        }
      }
    },
    [persistCurrentSettings]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setIsMutedState(nextMuted);

    if (!nextMuted && volumeRef.current === 0) {
      volumeRef.current = DEFAULT_AUDIO_VOLUME;
      setVolumeState(DEFAULT_AUDIO_VOLUME);
    }
    persistCurrentSettings();

    const player = playerRef.current;
    if (player && playerReadyRef.current) {
      try {
        if (nextMuted) {
          player.mute();
        } else {
          try {
            player.setVolume(volumeRef.current);
          } catch {
            // ignore iOS restriction
          }
          player.unMute();
        }
      } catch {
        // ignore
      }
    }
  }, [persistCurrentSettings]);

  const value = useMemo<AudioContextValue>(
    () => ({
      activeTrack,
      activeTrackKey,
      isCustomTrack,
      status,
      errorMessage,
      errorCode,
      isPlaying: status === 'playing',
      volume,
      isMuted,
      isIos,
      isExpanded,
      setExpanded,
      preloadApi,
      play,
      pause,
      togglePlay,
      retry,
      setCustomTrack,
      clearCustomTrack,
      setVolume,
      toggleMute,
      registerPlayerHost,
    }),
    [
      activeTrack,
      activeTrackKey,
      isCustomTrack,
      status,
      errorMessage,
      errorCode,
      volume,
      isMuted,
      isIos,
      isExpanded,
      preloadApi,
      play,
      pause,
      togglePlay,
      retry,
      setCustomTrack,
      clearCustomTrack,
      setVolume,
      toggleMute,
      registerPlayerHost,
    ]
  );

  return (
    <AudioContext.Provider value={value}>{children}</AudioContext.Provider>
  );
};
