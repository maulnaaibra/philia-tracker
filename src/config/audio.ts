export type AudioTrackKey = 'landing' | 'dashboard';

export interface AudioTrackConfig {
  key: AudioTrackKey;
  videoId: string;
  url: string;
  label: string;
  shortLabel: string;
}

/**
 * Unified v2 storage key so stale v1 preferences (e.g. stuck at 100%) reset cleanly to default 35.
 */
export const AUDIO_SETTINGS_STORAGE_KEY = 'philia_audio_settings_v2';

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

/**
 * Embed-friendly test fallback for verifying YouTube IFrame playback when
 * `JQjEtCsPDP0` / `47RK0qI2DiI` returns Error 101/150 (embed restricted by owner).
 */
export const AUDIO_EMBED_TEST_FALLBACK = {
  videoId: 'jfKfPfyJRdk',
  url: 'https://youtu.be/jfKfPfyJRdk',
  label: 'Tes Embed YouTube',
} as const;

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
