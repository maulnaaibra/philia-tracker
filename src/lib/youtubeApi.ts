import { isSupabaseConfigured, supabase } from './supabase';
import type { YouTubeSearchResult } from './youtubeTranscript';

const YT_TOKEN_KEY = 'philia_yt_oauth_token_v1';
const YT_TOKEN_EXP_KEY = 'philia_yt_oauth_exp_v1';
const YT_RETURN_FLAG_KEY = 'philia_yt_oauth_return_watch_v1';
// Public Google OAuth 2.0 Web Client ID (current Philia Tracker OAuth client).
// Client IDs are public identifiers for Google Identity Services popups;
// Client Secret stays strictly on Cloudflare Auth Worker / Supabase server side.
const DEFAULT_GOOGLE_YOUTUBE_CLIENT_ID =
  '994708573078-tsipi35q347ehvb0iodfqhi11eih0t1p.apps.googleusercontent.com';

const YT_OAUTH_STATE_PREFIX = 'philia_yt_oauth';
const YT_OAUTH_MSG_TYPE = 'philia_yt_oauth_token';

/**
 * Intercept `#access_token=...&state=philia_yt_oauth` immediately when the
 * Google OAuth popup lands back on `${window.location.origin}/`.
 * Never touches Supabase Auth sessions.
 */
function captureYouTubeOAuthHashOnLoad(): void {
  if (typeof window === 'undefined') return;
  const rawHash = window.location.hash || '';
  if (!rawHash.includes('access_token=') || !rawHash.includes(`state=${YT_OAUTH_STATE_PREFIX}`)) {
    return;
  }
  const params = new URLSearchParams(rawHash.replace(/^#/, ''));
  const accessToken = params.get('access_token') || '';
  const expiresIn = Number(params.get('expires_in') || 3600);
  const state = params.get('state') || '';
  if (!accessToken || !state.startsWith(YT_OAUTH_STATE_PREFIX)) return;

  saveStoredYouTubeToken(accessToken, expiresIn);
  try {
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search
    );
  } catch {
    // ignore
  }
  if (window.opener && window.opener !== window) {
    try {
      window.opener.postMessage(
        {
          type: YT_OAUTH_MSG_TYPE,
          accessToken,
          expiresIn,
        },
        window.location.origin
      );
      window.close();
    } catch {
      // ignore cross-window close failure
    }
  }
}

captureYouTubeOAuthHashOnLoad();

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
 * Request a standalone YouTube read-only OAuth access token via a direct
 * Google OAuth 2.0 popup window (NO external gsi/client script, so Brave
 * Shields / adblockers never block it). Does NOT call supabase.auth, so the
 * user's Philia Tracker account never gets switched or signed out.
 */
export async function requestYouTubeAccessTokenPopup(): Promise<string> {
  const clientId = (
    (import.meta.env.VITE_GOOGLE_YOUTUBE_CLIENT_ID as string | undefined) ||
    DEFAULT_GOOGLE_YOUTUBE_CLIENT_ID
  ).trim();
  if (!clientId) {
    throw new Error('Google OAuth Client ID belum dikonfigurasi.');
  }

  const redirectUri = `${window.location.origin}/`;
  const state = `${YT_OAUTH_STATE_PREFIX}_${Date.now().toString(36)}`;
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'token');
  authUrl.searchParams.set(
    'scope',
    'https://www.googleapis.com/auth/youtube.readonly'
  );
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('prompt', 'select_account');
  authUrl.searchParams.set('state', state);

  const w = 500;
  const h = 620;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
  const popup = window.open(
    authUrl.toString(),
    'philia-yt-oauth-popup',
    `popup=yes,width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
  );
  if (!popup) {
    throw new Error(
      'Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.'
    );
  }

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let pollTimer = 0;
    const cleanup = () => {
      if (pollTimer) window.clearInterval(pollTimer);
      window.removeEventListener('message', onMessage);
    };
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };

    const parseAndFinish = (rawHash: string) => {
      const params = new URLSearchParams(rawHash.replace(/^#/, ''));
      const errCode = params.get('error');
      if (errCode) {
        try {
          popup.close();
        } catch {
          // ignore
        }
        finish(() =>
          reject(
            new Error(
              params.get('error_description') ||
                (errCode === 'access_denied'
                  ? 'Izin YouTube dibatalkan.'
                  : `Login Google gagal (${errCode}).`)
            )
          )
        );
        return true;
      }
      const accessToken = params.get('access_token') || '';
      const returnedState = params.get('state') || '';
      const expiresIn = Number(params.get('expires_in') || 3600);
      if (accessToken && returnedState.startsWith(YT_OAUTH_STATE_PREFIX)) {
        saveStoredYouTubeToken(accessToken, expiresIn);
        try {
          popup.close();
        } catch {
          // ignore
        }
        finish(() => resolve(accessToken));
        return true;
      }
      return false;
    };

    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const d = ev.data as {
        type?: string;
        accessToken?: string;
        expiresIn?: number;
      } | null;
      if (d?.type === YT_OAUTH_MSG_TYPE && d.accessToken) {
        saveStoredYouTubeToken(d.accessToken, d.expiresIn ?? 3600);
        finish(() => resolve(d.accessToken!));
      }
    };
    window.addEventListener('message', onMessage);

    pollTimer = window.setInterval(() => {
      if (popup.closed) {
        finish(() => reject(new Error('Popup login YouTube ditutup.')));
        return;
      }
      try {
        if (popup.location.origin === window.location.origin) {
          const hash = popup.location.hash || '';
          const search = popup.location.search || '';
          if (hash.includes('access_token=') || hash.includes('error=')) {
            parseAndFinish(hash);
          } else if (search.includes('error=')) {
            parseAndFinish(search.replace(/^\?/, '#'));
          }
        }
      } catch {
        // Cross-origin while still on accounts.google.com — keep polling safely
      }
    }, 250);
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
  const customAuthDomain = (
    import.meta.env.VITE_AUTH_CUSTOM_DOMAIN as string | undefined
  )
    ?.trim()
    .replace(/\/+$/, '');
  if (customAuthDomain) {
    window.location.replace(
      `${customAuthDomain}/youtube/login?next=${encodeURIComponent('/dashboard?tab=watch')}`
    );
    return;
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
