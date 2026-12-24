import { isSupabaseConfigured, supabase } from './supabase';
import type { YouTubeSearchResult } from './youtubeTranscript';

const YT_TOKEN_KEY = 'philia_yt_oauth_token_v1';
const YT_TOKEN_EXP_KEY = 'philia_yt_oauth_exp_v1';
const YT_RETURN_FLAG_KEY = 'philia_yt_oauth_return_watch_v1';
// Public Google OAuth 2.0 Web Client ID (project top-virtue-518615-m7).
// Client IDs are public identifiers for Google Identity Services popups;
// Client Secret stays strictly on Supabase Auth / server side.
const DEFAULT_GOOGLE_YOUTUBE_CLIENT_ID =
  '451394348597-u33jll734u066tgh4c29e6995qmn520o.apps.googleusercontent.com';
const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

interface GisWindow {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          prompt?: string;
          callback: (resp: GisTokenResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => GisTokenClient;
      };
    };
  };
}

let gisLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser tidak tersedia.'));
  }
  if ((window as GisWindow).google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Gagal memuat Google Identity Services.'));
        },
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new Error(
          'Gagal memuat skrip login Google (cek koneksi / adblocker).'
        )
      );
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

export interface YouTubeSubscriptionItem {
  channelId: string;
  title: string;
  thumbnailUrl: string;
}

export interface YouTubePlaylistItem {
  playlistId: string;
  title: string;
  itemCount: number;
  thumbnailUrl: string;
}

export function loadStoredYouTubeToken(): string {
  try {
    const token = sessionStorage.getItem(YT_TOKEN_KEY) || '';
    if (!token) return '';
    const expRaw = Number(sessionStorage.getItem(YT_TOKEN_EXP_KEY) || '0');
    if (expRaw > 0 && Date.now() >= expRaw) {
      sessionStorage.removeItem(YT_TOKEN_KEY);
      sessionStorage.removeItem(YT_TOKEN_EXP_KEY);
      return '';
    }
    return token;
  } catch {
    return '';
  }
}

export function saveStoredYouTubeToken(
  token: string,
  expiresInSec = 3500
): void {
  try {
    const clean = token.trim();
    if (clean) {
      sessionStorage.setItem(YT_TOKEN_KEY, clean);
      sessionStorage.setItem(
        YT_TOKEN_EXP_KEY,
        String(Date.now() + Math.max(60, expiresInSec - 60) * 1000)
      );
    } else {
      sessionStorage.removeItem(YT_TOKEN_KEY);
      sessionStorage.removeItem(YT_TOKEN_EXP_KEY);
    }
  } catch {
    // ignore
  }
}

export function clearStoredYouTubeToken(): void {
  saveStoredYouTubeToken('');
}

export function consumeReturnToWatchFlag(): boolean {
  try {
    const flag = sessionStorage.getItem(YT_RETURN_FLAG_KEY);
    if (flag === '1') {
      sessionStorage.removeItem(YT_RETURN_FLAG_KEY);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Request a standalone YouTube read-only OAuth access token via Google Identity
 * Services popup. Does NOT call supabase.auth.signInWithOAuth, so the user's
 * current Philia Tracker account (Discord / email / another Google account)
 * never gets switched or signed out.
 */
export async function requestYouTubeAccessTokenPopup(): Promise<string> {
  const clientId = (
    (import.meta.env.VITE_GOOGLE_YOUTUBE_CLIENT_ID as string | undefined) ||
    DEFAULT_GOOGLE_YOUTUBE_CLIENT_ID
  ).trim();
  if (!clientId) {
    throw new Error('Google OAuth Client ID belum dikonfigurasi.');
  }
  await loadGoogleIdentityScript();
  const oauth2 = (window as GisWindow).google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth popup tidak tersedia di browser ini.');
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/youtube.readonly',
      prompt: 'select_account',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          finish(() =>
            reject(
              new Error(
                resp.error_description ||
                  resp.error ||
                  'Izin YouTube tidak diberikan.'
              )
            )
          );
          return;
        }
        saveStoredYouTubeToken(resp.access_token, resp.expires_in ?? 3600);
        finish(() => resolve(resp.access_token!));
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed') {
          finish(() => reject(new Error('Popup login YouTube ditutup.')));
          return;
        }
        if (err.type === 'popup_failed_to_open') {
          finish(() =>
            reject(
              new Error(
                'Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.'
              )
            )
          );
          return;
        }
        finish(() =>
          reject(
            new Error(err.message || 'Gagal membuka popup login Google YouTube.')
          )
        );
      },
    });
    tokenClient.requestAccessToken({ prompt: 'select_account' });
  });
}

