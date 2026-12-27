import { createContext, useContext } from 'react';
import type { AudioTrackConfig, AudioTrackKey } from '../config/audio';

export type AudioPlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'blocked'
  | 'error';

export interface SetCustomTrackResult {
  ok: boolean;
  error?: string;
}

export interface AudioContextValue {
  activeTrack: AudioTrackConfig;
  activeTrackKey: AudioTrackKey;
  isCustomTrack: boolean;
  status: AudioPlaybackStatus;
  errorMessage: string | null;
  errorCode: number | null;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  isIos: boolean;
  isExpanded: boolean;
  setExpanded: (expanded: boolean | ((prev: boolean) => boolean)) => void;
  preloadApi: () => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  retry: () => void;
  setCustomTrack: (
    input: string,
    options?: { label?: string }
  ) => SetCustomTrackResult;
  clearCustomTrack: () => void;
  setVolume: (nextVolume: number) => void;
  toggleMute: () => void;
  registerPlayerHost: (el: HTMLDivElement | null) => void;
}

export const AudioContext = createContext<AudioContextValue | null>(null);

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioContext);
  if (!ctx) {
    throw new Error('useAudio must be used within an AudioProvider');
  }
  return ctx;
}
