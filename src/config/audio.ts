export type AudioTrackKey = 'landing' | 'dashboard';

export interface AudioTrackConfig {
  key: AudioTrackKey;
  videoId: string;
  url: string;
  label: string;
  shortLabel: string;
}

export const AUDIO_STORAGE_KEYS = {
  volume: 'philia_bgm_volume_v1',
  muted: 'philia_bgm_muted_v1',
  enabled: 'philia_bgm_enabled_v1',
} as const;

export const DEFAULT_AUDIO_VOLUME = 35;

export const AUDIO_TRACKS: Record<AudioTrackKey, AudioTrackConfig> = {
  landing: {
    key: 'landing',
    videoId: 'JQjEtCsPDP0',
    url: 'https://youtu.be/JQjEtCsPDP0',
    label: 'Backsound Beranda',
    shortLabel: 'Beranda',
  },
  dashboard: {
    key: 'dashboard',
    videoId: '47RK0qI2DiI',
    url: 'https://youtu.be/47RK0qI2DiI',
    label: 'Backsound Dashboard',
    shortLabel: 'Dashboard',
  },
};

const DASHBOARD_PATH_PREFIXES = ['/dashboard', '/settings', '/profile'];

export function isDashboardAudioRoute(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return DASHBOARD_PATH_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function resolveAudioTrackKey(
  pathname: string,
  isAuthenticated: boolean
): AudioTrackKey {
  if (!isAuthenticated) return 'landing';
  return isDashboardAudioRoute(pathname) ? 'dashboard' : 'landing';
}