export async function startYouTubeOAuth(): Promise<void> {
  if (!isSupabaseConfigured) {
    throw new Error('Autentikasi Supabase belum dikonfigurasi.');
  }
  try {
    sessionStorage.setItem(YT_RETURN_FLAG_KEY, '1');
  } catch {
    // ignore
  }
  const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}dashboard?tab=watch`;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      scopes: 'https://www.googleapis.com/auth/youtube.readonly',
      queryParams: {
        prompt: 'select_account',
        access_type: 'online',
      },
    },
  });
  if (error) throw error;
  if (data?.url) {
    // Use replace() so clicking Browser Back does not loop users back into
    // Google's OAuth consent screen.
    window.location.replace(data.url);
  }
}

async function ytApiFetch<T>(
  token: string,
  path: string,
  params: Record<string, string>
): Promise<T> {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = (await res.json()) as {
    error?: { message?: string; errors?: Array<{ reason?: string }> };
  };
  if (!res.ok) {
    const reason = body?.error?.errors?.[0]?.reason || '';
    if (res.status === 401) {
      clearStoredYouTubeToken();
      throw new Error(
        'Sesi YouTube berakhir. Klik "Hubungkan YouTube" untuk login ulang.'
      );
    }
    if (
      res.status === 403 &&
      (reason === 'accessNotConfigured' ||
        /not been used|disabled/i.test(body?.error?.message || ''))
    ) {
      clearStoredYouTubeToken();
      const rawMsg = body?.error?.message || '';
      const projMatch = rawMsg.match(/project\s+(\d+)/i);
      const projectHint = projMatch
        ? ` [Project ID: ${projMatch[1]}]`
        : '';
      throw new Error(
        `YouTube Data API v3 belum aktif di Google Cloud project milik OAuth Supabase${projectHint}. Cek kecocokan Project Number di Google Cloud Console & tunggu 2–5 menit setelah diaktifkan.`
      );
    }
    if (res.status === 403 && reason === 'insufficientPermissions') {
      clearStoredYouTubeToken();
      throw new Error(
        'Izin akses YouTube belum diberikan. Klik "Hubungkan YouTube" dan centang izin baca YouTube.'
      );
    }
    throw new Error(
      body?.error?.message || `YouTube API error (HTTP ${res.status})`
    );
  }
  return body as T;
}

function parseIsoDuration(iso?: string): string {
  if (!iso) return '';
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return '';
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  if (h > 0) {
    return `${h}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${min}:${String(sec).padStart(2, '0')}`;
}

export async function fetchMyYouTubeSubscriptions(
  token: string
): Promise<YouTubeSubscriptionItem[]> {
  const data = await ytApiFetch<{
    items?: Array<{
      snippet?: {
        title?: string;
        resourceId?: { channelId?: string };
        thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  }>(token, 'subscriptions', {
    part: 'snippet',
    mine: 'true',
    maxResults: '30',
    order: 'relevance',
  });
  return (data.items || [])
    .map((item) => ({
      channelId: item.snippet?.resourceId?.channelId || '',
      title: item.snippet?.title || '',
      thumbnailUrl:
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        '',
    }))
    .filter((s) => s.channelId && s.title);
}

export async function fetchMyYouTubeLikedVideos(
  token: string
): Promise<YouTubeSearchResult[]> {
  const data = await ytApiFetch<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        channelTitle?: string;
        thumbnails?: {
          medium?: { url?: string };
          high?: { url?: string };
        };
      };
      contentDetails?: { duration?: string };
      statistics?: { viewCount?: string };
    }>;
  }>(token, 'videos', {
    part: 'snippet,contentDetails,statistics',
    myRating: 'like',
    maxResults: '20',
  });
  return (data.items || [])
    .filter((v) => v.id && /^[A-Za-z0-9_-]{11}$/.test(v.id))
    .map((v) => ({
      videoId: v.id!,
      title: v.snippet?.title || v.id!,
      channel: v.snippet?.channelTitle || '',
      durationText: parseIsoDuration(v.contentDetails?.duration),
      viewsText: v.statistics?.viewCount
        ? `${Number(v.statistics.viewCount).toLocaleString()} views`
        : '',
      thumbnailUrl:
        v.snippet?.thumbnails?.high?.url ||
        v.snippet?.thumbnails?.medium?.url ||
        `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
    }));
}

export async function fetchMyYouTubePlaylists(
  token: string
): Promise<YouTubePlaylistItem[]> {
  const data = await ytApiFetch<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        thumbnails?: {
          medium?: { url?: string };
          high?: { url?: string };
        };
      };
      contentDetails?: { itemCount?: number };
    }>;
  }>(token, 'playlists', {
    part: 'snippet,contentDetails',
    mine: 'true',
    maxResults: '20',
  });
  return (data.items || [])
    .filter((p) => Boolean(p.id))
    .map((p) => ({
      playlistId: p.id!,
      title: p.snippet?.title || 'Playlist',
      itemCount: Number(p.contentDetails?.itemCount || 0),
      thumbnailUrl:
        p.snippet?.thumbnails?.high?.url ||
        p.snippet?.thumbnails?.medium?.url ||
        '',
    }));
}

export async function fetchPlaylistVideos(
  token: string,
  playlistId: string
): Promise<YouTubeSearchResult[]> {
  const data = await ytApiFetch<{
    items?: Array<{
      snippet?: {
        title?: string;
        videoOwnerChannelTitle?: string;
        resourceId?: { videoId?: string };
        thumbnails?: {
          medium?: { url?: string };
          high?: { url?: string };
        };
      };
    }>;
  }>(token, 'playlistItems', {
    part: 'snippet',
    playlistId,
    maxResults: '24',
  });
  return (data.items || [])
    .map((item) => {
      const vid = item.snippet?.resourceId?.videoId || '';
      if (!vid || !/^[A-Za-z0-9_-]{11}$/.test(vid)) return null;
      return {
        videoId: vid,
        title: item.snippet?.title || vid,
        channel: item.snippet?.videoOwnerChannelTitle || '',
        durationText: '',
        viewsText: '',
        thumbnailUrl:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
      };
    })
    .filter((x): x is YouTubeSearchResult => Boolean(x));
}
