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

/**
 * Custom YouTube links chosen by the user per track (keyed by AudioTrackKey).
 */
export const AUDIO_CUSTOM_TRACKS_STORAGE_KEY = 'philia_audio_custom_tracks_v1';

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
    videoId: 'sAcj8me7wGI',
    url: 'https://youtu.be/sAcj8me7wGI',
    label: 'Backsound Dashboard',
    shortLabel: 'Dashboard',
  },
};

export interface CustomAudioTrack {
  videoId: string;
  url: string;
  label: string;
}

export type CustomAudioTrackMap = Partial<
  Record<AudioTrackKey, CustomAudioTrack>
>;

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extract a YouTube video ID from common link formats (watch, youtu.be,
 * shorts, embed, live, music) or a raw 11-character video ID.
 */
export function parseYouTubeVideoId(input: string): string | null {
  const raw = (input || '').trim();
  if (!raw) return null;

  if (YOUTUBE_VIDEO_ID_RE.test(raw)) return raw;

  let candidate = raw;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(www\.|m\.|music\.)?youtu(be\.com|\.be)\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] || '';
    return YOUTUBE_VIDEO_ID_RE.test(id) ? id : null;
  }

  if (
    host === 'youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const v = url.searchParams.get('v');
    if (v && YOUTUBE_VIDEO_ID_RE.test(v)) return v;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const [kind, id] = parts;
      if (
        ['embed', 'shorts', 'live', 'v', 'e'].includes(kind.toLowerCase()) &&
        YOUTUBE_VIDEO_ID_RE.test(id)
      ) {
        return id;
      }
    }
  }

  return null;
}

export function getCustomAudioTrack(
  map: CustomAudioTrackMap,
  key: AudioTrackKey
): CustomAudioTrack | undefined {
  const track = map[key];
  if (!track) return undefined;
  if (!YOUTUBE_VIDEO_ID_RE.test(track.videoId)) return undefined;
  return track;
}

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
