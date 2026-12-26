import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AUDIO_STORAGE_KEYS,
  AUDIO_TRACKS,
  DEFAULT_AUDIO_VOLUME,
  resolveAudioTrackKey,
} from '../config/audio';
import {
  loadYouTubeIframeApi,
  YT_PLAYER_STATE,
  type YTPlayer,
} from '../lib/youtubeIframeApi';
import { useAuth } from './AuthContext';
import {
  AudioContext,
  type AudioContextValue,
  type AudioPlaybackStatus,
} from './audioContextStore';

function readStoredVolume(): number {
  if (typeof window === 'undefined') return DEFAULT_AUDIO_VOLUME;
  try {
    const raw = window.localStorage.getItem(AUDIO_STORAGE_KEYS.volume);
    if (raw === null) return DEFAULT_AUDIO_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_AUDIO_VOLUME;
    return Math.min(100, Math.max(0, Math.round(parsed)));
  } catch {
    return DEFAULT_AUDIO_VOLUME;
  }
}

function readStoredBool(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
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
  const activeTrack = AUDIO_TRACKS[activeTrackKey];

  const [volume, setVolumeState] = useState<number>(() => readStoredVolume());
  const [isMuted, setIsMutedState] = useState<boolean>(() =>
    readStoredBool(AUDIO_STORAGE_KEYS.muted, false)
  );
  const [status, setStatus] = useState<AudioPlaybackStatus>('idle');
  const [isExpanded, setExpanded] = useState(false);

  const hostElRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const playerReadyRef = useRef(false);
  const initializingRef = useRef(false);
  const wantPlayRef = useRef(false);
  const loadedVideoIdRef = useRef<string | null>(null);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(isMuted);
  const activeTrackRef = useRef(activeTrack);
  const autoplayCheckTimerRef = useRef(0);
  const unmountedRef = useRef(false);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    mutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    activeTrackRef.current = activeTrack;
  }, [activeTrack]);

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
    }, 1500);
  }, [clearAutoplayTimer]);

  const applyPlayerAudioPrefs = useCallback((player: YTPlayer) => {
    try {
      player.setVolume(volumeRef.current);
      if (mutedRef.current || volumeRef.current === 0) {
        player.mute();
      } else {
        player.unMute();
      }
    } catch {
      // ignore if player is not yet ready
    }
  }, []);

  const ensurePlayer = useCallback(
    async (autoPlayOnReady: boolean) => {
      if (typeof window === 'undefined' || unmountedRef.current) return;
      const hostEl = hostElRef.current;
      if (!hostEl) return;

      if (playerRef.current && playerReadyRef.current) {
        const player = playerRef.current;
        const targetVideoId = activeTrackRef.current.videoId;
        applyPlayerAudioPrefs(player);
        if (loadedVideoIdRef.current !== targetVideoId) {
          loadedVideoIdRef.current = targetVideoId;
          if (autoPlayOnReady) {
            player.loadVideoById({ videoId: targetVideoId });
            scheduleAutoplayCheck();
          } else {
            player.cueVideoById({ videoId: targetVideoId });
          }
          return;
        }
        if (autoPlayOnReady) {
          player.playVideo();
          scheduleAutoplayCheck();
        }
        return;
      }

      if (initializingRef.current) return;
      initializingRef.current = true;
      setStatus('loading');

      try {
        const yt = await loadYouTubeIframeApi();
        if (unmountedRef.current || !hostElRef.current) {
          initializingRef.current = false;
          return;
        }

        // Clear any stale child before creating single YT.Player instance
        const mountNode = document.createElement('div');
        hostElRef.current.innerHTML = '';
        hostElRef.current.appendChild(mountNode);

        const initialVideoId = activeTrackRef.current.videoId;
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

              const latestVideoId = activeTrackRef.current.videoId;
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
                writeStorage(AUDIO_STORAGE_KEYS.enabled, 'true');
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
            onError: () => {
              initializingRef.current = false;
              clearAutoplayTimer();
              wantPlayRef.current = false;
              setStatus('error');
            },
          },
        });

        playerRef.current = player;
      } catch {
        initializingRef.current = false;
        clearAutoplayTimer();
        wantPlayRef.current = false;
        setStatus('error');
      }
    },
    [applyPlayerAudioPrefs, clearAutoplayTimer, scheduleAutoplayCheck]
  );

  const registerPlayerHost = useCallback((el: HTMLDivElement | null) => {
    hostElRef.current = el;
  }, []);

  // If user previously enabled BGM, lazily initialize once host is mounted
  useEffect(() => {
    unmountedRef.current = false;
    const prevEnabled = readStoredBool(AUDIO_STORAGE_KEYS.enabled, false);
    if (!prevEnabled) return;

    const timer = window.setTimeout(() => {
      if (unmountedRef.current || !hostElRef.current) return;
      wantPlayRef.current = true;
      void ensurePlayer(true);
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [ensurePlayer]);

  // Switch track seamlessly on route/auth change using the single player instance
  useEffect(() => {
    if (!playerRef.current || !playerReadyRef.current) return;
    if (loadedVideoIdRef.current === activeTrack.videoId) return;

    const player = playerRef.current;
    loadedVideoIdRef.current = activeTrack.videoId;
    applyPlayerAudioPrefs(player);

    try {
      if (wantPlayRef.current) {
        player.loadVideoById({ videoId: activeTrack.videoId });
        scheduleAutoplayCheck();
      } else {
        player.cueVideoById({ videoId: activeTrack.videoId });
      }
    } catch {
      // onError callback handles playback errors cleanly
    }
  }, [activeTrack.videoId, applyPlayerAudioPrefs, scheduleAutoplayCheck]);

  // Cleanup single player instance cleanly on provider unmount
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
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
    };
  }, [clearAutoplayTimer]);

  const play = useCallback(() => {
    wantPlayRef.current = true;
    writeStorage(AUDIO_STORAGE_KEYS.enabled, 'true');
    if (playerRef.current && playerReadyRef.current) {
      applyPlayerAudioPrefs(playerRef.current);
      if (loadedVideoIdRef.current !== activeTrackRef.current.videoId) {
        loadedVideoIdRef.current = activeTrackRef.current.videoId;
        setStatus('loading');
        playerRef.current.loadVideoById({
          videoId: activeTrackRef.current.videoId,
        });
      } else {
        playerRef.current.playVideo();
      }
      scheduleAutoplayCheck();
      return;
    }
    void ensurePlayer(true);
  }, [applyPlayerAudioPrefs, ensurePlayer, scheduleAutoplayCheck]);

  const pause = useCallback(() => {
    clearAutoplayTimer();
    wantPlayRef.current = false;
    writeStorage(AUDIO_STORAGE_KEYS.enabled, 'false');
    if (playerRef.current && playerReadyRef.current) {
      try {
        playerRef.current.pauseVideo();
      } catch {
        // ignore
      }
    }
    setStatus('paused');
  }, [clearAutoplayTimer]);

  const togglePlay = useCallback(() => {
    if (status === 'playing' || status === 'loading') {
      pause();
    } else {
      play();
    }
  }, [pause, play, status]);

  const setVolume = useCallback((nextVolume: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(nextVolume)));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    writeStorage(AUDIO_STORAGE_KEYS.volume, String(clamped));

    const shouldMute = clamped === 0;
    if (mutedRef.current !== shouldMute) {
      mutedRef.current = shouldMute;
      setIsMutedState(shouldMute);
      writeStorage(AUDIO_STORAGE_KEYS.muted, String(shouldMute));
    }

    const player = playerRef.current;
    if (player && playerReadyRef.current) {
      try {
        player.setVolume(clamped);
        if (shouldMute) {
          player.mute();
        } else {
          player.unMute();
        }
      } catch {
        // ignore
      }
    }
  }, []);

  const toggleMute = useCallback(() => {
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setIsMutedState(nextMuted);
    writeStorage(AUDIO_STORAGE_KEYS.muted, String(nextMuted));

    if (!nextMuted && volumeRef.current === 0) {
      volumeRef.current = DEFAULT_AUDIO_VOLUME;
      setVolumeState(DEFAULT_AUDIO_VOLUME);
      writeStorage(AUDIO_STORAGE_KEYS.volume, String(DEFAULT_AUDIO_VOLUME));
    }

    const player = playerRef.current;
    if (player && playerReadyRef.current) {
      try {
        if (nextMuted) {
          player.mute();
        } else {
          player.setVolume(volumeRef.current);
          player.unMute();
        }
      } catch {
        // ignore
      }
    }
  }, []);

  const value = useMemo<AudioContextValue>(
    () => ({
      activeTrack,
      activeTrackKey,
      status,
      isPlaying: status === 'playing',
      volume,
      isMuted,
      isExpanded,
      setExpanded,
      play,
      pause,
      togglePlay,
      setVolume,
      toggleMute,
      registerPlayerHost,
    }),
    [
      activeTrack,
      activeTrackKey,
      status,
      volume,
      isMuted,
      isExpanded,
      play,
      pause,
      togglePlay,
      setVolume,
      toggleMute,
      registerPlayerHost,
    ]
  );

  return (
    <AudioContext.Provider value={value}>{children}</AudioContext.Provider>
  );
};
