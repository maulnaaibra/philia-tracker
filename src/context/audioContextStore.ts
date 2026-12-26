import { createContext, useContext } from 'react';
import type { AudioTrackConfig, AudioTrackKey } from '../config/audio';

export type AudioPlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'blocked'
  | 'error';

export interface AudioContextValue {
  activeTrack: AudioTrackConfig;
  activeTrackKey: AudioTrackKey;
  status: AudioPlaybackStatus;
  errorMessage: string | null;
  errorCode: number | null;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  isIos: boolean;
  usingTestFallback: boolean;
  isExpanded: boolean;
  setExpanded: (expanded: boolean | ((prev: boolean) => boolean)) => void;
  preloadApi: () => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  retry: () => void;
  tryTestFallback: () => void;
  resetTestFallback: () => void;
  setVolume: (nextVolume: number) => void;
  toggleMute: () => void;
  registerPlayerHost: (el: HTMLDivElement | null) => void;
}

export const AudioContext = createContext<AudioContextValue | undefined>(
  undefined
);

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioContext);
  if (!ctx) {
    throw new Error('useAudio must be used within an AudioProvider');
  }
  return ctx;
}
