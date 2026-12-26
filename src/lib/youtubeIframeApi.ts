export const YT_PLAYER_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

export const YT_API_LOAD_TIMEOUT_MS = 6000;

export interface YTPlayer {
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  getPlayerState: () => number;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  loadVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (options: { videoId: string; startSeconds?: number }) => void;
  destroy: () => void;
}

export interface YTPlayerEvent {
  target: YTPlayer;
}

export interface YTStateChangeEvent {
  target: YTPlayer;
  data: number;
}

export interface YTErrorEvent {
  target: YTPlayer;
  data: number;
}

export interface YTPlayerVars {
  autoplay?: 0 | 1;
  controls?: 0 | 1;
  rel?: 0 | 1;
  modestbranding?: 0 | 1;
  playsinline?: 0 | 1;
  loop?: 0 | 1;
  playlist?: string;
  origin?: string;
}

export interface YTPlayerOptions {
  height?: string | number;
  width?: string | number;
  videoId: string;
  playerVars?: YTPlayerVars;
  events?: {
    onReady?: (event: YTPlayerEvent) => void;
    onStateChange?: (event: YTStateChangeEvent) => void;
    onError?: (event: YTErrorEvent) => void;
  };
}

export interface YTNamespace {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayer;
}

type YTWindow = Window & {
  YT?: YTNamespace;
  onYouTubeIframeAPIReady?: () => void;
};

const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

let apiPromise: Promise<YTNamespace> | null = null;

export function formatYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Error 2: ID video YouTube tidak valid';
    case 5:
      return 'Error 5: Video gagal diputar di HTML5 player';
    case 100:
      return 'Error 100: Video tidak ditemukan atau privat';
    case 101:
    case 150:
      return `Error ${code}: Embed dibatasi pemilik video`;
    default:
      return `Error ${code}: Gagal memutar video YouTube`;
  }
}

export function isIosBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS reports MacIntel with touch points
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

/**
 * Lazy-loads the official YouTube IFrame Player API once per browser session with timeout.
 * SSR-safe and React StrictMode-safe.
 */
export function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      new Error('YouTube IFrame API memerlukan lingkungan browser.')
    );
  }

  const win = window as YTWindow;
  if (win.YT?.Player) {
    return Promise.resolve(win.YT);
  }

  if (apiPromise) {
    return apiPromise;
  }

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = win.onYouTubeIframeAPIReady;
    let settled = false;
    let scriptEl: HTMLScriptElement | null = null;
    let timeoutId = 0;

    const cleanup = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
        timeoutId = 0;
      }
    };

    const finish = (yt: YTNamespace) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(yt);
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (scriptEl) {
        scriptEl.remove();
        scriptEl = null;
      }
      apiPromise = null;
      reject(err);
    };

    timeoutId = window.setTimeout(() => {
      fail(
        new Error('Timeout: Script YouTube API terblokir atau jaringan lambat')
      );
    }, YT_API_LOAD_TIMEOUT_MS);

    win.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // ignore third-party callback errors
        }
      }
      if (win.YT?.Player) {
        finish(win.YT);
      } else {
        fail(new Error('YouTube IFrame API dimuat tanpa YT.Player.'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_SRC}"]`
    );
    if (existingScript) {
      scriptEl = existingScript;
      if (win.YT?.Player) {
        finish(win.YT);
      }
      return;
    }

    const script = document.createElement('script');
    scriptEl = script;
    script.src = YOUTUBE_IFRAME_API_SRC;
    script.async = true;
    script.onerror = () => {
      fail(new Error('Script API terblokir atau gagal dimuat'));
    };

    const firstScript = document.getElementsByTagName('script')[0];
    if (firstScript?.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  });

  return apiPromise;
}
